/**
 * Sandboxed runs: one argv to completion with streamed capture, a bounded
 * raw buffer, the tail clipped to the caller's cap with the whole capture
 * spilled to an asset, output snapshots at most every 250 ms, the model's
 * own timeout and a policy wall as separate deadlines, and the whole
 * process tree killed on every OS. On Windows commands run through Git
 * Bash; the WSL stub in System32 is never used.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The raw capture kept while a run streams; the front is dropped past it. */
const CAPTURE_BYTES = 400_000;
const SNAPSHOT_MS = 250;

let bashPath: string | undefined;

export function findBash(): string {
  if (bashPath) return bashPath;
  if (process.platform !== 'win32') {
    bashPath = '/bin/bash';
    return bashPath;
  }
  const candidates = [
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Git', 'bin', 'bash.exe'),
    process.env['ProgramFiles(x86)'] &&
      join(process.env['ProgramFiles(x86)'], 'Git', 'bin', 'bash.exe'),
    ...(process.env.PATH ?? '')
      .split(';')
      .filter((dir) => dir && !/\\windows\\(system32|sysnative)/i.test(dir))
      .map((dir) => join(dir, 'bash.exe')),
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      bashPath = candidate;
      return bashPath;
    }
  }
  throw new Error('no bash shell was found; install Git for Windows or add bash to PATH');
}

/** POSIX single-quoting, for an argv joined into one bash command. */
export function shellQuote(arg: string): string {
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** Ends a process and every process under it: its tree on Windows, its
 *  process group elsewhere, where every run starts one. */
export function killTree(pid: number): void {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      return;
    }
  }
}

/** Ends a Git Bash process group named in a file, which holds every
 *  process a command started there, also those it left running after it
 *  exited, which the Windows tree no longer links to it. */
export async function killBashGroup(file: string): Promise<void> {
  const group = await readFile(file, 'utf8').then(
    (text) => text.trim(),
    () => '',
  );
  if (!/^\d+$/.test(group)) return;
  await new Promise<void>((resolve) => {
    const kill = spawn(findBash(), ['-c', `kill -9 -- -${group}`], {
      windowsHide: true,
      stdio: 'ignore',
    });
    kill.on('close', () => resolve());
    kill.on('error', () => resolve());
  });
}

/** The last lines of a capture within `maxBytes`, CRLF normalised first. */
export function clipTail(raw: string, maxBytes: number): { text: string; clipped: boolean } {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  let start = 0;
  let size = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    size += Buffer.byteLength(lines[i]!) + 1;
    if (size > maxBytes) {
      start = i + 1;
      break;
    }
  }
  if (start >= lines.length) {
    const tail = Buffer.from(lines[lines.length - 1]!)
      .subarray(-maxBytes)
      .toString('utf8')
      .replace(/^�+/, '');
    return {
      text: `${tail}\n\n[Showing the last ${Math.round(maxBytes / 1000)} KB of one output line of ${lines.length} lines.]`,
      clipped: true,
    };
  }
  const text = lines.slice(start).join('\n');
  if (start === 0) return { text, clipped: false };
  return {
    text: `${text}\n\n[Showing the last ${lines.length - start} of ${lines.length} output lines.]`,
    clipped: true,
  };
}

export interface RunOptions {
  argv: string[];
  env: NodeJS.ProcessEnv;
  cwd: string;
  /** The model's own timeout, in milliseconds. */
  timeoutMs?: number;
  /** A policy wall the caller imposes on top, in milliseconds. */
  wallMs?: number;
  /** The tail the answer keeps, in bytes. */
  maxBytes: number;
  signal: AbortSignal;
  onUpdate?: (output: string) => void;
}

export interface RunOutcome {
  /** The clipped combined output. */
  output: string;
  /** The whole capture when the tail was clipped, for the spill. */
  full: Buffer | null;
  /** The raw stderr tail, for callers that read denial messages. */
  stderr: string;
  code: number | null;
  timedOut: boolean;
  /** The caller's wall fired, not the model's timeout. */
  wallTimedOut: boolean;
  aborted: boolean;
}

/** Runs one argv to completion. Never throws on a nonzero exit; the
 *  caller reads the outcome. */
export function run(options: RunOptions): Promise<RunOutcome> {
  const { argv, env, cwd, timeoutMs, wallMs, maxBytes, signal, onUpdate } = options;
  return new Promise((resolvePromise, reject) => {
    const child = spawn(argv[0]!, argv.slice(1), {
      cwd,
      env,
      windowsHide: true,
      detached: process.platform !== 'win32',
    });

    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let size = 0;
    let errSize = 0;
    let updateTimer: NodeJS.Timeout | undefined;
    const collect = (chunk: Buffer) => {
      chunks.push(chunk);
      size += chunk.length;
      while (size > CAPTURE_BYTES && chunks.length > 1) size -= chunks.shift()!.length;
      if (onUpdate && !updateTimer) {
        updateTimer = setTimeout(() => {
          updateTimer = undefined;
          onUpdate(clipTail(Buffer.concat(chunks).toString('utf8'), maxBytes).text);
        }, SNAPSHOT_MS);
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', (chunk: Buffer) => {
      errChunks.push(chunk);
      errSize += chunk.length;
      while (errSize > CAPTURE_BYTES && errChunks.length > 1) errSize -= errChunks.shift()!.length;
      collect(chunk);
    });

    const kill = () => killTree(child.pid!);

    let timedOut = false;
    let wallTimedOut = false;
    const timer =
      timeoutMs !== undefined
        ? setTimeout(() => {
            timedOut = true;
            kill();
          }, timeoutMs)
        : undefined;
    const wallTimer =
      wallMs !== undefined
        ? setTimeout(() => {
            wallTimedOut = true;
            kill();
          }, wallMs)
        : undefined;
    signal.addEventListener('abort', kill, { once: true });

    child.on('error', reject);
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (wallTimer) clearTimeout(wallTimer);
      if (updateTimer) clearTimeout(updateTimer);
      signal.removeEventListener('abort', kill);
      const raw = Buffer.concat(chunks);
      const clip = clipTail(raw.toString('utf8'), maxBytes);
      resolvePromise({
        output: clip.text,
        full: clip.clipped ? raw : null,
        stderr: Buffer.concat(errChunks).toString('utf8'),
        code,
        timedOut,
        wallTimedOut,
        aborted: signal.aborted,
      });
    });
  });
}
