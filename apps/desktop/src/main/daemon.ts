/**
 * The platform daemon as the client sees it: attached through the
 * discovery file when one answers, otherwise started as a child of this
 * process from the platform's program, and supervised. A crash is reported to every window as a state, and only a
 * person's Restart starts the child again. Each window holds one
 * attachment, registered here with the bootstrap token from the keychain
 * at every start and again when a call is answered `unauthorized`. The
 * window's requests and its one event stream go through this process, so
 * the token never reaches a renderer.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Entry } from '@napi-rs/keyring';
import type { WebContents } from 'electron';
import {
  PLATFORM_API,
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
import { LEADS_GROUP, killTree } from './kill-tree.ts';
import { answer, hear } from './window-channels.ts';

/** How long a started child has to write its discovery file. */
const START_MS = 30_000;

/** How long one call of this process's own may wait for an answer. */
const CALL_MS = 2000;

/** How often the quit reads the count of turns still draining. */
const DRAIN_POLL_MS = 500;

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

/** One window's attachment, on the daemon at `url`. */
interface WindowAttachment {
  url: string;
  surfaceId: string;
  token: string;
}

/** A window this process serves: its attachment, and the registration in
 *  flight that gives it its next one. */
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
      await readFile(join(dataRoot, 'hearthp.json'), 'utf8'),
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
  const path = join(dataRoot, 'hearthp.json');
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
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  return { status: res.status, body: parsed, text };
}

export class Daemon {
  private state: DaemonState = { kind: 'starting' };
  private child: ChildProcess | null = null;
  private quitting = false;
  /** Set once the quit detaches the windows from a daemon another process
   *  started; no window registers after it, since an attachment made then
   *  would outlive this process. */
  private detaching = false;
  private readonly windows = new Map<number, HeldWindow>();
  /** The open streams by the sending page and the id it gave. */
  private readonly streams = new Map<string, AbortController>();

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
    answer('hs:platform:request', (event, method: string, path: string, body?: unknown) =>
      this.request(event.sender, method, path, body),
    );
    answer(
      'hs:platform:stream-open',
      (event, id: string, method: string, path: string, body?: unknown) =>
        this.openStream(event.sender, id, method, path, body),
    );
    hear('hs:platform:stream-abort', (event, id: string) =>
      this.streams.get(`${event.sender.id}:${id}`)?.abort(),
    );
    answer('hs:platform:upload', (event, path: string, bytes: Uint8Array, mediaType: string) =>
      this.upload(event.sender, path, bytes, mediaType),
    );
    answer('hs:platform:upload-file', (event, path: string, session: string) =>
      this.uploadFile(event.sender, path, session),
    );
  }

  current(): DaemonState {
    return this.state;
  }

  /** The bootstrap token, which the daemon mints at its first start. */
  private bootstrapToken(): string | null {
    return new Entry(`hearthscale-platform (${platformDataRoot()})`, 'bootstrap').getPassword();
  }

  /** Attaches to a live daemon or starts one, then registers every window. */
  async start(): Promise<void> {
    this.setState({ kind: 'starting' });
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
      detached: LEADS_GROUP,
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
      for (const held of this.windows.values()) held.attachment = null;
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
        await killTree(child);
        throw new Error('The platform did not start within 30 seconds.');
      }
      await sleep(200);
    }
  }

  /** Registers every window, then announces the daemon running: an
   *  attachment lives for one boot of the daemon, so one held from before
   *  a restart is gone, and no call goes out on it meanwhile. */
  private async becomeRunning(url: string, instanceId: string, owned: boolean): Promise<void> {
    for (const held of this.windows.values()) {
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
    try {
      await this.start();
    } catch (e) {
      this.setState({ kind: 'stopped', reason: e instanceof Error ? e.message : String(e) });
    }
    return this.state;
  }

  /** Records a state and tells every window, except during the quit, when
   *  a window shows the quit and nothing else. */
  private setState(state: DaemonState): void {
    this.state = state;
    if (this.quitting) return;
    for (const held of this.windows.values()) {
      if (!held.contents.isDestroyed()) held.contents.send('hs:daemon:changed', state);
    }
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
          return attachment;
        })
        .finally(() => {
          held.registering = null;
        });
    }
    return held.registering;
  }

  /** Adds a window: it gets an attachment now, and again after every
   *  restart, for as long as it lives. The quit detaches it. The streams
   *  a page of the window opened end with that page: when its renderer is
   *  gone, and when the window loads a new document. */
  async addWindow(contents: WebContents): Promise<void> {
    const held: HeldWindow = { contents, attachment: null, registering: null };
    this.windows.set(contents.id, held);
    if (this.state.kind === 'running') {
      await this.attach(held, this.state.url).catch(() => null);
    }
    const endStreams = () => {
      for (const [key, controller] of this.streams) {
        if (key.startsWith(`${contents.id}:`)) controller.abort();
      }
    };
    contents.on('render-process-gone', endStreams);
    contents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) endStreams();
    });
    contents.once('destroyed', () => this.windows.delete(contents.id));
  }

  /** A client on one window's attachment, for the calls made outside its
   *  renderer: the folder picker a view asked for, the web surfaces, the
   *  views' network and the storage of the apps' views. */
  windowClient(contents: WebContents): Client | null {
    const held = this.windows.get(contents.id);
    if (this.state.kind !== 'running' || !held?.attachment) return null;
    return connect({ url: this.state.url, token: held.attachment.token });
  }

  /** One call on a window's attachment. An `unauthorized` answer means the
   *  daemon restarted behind this process, the attachment's grace ran out
   *  or the quit detached it: the window registers again and the call is
   *  made once more, unless the quit is detaching the windows. */
  private async authorized(
    sender: WebContents,
    method: string,
    path: string,
    body: unknown,
    signal?: AbortSignal,
    raw?: { bytes: Uint8Array; mediaType: string },
  ): Promise<Response> {
    const held = this.windows.get(sender.id);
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
      fetch(`${url}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(raw
            ? { 'content-type': raw.mediaType }
            : body !== undefined && { 'content-type': 'application/json' }),
        },
        ...(raw
          ? {
              body: raw.bytes.buffer.slice(
                raw.bytes.byteOffset,
                raw.bytes.byteOffset + raw.bytes.byteLength,
              ) as ArrayBuffer,
            }
          : body !== undefined && { body: JSON.stringify(body) }),
        ...(signal && { signal }),
      }).catch((e: unknown) => {
        if (signal?.aborted)
          throw new ClientError('unavailable', 'the stream was cancelled', 503, {});
        // A loopback port that answers nothing is a daemon that stopped. A
        // child of this process reports its exit on its own; a daemon
        // another process started is reported here.
        if (this.state.kind === 'running' && !this.state.owned) {
          this.setState({ kind: 'stopped', reason: `The platform on ${url} stopped answering.` });
        }
        throw new ClientError('unavailable', e instanceof Error ? e.message : String(e), 503, {});
      });
    const first = await call(token);
    if (first.status !== 401) return first;
    await first.body?.cancel();
    return call((await this.attach(held, url)).token);
  }

  /** One upload on a window's attachment: the bytes are the body. */
  private upload(
    sender: WebContents,
    path: string,
    bytes: Uint8Array,
    mediaType: string,
  ): Promise<Answer> {
    return answerOf(
      this.authorized(sender, 'POST', path, undefined, undefined, { bytes, mediaType }),
    );
  }

  /** A picture or a sound the person picked, read here and uploaded into
   *  a session on the window's attachment, so its bytes never pass through
   *  a renderer. Any other file goes to a session as a path. */
  private async uploadFile(sender: WebContents, path: string, session: string) {
    const name = basename(path);
    const type = mediaTypeOf(name);
    if (!type.startsWith('image/') && !type.startsWith('audio/')) {
      return {
        status: 400,
        body: { error: 'invalid', message: `${name} is not a picture or a sound` },
        text: '',
      };
    }
    const bytes = new Uint8Array(await readFile(path));
    const target = `/assets?session=${encodeURIComponent(session)}&name=${encodeURIComponent(name)}`;
    return this.upload(sender, target, bytes, type);
  }

  /** The bytes of an asset, fetched on any window's attachment for the
   *  `hs-asset://` scheme a renderer draws pictures from. */
  assetResponse(id: string, range: string | null): Promise<Response> {
    return this.rawOnWindow(`/assets/${encodeURIComponent(id)}`, range);
  }

  /** One read answered as the daemon sent it, on the first window that
   *  holds an attachment, for a scheme this process serves. */
  private async rawOnWindow(path: string, range: string | null): Promise<Response> {
    const held = [...this.windows.values()].find((h) => h.attachment);
    if (this.state.kind !== 'running' || !held?.attachment) {
      return new Response(null, { status: 503 });
    }
    return fetch(`${this.state.url}${path}`, {
      headers: { authorization: `Bearer ${held.attachment.token}`, ...(range && { range }) },
    });
  }

  private request(
    sender: WebContents,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Answer> {
    return answerOf(this.authorized(sender, method, path, body));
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
    const key = `${sender.id}:${id}`;
    const controller = new AbortController();
    this.streams.set(key, controller);
    let res: Response;
    try {
      res = await this.authorized(sender, method, path, body, controller.signal);
    } catch (e) {
      this.streams.delete(key);
      if (e instanceof ClientError)
        return { refused: { code: e.code, message: e.message, status: e.status } };
      throw e;
    }
    if (!res.ok) {
      this.streams.delete(key);
      const text = await res.text().catch(() => '');
      let parsed: { error?: string; message?: string } = {};
      try {
        parsed = text ? (JSON.parse(text) as typeof parsed) : {};
      } catch {
        parsed = {};
      }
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
        this.streams.delete(key);
      }
    })();
    return { ...(mediaType && { mediaType }) };
  }

  /** One call of this process's own on the first window's attachment,
   *  bounded; null when no window holds one or no answer came in time. */
  private async call(method: string, path: string): Promise<Response | null> {
    const held = [...this.windows.values()].find((h) => h.attachment);
    if (!held) return null;
    return this.authorized(
      held.contents,
      method,
      path,
      undefined,
      AbortSignal.timeout(CALL_MS),
    ).catch(() => null);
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
   * started keeps serving, and this process's attachments detach from it,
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
        await killTree(child);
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
        await killTree(child);
      }
      await forgetDiscovery(platformDataRoot(), child);
      return;
    }
    this.detaching = true;
    // A registration under way still gives its window an attachment, so
    // the detach waits for it, within the bound of one call.
    const lapse = sleep(CALL_MS, false, { ref: false });
    const answered = await Promise.all(
      [...this.windows.values()].map(({ registering }) =>
        registering ? Promise.race([registering.catch(() => null).then(() => true), lapse]) : true,
      ),
    );
    if (answered.includes(false)) {
      console.log(
        `a window's registration did not answer within ${CALL_MS / 1000} s; an attachment it makes ends with the daemon's grace`,
      );
    }
    await Promise.all(
      [...this.windows.values()].flatMap(({ attachment }) =>
        attachment ? [this.detach(attachment)] : [],
      ),
    );
  }

  /** Ends one attachment on its daemon. A detach that fails is logged: the
   *  attachment then ends only with the daemon's grace for it. */
  private async detach({ url, surfaceId, token }: WindowAttachment): Promise<void> {
    const failure = await fetch(`${url}/surfaces/${surfaceId}`, {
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
