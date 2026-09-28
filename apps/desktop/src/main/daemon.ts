/**
 * The platform daemon as the client sees it: attached through the
 * discovery file when one answers, otherwise started as a child of this
 * process from the resources tree, on the Electron binary as Node, and
 * supervised. A crash is reported to every window as a state, and only a
 * person's Restart starts the child again. Each window holds one
 * attachment, registered here with the bootstrap token from the keychain;
 * after a restart a window's calls carry its old token first and register
 * again on `unauthorized`. The window's requests and its one event stream
 * go through this process, so the token never reaches a renderer.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Entry } from '@napi-rs/keyring';
import { ipcMain, type WebContents } from 'electron';
import {
  PLATFORM_API,
  SHUTDOWN_MS,
  type AttachedHello,
  type DiscoveryFile,
} from '@hearthscale/contract';
import { ClientError, connect, hello, register, type Client } from '@hearthscale/client';
import { mediaTypeOf } from '../shared/file-types.ts';
import { platformDataRoot } from './data-root.ts';
import { LEADS_GROUP, killTree } from './kill-tree.ts';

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

/** One window's attachment. */
interface WindowAttachment {
  surfaceId: string;
  token: string;
}

/** A window this process serves: its attachment, and the registration in
 *  flight when its calls are being moved to a new one. */
interface HeldWindow {
  contents: WebContents;
  attachment: WindowAttachment | null;
  registering: Promise<WindowAttachment> | null;
}

/** A realm guest inside a window: its app and the realm token minted on
 *  the window's attachment, held here and never in the guest. */
interface HeldGuest {
  contents: WebContents;
  app: string;
  owner: number;
  token: string | null;
  minting: Promise<string> | null;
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

export class Daemon {
  private state: DaemonState = { kind: 'starting' };
  private child: ChildProcess | null = null;
  private quitting = false;
  private readonly windows = new Map<number, HeldWindow>();
  private readonly guests = new Map<number, HeldGuest>();
  /** The open streams by the sending page and the id it gave. */
  private readonly streams = new Map<string, AbortController>();

  constructor(
    private readonly options: {
      /** The daemon's bundle in the resources tree. */
      entry: string;
      /** Whether a started child admits dev-links. */
      dev: boolean;
      log(line: string): void;
    },
  ) {
    ipcMain.handle('hs:daemon:state', () => this.state);
    ipcMain.handle('hs:daemon:restart', () => this.restart());
    ipcMain.handle('hs:platform:request', (event, method: string, path: string, body?: unknown) =>
      this.request(event.sender, method, path, body),
    );
    ipcMain.handle(
      'hs:platform:stream-open',
      (event, id: string, method: string, path: string, body?: unknown) =>
        this.openStream(event.sender, id, method, path, body),
    );
    ipcMain.on('hs:platform:stream-abort', (event, id: string) =>
      this.streams.get(`${event.sender.id}:${id}`)?.abort(),
    );
    ipcMain.handle(
      'hs:platform:upload',
      (event, path: string, bytes: Uint8Array, mediaType: string) =>
        this.upload(event.sender, path, bytes, mediaType),
    );
    ipcMain.handle('hs:platform:upload-file', (event, path: string, session: string) =>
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
      try {
        const answer = await hello(url, AbortSignal.timeout(CALL_MS));
        if (answer.instanceId === discovery.instanceId && answer.api === PLATFORM_API) {
          this.options.log(`attached to the daemon on ${url}`);
          await this.becomeRunning(url, answer.instanceId, false);
          return;
        }
      } catch {
        // The port answered nothing; the file is stale and a start decides.
      }
    }
    await this.spawnChild(dataRoot);
  }

  private async spawnChild(dataRoot: string): Promise<void> {
    const child = spawn(
      process.execPath,
      [this.options.entry, 'serve', ...(this.options.dev ? ['--dev'] : [])],
      {
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: '1',
          NODE_OPTIONS: '--disable-warning=ExperimentalWarning',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: LEADS_GROUP,
      },
    );
    this.child = child;
    const startedAt = Date.now();
    let lastError = '';
    const relay = (stream: 'stdout' | 'stderr') => (chunk: Buffer) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        if (!line) continue;
        if (stream === 'stderr') lastError = line;
        this.options.log(`hearthp: ${line}`);
      }
    };
    child.stdout?.on('data', relay('stdout'));
    child.stderr?.on('data', relay('stderr'));
    child.on('exit', (code, signal) => {
      if (this.child !== child) return;
      this.child = null;
      if (this.quitting) return;
      // Windows reports the exit status as an unsigned 32-bit value.
      const how = code === null ? `on signal ${signal}` : `with exit code ${code | 0}`;
      const reason = `The platform stopped ${how}${lastError ? `: ${lastError}` : '.'}`;
      this.options.log(reason);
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
            this.options.log(`started the daemon on ${url}`);
            await this.becomeRunning(url, answer.instanceId, true);
            return;
          }
        } catch {
          // Not listening yet.
        }
      }
      if (Date.now() - startedAt > START_MS) {
        child.kill();
        throw new Error('The platform did not start within 30 seconds.');
      }
      await sleep(200);
    }
  }

  /** A window that already holds an attachment keeps it: its next call
   *  tries the old token and registers again on `unauthorized`. */
  private async becomeRunning(url: string, instanceId: string, owned: boolean): Promise<void> {
    this.setState({ kind: 'running', url, instanceId, owned });
    for (const held of this.windows.values()) {
      if (held.attachment) continue;
      held.attachment = await this.registerWindow(url).catch((e: unknown) => {
        this.options.log(
          `registering a window failed: ${e instanceof Error ? e.message : String(e)}`,
        );
        return null;
      });
    }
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
    return { surfaceId: registered.surface.id, token: registered.token };
  }

  /** Adds a window: it gets an attachment now, and again after every
   *  restart, for as long as it lives. The quit detaches it. */
  async addWindow(contents: WebContents): Promise<void> {
    const held: HeldWindow = { contents, attachment: null, registering: null };
    this.windows.set(contents.id, held);
    if (this.state.kind === 'running') {
      held.attachment = await this.registerWindow(this.state.url).catch(() => null);
    }
    contents.once('destroyed', () => this.windows.delete(contents.id));
  }

  /** A client on one window's attachment, for an act the window's person
   *  makes outside its renderer: the picker a realm asked for. */
  windowClient(contents: WebContents): Client | null {
    const held = this.windows.get(contents.id);
    if (this.state.kind !== 'running' || !held?.attachment) return null;
    return connect({ url: this.state.url, token: held.attachment.token });
  }

  /** Adds a realm guest: a token for its app is minted on the owning
   *  window's attachment and bound to the guest's instance. */
  async addGuest(contents: WebContents, app: string, owner: WebContents): Promise<void> {
    const guest: HeldGuest = { contents, app, owner: owner.id, token: null, minting: null };
    this.guests.set(contents.id, guest);
    contents.once('destroyed', () => this.guests.delete(contents.id));
    guest.token = await this.mintRealm(guest);
  }

  /** Mints a guest's token once, however many of its calls wait for it.
   *  A window whose attachment the daemon no longer holds registers again
   *  first. */
  private mintRealm(guest: HeldGuest): Promise<string> {
    if (!guest.minting) {
      guest.minting = (async () => {
        const owner = this.windows.get(guest.owner);
        if (this.state.kind !== 'running' || !owner?.attachment) {
          throw new Error('the window holds no attachment to mint a realm token on');
        }
        const url = this.state.url;
        const mint = (attachment: string) =>
          connect({ url, token: attachment }).tokens.realm(guest.app, String(guest.contents.id));
        const token = await mint(owner.attachment.token).catch(async (e: unknown) => {
          if (!(e instanceof ClientError) || e.status !== 401) throw e;
          return mint((await this.reregister(owner, url)).token);
        });
        guest.token = token;
        return token;
      })().finally(() => {
        guest.minting = null;
      });
    }
    return guest.minting;
  }

  /** One call on a window's attachment. An `unauthorized` answer means the
   *  daemon restarted behind this process or the attachment's grace ran
   *  out: the window registers again and the call is made once more. */
  private async authorized(
    sender: WebContents,
    method: string,
    path: string,
    body: unknown,
    signal?: AbortSignal,
    raw?: { bytes: Uint8Array; mediaType: string },
  ): Promise<Response> {
    const held = this.windows.get(sender.id);
    const guest = this.guests.get(sender.id);
    // A guest with no token yet has one minted, or waits for the minting
    // already under way.
    const token = held
      ? (held.attachment?.token ?? null)
      : guest
        ? (guest.token ?? (await this.mintRealm(guest).catch(() => null)))
        : null;
    if (this.state.kind !== 'running' || token === null) {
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
    // A guest's token ends with its window's attachment: the window
    // registers again first, then the guest is minted a new one.
    if (held) return call((await this.reregister(held, url)).token);
    const owner = this.windows.get(guest!.owner);
    if (owner && this.state.kind === 'running') await this.reregister(owner, url);
    return call(await this.mintRealm(guest!));
  }

  /** Moves a window to a new attachment once, however many of its calls
   *  were refused at the same moment. */
  private reregister(held: HeldWindow, url: string): Promise<WindowAttachment> {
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

  /** One upload on a window's attachment: the bytes are the body. */
  private async upload(sender: WebContents, path: string, bytes: Uint8Array, mediaType: string) {
    let res: Response;
    try {
      res = await this.authorized(sender, 'POST', path, undefined, undefined, { bytes, mediaType });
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
    return this.upload(sender, target, bytes, mediaTypeOf(name));
  }

  /** The bytes of an asset, fetched on any window's attachment for the
   *  `hs-asset://` scheme a renderer draws pictures from. */
  async assetResponse(id: string, range: string | null): Promise<Response> {
    const held = [...this.windows.values()].find((h) => h.attachment);
    if (this.state.kind !== 'running' || !held?.attachment) {
      return new Response(null, { status: 503 });
    }
    return fetch(`${this.state.url}/assets/${encodeURIComponent(id)}`, {
      headers: { authorization: `Bearer ${held.attachment.token}`, ...(range && { range }) },
    });
  }

  /** One file's bytes for the panel's preview, read with the window's
   *  attachment for the window's app. */
  async fileResponse(path: string, app: string, range: string | null): Promise<Response> {
    const held = [...this.windows.values()].find((h) => h.attachment);
    if (this.state.kind !== 'running' || !held?.attachment) {
      return new Response(null, { status: 503 });
    }
    const query = new URLSearchParams({ path, app });
    return fetch(`${this.state.url}/fs/raw?${query}`, {
      headers: { authorization: `Bearer ${held.attachment.token}`, ...(range && { range }) },
    });
  }

  private async request(sender: WebContents, method: string, path: string, body?: unknown) {
    let res: Response;
    try {
      res = await this.authorized(sender, method, path, body);
    } catch (e) {
      if (e instanceof ClientError)
        return { status: e.status, body: { error: e.code, message: e.message }, text: '' };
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

  /** `GET /hello` on a window's attachment, or null with no answer. */
  private async attachedHello(): Promise<Partial<AttachedHello> | null> {
    const answer = await this.call('GET', '/hello');
    if (!answer?.ok) return null;
    return (await answer.json().catch(() => null)) as Partial<AttachedHello> | null;
  }

  /** The turns running now, or null when the daemon does not say. */
  async running(): Promise<number | null> {
    const answer = await this.attachedHello();
    return Array.isArray(answer?.running) ? answer.running.length : null;
  }

  /**
   * The quit. A daemon this process started drains and stops, whoever else
   * holds it: `POST /shutdown`, then the count of turns still running,
   * read every half second and handed to `onDraining`, until its process
   * exits. When the daemon does not take the request, or `SHUTDOWN_MS`
   * passes first, its process tree is killed. A daemon another process
   * started keeps serving, and this process's attachments detach from it.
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
        this.options.log('the platform did not take the shutdown; killing it');
        await killTree(child);
        return;
      }
      let ended = false;
      void (async () => {
        while (!ended) {
          const answer = await this.attachedHello();
          if (ended) return;
          // A `/hello` without `running` answers an attachment the daemon
          // has ended, which it does once the drain is over.
          if (answer) onDraining(answer.running?.length ?? 0);
          await sleep(DRAIN_POLL_MS);
        }
      })();
      const clean = await exited;
      ended = true;
      if (!clean) {
        this.options.log(`the platform did not stop within ${SHUTDOWN_MS / 1000} s; killing it`);
        await killTree(child);
      }
      return;
    }
    const state = this.state;
    if (state.kind !== 'running') return;
    await Promise.all(
      [...this.windows.values()].flatMap(({ attachment }) =>
        attachment
          ? [
              fetch(`${state.url}/surfaces/${attachment.surfaceId}`, {
                method: 'DELETE',
                headers: { authorization: `Bearer ${attachment.token}` },
                signal: AbortSignal.timeout(CALL_MS),
              }).catch(() => null),
            ]
          : [],
      ),
    );
  }
}
