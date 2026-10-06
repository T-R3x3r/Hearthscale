/**
 * The `hearthscale` command as a person runs it: the built bundle with a
 * data root named by `HEARTHSCALE_DATA_ROOT`, and the catalogue and the
 * account service on the closed loopback port unless a test names its
 * own. A command either runs to its end or is followed while it runs.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { endTree, hearthpLaunch, repo } from './repo.ts';
import { CLOSED_URL } from './daemon.ts';

export interface CliOptions {
  /** The data root every command reads; always set, so no command
   *  reaches the data root the desktop uses day to day. */
  dataRoot: string;
  env?: Record<string, string>;
  /** Written to the command's standard input, which then closes. */
  input?: string;
}

export interface CliResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface RunningCli {
  child: ChildProcess;
  stdout(): string;
  stderr(): string;
  /** Waits until the output so far matches. */
  waitFor(pattern: RegExp, ms?: number): Promise<RegExpExecArray>;
  /** Ends the command and waits for it to exit. */
  kill(): Promise<void>;
}

function environment(options: CliOptions): NodeJS.ProcessEnv {
  return {
    ...process.env,
    HEARTHSCALE_MARKET_URL: `${CLOSED_URL}/api/market`,
    HEARTHSCALE_API: CLOSED_URL,
    ...options.env,
    HEARTHSCALE_DATA_ROOT: options.dataRoot,
  };
}

/** Starts a command and follows its output. */
export function startCli(args: string[], options: CliOptions): RunningCli {
  const launch = hearthpLaunch(args);
  const child = spawn(launch.command, launch.args, {
    cwd: repo,
    env: environment(options),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let out = '';
  let err = '';
  child.stdout!.on('data', (c: Buffer) => (out += c.toString('utf8')));
  child.stderr!.on('data', (c: Buffer) => (err += c.toString('utf8')));
  if (options.input !== undefined) child.stdin!.end(options.input);
  // `close` comes once the output streams have ended, after `exit`, so
  // every line the command printed has arrived by then.
  let closed = false;
  child.once('close', () => (closed = true));
  const waitFor = async (pattern: RegExp, ms = 30_000): Promise<RegExpExecArray> => {
    const end = Date.now() + ms;
    for (;;) {
      const found = pattern.exec(out);
      if (found) return found;
      if (Date.now() > end || (closed && !pattern.exec(out))) {
        throw new Error(
          `the command's output never matched ${pattern} (exit ${child.exitCode}):\n${out}\n${err}`,
        );
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  return {
    child,
    stdout: () => out,
    stderr: () => err,
    waitFor,
    kill: async () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const gone = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      child.kill();
      await gone;
    },
  };
}

/** Runs a command to its end; one that outlives the bound fails the test
 *  once it and every process it started have ended. */
export async function runCli(args: string[], options: CliOptions, ms = 60_000): Promise<CliResult> {
  const running = startCli(args, options);
  if (options.input === undefined) running.child.stdin!.end();
  const code = await new Promise<number | null>((resolve, reject) => {
    let outlived = false;
    const timer = setTimeout(() => {
      outlived = true;
      void endTree(running.child).then(() =>
        reject(
          new Error(
            `hearthscale ${args.join(' ')} did not end in ${ms} ms:\n${running.stdout()}\n${running.stderr()}`,
          ),
        ),
      );
    }, ms);
    running.child.once('close', (exitCode) => {
      clearTimeout(timer);
      if (!outlived) resolve(exitCode);
    });
  });
  return { code, stdout: running.stdout(), stderr: running.stderr() };
}
