import type { ChildProcess } from 'node:child_process';

/** Ends the process group a child spawned `detached` leads: a SIGKILL to
 *  the group, which reaches everything the child started. */
export function killGroup(child: ChildProcess): Promise<void> {
  const pid = child.pid;
  if (pid === undefined || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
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
