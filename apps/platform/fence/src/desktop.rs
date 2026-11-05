//! A desktop of one command's own on Windows. A container on the person's
//! desktop can read their screen; on its own desktop it has nothing to read. A
//! process takes the desktop it starts on from its parent's start, so this
//! program starts itself again there, and the container follows.

use std::ffi::{OsStr, OsString};
use std::os::windows::ffi::OsStrExt;
use std::ptr::{null, null_mut};

use windows_sys::Win32::Foundation::{CloseHandle, GENERIC_ALL, GetLastError};
use windows_sys::Win32::Security::Authorization::{
    ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1,
};
use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
use windows_sys::Win32::System::StationsAndDesktops::{CloseDesktop, CreateDesktopW};
use windows_sys::Win32::System::Threading::{
    CreateProcessW, GetExitCodeProcess, INFINITE, PROCESS_INFORMATION, STARTUPINFOW,
    WaitForSingleObject,
};

/// What the second start of this program is told.
pub const ON_DESKTOP: &str = "on-desktop";

/// Every container of the person's may enter the desktop, at its low integrity.
const ACCESS: &str = "D:(A;;GA;;;WD)(A;;GA;;;AC)S:(ML;;NW;;;LW)";

fn wide(text: impl AsRef<OsStr>) -> Vec<u16> {
    text.as_ref().encode_wide().chain([0]).collect()
}

/// Starts this program again on a new desktop, and answers its exit code.
pub fn rerun(job: &OsStr) -> Result<i32, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let failed = |what: &str| format!("{what}: error {}", unsafe { GetLastError() });
    let name = format!("hearthscale-{}", std::process::id());
    let mut line = OsString::from("\"");
    line.push(&exe);
    line.push("\" \"");
    line.push(job);
    line.push(format!("\" {ON_DESKTOP}"));
    let mut line = wide(line);
    let mut place = wide(format!("WinSta0\\{name}"));
    // SAFETY: every pointer is to a live local or null where the call takes
    // null, the wide strings end in a zero, and the descriptor stays allocated
    // for the program's short life.
    unsafe {
        let mut descriptor = null_mut();
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(
            wide(ACCESS).as_ptr(),
            SDDL_REVISION_1,
            &mut descriptor,
            null_mut(),
        ) == 0
        {
            return Err(failed("the desktop's access"));
        }
        let attributes = SECURITY_ATTRIBUTES {
            nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: descriptor,
            bInheritHandle: 0,
        };
        let desktop = CreateDesktopW(
            wide(&name).as_ptr(),
            null(),
            null(),
            0,
            GENERIC_ALL,
            &attributes,
        );
        if desktop.is_null() {
            return Err(failed("a desktop for the command"));
        }
        let mut startup: STARTUPINFOW = std::mem::zeroed();
        startup.cb = size_of::<STARTUPINFOW>() as u32;
        startup.lpDesktop = place.as_mut_ptr();
        let mut process: PROCESS_INFORMATION = std::mem::zeroed();
        if CreateProcessW(
            null(),
            line.as_mut_ptr(),
            null(),
            null(),
            1,
            0,
            null(),
            null(),
            &startup,
            &mut process,
        ) == 0
        {
            return Err(failed("the command's start"));
        }
        WaitForSingleObject(process.hProcess, INFINITE);
        let mut code = 0u32;
        let read = GetExitCodeProcess(process.hProcess, &mut code);
        CloseHandle(process.hProcess);
        CloseHandle(process.hThread);
        CloseDesktop(desktop);
        if read == 0 {
            return Err(failed("the command's exit"));
        }
        Ok(code as i32)
    }
}
