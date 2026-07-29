//! One daemon per device, per machine.
//!
//! Two daemons holding the same credentials fight: the broker's registry keeps
//! the newest socket and closes the older with 4000, the loser reconnects,
//! and they trade places forever (`SHORTCUTS.md` §8.2). The cheapest place to
//! stop that is before the second process gets going.
//!
//! Uses a kernel file lock (`flock` on Unix, `LockFileEx` on Windows), not a
//! bare pid file, because **the kernel releases it**. A pid file left behind by
//! a `SIGKILL` or a panic locks the user out of their own app until they find
//! and delete it, which is a worse failure than the one being prevented. The
//! pid is written into the file too, but only so the error message can name
//! the process — it is never what decides the outcome.
//!
//! The lock is keyed by **device id, not data directory**. Two instances
//! pointed at different `--data-dir`s still read the same credential-store
//! token, so keying on the directory would leave exactly the collision this
//! exists to prevent.

use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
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

/// One non-blocking attempt at the exclusive lock, so `acquire` can tell
/// "someone else holds it" apart from a real I/O failure on both platforms
/// without leaning on platform-specific `ErrorKind` mappings.
enum LockAttempt {
    Acquired,
    Contended,
    Failed(std::io::Error),
}

/// Held for as long as the daemon runs. Dropping it — or the process exiting
/// for any reason, including `SIGKILL`/`TerminateProcess` — releases the lock.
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

        match try_lock_exclusive(&file) {
            LockAttempt::Acquired => {}
            LockAttempt::Contended => {
                return Err(LockError::AlreadyRunning { pid: read_pid(&mut file) });
            }
            LockAttempt::Failed(source) => {
                return Err(LockError::Io { path: path.to_owned(), source });
            }
        }

        // Keep this descriptor out of any child we spawn. The daemon starts
        // `llama-server` while holding this lock, and a lock inherited by the
        // sidecar bites precisely when it hurts most: a hard kill leaves an
        // orphaned engine (§8.19), the orphan would hold the lock, the next
        // start would be refused as "already running" — and the sweep that
        // reaps orphans runs *after* the lock is taken, so it could never run.
        // The app would never start again without a reboot.
        mark_uninheritable(&file);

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

#[cfg(unix)]
fn try_lock_exclusive(file: &File) -> LockAttempt {
    use std::os::unix::io::AsRawFd;

    // SAFETY: `file` owns a valid descriptor for the duration of the call.
    let rc = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
    if rc == 0 {
        return LockAttempt::Acquired;
    }
    let error = std::io::Error::last_os_error();
    if error.kind() == std::io::ErrorKind::WouldBlock {
        LockAttempt::Contended
    } else {
        LockAttempt::Failed(error)
    }
}

/// Windows file locks are byte-range and **mandatory** — a locked range blocks
/// the loser's reads, and the loser must still read the pid at offset 0 for
/// its error message. So the lock covers one byte at an offset far past any
/// data this file will ever hold, leaving the pid readable while the lock
/// itself keeps the exclusivity guarantee. Like `flock`, the kernel releases
/// it when the last handle closes, however the process dies.
#[cfg(windows)]
const LOCK_BYTE_OFFSET: u64 = 0xFFFF_FFFF_0000_0000;

#[cfg(windows)]
fn try_lock_exclusive(file: &File) -> LockAttempt {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Foundation::ERROR_LOCK_VIOLATION;
    use windows_sys::Win32::Storage::FileSystem::{
        LockFileEx, LOCKFILE_EXCLUSIVE_LOCK, LOCKFILE_FAIL_IMMEDIATELY,
    };
    use windows_sys::Win32::System::IO::OVERLAPPED;

    let mut overlapped: OVERLAPPED = unsafe { std::mem::zeroed() };
    overlapped.Anonymous.Anonymous.Offset = LOCK_BYTE_OFFSET as u32;
    overlapped.Anonymous.Anonymous.OffsetHigh = (LOCK_BYTE_OFFSET >> 32) as u32;

    // SAFETY: `file` owns a valid handle; `overlapped` outlives the call and
    // the handle is synchronous, so `LockFileEx` completes before returning.
    let ok = unsafe {
        LockFileEx(
            file.as_raw_handle(),
            LOCKFILE_EXCLUSIVE_LOCK | LOCKFILE_FAIL_IMMEDIATELY,
            0,
            1,
            0,
            &mut overlapped,
        )
    };
    if ok != 0 {
        return LockAttempt::Acquired;
    }
    let error = std::io::Error::last_os_error();
    if error.raw_os_error() == Some(ERROR_LOCK_VIOLATION as i32) {
        LockAttempt::Contended
    } else {
        LockAttempt::Failed(error)
    }
}

/// Unix: set `FD_CLOEXEC` so the descriptor closes in any child we exec. Rust
/// already opens files `O_CLOEXEC`, so this is belt and braces — but `flock`
/// attaches to the open file *description*, which a child inherits, and the
/// failure that guards against is severe enough to state outright rather than
/// inherit from a default.
#[cfg(unix)]
fn mark_uninheritable(file: &File) {
    use std::os::unix::io::AsRawFd;

    // SAFETY: `file` owns a valid descriptor.
    unsafe {
        let flags = libc::fcntl(file.as_raw_fd(), libc::F_GETFD);
        if flags >= 0 {
            libc::fcntl(file.as_raw_fd(), libc::F_SETFD, flags | libc::FD_CLOEXEC);
        }
    }
}

/// Windows: handles are created non-inheritable unless explicitly marked, and
/// `std::process::Command` passes only stdio handles to children — so the
/// guarantee holds by default. The inheritance test below pins it rather than
/// trusting this comment.
#[cfg(windows)]
fn mark_uninheritable(_file: &File) {}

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

        // Retried, for a reason worth knowing. On Unix, `fork` duplicates the
        // descriptor table, so between another thread's `fork` and its `exec`
        // the child transiently shares this descriptor — and `flock` outlives
        // our own close while it does. `FD_CLOEXEC` shuts that window at
        // `exec`, but cannot shut it before. Other tests in this binary spawn
        // processes, so a bare re-acquire here fails a few times in thirty.
        // Production never sees it: the daemon takes this lock once at
        // startup, not in a loop beside a spawning thread. (No `fork` exists
        // on Windows, but the retry costs nothing there.)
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
    /// hard-killed daemon leaves an orphan holding the lock and the app never
    /// starts again.
    #[cfg(unix)]
    #[test]
    fn the_lock_is_not_inherited_by_child_processes() {
        use std::os::unix::io::AsRawFd;

        let dir = tempfile::tempdir().unwrap();
        let lock = InstanceLock::acquire(&InstanceLock::path_for(dir.path(), Uuid::nil())).unwrap();

        // SAFETY: the lock owns this descriptor for the duration of the call.
        let flags = unsafe { libc::fcntl(lock._file.as_raw_fd(), libc::F_GETFD) };
        assert!(flags >= 0, "F_GETFD failed");
        assert!(
            flags & libc::FD_CLOEXEC != 0,
            "the lock descriptor must not survive into an exec'd child"
        );
    }

    /// The same guarantee, proved the Windows way: the handle must not be
    /// marked inheritable, or a spawned `llama-server` would keep the lock
    /// alive after the daemon died.
    #[cfg(windows)]
    #[test]
    fn the_lock_is_not_inherited_by_child_processes() {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Foundation::GetHandleInformation;
        use windows_sys::Win32::Foundation::HANDLE_FLAG_INHERIT;

        let dir = tempfile::tempdir().unwrap();
        let lock = InstanceLock::acquire(&InstanceLock::path_for(dir.path(), Uuid::nil())).unwrap();

        let mut flags: u32 = 0;
        // SAFETY: the lock owns this handle for the duration of the call.
        let ok = unsafe { GetHandleInformation(lock._file.as_raw_handle(), &mut flags) };
        assert!(ok != 0, "GetHandleInformation failed");
        assert!(
            flags & HANDLE_FLAG_INHERIT == 0,
            "the lock handle must not be inheritable by spawned children"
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
