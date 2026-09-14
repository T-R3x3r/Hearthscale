//! The payload's silent run, and the hand over to the program it installed.

use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;
use std::thread::sleep;
use std::time::Duration;

use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowThreadProcessId, IsWindowVisible,
};

/// Runs the package into the folder. `/S` performs every section it
/// carries — the tree, the uninstall entry, the shortcuts, the PATH — and
/// starts nothing, which is why the hand over below is ours. NSIS reads
/// `/D=` only as the last argument and only unquoted, spaces included, so
/// it goes on the line raw.
pub fn install(package: &Path, directory: &Path) -> Result<(), String> {
    let status = Command::new(package)
        .arg("/S")
        .raw_arg(format!("/D={}", directory.display()))
        .status()
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err(format!("it exited with {status}"));
    }
    Ok(())
}

/// Starts the installed program and returns once its first window is up, so
/// the desktop is never bare between the two.
pub fn hand_over(program: &Path) -> Result<(), String> {
    let mut child = Command::new(program).spawn().map_err(|e| e.to_string())?;
    loop {
        if has_window(child.id()) {
            return Ok(());
        }
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            return Err(format!("it exited with {status} before its window opened"));
        }
        sleep(Duration::from_millis(150));
    }
}

struct Search {
    process: u32,
    found: bool,
}

fn has_window(process: u32) -> bool {
    let mut search = Search {
        process,
        found: false,
    };
    unsafe { EnumWindows(Some(visit), &mut search as *mut Search as LPARAM) };
    search.found
}

unsafe extern "system" fn visit(window: HWND, param: LPARAM) -> BOOL {
    let search = &mut *(param as *mut Search);
    let mut process = 0u32;
    GetWindowThreadProcessId(window, &mut process);
    if process == search.process && IsWindowVisible(window) != 0 {
        search.found = true;
        return 0;
    }
    1
}
