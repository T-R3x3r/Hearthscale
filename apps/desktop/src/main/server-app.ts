/**
 * The Server app, which holds `hearthd`. At boot the client probes the
 * engine's loopback port: an engine that answers is attached to and owned
 * by nobody, a port that answers as anything else is a named error and
 * never a launch, and a silent port gets the installed Server executable
 * started hidden and supervised here. The client never spawns `hearthd`
 * itself.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOOPBACK_PORT } from '@hearthscale/contract';
import { inferenceDataRoot } from './data-root.ts';
import { readInferenceToken } from './inference-token.ts';

const ENGINE_URL = `http://127.0.0.1:${LOOPBACK_PORT}`;

/** How long the boot probe waits for the port to answer. */
const PROBE_MS = 2000;

/** The wait before each restart; its length is the cap on how many
 *  restarts one window allows. */
const BACKOFF_MS = [1000, 2000, 4000, 8000, 16000];

/** The window the restart cap counts over. */
const CAP_WINDOW_MS = 600_000;

/** How long the owned child has to shut down before it is killed. */
const QUIT_MS = 5000;

const PORT_CONFLICT = `port ${LOOPBACK_PORT} is held by another program`;

/** What supervision has to say on the Providers page's This device row,
 *  beside what the engine itself reports. */
export interface ServerAppStatus {
  /** The port answers as a program that is not `hearthd`. */
  conflict: string | null;
  /** The restart cap stopped supervision, and what the child last did. */
  stopped: { exitCode: number | null; lastLine: string } | null;
}

/** Whether the engine's port answers as `hearthd`, as something else, or
 *  not at all. */
async function probe(): Promise<'hearthd' | 'other' | 'silent'> {
  // The daemon mints the install's token on its first start, so a machine
  // that has none has never run one, and whatever holds the port is
  // another program.
  const token = await readInferenceToken().catch(() => null);
  let answer: Response;
  try {
    answer = await fetch(`${ENGINE_URL}/control/health`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(PROBE_MS),
    });
  } catch (e) {
    // A refused connection is the only silence: a port that accepts and
    // then says nothing, or answers something that is not HTTP, is held
    // by another program.
    return (e as { cause?: { code?: string } }).cause?.code === 'ECONNREFUSED' ? 'silent' : 'other';
  }
  if (!answer.ok) return 'other';
  const health = (await answer.json().catch(() => null)) as { version?: string } | null;
  return typeof health?.version === 'string' ? 'hearthd' : 'other';
}

/** The last line `hearthd` wrote, which a stopped row names. */
async function lastLogLine(): Promise<string> {
  const log = await readFile(join(inferenceDataRoot(), 'logs', 'hearthd.log'), 'utf8').catch(
    () => '',
  );
  const lines = log.trimEnd().split(/\r?\n/);
  return lines[lines.length - 1] ?? '';
}

export class ServerApp {
  private child: ChildProcess | null = null;
  /** When each restart of this window happened. */
  private restarts: number[] = [];
  private conflict: string | null = null;
  private stopped: ServerAppStatus['stopped'] = null;
  private backoff: NodeJS.Timeout | null = null;
  private quitting = false;
  private automatic = true;

  constructor(
    private readonly exePath: string,
    private readonly preferencesFile: string,
  ) {}

  async initialize(): Promise<void> {
    try {
      const value: unknown = JSON.parse(await readFile(this.preferencesFile, 'utf8'));
      if (
        !value ||
        typeof value !== 'object' ||
        !('automatic' in value) ||
        typeof value.automatic !== 'boolean'
      )
        throw new Error('Server startup preferences are invalid.');
      this.automatic = value.automatic;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    await this.start();
  }

  getAutomatic(): boolean {
    return this.automatic;
  }

  async setAutomatic(on: boolean): Promise<boolean> {
    if (typeof on !== 'boolean') throw new Error('Automatic startup must be a boolean.');
    await writeFile(this.preferencesFile, `${JSON.stringify({ automatic: on }, null, 2)}\n`);
    this.automatic = on;
    if (!on && this.backoff) {
      clearTimeout(this.backoff);
      this.backoff = null;
    }
    if (this.child?.stdin?.writable) {
      this.child.stdin.write(`${JSON.stringify({ automatic: on })}\n`);
    } else if (on) {
      await this.retry();
    }
    return on;
  }

  /** The boot probe, and the hidden launch a silent port calls for. */
  async start(show = false): Promise<void> {
    if (this.quitting) return;
    if (this.child) {
      if (show) this.showWindow();
      return;
    }
    const answer = await probe();
    if (this.quitting) return;
    if (this.child) {
      if (show) this.showWindow();
      return;
    }
    if (answer === 'hearthd') {
      this.conflict = null;
      this.stopped = null;
      console.log(`server app: an engine answers on ${LOOPBACK_PORT}; attaching`);
      if (show) this.showWindow();
      return;
    }
    if (answer === 'other') {
      this.conflict = PORT_CONFLICT;
      console.log(`server app: ${PORT_CONFLICT}`);
      return;
    }
    this.launch(show);
  }

  status(): ServerAppStatus {
    return { conflict: this.conflict, stopped: this.stopped };
  }

  /** Clears the restart counter and probes again. */
  async retry(): Promise<void> {
    if (this.backoff) clearTimeout(this.backoff);
    this.backoff = null;
    this.restarts = [];
    this.stopped = null;
    this.conflict = null;
    if (this.child) {
      this.sendStart();
      return;
    }
    await this.start();
    this.sendStart();
  }

  private sendStart(): void {
    this.child?.stdin?.write(`${JSON.stringify({ start: true })}\n`);
  }

  /** Brings the Server window up. The running copy's single-instance
   *  plugin takes the argument, so nothing starts a second one. */
  show(): void {
    void this.start(true);
  }

  private showWindow(): void {
    const child = spawn(this.exePath, ['--show', ...(!this.automatic ? ['--start-stopped'] : [])], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', (e) => console.log(`server app: --show failed: ${e.message}`));
    child.unref();
  }

  /** Closing the ownership pipe asks the Server to stop its engines and exit. */
  async stop(): Promise<void> {
    this.quitting = true;
    if (this.backoff) clearTimeout(this.backoff);
    const child = this.child;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = await new Promise<boolean>((resolve) => {
      const onExit = () => {
        clearTimeout(deadline);
        resolve(true);
      };
      const deadline = setTimeout(() => {
        child.removeListener('exit', onExit);
        resolve(false);
      }, QUIT_MS);
      child.once('exit', onExit);
      child.stdin!.end();
    });
    if (!exited) child.kill();
    console.log(
      exited ? 'server app: the engine stopped' : 'server app: the engine was killed after 5s',
    );
  }

  private launch(show: boolean): void {
    this.conflict = null;
    this.stopped = null;
    const args = [
      '--no-tray',
      ...(this.automatic ? ['--automatic'] : ['--start-stopped']),
      ...(show ? ['--show'] : []),
    ];
    const child = spawn(this.exePath, args, {
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
    });
    child.stdin.on('error', (e) => console.log(`server app: ownership pipe failed: ${e.message}`));
    this.child = child;
    let ended = false;
    const end = (exitCode: number | null, reason: string | null) => {
      if (ended) return;
      ended = true;
      this.child = null;
      void this.restartOrStop(exitCode, reason);
    };
    child.on('error', (e) => end(null, `the Server app could not be launched: ${e.message}`));
    child.on('exit', (code) => end(code, null));
    console.log(`server app: launched ${this.exePath} ${args.join(' ')}`);
  }

  private async restartOrStop(exitCode: number | null, reason: string | null): Promise<void> {
    if (this.quitting) return;
    // A single-instance handoff exits successfully; the independent shell
    // it reached is not an owned process to restart.
    if (exitCode === 0) return;
    if (!this.automatic) {
      this.stopped = { exitCode, lastLine: reason ?? (await lastLogLine()) };
      return;
    }
    const now = Date.now();
    this.restarts = this.restarts.filter((at) => now - at < CAP_WINDOW_MS);
    const wait = BACKOFF_MS[this.restarts.length];
    if (wait === undefined) {
      this.stopped = { exitCode, lastLine: reason ?? (await lastLogLine()) };
      console.log(
        `server app: ${BACKOFF_MS.length} restarts inside ten minutes; not restarting (exit ${exitCode})`,
      );
      return;
    }
    this.restarts.push(now);
    console.log(`server app: exited with ${exitCode}; restarting in ${wait / 1000}s`);
    this.backoff = setTimeout(() => {
      this.backoff = null;
      void this.start();
    }, wait);
  }
}
