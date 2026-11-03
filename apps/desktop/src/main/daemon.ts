/**
 * The platform daemon as the client sees it: attached through the
 * discovery file when one answers, otherwise started as a child of this
 * process from the platform's program, and supervised. A crash is reported
 * to the window as a state, and only a person's Restart starts the child
 * again. The window holds one attachment, registered here with the
 * bootstrap token from the keychain at every start and again when a call
 * is answered `unauthorized`. The window's requests and its streams go
 * through this process, so the token never reaches a renderer.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { openAsBlob } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Entry } from '@napi-rs/keyring';
import type { MessagePortMain, WebContents } from 'electron';
import { Agent, fetch as undiciFetch, type RequestInit as UndiciRequestInit } from 'undici';
import {
  PLATFORM_API,
  PLATFORM_NAMES,
  SHUTDOWN_MS,
  type AttachedHello,
  type DiscoveryFile,
  type Hello,
  mediaTypeOf,
} from '@hearthscale/contract';
import {
  ClientError,
  connect,
  hello,
  register,
  type Answer,
  type Client,
} from '@hearthscale/client';
import { platformDataRoot } from './data-root.ts';
import { platform } from './platform/index.ts';
import { partsOver } from './ports.ts';
import { answer, hear } from './window-channels.ts';

/** How long a started child has to write its discovery file. */
const START_MS = 30_000;

/** How long one call of this process's own may wait for an answer. */
const CALL_MS = 2000;

/** How often the quit reads the count of turns still draining. */
const DRAIN_POLL_MS = 500;

/** The connections of this process's requests to the platform. An answer
 *  may start and run as late as it likes: a tool call, a completion or a
 *  stream runs as long as the platform holds it, and the platform or the
 *  person's Stop ends it. */
const platformAgent = new Agent({ headersTimeout: 0, bodyTimeout: 0 });

/** One request to the platform, on those connections. undici's types and
 *  the DOM's declare the same fetch classes apart, so the request and its
 *  answer cross from one declaration to the other here. */
function platformFetch(url: string, init: RequestInit): Promise<Response> {
  const sent = undiciFetch(url, { ...(init as UndiciRequestInit), dispatcher: platformAgent });
  return sent as unknown as Promise<Response>;
}

export type DaemonState =
  | { kind: 'starting' }
  | { kind: 'running'; url: string; instanceId: string; owned: boolean }
  | { kind: 'stopped'; reason: string };

/** What opening a stream answers: the answer's media type, or the
 *  refusal. */
export type StreamOpened =
  { mediaType?: string } | { refused: { code: string; message: string; status: number } };

/** One frame of a streamed answer relayed from the main process. */
export type StreamFrame = { chunk: Uint8Array } | { end: true } | { error: string };

/** How the main process ends an upload over a port: with the platform's
 *  answer; or, where the platform refused the window's attachment, with
 *  its answer and the word to send the upload once more on the fresh
 *  attachment. */
export type UploadEnd = { answer: Answer } | { retry: Answer };

/** The window's attachment, on the daemon at `url`. */
interface WindowAttachment {
  url: string;
  surfaceId: string;
  token: string;
}

/** The window this process serves: its page, its attachment, and the
 *  registration in flight that gives it its next one. */
interface HeldWindow {
  contents: WebContents;
  attachment: WindowAttachment | null;
  registering: Promise<WindowAttachment> | null;
}

/** Reads the discovery file; a file whose pid is dead is treated as
 *  absent. */
async function readDiscovery(dataRoot: string): Promise<DiscoveryFile | null> {
  try {
    const parsed = JSON.parse(
      await readFile(join(dataRoot, PLATFORM_NAMES.discoveryFile), 'utf8'),
    ) as DiscoveryFile;
    if (typeof parsed.pid !== 'number' || typeof parsed.port !== 'number') return null;
    process.kill(parsed.pid, 0);
    return parsed;
  } catch {
    return null;
  }
}

/** Removes the discovery file while it still names a child of this
 *  process that has ended: a killed daemon cannot remove its own. */
async function forgetDiscovery(dataRoot: string, child: ChildProcess): Promise<void> {
  const path = join(dataRoot, PLATFORM_NAMES.discoveryFile);
  const named = await readFile(path, 'utf8')
    .then((text) => (JSON.parse(text) as Partial<DiscoveryFile>).pid)
    .catch(() => undefined);
  if (named !== undefined && named === child.pid) await rm(path, { force: true });
}

/** A call's answer as a page reads it, with the body as JSON and as text;
 *  a refusal before any answer is answered the same way. */
async function answerOf(call: Promise<Response>): Promise<Answer> {
  let res: Response;
  try {
    res = await call;
  } catch (e) {
    if (e instanceof ClientError) {
      return { status: e.status, body: { error: e.code, message: e.message }, text: '' };
    }
    throw e;
  }
  const text = await res.text();
  return { status: res.status, body: jsonOf(text), text };
}

/** A body's JSON; null for an empty body or one that does not parse. */
function jsonOf(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export class Daemon {
  private state: DaemonState = { kind: 'starting' };
  private child: ChildProcess | null = null;
  private quitting = false;
  /** Set once the quit detaches the window from a daemon another process
   *  started; the window registers no more after it, since an attachment
   *  made then would outlive this process. */
  private detaching = false;
  private window: HeldWindow | null = null;
  /** The window page's open streams by the id it gave. */
  private readonly streams = new Map<string, AbortController>();
  /** What hears each end of the window's attachment. */
  private readonly attachmentEnds = new Set<() => void>();

  constructor(
    private readonly options: {
      /** The platform's program, `hearthp`. */
      program: string;
      /** Whether a started child admits dev-links. */
      dev: boolean;
    },
  ) {
    answer('hs:daemon:state', () => this.state);
    answer('hs:daemon:restart', () => this.restart());
    answer('hs:platform:request', (_event, method: string, path: string, body?: unknown) =>
      answerOf(this.authorized(method, path, body)),
    );
    answer(
      'hs:platform:stream-open',
      (event, id: string, method: string, path: string, body?: unknown) =>
        this.openStream(event.sender, id, method, path, body),
    );
    hear('hs:platform:stream-abort', (_event, id: string) => this.streams.get(id)?.abort());
    hear('hs:platform:upload', (event, head: Record<string, unknown> | null) => {
      const [port] = event.ports;
      const { path, mediaType, size } = head ?? {};
      if (!port) return;
      if (typeof path !== 'string' || typeof mediaType !== 'string' || typeof size !== 'number') {
        port.close();
        return;
      }
      void this.uploadOver(port, path, mediaType, size);
    });
    answer('hs:platform:upload-file', (_event, path: string, session: string) =>
      this.uploadFile(path, session),
    );
  }

  current(): DaemonState {
    return this.state;
  }

  /** The bootstrap token, which the daemon mints at its first start. */
  private bootstrapToken(): string | null {
    return new Entry(
      `${PLATFORM_NAMES.platformService} (${platformDataRoot()})`,
      PLATFORM_NAMES.bootstrapAccount,
    ).getPassword();
  }

  /** Attaches to a live daemon or starts one, then registers the window.
   *  A start that fails leaves the state stopped with its reason, which the
   *  window shows beside its Restart: the window, the Server and the
   *  updates run whether the platform started or not. */
  async start(): Promise<void> {
    this.setState({ kind: 'starting' });
    try {
      await this.attachOrSpawn();
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      console.log(`the platform did not start: ${reason}`);
      this.setState({ kind: 'stopped', reason });
    }
  }

  private async attachOrSpawn(): Promise<void> {
    const dataRoot = platformDataRoot();
    const discovery = await readDiscovery(dataRoot);
    if (discovery) {
      const url = `http://127.0.0.1:${discovery.port}`;
      // A port that answers nothing, or answers as another instance, leaves
      // the file stale, and a start decides.
      const answer = await hello(url, AbortSignal.timeout(CALL_MS)).catch(() => null);
      if (answer?.instanceId === discovery.instanceId) {
        if (answer.api !== PLATFORM_API) {
          throw new Error(
            `The platform on ${url} speaks API ${answer.api}; this client speaks API ${PLATFORM_API}.`,
          );
        }
        await this.becomeRunning(url, answer.instanceId, false);
        console.log(`attached to the daemon on ${url}`);
        return;
      }
    }
    await this.spawnChild(dataRoot);
  }

  private async spawnChild(dataRoot: string): Promise<void> {
    const child = spawn(this.options.program, ['serve', ...(this.options.dev ? ['--dev'] : [])], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: platform.childLeadsGroup,
    });
    this.child = child;
    const startedAt = Date.now();
    let lastError = '';
    const relay = (stream: 'stdout' | 'stderr') => (chunk: Buffer) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        if (!line) continue;
        if (stream === 'stderr') lastError = line;
        console.log(`hearthp: ${line}`);
      }
    };
    child.stdout?.on('data', relay('stdout'));
    child.stderr?.on('data', relay('stderr'));
    child.on('exit', (code, signal) => {
      if (this.child !== child) return;
      this.child = null;
      // An attachment lives for one boot of the daemon.
      if (this.window) this.window.attachment = null;
      if (this.quitting) return;
      // Windows reports the exit status as an unsigned 32-bit value.
      const how = code === null ? `on signal ${signal}` : `with exit code ${code | 0}`;
      const reason = `The platform stopped ${how}${lastError ? `: ${lastError}` : '.'}`;
      console.log(reason);
      this.setState({ kind: 'stopped', reason });
    });
    child.on('error', (e) => {
      this.setState({ kind: 'stopped', reason: `The platform could not be started: ${e.message}` });
    });
    for (;;) {
      if (child.exitCode !== null)
        throw new Error(
          this.state.kind === 'stopped' ? this.state.reason : 'The platform stopped.',
        );
      const discovery = await readDiscovery(dataRoot);
      if (discovery && discovery.pid === child.pid) {
        const url = `http://127.0.0.1:${discovery.port}`;
        try {
          const answer = await hello(url, AbortSignal.timeout(CALL_MS));
          if (answer.instanceId === discovery.instanceId) {
            await this.becomeRunning(url, answer.instanceId, true);
            console.log(`started the daemon on ${url}`);
            return;
          }
        } catch {
          // Not listening yet.
        }
      }
      if (Date.now() - startedAt > START_MS) {
        // A child no longer held reports no exit, so its exit code does not
        // replace this reason.
        this.child = null;
        await platform.killTree(child);
        throw new Error('The platform did not start within 30 seconds.');
      }
      await sleep(200);
    }
  }

  /** Registers the window, then announces the daemon running: an
   *  attachment lives for one boot of the daemon, so one held from before
   *  a restart is gone, and no call goes out on it meanwhile. */
  private async becomeRunning(url: string, instanceId: string, owned: boolean): Promise<void> {
    const held = this.window;
    if (held) {
      held.attachment = null;
      await this.attach(held, url).catch((e: unknown) => {
        console.log(`registering a window failed: ${e instanceof Error ? e.message : String(e)}`);
      });
    }
    this.setState({ kind: 'running', url, instanceId, owned });
  }

  /** Starts the child again after a stop; a person's act. */
  async restart(): Promise<DaemonState> {
    if (this.state.kind === 'running' || this.state.kind === 'starting') return this.state;
    await this.start();
    return this.state;
  }

  /** Hears each end of the window's attachment: a new one in its place,
   *  after a restart of the daemon or once the daemon refused it, and the
   *  daemon's stop. What the window held on it, its views among it, is
   *  gone. */
  onAttachment(hear: () => void): void {
    this.attachmentEnds.add(hear);
  }

  private attachmentEnded(): void {
    for (const hear of this.attachmentEnds) hear();
  }

  /** Records a state and tells the window, except during the quit, when
   *  the window shows the quit and nothing else. */
  private setState(state: DaemonState): void {
    this.state = state;
    if (state.kind === 'stopped') this.attachmentEnded();
    if (this.quitting) return;
    const contents = this.window?.contents;
    if (contents && !contents.isDestroyed()) contents.send('hs:daemon:changed', state);
  }

  private async registerWindow(url: string): Promise<WindowAttachment> {
    const token = this.bootstrapToken();
    if (!token)
      throw new Error(
        'the keychain holds no bootstrap token; the daemon mints one at its first start',
      );
    const registered = await register(url, token, { commands: true });
    return { url, surfaceId: registered.surface.id, token: registered.token };
  }

  /** Gives a window a new attachment, once however many of its calls ask
   *  for one at the same moment. */
  private attach(held: HeldWindow, url: string): Promise<WindowAttachment> {
    if (this.detaching) {
      return Promise.reject(new ClientError('unavailable', 'Hearthscale is quitting.', 503, {}));
    }
    if (!held.registering) {
      held.registering = this.registerWindow(url)
        .then((attachment) => {
          held.attachment = attachment;
          this.attachmentEnded();
          return attachment;
        })
        .finally(() => {
          held.registering = null;
        });
    }
    return held.registering;
  }

  /** Takes the window: it gets an attachment now, and again after every
   *  restart, for as long as it lives. The quit detaches it. The streams
   *  its page opened end with that page: when its renderer is gone, and
   *  when the window loads a new document. */
  async setWindow(contents: WebContents): Promise<void> {
    const held: HeldWindow = { contents, attachment: null, registering: null };
    this.window = held;
    if (this.state.kind === 'running') {
      await this.attach(held, this.state.url).catch(() => null);
    }
    const endStreams = () => {
      for (const controller of this.streams.values()) controller.abort();
    };
    contents.on('render-process-gone', endStreams);
    contents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) endStreams();
    });
    contents.once('destroyed', () => {
      this.window = null;
    });
  }

  /** A client on the window's attachment, for the calls made outside its
   *  renderer: the folder picker a view asked for, the web surfaces, the
   *  views' network and the storage of the apps' views. */
  windowClient(): Client | null {
    const attachment = this.window?.attachment;
    if (this.state.kind !== 'running' || !attachment) return null;
    return connect({ url: this.state.url, token: attachment.token });
  }

  /** One call on the window's attachment. An `unauthorized` answer means
   *  the daemon restarted behind this process, the attachment's grace ran
   *  out or the quit detached it: the window registers again and the call
   *  is made once more, unless the quit is detaching the window. A raw
   *  body is the request's bytes: a Blob, sent again on the fresh
   *  attachment, or a stream of `size` bytes, which cannot be, so its
   *  `unauthorized` answer is the caller's to act on. */
  private async authorized(
    method: string,
    path: string,
    body: unknown,
    signal?: AbortSignal,
    raw?: { body: Blob | ReadableStream<Uint8Array>; mediaType: string; size: number },
  ): Promise<Response> {
    const held = this.window;
    const token = held?.attachment?.token ?? null;
    if (!held || this.state.kind !== 'running' || token === null) {
      throw new ClientError(
        'unavailable',
        this.state.kind === 'stopped' ? this.state.reason : 'The platform is not running.',
        503,
        {},
      );
    }
    const url = this.state.url;
    const call = (token: string) =>
      platformFetch(`${url}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(raw
            ? { 'content-type': raw.mediaType, 'content-length': String(raw.size) }
            : body !== undefined && { 'content-type': 'application/json' }),
        },
        ...(raw
          ? {
              body: raw.body,
              ...(raw.body instanceof ReadableStream && { duplex: 'half' as const }),
            }
          : body !== undefined && { body: JSON.stringify(body) }),
        ...(signal && { signal }),
      }).catch(async (e: unknown) => {
        if (signal?.aborted)
          throw new ClientError('unavailable', 'the stream was cancelled', 503, {});
        // One request can fail on its own connection while the daemon
        // still answers. A daemon another process started that no longer
        // answers as the same instance stopped; a child of this process
        // reports its exit on its own.
        const state = this.state;
        if (state.kind === 'running' && !state.owned) {
          const answer = await hello(url, AbortSignal.timeout(CALL_MS)).catch(() => null);
          if (answer?.instanceId !== state.instanceId && this.state === state) {
            this.setState({ kind: 'stopped', reason: `The platform on ${url} stopped answering.` });
          }
        }
        throw new ClientError('unavailable', e instanceof Error ? e.message : String(e), 503, {});
      });
    const first = await call(token);
    if (first.status !== 401) return first;
    if (raw?.body instanceof ReadableStream) {
      await this.attach(held, url);
      return first;
    }
    await first.body?.cancel();
    return call((await this.attach(held, url)).token);
  }

  /** One upload whose bytes the window's page streams over a port. A
   *  refused attachment asks the page to send the upload once more, on the
   *  fresh one. */
  private async uploadOver(
    port: MessagePortMain,
    path: string,
    mediaType: string,
    size: number,
  ): Promise<void> {
    const body = partsOver(port);
    let answered: Answer;
    try {
      const sent = this.authorized('POST', path, undefined, undefined, { body, mediaType, size });
      answered = await answerOf(sent);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      answered = { status: 503, body: { error: 'unavailable', message }, text: '' };
    }
    const end: UploadEnd = answered.status === 401 ? { retry: answered } : { answer: answered };
    port.postMessage(end);
    port.close();
  }

  /** A picture or a sound the person picked, streamed from its file into
   *  a session on the window's attachment, so its bytes never pass through
   *  a renderer. Any other file goes to a session as a path. */
  private async uploadFile(path: string, session: string) {
    const name = basename(path);
    const type = mediaTypeOf(name);
    if (!type.startsWith('image/') && !type.startsWith('audio/')) {
      return {
        status: 400,
        body: { error: 'invalid', message: `${name} is not a picture or a sound` },
        text: '',
      };
    }
    const file = await openAsBlob(path, { type });
    const target = `/assets?session=${encodeURIComponent(session)}&name=${encodeURIComponent(name)}`;
    return answerOf(
      this.authorized('POST', target, undefined, undefined, {
        body: file,
        mediaType: type,
        size: file.size,
      }),
    );
  }

  /** The bytes of an asset as the daemon sent them, read on the window's
   *  attachment for the `hs-asset://` scheme a renderer draws pictures
   *  from. */
  async assetResponse(id: string, range: string | null): Promise<Response> {
    const attachment = this.window?.attachment;
    if (this.state.kind !== 'running' || !attachment) {
      return new Response(null, { status: 503 });
    }
    return platformFetch(`${this.state.url}/assets/${encodeURIComponent(id)}`, {
      headers: { authorization: `Bearer ${attachment.token}`, ...(range && { range }) },
    });
  }

  /** One request of the dashboard of a Server on another computer, sent on
   *  the window's attachment to the platform's route of that Server's
   *  management plane, its body and its answer streamed. */
  async serverResponse(server: string, path: string, request: Request): Promise<Response> {
    const attachment = this.window?.attachment;
    if (this.state.kind !== 'running' || !attachment) {
      return new Response(null, { status: 503 });
    }
    const type = request.headers.get('content-type');
    return platformFetch(
      `${this.state.url}/models/servers/${encodeURIComponent(server)}/manage${path}`,
      {
        method: request.method,
        headers: {
          authorization: `Bearer ${attachment.token}`,
          ...(type && { 'content-type': type }),
        },
        ...(request.body && { body: request.body, duplex: 'half' }),
      } as RequestInit,
    );
  }

  /** Opens one streamed answer for a window and relays its bytes as IPC
   *  frames under the id the window gave, until it ends, fails or the
   *  window aborts it. The window registers the id before it asks, so the
   *  first frame cannot overtake the answer. A refusal is answered, never
   *  thrown: a thrown IPC answer is logged as an error by Electron, and a
   *  stopped daemon is refused on every reconnect. */
  private async openStream(
    sender: WebContents,
    id: string,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<StreamOpened> {
    const controller = new AbortController();
    this.streams.set(id, controller);
    let res: Response;
    try {
      res = await this.authorized(method, path, body, controller.signal);
    } catch (e) {
      this.streams.delete(id);
      if (e instanceof ClientError)
        return { refused: { code: e.code, message: e.message, status: e.status } };
      throw e;
    }
    if (!res.ok) {
      this.streams.delete(id);
      const text = await res.text().catch(() => '');
      const parsed = (jsonOf(text) ?? {}) as { error?: string; message?: string };
      return {
        refused: {
          code: parsed.error ?? 'refused',
          message: parsed.message ?? `${path} answered HTTP ${res.status}`,
          status: res.status,
        },
      };
    }
    const send = (frame: unknown) => {
      if (!sender.isDestroyed()) sender.send('hs:platform:stream', id, frame);
    };
    const mediaType = res.headers.get('content-type')?.split(';')[0]?.trim();
    const answer = res.body;
    void (async () => {
      try {
        if (!answer) {
          send({ end: true });
          return;
        }
        const reader = answer.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          send({ chunk: value });
        }
        send({ end: true });
      } catch (e) {
        send({ error: e instanceof Error ? e.message : String(e) });
      } finally {
        this.streams.delete(id);
      }
    })();
    return { ...(mediaType && { mediaType }) };
  }

  /** One call of this process's own on the window's attachment, bounded;
   *  null when the window holds none or no answer came in time. */
  private async call(method: string, path: string): Promise<Response | null> {
    if (!this.window?.attachment) return null;
    return this.authorized(method, path, undefined, AbortSignal.timeout(CALL_MS)).catch(() => null);
  }

  /** `GET /hello` on a window's attachment: the attached answer, or the
   *  anonymous one once the daemon has ended the attachment; null with no
   *  answer. */
  private async attachedHello(): Promise<AttachedHello | Hello | null> {
    const answer = await this.call('GET', '/hello');
    if (!answer?.ok) return null;
    return (await answer.json().catch(() => null)) as AttachedHello | Hello | null;
  }

  /** The turns running now, or null when no attachment answers. */
  async running(): Promise<number | null> {
    const answer = await this.attachedHello();
    return answer && 'running' in answer ? answer.running.length : null;
  }

  /**
   * The quit. A daemon this process started drains and stops, whoever else
   * holds it: `POST /shutdown`, then the count of turns still running,
   * read every half second and handed to `onDraining`, until its process
   * exits. When the daemon does not take the request, or `SHUTDOWN_MS`
   * passes first, its process tree is killed. Once it has ended, its
   * discovery file is gone either way. A daemon another process
   * started keeps serving, and the window's attachment detaches from it,
   * one still being registered included.
   */
  async stop(onDraining: (running: number) => void): Promise<void> {
    this.quitting = true;
    for (const controller of this.streams.values()) controller.abort();
    const child = this.child;
    if (child) {
      const exited = new Promise<boolean>((resolve) => {
        const deadline = setTimeout(() => resolve(false), SHUTDOWN_MS);
        child.once('exit', () => {
          clearTimeout(deadline);
          resolve(true);
        });
      });
      const asked = this.state.kind === 'running' && (await this.call('POST', '/shutdown'))?.ok;
      if (!asked) {
        console.log('the platform did not take the shutdown; killing it');
        await platform.killTree(child);
        await forgetDiscovery(platformDataRoot(), child);
        return;
      }
      let ended = false;
      void (async () => {
        while (!ended) {
          const answer = await this.attachedHello();
          if (ended) return;
          // The anonymous answer comes once the daemon has ended the
          // attachment, which it does once the drain is over.
          if (answer) onDraining('running' in answer ? answer.running.length : 0);
          await sleep(DRAIN_POLL_MS);
        }
      })();
      const clean = await exited;
      ended = true;
      if (!clean) {
        console.log(`the platform did not stop within ${SHUTDOWN_MS / 1000} s; killing it`);
        await platform.killTree(child);
      }
      await forgetDiscovery(platformDataRoot(), child);
      return;
    }
    this.detaching = true;
    // A registration under way still gives the window an attachment, so
    // the detach waits for it, within the bound of one call.
    const registering = this.window?.registering;
    if (registering) {
      const lapse = sleep(CALL_MS, false, { ref: false });
      const answered = await Promise.race([registering.catch(() => null).then(() => true), lapse]);
      if (!answered) {
        console.log(
          `a window's registration did not answer within ${CALL_MS / 1000} s; an attachment it makes ends with the daemon's grace`,
        );
      }
    }
    const attachment = this.window?.attachment;
    if (attachment) await this.detach(attachment);
  }

  /** Ends one attachment on its daemon. A detach that fails is logged: the
   *  attachment then ends only with the daemon's grace for it. */
  private async detach({ url, surfaceId, token }: WindowAttachment): Promise<void> {
    const failure = await platformFetch(`${url}/surfaces/${surfaceId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(CALL_MS),
    }).then(
      (res) => (res.ok ? null : `HTTP ${res.status}`),
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    );
    if (failure) console.log(`detaching the attachment ${surfaceId} failed: ${failure}`);
  }
}
