/**
 * The bash tool, following pi-agent-core's shape (MIT), implemented
 * natively. Always mutating: a shell command can do anything, so every
 * call passes the consent gate and none gains a durable allow.
 *
 * On Windows commands run through Git Bash; the WSL stub in System32 is
 * never used.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Tool } from '../types.ts';

/** Caps on returned output; the tail is what a shell user looks at. */
const MAX_LINES = 2000;
const MAX_BYTES = 50_000;
/** Raw capture buffer bound, trimmed from the front while running. */
const CAPTURE_BYTES = 400_000;

let bashPath: string | undefined;

function findBash(): string {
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

export function bashTool(cwd: string): Tool {
  return {
    definition: {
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
    },
    mutating: true,
    outbound: false,
    execute(args, signal, onUpdate) {
      const { command, timeout } = args as { command: string; timeout?: number };
      const shell = findBash();
      return new Promise((resolvePromise, reject) => {
        const child = spawn(shell, ['-c', command], {
          cwd,
          windowsHide: true,
          // A group of its own, so the whole tree dies with it.
          detached: process.platform !== 'win32',
        });

        const chunks: Buffer[] = [];
        let size = 0;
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
        child.stderr.on('data', collect);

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
        const timer =
          timeout !== undefined
            ? setTimeout(() => {
                timedOut = true;
                kill();
              }, timeout * 1000)
            : undefined;
        signal.addEventListener('abort', kill, { once: true });

        child.on('error', reject);
        child.on('close', (code) => {
          if (timer) clearTimeout(timer);
          if (updateTimer) clearTimeout(updateTimer);
          signal.removeEventListener('abort', kill);
          void (async () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            const clip = clipTail(raw);
            let output = clip.text;
            if (clip.clipped) {
              // The clipped remainder is still readable: spill the capture
              // to a temp file the read tool can page through.
              const spill = join(tmpdir(), `hearthscale-bash-${randomUUID()}.txt`);
              await writeFile(spill, raw);
              output += `\n[Full output: ${spill}]`;
            }
            const withStatus = (status: string) => (output ? `${output}\n\n${status}` : status);
            if (signal.aborted) reject(new Error(withStatus('Command aborted')));
            else if (timedOut)
              reject(new Error(withStatus(`Command timed out after ${timeout} seconds`)));
            else if (code !== 0) reject(new Error(withStatus(`Command exited with code ${code}`)));
            else resolvePromise(output || '(no output)');
          })();
        });
      });
    },
  };
}
