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
}

/** A sandboxed run's outcome, with what its fence tripped over. */
export interface RunResult {
  outcome: RunOutcome;
  violations: { paths: string[]; hosts: string[] };
}

export interface Environment {
  kind: EnvironmentKind;
  /** The executor instance a dispatched call is bound to. */
  instance: string;
  pid: number;
  since: string;
  channel: JsonChannel;
  /** Resolves when the host process has ended, with its exit code. */
  ended: Promise<number | null>;
  /** One program under the quiet tier of the fence. */
  run(input: RunInEnvironment): Promise<RunResult>;
  /** The same program after a violation card widened the app's tier. */
  runConsented(input: RunInEnvironment): Promise<RunOutcome>;
  /** Asks the host to dispose, then ends the process. */
  stop(reason: string): Promise<void>;
}

export interface EnvironmentProvider {
  kind: EnvironmentKind;
  enforces(): Enforcement;
  start(spec: EnvironmentSpec): Promise<Environment>;
  /** The folders an app's environments were granted are forgotten: a
   *  folder deleted and made again under the same path carries no grant,
   *  so the next start stamps it afresh. */
  forget(app: string): void;
}
