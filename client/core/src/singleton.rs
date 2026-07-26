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

        // Close this descriptor in any child we exec. Rust already opens files
        // `O_CLOEXEC`, so this is belt and braces — but the failure it guards
        // against is severe enough to be worth stating outright rather than
        // inheriting from a default.
        //
        // The daemon spawns `llama-server` while holding this lock. `flock` is
        // attached to the open file *description*, which a child inherits, so a
        // sidecar that kept this descriptor would keep the lock alive after the
        // daemon died. That bites precisely when it hurts most: a `SIGKILL`
        // leaves an orphaned engine (§8.19), the orphan would hold the lock,
        // the next start would be refused as "already running" — and the sweep
        // that reaps orphans runs *after* the lock is taken, so it could never
        // run. The app would never start again without a reboot.
        //
        // SAFETY: `file` owns a valid descriptor.
        unsafe {
            let flags = libc::fcntl(file.as_raw_fd(), libc::F_GETFD);
            if flags >= 0 {
                libc::fcntl(file.as_raw_fd(), libc::F_SETFD, flags | libc::FD_CLOEXEC);
            }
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

    /// The lock's descriptor. Exposed so the `FD_CLOEXEC` guarantee above can
    /// be asserted rather than assumed.
    #[cfg(test)]
    fn raw_fd(&self) -> std::os::unix::io::RawFd {
        self._file.as_raw_fd()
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

        // Retried, for a reason worth knowing. `fork` duplicates the descriptor
        // table, so between another thread's `fork` and its `exec` the child
        // transiently shares this descriptor — and `flock` outlives our own
        // close while it does. `FD_CLOEXEC` shuts that window at `exec`, but
        // cannot shut it before. Other tests in this binary spawn processes, so
        // a bare re-acquire here fails a few times in thirty. Production never
        // sees it: the daemon takes this lock once at startup, not in a loop
        // beside a spawning thread.
        assert!(retry_acquire(&path).is_some(), "the lock must become available once released");
    }

    /// Try for up to two seconds. See the comment above for what makes this
    /// necessary and why it is not a defect in the lock.
    fn retry_acquire(path: &Path) -> Option<InstanceLock> {
        for _ in 0..40 {
            if let Ok(lock) = InstanceLock::acquire(path) {
                return Some(lock);
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        None
    }

    /// Pins the guarantee the module docs describe: if this ever regresses, a
    /// `SIGKILL`ed daemon leaves an orphan holding the lock and the app never
    /// starts again.
    #[test]
    fn the_lock_is_not_inherited_by_child_processes() {
        let dir = tempfile::tempdir().unwrap();
        let lock = InstanceLock::acquire(&InstanceLock::path_for(dir.path(), Uuid::nil())).unwrap();

        // SAFETY: the lock owns this descriptor for the duration of the call.
        let flags = unsafe { libc::fcntl(lock.raw_fd(), libc::F_GETFD) };
        assert!(flags >= 0, "F_GETFD failed");
        assert!(
            flags & libc::FD_CLOEXEC != 0,
            "the lock descriptor must not survive into an exec'd child"
        );
    }

    /// The property a pid file cannot give you: no manual cleanup after a crash.
    #[test]
    fn the_lock_survives_its_file_being_left_behind() {
        let dir = tempfile::tempdir().unwrap();
        let path = InstanceLock::path_for(dir.path(), Uuid::nil());

        drop(InstanceLock::acquire(&path).unwrap());
        assert!(path.exists(), "the file is deliberately left in place");

        // Retried for the fork-window reason documented in
        // `a_second_acquire_is_refused_while_the_first_is_held`.
        assert!(retry_acquire(&path).is_some(), "a stale file must not lock the user out");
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
