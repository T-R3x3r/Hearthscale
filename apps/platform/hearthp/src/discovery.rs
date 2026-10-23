//! The discovery file, `<data>/hearthp.json`: how a client on this machine
//! finds the running daemon. Written last at boot, removed at close, and
//! never holding a token.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use contract::names::DISCOVERY_FILE;
use contract::surface::DiscoveryFile;

fn discovery_path(data_root: &Path) -> PathBuf {
    data_root.join(DISCOVERY_FILE)
}

/// Reads the discovery file; a file whose pid is dead is treated as
/// absent. The caller still compares `instanceId` and `api` against
/// `GET /hello` before using the port.
pub fn read_discovery(data_root: &Path) -> Option<DiscoveryFile> {
    let text = fs::read_to_string(discovery_path(data_root)).ok()?;
    let file: DiscoveryFile = serde_json::from_str(&text).ok()?;
    pid_alive(file.pid).then_some(file)
}

pub fn write_discovery(data_root: &Path, file: &DiscoveryFile) -> io::Result<()> {
    let mut text = serde_json::to_string_pretty(file)?;
    text.push('\n');
    fs::write(discovery_path(data_root), text)
}

pub fn remove_discovery(data_root: &Path) -> io::Result<()> {
    match fs::remove_file(discovery_path(data_root)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// Who holds a busy data root, for the refusal a second start prints.
pub fn describe_holder(data_root: &Path) -> String {
    let shown = data_root.display();
    match read_discovery(data_root) {
        Some(file) => format!(
            "another hearthp (pid {}, port {}) holds {shown}",
            file.pid, file.port
        ),
        None => format!("another process holds {shown}"),
    }
}

#[cfg(windows)]
fn pid_alive(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    // SAFETY: the handle is checked before use and closed once read.
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return false;
        }
        let mut code = 0u32;
        let read = GetExitCodeProcess(handle, &mut code);
        CloseHandle(handle);
        read != 0 && code == STILL_ACTIVE as u32
    }
}

#[cfg(unix)]
fn pid_alive(pid: u32) -> bool {
    // SAFETY: signal 0 delivers nothing; it only checks the process exists.
    unsafe { libc::kill(pid as libc::pid_t, 0) == 0 }
}
