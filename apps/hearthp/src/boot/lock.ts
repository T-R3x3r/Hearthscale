/**
 * The data-root lock: an exclusive open handle held for the process
 * lifetime, not a pid in a file, because Windows reuses pids and the store
 * rests on one writer. The handle is a SQLite database opened in exclusive
 * locking mode: the OS releases the lock when the process dies, so a stale
 * lock cannot exist.
 */
import { DatabaseSync } from 'node:sqlite';

export class DataRootBusyError extends Error {
  constructor(readonly holder: string) {
    super(`data-root-busy: ${holder}`);
    this.name = 'DataRootBusyError';
  }
}

export interface DataRootLock {
  release(): void;
}

/** Takes the lock or throws `DataRootBusyError` at once; it never waits. */
export function acquireDataRootLock(file: string, holder: string): DataRootLock {
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout = 0');
    db.exec('PRAGMA locking_mode = EXCLUSIVE');
    // The exclusive lock is taken on the first write and, under exclusive
    // locking mode, held until the connection closes.
    db.exec('CREATE TABLE IF NOT EXISTS lock (unused INTEGER)');
    db.exec('BEGIN EXCLUSIVE; COMMIT');
  } catch {
    db.close();
    throw new DataRootBusyError(holder);
  }
  return {
    release() {
      db.close();
    },
  };
}
