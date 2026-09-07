/**
 * The bash tool, following pi-agent-core's shape (MIT), implemented
 * natively. Always mutating: a shell command can do anything, so every
 * call passes the consent gate and none gains a durable allow.
 *
 * `executeShell` is the spawn path for the bash tool and for the platform's
 * sandboxed bash, which builds fenced argv and runs it through the same
 * capture, clipping and spill machinery this plain tool uses. It is not the
 * only place the product starts a program: a patch and a pty carry neither
 * this clipping nor this spill, and each spawns its own.
 *
 * On Windows commands run through Git Bash; the WSL stub in System32 is
 * never used.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Tool, ToolRun } from '../types.ts';

/** Caps on returned output; the tail is what a shell user looks at. */
const MAX_LINES = 2000;
const MAX_BYTES = 50_000;
/** Raw capture buffer bound, trimmed from the front while running. */
const CAPTURE_BYTES = 400_000;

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

/** Last lines of the combined output, within the caps. */
function clipTail(raw: string): { text: string; clipped: boolean } {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  let start = Math.max(0, lines.length - MAX_LINES);
  let size = 0;
  for (let i = lines.length - 1; i >= start; i--) {
    size += Buffer.byteLength(lines[i]) + 1;
    if (size > MAX_BYTES) {
      start = i + 1;
      break;
    }
  }
  // A single line larger than the whole budget leaves nothing selected;
  // its own tail is the answer, never empty output.
  if (start >= lines.length) {
    const tail = Buffer.from(lines[lines.length - 1])
      .subarray(-MAX_BYTES)
      .toString('utf8')
      .replace(/^�+/, '');
    return {
      text: `${tail}\n\n[Showing the last ${MAX_BYTES / 1000}KB of one output line of ${lines.length} lines.]`,
      clipped: true,
    };
  }
  const text = lines.slice(start).join('\n');
  if (start === 0) return { text, clipped: false };
  return {
    text: `${text}\n\n[Showing last ${lines.length - start} of ${lines.length} output lines.]`,
    clipped: true,
  };
}

export interface ShellExecOptions {
  argv: string[];
  env?: NodeJS.ProcessEnv;
  cwd: string;
  /** The model-requested timeout, in seconds. */
  timeoutS?: number;
  /** A policy wall the caller imposes on top, in milliseconds. */
  wallMs?: number;
  signal: AbortSignal;
  onUpdate?: (output: string) => void;
  /** Spills a clipped capture into the session's files. */
  file: ToolRun['file'];
}

export interface ShellOutcome {
  /** Clipped combined output, with a spill token appended when clipped. */
  output: string;
  /** The raw stderr tail, for callers that read denial messages. */
  stderr: string;
  code: number | null;
  timedOut: boolean;
  /** The caller's wall deadline fired, not the model's timeout. */
  wallTimedOut: boolean;
  aborted: boolean;
}

/** Runs one argv to completion with capture, throttled snapshots,
 *  clipping and spill. Never throws on a nonzero exit; the caller reads
 *  the outcome. */
export function executeShell(options: ShellExecOptions): Promise<ShellOutcome> {
  const { argv, env, cwd, timeoutS, wallMs, signal, onUpdate, file } = options;
  return new Promise((resolvePromise, reject) => {
    const child = spawn(argv[0], argv.slice(1), {
      cwd,
      env,
      windowsHide: true,
      // A group of its own, so the whole tree dies with it.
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
      // Throttled snapshot of the output so far for the surfaces.
      if (onUpdate && !updateTimer) {
        updateTimer = setTimeout(() => {
          updateTimer = undefined;
          onUpdate(clipTail(Buffer.concat(chunks).toString('utf8')).text);
        }, 250);
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', (chunk: Buffer) => {
      errChunks.push(chunk);
      errSize += chunk.length;
      while (errSize > CAPTURE_BYTES && errChunks.length > 1) errSize -= errChunks.shift()!.length;
      collect(chunk);
    });

    const kill = () => {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { windowsHide: true });
      } else {
        try {
          process.kill(-child.pid!, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }
    };

    let timedOut = false;
    let wallTimedOut = false;
    const timer =
      timeoutS !== undefined
        ? setTimeout(() => {
            timedOut = true;
            kill();
          }, timeoutS * 1000)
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
      void (async () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const clip = clipTail(raw);
        let output = clip.text;
        if (clip.clipped) {
          // The clipped remainder is still readable: spill the capture
          // into the session's files, where the read tool pages it.
          const spill = await file(Buffer.from(raw), 'txt');
          output += `\n[Full output: ${spill.token}]`;
        }
        resolvePromise({
          output,
          stderr: Buffer.concat(errChunks).toString('utf8'),
          code,
          timedOut,
          wallTimedOut,
          aborted: signal.aborted,
        });
      })().catch(reject);
    });
  });
}

/** The bash tool's one definition; the sandboxed variant carries the
 *  same name and description so the model sees one tool either way. */
export const BASH_DEFINITION = {
  name: 'bash',
  description: `Execute a bash command in the working directory. Returns stdout and stderr, truncated to the last ${MAX_LINES} lines or ${MAX_BYTES / 1000}KB. Optionally provide a timeout in seconds.`,
  parameters: {
    type: 'object',
    properties: {
      command: { type: 'string', description: 'Bash command to execute' },
      timeout: { type: 'number', description: 'Timeout in seconds (optional)' },
    },
    required: ['command'],
  },
};

/** Maps an outcome onto the tool contract: nonzero exits become errors
 *  the model reads in words. */
export function shellResult(outcome: ShellOutcome, timeoutS?: number): string {
  const withStatus = (status: string) =>
    outcome.output ? `${outcome.output}\n\n${status}` : status;
  if (outcome.aborted) throw new Error(withStatus('Command aborted'));
  if (outcome.timedOut) {
    throw new Error(withStatus(`Command timed out after ${timeoutS} seconds`));
  }
  if (outcome.code !== 0) throw new Error(withStatus(`Command exited with code ${outcome.code}`));
  return outcome.output || '(no output)';
}

export function bashTool(cwd: string): Tool {
  return {
    definition: BASH_DEFINITION,
    mutating: true,
    outbound: false,
    async execute(args, run) {
      const { command, timeout } = args as { command: string; timeout?: number };
      const outcome = await executeShell({
        argv: [findBash(), '-c', command],
        cwd,
        timeoutS: timeout,
        signal: run.signal,
        onUpdate: run.onUpdate,
        file: run.file,
      });
      return shellResult(outcome, timeout);
    },
  };
}
