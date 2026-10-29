/**
 * A real platform daemon for one test file: the platform's build serving a
 * fresh data root in the system's temporary folder, reached the way the
 * desktop client and the CLI reach it (the bootstrap token from the OS
 * keychain, a registered surface attachment, the typed client). Stopping
 * it shuts the daemon down, removes its keychain entries and deletes the
 * data root, so no test leaves anything behind.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import {
  createServer as createHttpServer,
  Server as HttpServer,
  type RequestListener,
} from 'node:http';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { endTree, platformProgram, removeTree, repo, requireFrom } from './repo.ts';
import { ScriptedModel } from './model.ts';
import { connect, register, type Client } from '../../packages/client/src/index.ts';
import type { Entry, PlatformEvent } from '../../packages/contract/src/index.ts';

/** The OS keychain, through the binding the desktop client uses. */
export const keyring = requireFrom('apps/desktop')('@napi-rs/keyring') as {
  Entry: new (
    service: string,
    account: string,
  ) => { getPassword(): string | null; deletePassword(): boolean };
  findCredentials(service: string): { account: string; password: string }[];
};

export interface StartOptions {
  /** Extra environment for the daemon, such as a HEARTHSCALE_MARKET_URL
   *  that names a test's own catalogue. */
  env?: Record<string, string>;
  /** Serve with `--dev` (the default), which folder links need. */
  dev?: boolean;
  /** Reuse a data root instead of a fresh one (for restart tests). */
  dataRoot?: string;
  /** A Server of the Server suite holds the engine's port, and the daemon
   *  reaches it there as this computer's Server. */
  server?: boolean;
}

export interface RawAnswer {
  status: number;
  body: unknown;
  text: string;
}

export interface Daemon {
  url: string;
  port: number;
  dataRoot: string;
  /** A folder beside the data root for a test's own files, removed with it. */
  scratch: string;
  /** The attachment token the client runs on. */
  token: string;
  surfaceId: string;
  client: Client;
  /** Everything the daemon printed, for a test that reads its log. */
  output: string[];
  process: ChildProcess;
  /** One request with the attachment token, answered as it came. */
  raw(method: string, path: string, body?: unknown, token?: string): Promise<RawAnswer>;
  /** Polls a session's entries until the predicate holds. */
  waitFor(session: string, until: (entries: Entry[]) => boolean, ms?: number): Promise<Entry[]>;
  /** Collects the platform events that arrive while `during` runs. */
  collectEvents(during: () => Promise<void>, settleMs?: number): Promise<PlatformEvent[]>;
  /** Stops the daemon; with `keep`, the data root and keychain stay for a restart. */
  stop(options?: { keep?: boolean }): Promise<void>;
}

/** A loopback port nothing listens on: the catalogue and the account
 *  service a daemon reaches unless a test serves its own, so no test
 *  reaches the network. */
export const CLOSED_URL = 'http://127.0.0.1:9';

/** The inference engine's loopback port, which the daemon and the client
 *  probe. A test expects nothing there but its own listener. */
export const ENGINE_PORT = 7283;

let enginePortHeld: Server | null = null;

/** Closes a listener, ending the connections a stand-in's keep-alive
 *  holds open. */
const closed = (server: Server) =>
  new Promise<void>((done) => {
    if (server instanceof HttpServer) server.closeAllConnections();
    server.close(() => done());
  });

/** Binds the engine's port: with `answer`, a stand-in of the Server that
 *  answers each request; otherwise a listener that drops every
 *  connection. A port another program holds, such as the person's own
 *  Server, fails in words. */
async function bindEnginePort(answer?: RequestListener): Promise<Server> {
  const server = answer ? createHttpServer(answer) : createServer((socket) => socket.destroy());
  await new Promise<void>((done, fail) => {
    server.once('error', (e: NodeJS.ErrnoException) =>
      fail(
        e.code === 'EADDRINUSE'
          ? new Error(`port ${ENGINE_PORT} is in use: quit the Hearthscale Server before the tests`)
          : e,
      ),
    );
    server.listen(ENGINE_PORT, '127.0.0.1', () => done());
  });
  return server;
}

/** Holds the engine's port while a desktop client runs, so its
 *  supervision never starts a Server: it meets the Server `answer` plays,
 *  or without one another program. */
export async function holdEnginePort(answer?: RequestListener): Promise<void> {
  enginePortHeld = await bindEnginePort(answer);
}

export async function releaseEnginePort(): Promise<void> {
  const server = enginePortHeld;
  enginePortHeld = null;
  if (server) await closed(server);
}

const LISTENING = /hearthp listening on 127\.0\.0\.1:(\d+)/;
const DATA_ROOT = /data root (.+)$/m;

export const platformService = (dataRoot: string) => `hearthscale-platform (${dataRoot})`;
export const appsService = (dataRoot: string) => `hearthscale-apps (${dataRoot})`;

export function forgetSecrets(dataRoot: string): void {
  for (const service of [platformService(dataRoot), appsService(dataRoot)]) {
    for (const { account } of keyring.findCredentials(service)) {
      try {
        new keyring.Entry(service, account).deletePassword();
      } catch {
        // Already gone.
      }
    }
  }
}

export async function startDaemon(options: StartOptions = {}): Promise<Daemon> {
  if (!enginePortHeld && !options.server) await closed(await bindEnginePort());
  const base = options.dataRoot
    ? dirname(options.dataRoot)
    : await mkdtemp(join(tmpdir(), 'hs-it-'));
  const dataRoot = options.dataRoot ?? join(base, 'platform');
  const scratch = join(base, 'scratch');
  await mkdir(scratch, { recursive: true });
  const args = ['serve', '--data-root', dataRoot, '--port', '0'];
  if (options.dev !== false) args.push('--dev');
  const child = spawn(platformProgram(), args, {
    cwd: repo,
    env: {
      ...process.env,
      HEARTHSCALE_MARKET_URL: `${CLOSED_URL}/api/market`,
      HEARTHSCALE_API: CLOSED_URL,
      ...options.env,
      HEARTHSCALE_DATA_ROOT: dataRoot,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const output: string[] = [];
  const started = new Promise<{ port: number; root: string }>((resolve, reject) => {
    let seen = '';
    const deadline = setTimeout(
      () => reject(new Error(`the daemon did not listen in 60 s:\n${output.join('')}`)),
      60_000,
    );
    const onData = (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      output.push(text);
      seen += text;
      const port = LISTENING.exec(seen);
      const root = DATA_ROOT.exec(seen);
      if (port && root) {
        clearTimeout(deadline);
        resolve({ port: Number(port[1]), root: root[1]!.trim() });
      }
    };
    child.stdout!.on('data', onData);
    child.stderr!.on('data', (chunk: Buffer) => output.push(chunk.toString('utf8')));
    child.once('exit', (code) => {
      clearTimeout(deadline);
      reject(new Error(`the daemon exited with ${code} before it listened:\n${output.join('')}`));
    });
  });
  // A start that fails ends the daemon and every process it started before
  // it reports.
  const { port, root, url, registered } = await (async () => {
    const { port, root } = await started;
    const url = `http://127.0.0.1:${port}`;
    const bootstrap = new keyring.Entry(platformService(root), 'bootstrap').getPassword();
    if (!bootstrap) throw new Error(`no bootstrap token for ${root} in the keychain`);
    return { port, root, url, registered: await register(url, bootstrap, { commands: true }) };
  })().catch(async (e: unknown) => {
    await endTree(child);
    throw e;
  });
  const client = connect({ url, token: registered.token });

  // The attachment holds an event stream as a window does: without one the
  // daemon ends it after a short grace, and only an attachment holding one
  // is sent surface commands.
  const held = new AbortController();
  const holding = (async () => {
    try {
      for await (const event of client.events((await client.hello()).seq, held.signal)) {
        void event;
      }
    } catch {
      // Aborted at stop.
    }
  })();

  const raw = async (method: string, path: string, body?: unknown, token = registered.token) => {
    const res = await fetch(`${url}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return { status: res.status, body: parsed, text };
  };

  const waitFor = async (session: string, until: (entries: Entry[]) => boolean, ms = 60_000) => {
    const end = Date.now() + ms;
    let last: Entry[] = [];
    while (Date.now() < end) {
      last = await client.sessions.entries(session);
      if (until(last)) return last;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(
      `timed out after ${ms} ms; the session holds: ${last.map((e) => e.type).join(', ')}`,
    );
  };

  const collectEvents = async (during: () => Promise<void>, settleMs = 500) => {
    const controller = new AbortController();
    const events: PlatformEvent[] = [];
    const reading = (async () => {
      try {
        for await (const event of client.events((await client.hello()).seq, controller.signal)) {
          events.push(event);
        }
      } catch {
        // Aborted.
      }
    })();
    await new Promise((r) => setTimeout(r, 200));
    try {
      await during();
      await new Promise((r) => setTimeout(r, settleMs));
    } finally {
      controller.abort();
      await reading;
    }
    return events;
  };

  const stop = async (stopOptions: { keep?: boolean } = {}) => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      await client.shutdown().catch(() => {});
      const timer = setTimeout(() => child.kill(), 30_000);
      await exited;
      clearTimeout(timer);
    }
    held.abort();
    await holding;
    if (!stopOptions.keep) {
      forgetSecrets(root);
      await removeTree(base);
    }
  };

  return {
    url,
    port,
    dataRoot: root,
    scratch,
    token: registered.token,
    surfaceId: registered.surface.id,
    client,
    output,
    process: child,
    raw,
    waitFor,
    collectEvents,
    stop,
  };
}

/** Adds a scripted model to a daemon as an OpenAI-compatible provider,
 *  waits until the daemon lists its card, and puts the card on a role;
 *  answers the provider's id and the card's. */
export async function addScriptedProvider(
  daemon: Daemon,
  model: ScriptedModel,
  role: 'chat' | 'utility',
  label = 'Scripted',
): Promise<{ provider: string; card: string }> {
  const provider = await daemon.client.providers.create({
    kind: 'openai-compatible',
    label,
    baseUrl: model.url,
    tools: true,
    contextTokens: 32_768,
  });
  const end = Date.now() + 30_000;
  let card: string | undefined;
  while (!card && Date.now() < end) {
    const models = await daemon.client.models.list();
    card = models.cards.find((c) => c.provider === provider.id && c.state !== 'unavailable')?.id;
    if (!card) await new Promise((r) => setTimeout(r, 200));
  }
  if (!card) throw new Error(`the scripted provider ${label} never listed its model`);
  await daemon.client.models.setRole(role, card);
  return { provider: provider.id, card };
}

/** A daemon whose chat role runs on a scripted model. Its `stop` also
 *  closes the model, with `keep` too, so a test that restarts the daemon
 *  starts the model itself and calls `addScriptedProvider`. */
export async function startWithModel(
  options: StartOptions = {},
): Promise<{ daemon: Daemon; model: ScriptedModel; card: string }> {
  const model = await new ScriptedModel().start();
  let daemon: Daemon | undefined;
  try {
    daemon = await startDaemon(options);
    const { card } = await addScriptedProvider(daemon, model, 'chat');
    const stop = daemon.stop;
    daemon.stop = async (stopOptions) => {
      await stop(stopOptions);
      await model.close();
    };
    return { daemon, model, card };
  } catch (e) {
    await daemon?.stop();
    await model.close();
    throw e;
  }
}
