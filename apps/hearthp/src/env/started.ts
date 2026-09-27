/**
 * When an operating-system process started, as a string that stays the
 * same for that process and differs for a later one that reuses its id:
 * the process's creation time in ticks on Windows, its start time since
 * boot from `/proc` on Linux, and its start as `ps` writes it elsewhere.
 * Null when no process runs under the id.
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const run = (file: string, args: string[]): Promise<string | null> =>
  new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 15_000 }, (error, stdout) =>
      resolve(error ? null : stdout.trim() || null),
    );
  });

export async function startTimeOf(pid: number): Promise<string | null> {
  if (process.platform === 'win32') {
    return run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks`,
    ]);
  }
  if (process.platform === 'linux') {
    try {
      const stat = await readFile(`/proc/${pid}/stat`, 'utf8');
      // The fields after the command name, which is in parentheses and
      // may hold spaces; the start time is the twenty-second field.
      return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] ?? null;
    } catch {
      return null;
    }
  }
  return run('ps', ['-o', 'lstart=', '-p', String(pid)]);
}
