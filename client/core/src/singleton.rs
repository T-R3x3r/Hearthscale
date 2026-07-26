//! One daemon per device, per Mac.
//!
//! Two daemons holding the same credentials fight: the broker's registry keeps
//! the newest socket and closes the older with 4000, the loser reconnects,
//! and they trade places forever (`SHORTCUTS.md` §8.2). The cheapest place to
//! stop that is before the second process gets going.
//!
//! Uses `flock`, not a bare pid file, because **the kernel releases it**. A pid
//! file left behind by a `SIGKILL` or a panic locks the user out of their own
//! app until they find and delete it, which is a worse failure than the one
//! being prevented. The pid is written into the file too, but only so the error
//! message can name the process — it is never what decides the outcome.
//!
//! The lock is keyed by **device id, not data directory**. Two instances
//! pointed at different `--data-dir`s still read the same Keychain token, so
//! keying on the directory would leave exactly the collision this exists to
//! prevent.

use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::os::unix::io::AsRawFd;
use std::path::{Path, PathBuf};

use uuid::Uuid;

#[derive(Debug, thiserror::Error)]
pub enum LockError {
    #[error("another copy of Hearth is already running for this device{}", match .pid {
        Some(pid) => format!(" (pid {pid})"),
        None => String::new(),
    })]
    AlreadyRunning { pid: Option<u32> },
    #[error("cannot open lock file {path}: {source}")]
    Io { path: PathBuf, source: std::io::Error },
}

/// Held for as long as the daemon runs. Dropping it — or the process exiting
/// for any reason, including `SIGKILL` — releases the lock.
#[derive(Debug)]
pub struct InstanceLock {
    /// Never read; the lock lives as long as this descriptor is open.
    _file: File,
    path: PathBuf,
}

impl InstanceLock {
    /// Where a device's lock lives. Under the default application-support
    /// directory rather than `--data-dir`, for the reason in the module docs.
    pub fn path_for(base_dir: &Path, device_id: Uuid) -> PathBuf {
        base_dir.join("locks").join(format!("{device_id}.lock"))
    }

    /// Take the lock, or fail with [`LockError::AlreadyRunning`].
    pub fn acquire(path: &Path) -> Result<Self, LockError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|source| LockError::Io { path: parent.to_owned(), source })?;
        }

        let mut file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .truncate(false)
            .open(path)
            .map_err(|source| LockError::Io { path: path.to_owned(), source })?;

        // SAFETY: `file` owns a valid descriptor for the duration of the call.
        let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
        if rc != 0 {
            let error = std::io::Error::last_os_error();
            return if error.kind() == std::io::ErrorKind::WouldBlock {
                Err(LockError::AlreadyRunning { pid: read_pid(&mut file) })
            } else {
                Err(LockError::Io { path: path.to_owned(), source: error })
            };
        }

        // Diagnostic only — see the module docs.
        let _ = file.set_len(0);
        let _ = file.seek(SeekFrom::Start(0));
        let _ = write!(file, "{}", std::process::id());
        let _ = file.flush();

        Ok(Self { _file: file, path: path.to_owned() })
    }

    pub fn path(&self) -> &Path {
        &self.path
    }
}

fn read_pid(file: &mut File) -> Option<u32> {
    let mut contents = String::new();
    file.seek(SeekFrom::Start(0)).ok()?;
    file.read_to_string(&mut contents).ok()?;
    contents.trim().parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_acquire_is_refused_while_the_first_is_held() {
        let dir = tempfile::tempdir().unwrap();
        let path = InstanceLock::path_for(dir.path(), Uuid::nil());

        let first = InstanceLock::acquire(&path).expect("first instance takes the lock");

        let error = InstanceLock::acquire(&path).expect_err("second instance must be refused");
        assert!(matches!(error, LockError::AlreadyRunning { .. }), "got {error:?}");

        drop(first);
        InstanceLock::acquire(&path).expect("the lock is available once released");
    }

    /// The property a pid file cannot give you: no manual cleanup after a crash.
    #[test]
    fn the_lock_survives_its_file_being_left_behind() {
        let dir = tempfile::tempdir().unwrap();
        let path = InstanceLock::path_for(dir.path(), Uuid::nil());

        drop(InstanceLock::acquire(&path).unwrap());
        assert!(path.exists(), "the file is deliberately left in place");

        InstanceLock::acquire(&path).expect("a stale file must not lock the user out");
    }

    #[test]
    fn different_devices_do_not_block_each_other() {
        let dir = tempfile::tempdir().unwrap();
        let one = InstanceLock::acquire(&InstanceLock::path_for(dir.path(), Uuid::new_v4()))
            .expect("first device");
        let _two = InstanceLock::acquire(&InstanceLock::path_for(dir.path(), Uuid::new_v4()))
            .expect("a different device is a different lock");
        drop(one);
    }

    #[test]
    fn the_holder_records_its_pid_for_the_error_message() {
        let dir = tempfile::tempdir().unwrap();
        let path = InstanceLock::path_for(dir.path(), Uuid::nil());
        let _held = InstanceLock::acquire(&path).unwrap();

        match InstanceLock::acquire(&path) {
            Err(LockError::AlreadyRunning { pid }) => {
                assert_eq!(pid, Some(std::process::id()), "should name the running process");
            }
            other => panic!("expected AlreadyRunning, got {other:?}"),
        }
    }
}
