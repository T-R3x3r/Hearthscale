//! When an operating-system process started, as a string that stays the
//! same for that process and differs for a later one that reuses its id:
//! its creation time in .NET ticks on Windows, its start time since boot
//! from `/proc` on Linux, and its start as `ps` writes it elsewhere. None
//! when no process runs under the id.

/// The ticks from 0001-01-01 to 1601-01-01, where a FILETIME counts from.
#[cfg(windows)]
const TICKS_TO_FILETIME: u64 = 504_911_232_000_000_000;

#[cfg(windows)]
pub fn started_at(pid: u32) -> Option<String> {
    use windows_sys::Win32::Foundation::{CloseHandle, FILETIME};
    use windows_sys::Win32::System::Threading::{
        GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    let empty = || FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    let (mut created, mut exited, mut kernel, mut user) = (empty(), empty(), empty(), empty());
    // SAFETY: the handle is checked before use and closed after; the times
    // are written into locals that outlive the call.
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let read = GetProcessTimes(process, &mut created, &mut exited, &mut kernel, &mut user);
        CloseHandle(process);
        if read == 0 {
            return None;
        }
    }
    let filetime = (u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime);
    Some((filetime + TICKS_TO_FILETIME).to_string())
}

#[cfg(target_os = "linux")]
pub fn started_at(pid: u32) -> Option<String> {
    let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    // The fields after the command name, which is in parentheses and may
    // hold spaces; the start time is the twenty-second field.
    let rest = stat.get(stat.rfind(')')? + 2..)?;
    rest.split(' ').nth(19).map(String::from)
}

#[cfg(all(unix, not(target_os = "linux")))]
pub fn started_at(pid: u32) -> Option<String> {
    let out = std::process::Command::new("ps")
        .args(["-o", "lstart=", "-p", &pid.to_string()])
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !text.is_empty()).then_some(text)
}
