/**
 * The Server app, which holds `hearthd`, supervised as one state that
 * its listener hears on each change. The client probes the engine's
 * loopback port from its first moment and keeps probing: an engine that
 * answers is attached to, owned by nobody, and watched, and when it goes
 * silent with "Start Server automatically" on the client starts its own;
 * a port that answers as anything else is a conflict, probed again on the
 * back-off schedule; a silent port gets the installed Server executable
 * started hidden, owned through its stdin pipe and supervised here. The
 * client never spawns `hearthd` itself.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  discoverTask,
  LOOPBACK_PORT,
  type DiscoverTask,
  type HealthStatus,
} from '@hearthscale/contract';
import type { RecommendedModel } from '../shared/recommended-model.ts';
import { inferenceDataRoot } from './data-root.ts';
import { readInferenceToken } from './inference-token.ts';
import { platform } from './platform/index.ts';
import { readSetting, writeSetting } from './setting-file.ts';

const ENGINE_URL = `http://127.0.0.1:${LOOPBACK_PORT}`;

/** How long one probe waits for the port to answer. */
const PROBE_MS = 2000;

/** How often the port is probed while an engine is on its way. */
const STARTING_MS = 1000;

/** How often the port is probed otherwise. */
const WATCH_MS = 5000;

/** The wait before each restart; its length is the cap on how many
 *  restarts one window allows. A conflict is probed again after the same
 *  waits, then after the last one for as long as it lasts. */
const BACKOFF_MS = [1000, 2000, 4000, 8000, 16000];

/** The window the restart cap counts over. */
const CAP_WINDOW_MS = 600_000;

/** How long a Server that handed its start to another running Server
 *  gives that one's engine to answer before launching again. */
const HANDOFF_MS = 60_000;

/** How long the owned Server has to stop once its pipe closes. */
const QUIT_MS = 5000;

const PORT_CONFLICT = `port ${LOOPBACK_PORT} is held by another program`;

/** How the owned Server last ended, which a stopped state names. */
interface ServerExit {
  code: number | null;
  lastLine: string;
}

/**
 * The Server app as supervision sees it. `starting`: no engine answers
 * yet, and one is on its way. `running`: the engine of the Server this
 * client started answers. `attached`: an engine another program started
 * answers. `conflict`: the port answers as another program. `stopped`: no
 * engine runs and none is on its way; `exit` says how the owned Server
 * ended when supervision gave up on it, and is null when the person keeps
 * the engine from starting on its own. `runtimeUpdates` names the runtime
 * families of the answering Server whose newer build the person has not
 * seen. `older`: the engine answers as a Server older than this client,
 * whose health does not say what this client reads; `version` is its own.
 */
export type ServerAppState =
  | { kind: 'starting' }
  | { kind: 'running'; runtimeUpdates: string[] }
  | { kind: 'attached'; runtimeUpdates: string[] }
  | { kind: 'older'; version: string }
  | { kind: 'conflict'; reason: string }
  | { kind: 'stopped'; exit: ServerExit | null };

/** Where the Server window opens: one model's settings, the Runtime page,
 *  the Explore page at one Discover task, for languages where it names them,
 *  with what the app that asked recommends for them, or the Explore page at
 *  one Hugging Face repository, with one of its files chosen where it names one. */
export type ServerTarget =
  | { model: string }
  | { page: 'runtime' }
  | { explore: DiscoverTask; languages?: string[]; recommended?: RecommendedModel[] }
  | { repo: string; file?: string };

/** A Hugging Face repository, `owner/name`. */
const REPOSITORY = /^\w[\w.-]*\/\w[\w.-]*$/;

/** The languages of a target, each a short code a flag may carry. */
function languagesOf(target: object): string[] {
  const named = 'languages' in target ? target.languages : undefined;
  return Array.isArray(named)
    ? named.filter((code): code is string => typeof code === 'string' && /^[a-z]{2,3}$/.test(code))
    : [];
}

/** The models a target recommends, as far as they read as models. */
function recommendedOf(target: object): RecommendedModel[] {
  const named = 'recommended' in target ? target.recommended : undefined;
  return Array.isArray(named)
    ? named.filter(
        (one): one is RecommendedModel =>
          typeof one === 'object' &&
          one !== null &&
          typeof one.repo === 'string' &&
          typeof one.word === 'string',
      )
    : [];
}

/** The target a renderer named, where it is one. A Discover task is the
 *  task of the kind of its own word. */
export function serverTarget(target: unknown): ServerTarget | undefined {
  if (typeof target !== 'object' || target === null) return undefined;
  if ('model' in target && typeof target.model === 'string') return { model: target.model };
  if ('page' in target && target.page === 'runtime') return { page: 'runtime' };
  if ('explore' in target && typeof target.explore === 'string') {
    const task = discoverTask(target.explore);
    if (task === target.explore) {
      return { explore: task, languages: languagesOf(target), recommended: recommendedOf(target) };
    }
  }
  if ('repo' in target && typeof target.repo === 'string' && REPOSITORY.test(target.repo)) {
    // A file is a path in the repository, never a flag of the Server's launch.
    const file =
      'file' in target && typeof target.file === 'string' && !target.file.startsWith('-')
        ? target.file
        : '';
    return { repo: target.repo, ...(file && { file }) };
  }
  return undefined;
}

/** What the engine's port answered: `hearthd`'s health, the version of a
 *  `hearthd` whose health lacks what this client reads, another program,
 *  or nothing. */
type Probe = HealthStatus | { older: string } | 'other' | 'silent';

/** Whether the engine's port answers as `hearthd`, as something else, or
 *  not at all. */
async function probe(): Promise<Probe> {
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
  const health = (await answer.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof health?.version !== 'string') return 'other';
  const updates = health.runtimeUpdates;
  if (!Array.isArray(updates) || !updates.every((family) => typeof family === 'string')) {
    return { older: health.version };
  }
  return health as unknown as HealthStatus;
}

/** The last line `hearthd` wrote, which a stopped state names. */
async function lastLogLine(): Promise<string> {
  const log = await readFile(join(inferenceDataRoot(), 'logs', 'hearthd.log'), 'utf8').catch(
    () => '',
  );
  const lines = log.trimEnd().split(/\r?\n/);
  return lines[lines.length - 1] ?? '';
}

export class ServerApp {
  private state: ServerAppState = { kind: 'starting' };
  private listener: ((state: ServerAppState) => void) | null = null;
  private child: ChildProcess | null = null;
  /** Whether the owned Server's engine was asked to start and has not
   *  answered since. */
  private wanted = false;
  /** When each restart of this window happened. */
  private restarts: number[] = [];
  /** No relaunch happens before this moment: the back-off after a crash. */
  private relaunchAt = 0;
  /** How the owned Server ended when supervision gave up on it. */
  private exit: ServerExit | null = null;
  /** The probes of the conflict so far, which pick the next wait. */
  private conflicts = 0;
  /** Whether a probe has answered yet. */
  private seen = false;
  private timer: NodeJS.Timeout | null = null;
  private probing = false;
  /** A probe was asked for while one was in flight. */
  private again = false;
  private quitting = false;
  private automatic = true;

  constructor(
    private readonly exePath: string,
    private readonly preferencesFile: string,
  ) {}

  /** Reads the startup preference and sends the first probe. */
  async initialize(): Promise<void> {
    this.automatic = (await readSetting(this.preferencesFile, 'automatic')) ?? true;
    this.poke();
  }

  current(): ServerAppState {
    return this.state;
  }

  /** Hears every change of the state. */
  onChange(fn: (state: ServerAppState) => void): void {
    this.listener = fn;
  }

  getAutomatic(): boolean {
    return this.automatic;
  }

  async setAutomatic(on: boolean): Promise<boolean> {
    if (typeof on !== 'boolean') throw new Error('Automatic startup must be a boolean.');
    await writeSetting(this.preferencesFile, 'automatic', on);
    this.automatic = on;
    if (this.child?.stdin?.writable) {
      // The owned Server starts its engine when told to start on its own.
      this.child.stdin.write(`${JSON.stringify({ automatic: on })}\n`);
      if (on) this.wanted = true;
    } else if (on) {
      this.clearStop();
    }
    this.poke();
    return on;
  }

  /** Clears the restart counter and the stop, then starts the engine:
   *  the owned Server's, or a Server launched for it. */
  retry(): void {
    if (this.quitting) return;
    this.clearStop();
    if (!this.child) this.launch();
    this.child?.stdin?.write(`${JSON.stringify({ start: true })}\n`);
    this.wanted = true;
    this.set({ kind: 'starting' });
    this.poke();
  }

  /** Brings the Server window up: the running Server's, whoever started
   *  it, or a Server launched to show it; at one model's settings when a
   *  model of its library is named, at its Runtime page, or at its
   *  Explore page at a task or a repository. */
  show(target?: ServerTarget): void {
    if (this.quitting) return;
    const shown = [
      '--show',
      ...(target && 'model' in target ? ['--model', target.model] : []),
      ...(target && 'page' in target ? ['--runtime'] : []),
      ...(target && 'explore' in target ? ['--explore', target.explore] : []),
      ...(target && 'explore' in target && target.languages?.length
        ? ['--languages', target.languages.join(',')]
        : []),
      ...(target && 'explore' in target && target.recommended?.length
        ? ['--recommended', JSON.stringify(target.recommended)]
        : []),
      ...(target && 'repo' in target ? ['--repo', target.repo] : []),
      ...(target && 'repo' in target && target.file ? ['--file', target.file] : []),
    ];
    if (this.child || this.state.kind === 'attached' || this.state.kind === 'older') {
      this.showWindow(shown);
    } else if (this.state.kind !== 'conflict') this.launch(shown);
  }

  /** The quit. The Server this client started is asked to stop by closing
   *  its ownership pipe; once `QUIT_MS` has passed its process tree is
   *  killed. A Server another program started keeps running. */
  async stop(): Promise<void> {
    this.quitting = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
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
    if (!exited) await platform.killTree(child);
    console.log(
      exited
        ? 'server app: the engine stopped'
        : `server app: the engine was killed after ${QUIT_MS / 1000} s`,
    );
  }

  private clearStop(): void {
    this.restarts = [];
    this.relaunchAt = 0;
    this.exit = null;
    this.conflicts = 0;
  }

  private set(state: ServerAppState): void {
    if (JSON.stringify(state) === JSON.stringify(this.state)) return;
    this.state = state;
    console.log(`server app: ${state.kind}`);
    this.listener?.(state);
  }

  /** Probes now: at once, or right after the probe in flight. */
  private poke(): void {
    if (this.quitting) return;
    if (this.probing) {
      this.again = true;
      return;
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    void this.tick();
  }

  private async tick(): Promise<void> {
    this.probing = true;
    const answer = await probe();
    this.probing = false;
    if (this.quitting) return;
    this.observe(answer);
    if (this.again) {
      this.again = false;
      this.poke();
      return;
    }
    const wait =
      this.state.kind === 'starting'
        ? STARTING_MS
        : this.state.kind === 'conflict'
          ? BACKOFF_MS[Math.min(this.conflicts++, BACKOFF_MS.length - 1)]!
          : WATCH_MS;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, wait);
  }

  /** Moves the state by what the port answered, and launches the Server
   *  when a silent port calls for one. */
  private observe(answer: Probe): void {
    const first = !this.seen;
    this.seen = true;
    if (typeof answer === 'object') {
      this.conflicts = 0;
      if (this.child) this.wanted = false;
      if ('older' in answer) {
        this.set({ kind: 'older', version: answer.older });
        return;
      }
      const { runtimeUpdates } = answer;
      this.set(
        this.child ? { kind: 'running', runtimeUpdates } : { kind: 'attached', runtimeUpdates },
      );
      return;
    }
    if (answer === 'other') {
      this.set({ kind: 'conflict', reason: PORT_CONFLICT });
      return;
    }
    this.conflicts = 0;
    if (this.child) {
      this.set(
        this.automatic || this.wanted ? { kind: 'starting' } : { kind: 'stopped', exit: null },
      );
    } else if (this.exit) {
      this.set({ kind: 'stopped', exit: this.exit });
    } else if (!this.automatic && !first) {
      this.set({ kind: 'stopped', exit: null });
    } else if (Date.now() < this.relaunchAt) {
      this.set({ kind: 'starting' });
    } else {
      this.launch();
    }
  }

  private showWindow(shown: string[]): void {
    const child = spawn(this.exePath, [...shown, ...(!this.automatic ? ['--start-stopped'] : [])], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', (e) => console.log(`server app: --show failed: ${e.message}`));
    child.unref();
  }

  private launch(shown: string[] = []): void {
    this.exit = null;
    this.wanted = this.automatic;
    const args = [
      '--no-tray',
      ...(this.automatic ? ['--automatic'] : ['--start-stopped']),
      ...shown,
    ];
    const child = spawn(this.exePath, args, {
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
      detached: platform.childLeadsGroup,
    });
    child.stdin.on('error', (e) => console.log(`server app: ownership pipe failed: ${e.message}`));
    this.child = child;
    let ended = false;
    const end = (exitCode: number | null, reason: string | null) => {
      if (ended) return;
      ended = true;
      if (this.child === child) this.child = null;
      void this.ended(exitCode, reason);
    };
    child.on('error', (e) => end(null, `the Server app could not be launched: ${e.message}`));
    child.on('exit', (code) => end(code, null));
    console.log(`server app: launched ${this.exePath} ${args.join(' ')}`);
    this.set(this.wanted ? { kind: 'starting' } : { kind: 'stopped', exit: null });
  }

  /** The owned Server ended: after a handoff the other Server's engine is
   *  waited for, a crash restarts after its back-off, and past the cap, or
   *  with automatic start off, supervision stops and names how it ended. */
  private async ended(code: number | null, reason: string | null): Promise<void> {
    if (this.quitting) return;
    // A single-instance handoff exits successfully; the independent shell
    // it reached is not an owned process to restart, and with automatic
    // start on it was told to start its engine.
    if (code === 0) {
      this.relaunchAt = Date.now() + HANDOFF_MS;
      this.poke();
      return;
    }
    const lastLine = reason ?? (await lastLogLine());
    if (this.quitting) return;
    if (!this.automatic) {
      this.exit = { code, lastLine };
      this.poke();
      return;
    }
    const now = Date.now();
    this.restarts = this.restarts.filter((at) => now - at < CAP_WINDOW_MS);
    const wait = BACKOFF_MS[this.restarts.length];
    if (wait === undefined) {
      this.exit = { code, lastLine };
      console.log(
        `server app: ${BACKOFF_MS.length} restarts inside ten minutes; not restarting (exit ${code})`,
      );
    } else {
      this.restarts.push(now);
      this.relaunchAt = now + wait;
      console.log(`server app: exited with ${code}; restarting in ${wait / 1000} s`);
    }
    this.poke();
  }
}
