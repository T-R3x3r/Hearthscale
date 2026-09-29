/**
 * The `process` provider: one app host per environment, forked from the
 * host script under Node's permission model with one `--allow-fs-read`
 * per mount and `--allow-fs-write` for the app's data folder and its
 * read-write mounts, no child-process, addon or worker flag, a reduced
 * environment, and the fence around it where the machine has one that
 * runs Node. The host opens the channel itself and says `READY` on its
 * stdout; the core connects, proves the host's token, and every line
 * after that is one JSON message. Files are enforced by the permission
 * model, children by its absence of a child-process flag, and the network
 * by the fence alone.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { ChannelMessage, Enforcement } from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import { appOwner, type Fence } from './fence.ts';
import { Deadline } from './deadline.ts';
import type {
  Environment,
  EnvironmentProvider,
  EnvironmentSpec,
  JsonChannel,
  RunInEnvironment,
  RunResult,
} from './provider.ts';
import { killTree, run, shellQuote } from './runs.ts';

/** How long a host has to open its channel. */
const READY_MS = 15_000;
/** The retained tail of a sandboxed run's output. */
const RUN_OUTPUT_BYTES = 64_000;

/** The environment variables a host inherits, and nothing else. */
const PASSED_ENV = ['PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP'];

interface ProcessProviderOptions {
  fence: Fence;
  hostPath: string;
  log: LocalLog;
}

/** A channel over one socket: one JSON line per message. */
function channelOver(
  socket: Socket,
  onEnded: () => void,
): JsonChannel & { fail(reason: string): void } {
  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; deadline: Deadline }
  >();
  let handler: (method: string, params: unknown, call?: string) => Promise<unknown> = async () => {
    throw new Error('capability.denied: the host has no handler yet');
  };
  const send = (message: ChannelMessage) => {
    if (!socket.destroyed) socket.write(`${JSON.stringify(message)}\n`);
  };
  const fail = (reason: string) => {
    for (const [, waiter] of pending) {
      waiter.deadline.stop();
      waiter.reject(new Error(reason));
    }
    pending.clear();
  };
  const lines = createInterface({ input: socket });
  lines.on('line', (line) => {
    let message: ChannelMessage;
    try {
      message = JSON.parse(line) as ChannelMessage;
    } catch {
      return;
    }
    if (message.hs === 'res') {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      waiter.deadline.stop();
      if (message.ok) waiter.resolve(message.value);
      else waiter.reject(new Error(message.error));
      return;
    }
    if (message.hs !== 'req') return;
    void handler(message.method, message.params, message.call).then(
      (value) => send({ hs: 'res', id: message.id, ok: true, value: value ?? null }),
      (e: unknown) =>
        send({
          hs: 'res',
          id: message.id,
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        }),
    );
  });
  socket.on('close', () => {
    fail('the app host ended');
    onEnded();
  });
  socket.on('error', () => {});
  return {
    request: <T>(method: string, params: unknown, limit: number | Deadline) =>
      new Promise<T>((resolve, reject) => {
        const id = nextId++;
        const deadline = typeof limit === 'number' ? new Deadline(limit) : limit;
        deadline.start(() => {
          pending.delete(id);
          reject(new Error(`${method} timed out after ${deadline.ms} ms`));
        });
        pending.set(id, { resolve: (v) => resolve(v as T), reject, deadline });
        send({ hs: 'req', id, method, params });
      }),
    event: (name, data) => send({ hs: 'event', name, data }),
    onRequest: (fn) => {
      handler = fn;
    },
    fail,
  };
}

/** Kills a host that has not ended and everything it started. */
function killHost(child: ChildProcess): void {
  if (child.exitCode === null && child.pid !== undefined) killTree(child.pid);
}

export class ProcessProvider implements EnvironmentProvider {
  readonly kind = 'process' as const;

  constructor(private readonly options: ProcessProviderOptions) {}

  enforces(): Enforcement {
    const fence = this.options.fence;
    const network = fence.hostable();
    return {
      files: true,
      network,
      listen: false,
      children: true,
      ...(!network && {
        reason: fence.enforced()
          ? 'the fence cannot run app backends on this machine'
          : 'no fence is enforced on this machine',
      }),
    };
  }

  async start(spec: EnvironmentSpec): Promise<Environment> {
    const { fence, log } = this.options;
    const hostPath = spec.host ?? this.options.hostPath;
    const label = spec.label ?? `app:${spec.app}`;
    const owner = spec.owner ?? appOwner(spec.app);
    await mkdir(spec.appDataDir, { recursive: true });
    const token = randomBytes(24).toString('hex');
    // The channel's name crosses as a plain word: the host composes the
    // pipe or socket path from it, so no path form is rewritten on the
    // way through a shell.
    const name = `hearthscale-${randomBytes(8).toString('hex')}`;
    const channelPath =
      process.platform === 'win32' ? `//./pipe/${name}` : join(tmpdir(), `${name}.sock`);

    // The permission model refuses a path through a link, so every root
    // it is given is the real one.
    const real = async (p: string) => realpath(p).catch(() => p);
    const readable = [dirname(hostPath), spec.appDir, spec.appDataDir, ...(spec.readable ?? [])];
    const writable = [spec.appDataDir];
    for (const mount of spec.mounts) {
      readable.push(mount.path);
      if (mount.mode === 'read-write') writable.push(mount.path);
    }
    if (process.platform !== 'win32') writable.push(tmpdir());
    // The channel's listener is a file-system write to the permission
    // model, on a named pipe as on a socket.
    const execArgv = [
      '--permission',
      '--preserve-symlinks',
      '--preserve-symlinks-main',
      '--disable-warning=ExperimentalWarning',
      ...(await Promise.all(readable.map(async (p) => `--allow-fs-read=${await real(p)}`))),
      ...(await Promise.all(writable.map(async (p) => `--allow-fs-write=${await real(p)}`))),
      `--allow-fs-write=${channelPath}`,
    ];
    const env: Record<string, string> = {
      HEARTHSCALE_APP_ID: spec.app,
      HEARTHSCALE_APP_DIR: spec.appDir,
      HEARTHSCALE_CHANNEL: name,
      HEARTHSCALE_CHANNEL_DIR: tmpdir(),
      HEARTHSCALE_CHANNEL_TOKEN: token,
      ...(process.env.ELECTRON_RUN_AS_NODE && { ELECTRON_RUN_AS_NODE: '1' }),
    };
    for (const key of PASSED_ENV) {
      const value = process.env[key];
      if (value !== undefined) env[key] = value;
    }
    const plain = [process.execPath, ...execArgv, hostPath];

    // Spawns the host and resolves once it says READY, which it does when
    // its channel listens; everything else it prints is its own log.
    const launchHost = async (launch: { argv: string[]; env: NodeJS.ProcessEnv }) => {
      const child = spawn(launch.argv[0]!, launch.argv.slice(1), {
        env: { ...launch.env, ...env },
        cwd: spec.appDataDir,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: process.platform !== 'win32',
      });
      const since = new Date().toISOString();
      const ended = new Promise<number | null>((resolve) => {
        child.on('exit', (code) => resolve(code));
        child.on('error', () => resolve(null));
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) {
          if (line.trim()) void log.write(label, 'error', line);
        }
      });
      child.on('error', (error) => {
        void log.write(label, 'error', `the host could not start: ${error.message}`);
      });
      const ready = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('the app host did not open its channel')),
          READY_MS,
        );
        let buffer = '';
        child.stdout?.on('data', (chunk: Buffer) => {
          buffer += chunk.toString('utf8');
          let cut;
          while ((cut = buffer.indexOf('\n')) !== -1) {
            const line = buffer.slice(0, cut).trim();
            buffer = buffer.slice(cut + 1);
            if (line === 'READY') {
              clearTimeout(timer);
              resolve();
            } else if (line) void log.write(label, 'info', line);
          }
        });
        void ended.then((code) => {
          clearTimeout(timer);
          reject(new Error(`the app host ended before it opened its channel (exit code ${code})`));
        });
      });
      try {
        await ready;
      } catch (e) {
        killHost(child);
        throw e;
      }
      return { child, since, ended };
    };

    // The fence forwards no environment, so the host's variables ride
    // inside the command line it runs. Its policy is fixed for its life
    // and ends with it.
    let launched: Awaited<ReturnType<typeof launchHost>>;
    if (fence.hostable()) {
      const fenced = await fence.wrap(
        [
          ...Object.entries(env).map(([key, value]) => `${key}=${shellQuote(value)}`),
          ...plain.map(shellQuote),
        ].join(' '),
        {
          cwd: spec.appDataDir,
          label: `host ${spec.app}`,
          policy: {
            folders: [
              {
                owner,
                write: writable,
                read: [dirname(process.execPath), ...readable],
              },
            ],
            hosts: spec.network,
            reviewed: [],
          },
        },
      );
      try {
        launched = await launchHost({ argv: fenced.argv, env: fenced.env });
      } catch (e) {
        await fenced.release();
        throw e;
      }
      void launched.ended
        .then(() => fenced.release())
        .catch(
          (e) =>
            void log.write(
              label,
              'warn',
              `the fence did not release the host: ${e instanceof Error ? e.message : String(e)}`,
            ),
        );
    } else {
      launched = await launchHost({ argv: plain, env: {} });
    }
    const { child, since, ended } = launched;
    const socket = await new Promise<Socket>((resolve, reject) => {
      const s = connect(channelPath, () => resolve(s));
      s.once('error', reject);
    });
    socket.write(`${token}\n`);
    const channel = channelOver(socket, () => killHost(child));
    void ended.then(() => {
      channel.fail('the app host ended');
      socket.destroy();
    });

    // A program writes the app's own data and read-write mounts, and
    // reads its package and every mount.
    const own = spec.mounts.filter((m) => m.mode === 'read-write').map((m) => m.path);
    const runIn = async (input: RunInEnvironment): Promise<RunResult> => {
      const fenced = await fence.wrap(input.argv.map(shellQuote).join(' '), {
        cwd: input.cwd,
        label: `exec ${spec.app}`,
        ...(input.onOutput && { onWait: input.onOutput }),
        policy: {
          folders: [
            {
              owner,
              write: [spec.appDataDir, ...own],
              read: [spec.appDir, ...spec.mounts.map((m) => m.path)],
            },
            {
              owner: input.allowed.owner,
              write: input.allowed.write,
              read: [],
              create: input.allowed.create,
            },
          ],
          hosts: input.allowed.hosts,
          reviewed: input.allowed.reviewed,
        },
      });
      try {
        const outcome = await run({
          argv: fenced.argv,
          env: fenced.env,
          cwd: input.cwd,
          wallMs: input.wallMs,
          maxBytes: RUN_OUTPUT_BYTES,
          signal: input.signal,
          ...(input.onOutput && { onUpdate: input.onOutput }),
        });
        const violations = outcome.aborted
          ? { paths: [], hosts: [] }
          : fenced.violations(outcome.stderr);
        return { outcome, violations: { paths: violations.paths, hosts: violations.hosts } };
      } finally {
        await fenced.release();
      }
    };

    return {
      instance: `${child.pid}:${since}`,
      pid: child.pid!,
      since,
      channel,
      ended,
      run: runIn,
      stop: async () => {
        if (child.exitCode !== null) return;
        await channel.request('dispose', {}, 2_000).catch(() => {});
        await Promise.race([
          ended,
          new Promise<void>((resolve) => setTimeout(resolve, 500).unref()),
        ]);
        killHost(child);
        await ended;
      },
    };
  }
}
