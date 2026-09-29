/**
 * The environment provider: where an app's code runs, behind one
 * interface every call site goes through. A provider reports what it
 * enforces once per boot, starts an environment from a spec of mounts and
 * hosts, runs one program inside it, and stops it. The channel it answers
 * carries JSON both ways and nothing else.
 */
import type { Enforcement, EnvironmentKind, Mount } from '@hearthscale/contract';
import type { Deadline } from './deadline.ts';
import type { RunOutcome } from './runs.ts';

/** What an environment is started with. */
export interface EnvironmentSpec {
  app: string;
  appDir: string;
  appDataDir: string;
  mounts: Mount[];
  /** The hosts the manifest names, which the relay may reach for it and
   *  which the fence lets the process itself reach. */
  network: string[];
  /** The host script the process runs; the app host when absent. */
  host?: string;
  /** The log line prefix; `app:<id>` when absent. */
  label?: string;
  /** The owner the fence gives the process's folders by; the app's own
   *  when absent. */
  owner?: string;
  /** Folders the process reads beyond its own: the packages a connector's
   *  entry resolves through a link in its folder. */
  readable?: string[];
}

/** The core's end of the app channel. */
export interface JsonChannel {
  /** One request to the host, rejected when its time is spent or when
   *  the host ends first; a `Deadline` stands still while the request
   *  waits on the person. */
  request<T>(method: string, params: unknown, limit: number | Deadline): Promise<T>;
  event(name: string, data: unknown): void;
  /** The one handler for requests the host makes; `call` names the tool
   *  call the request runs under, when it runs under one. */
  onRequest(handler: (method: string, params: unknown, call?: string) => Promise<unknown>): void;
}

export interface RunInEnvironment {
  argv: string[];
  cwd: string;
  /** The wall the run gets, in milliseconds. */
  wallMs: number;
  signal: AbortSignal;
  onOutput?: (output: string) => void;
  /** What the program's scope reaches beyond the app's own folders:
   *  paths to write, folders to create entries in and hosts to reach, and
   *  the owner the folders are given by (its conversation, or the app
   *  outside one). */
  allowed: { write: string[]; create: string[]; hosts: string[]; owner: string };
  /** Whether the program reaches every address now, which its level
   *  decides at each request. */
  everyHost(): boolean;
}

/** A sandboxed run's outcome, with what its fence kept it from: paths
 *  and hosts a yes may open, and the platform's own port, which nothing
 *  opens. */
export interface RunResult {
  outcome: RunOutcome;
  violations: { paths: string[]; hosts: string[]; platform: string[] };
}

export interface Environment {
  /** The executor instance a dispatched call is bound to. */
  instance: string;
  pid: number;
  since: string;
  channel: JsonChannel;
  /** Resolves when the host process has ended, with its exit code. */
  ended: Promise<number | null>;
  /** One program under the fence, run once to its end. */
  run(input: RunInEnvironment): Promise<RunResult>;
  /** Asks the host to dispose, then ends the process. */
  stop(): Promise<void>;
}

export interface EnvironmentProvider {
  kind: EnvironmentKind;
  enforces(): Enforcement;
  start(spec: EnvironmentSpec): Promise<Environment>;
}
