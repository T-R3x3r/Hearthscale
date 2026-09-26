/**
 * The end of a child this process started and of every process under it:
 * `taskkill /T /F` on Windows; elsewhere a SIGKILL to the process group
 * the child leads, which a child spawned `detached` does.
 */
import { spawn, type ChildProcess } from 'node:child_process';

/** Whether a child is spawned as the leader of its own process group, so
 *  `killTree` reaches everything it starts. */
export const LEADS_GROUP = process.platform !== 'win32';

/** Kills the child's tree; resolves once the kill has been carried out. */
export function killTree(child: ChildProcess): Promise<void> {
  const pid = child.pid;
  if (pid === undefined || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  if (process.platform === 'win32') {
    return new Promise((resolve) => {
      const taskkill = spawn('taskkill', ['/T', '/F', '/PID', String(pid)], {
        stdio: 'ignore',
        windowsHide: true,
      });
      taskkill.once('exit', () => resolve());
      taskkill.once('error', (e) => {
        console.log(`taskkill of ${pid} failed: ${e.message}`);
        resolve();
      });
    });
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (e) {
    // A group that has already gone has nothing left to kill.
    if ((e as NodeJS.ErrnoException).code !== 'ESRCH') {
      console.log(`killing the group of ${pid} failed: ${(e as Error).message}`);
    }
  }
  return Promise.resolve();
}
