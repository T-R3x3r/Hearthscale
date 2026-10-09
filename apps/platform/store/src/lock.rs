//! The data-root lock: an exclusive open handle held for the process
//! lifetime, not a pid in a file, because Windows reuses pids and the store
//! rests on one writer. The handle is a SQLite database opened in exclusive
//! locking mode: the OS releases the lock when the process dies, so a stale
//! lock cannot exist.

use std::fmt;
use std::path::Path;

use rusqlite::Connection;

/// Another process holds the data root; `holder` says who, in words.
#[derive(Debug)]
pub struct DataRootBusy {
    pub holder: String,
}

impl fmt::Display for DataRootBusy {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "data-root-busy: {}", self.holder)
    }
}

impl std::error::Error for DataRootBusy {}

pub struct DataRootLock {
    db: Connection,
}

impl DataRootLock {
    /// Takes the lock or refuses at once; it never waits.
    pub fn acquire(file: &Path, holder: String) -> Result<DataRootLock, DataRootBusy> {
        let busy = || DataRootBusy {
            holder: holder.clone(),
        };
        let db = Connection::open(file).map_err(|_| busy())?;
        // The exclusive lock is taken on the first write and, under
        // exclusive locking mode, held until the connection closes.
        db.execute_batch(
            "PRAGMA busy_timeout = 0;
             PRAGMA locking_mode = EXCLUSIVE;
             CREATE TABLE IF NOT EXISTS lock (unused INTEGER);
             BEGIN EXCLUSIVE; COMMIT;",
        )
        .map_err(|_| busy())?;
        Ok(DataRootLock { db })
    }

    pub fn release(self) {
        drop(self.db);
    }
}
