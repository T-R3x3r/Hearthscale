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
import { basename, extname, join } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import { ipcMain, type WebContents } from 'electron';
import { PLATFORM_API, type DiscoveryFile } from '@hearthscale/contract';
import { ClientError, connect, hello, register, type Client } from '@hearthscale/client';
import { platformDataRoot } from './data-root.ts';

/** How long a started child has to write its discovery file. */
const START_MS = 30_000;

export type DaemonState =
  | { kind: 'starting' }
  | { kind: 'running'; url: string; instanceId: string; owned: boolean }
  | { kind: 'stopped'; reason: string };

/** What opening a stream answers: the stream's id with the answer's
 *  media type, or the refusal. */
export type StreamOpened =
  | { id: string; mediaType?: string }
  | { refused: { code: string; message: string; status: number } };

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

/** The media type of a picked file, by its extension. */
function mediaTypeOf(name: string): string {
  switch (extname(name).toLowerCase()) {
    case '.pdf':
      return 'application/pdf';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.gif':
      return 'image/gif';
    case '.webp':
      return 'image/webp';
    case '.svg':
      return 'image/svg+xml';
    case '.md':
    case '.markdown':
      return 'text/markdown';
    case '.txt':
    case '.log':
      return 'text/plain';
    case '.csv':
      return 'text/csv';
    case '.json':
      return 'application/json';
    case '.html':
    case '.htm':
      return 'text/html';
    default:
      return 'application/octet-stream';
  }
}

export class Daemon {
  private state: DaemonState = { kind: 'starting' };
  private child: ChildProcess | null = null;
  private quitting = false;
  private readonly windows = new Map<number, HeldWindow>();
  private readonly guests = new Map<number, HeldGuest>();
  private readonly streams = new Map<string, AbortController>();
  private streamSeq = 0;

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
      (event, method: string, path: string, body?: unknown) =>
        this.openStream(event.sender, method, path, body),
    );
    ipcMain.on('hs:platform:stream-abort', (_event, id: string) => this.streams.get(id)?.abort());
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
        const answer = await hello(url);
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
    child.on('exit', (code) => {
      if (this.child !== child) return;
      this.child = null;
      if (this.quitting) return;
      const reason = `The platform stopped with exit code ${code}${lastError ? `: ${lastError}` : '.'}`;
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
          const answer = await hello(url);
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
      await new Promise((resolve) => setTimeout(resolve, 200));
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

  private readonly stateListeners = new Set<(state: DaemonState) => void>();

  /** Hears every state change in this process. */
  onStateChanged(fn: (state: DaemonState) => void): void {
    this.stateListeners.add(fn);
  }

  private setState(state: DaemonState): void {
    this.state = state;
    for (const held of this.windows.values()) {
      if (!held.contents.isDestroyed()) held.contents.send('hs:daemon:changed', state);
    }
    for (const fn of this.stateListeners) fn(state);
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
   *  restart, for as long as it lives. */
  async addWindow(contents: WebContents): Promise<void> {
    const held: HeldWindow = { contents, attachment: null, registering: null };
    this.windows.set(contents.id, held);
    if (this.state.kind === 'running') {
      held.attachment = await this.registerWindow(this.state.url).catch(() => null);
    }
    contents.once('destroyed', () => {
      this.windows.delete(contents.id);
      if (held.attachment && this.state.kind === 'running') {
        void connect({ url: this.state.url, token: held.attachment.token })
          .detach(held.attachment.surfaceId)
          .catch(() => {});
      }
    });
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

  /** A client on any window's attachment, for what this process does on
   *  its own: the updater's drain count and the quit. */
  anyClient(): Client | null {
    if (this.state.kind !== 'running') return null;
    for (const held of this.windows.values()) {
      if (held.attachment) return connect({ url: this.state.url, token: held.attachment.token });
    }
    return null;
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

  /** A file the person picked, read here and uploaded into a session on
   *  the window's attachment, so its bytes never pass through a renderer. */
  private async uploadFile(sender: WebContents, path: string, session: string) {
    const bytes = new Uint8Array(await readFile(path));
    const name = basename(path);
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
   *  frames until it ends, fails or the window aborts it. A refusal is
   *  answered, never thrown: a thrown IPC answer is logged as an error by
   *  Electron, and a stopped daemon is refused on every reconnect. */
  private async openStream(
    sender: WebContents,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<StreamOpened> {
    const id = `s${++this.streamSeq}`;
    const controller = new AbortController();
    this.streams.set(id, controller);
    let res: Response;
    try {
      res = await this.authorized(sender, method, path, body, controller.signal);
    } catch (e) {
      this.streams.delete(id);
      if (e instanceof ClientError)
        return { refused: { code: e.code, message: e.message, status: e.status } };
      throw e;
    }
    if (!res.ok || !res.body) {
      this.streams.delete(id);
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
    void (async () => {
      const reader = res.body!.getReader();
      try {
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
    return { id, ...(mediaType && { mediaType }) };
  }

  /** Whether another surface holds an attachment, read from the daemon. */
  private async othersAttached(): Promise<boolean> {
    const client = this.anyClient();
    if (!client) return false;
    const ours = new Set(
      [...this.windows.values()].flatMap((h) => (h.attachment ? [h.attachment.surfaceId] : [])),
    );
    const answer = await client.hello().catch(() => null);
    return answer ? answer.attachments.some((a) => !ours.has(a.id)) : false;
  }

  /** The quit: a daemon this process started and nobody else holds is
   *  asked to drain and stop; every other daemon keeps serving. */
  async stop(): Promise<void> {
    this.quitting = true;
    for (const id of [...this.streams.keys()]) this.streams.get(id)?.abort();
    const child = this.child;
    if (
      this.state.kind === 'running' &&
      this.state.owned &&
      child &&
      !(await this.othersAttached())
    ) {
      const client = this.anyClient();
      const exited = new Promise<void>((resolve) => {
        const deadline = setTimeout(resolve, 40_000);
        child.once('exit', () => {
          clearTimeout(deadline);
          resolve();
        });
      });
      await client?.shutdown().catch(() => {});
      await exited;
      if (child.exitCode === null) child.kill();
      return;
    }
    if (this.state.kind !== 'running') return;
    for (const held of this.windows.values()) {
      if (!held.attachment) continue;
      await connect({ url: this.state.url, token: held.attachment.token })
        .detach(held.attachment.surfaceId)
        .catch(() => {});
    }
  }
}
