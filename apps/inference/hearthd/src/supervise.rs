//! Children die with the daemon. On Windows every engine child joins one
//! job object that kills its members when the daemon's handle closes; on
//! Unix every engine child leads a process group of its own, so ending it
//! ends the per-model processes the router spawns under it. On every
//! platform each child's pid is recorded in `children.json` and, at the
//! next start, a recorded pid that still runs an engine binary is killed
//! before anything else is spawned, so a daemon killed hard leaves no
//! `llama-server` holding the device.

use std::path::PathBuf;
use std::process::Child;

/// Windows gives a console child of a windowed process a console window of
/// its own unless the spawn forbids one; the daemon runs inside the
/// windowed Server, so every child it starts is spawned with this flag.
#[cfg(windows)]
const NO_WINDOW: u32 = windows_sys::Win32::System::Threading::CREATE_NO_WINDOW;

fn file() -> PathBuf {
    crate::paths::data_dir().join("children.json")
}

fn read() -> Vec<u32> {
    std::fs::read_to_string(file())
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn write(pids: &[u32]) {
    if let Err(e) = std::fs::write(file(), serde_json::to_string(pids).expect("pids serialise")) {
        tracing::error!("writing children.json failed: {e}");
    }
}

/// The executable name a pid runs, or none when it does not run.
fn image_of(pid: u32) -> Option<String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let out = std::process::Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"])
            .creation_flags(NO_WINDOW)
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&out.stdout);
        let line = text.lines().find(|l| l.starts_with('"'))?;
        Some(line.trim_start_matches('"').split('"').next()?.to_lowercase())
    }
    #[cfg(not(windows))]
    {
        let out = std::process::Command::new("ps")
            .args(["-p", &pid.to_string(), "-o", "comm="])
            .output()
            .ok()?;
        let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
        (!name.is_empty()).then_some(name)
    }
}

/// Ends a spawned engine child.
#[cfg(windows)]
pub fn kill(pid: u32) {
    use std::os::windows::process::CommandExt;
    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/PID", &pid.to_string()])
        .creation_flags(NO_WINDOW)
        .output();
}

/// Ends a spawned engine child and the process group it leads.
#[cfg(unix)]
pub fn kill(pid: u32) {
    let _ = std::process::Command::new("kill")
        .args(["-9", &format!("-{pid}")])
        .output();
}

/// Prepares an engine spawn. Windows binds the child to the job object
/// once it exists, so the spawn itself only keeps the console window away.
#[cfg(windows)]
pub fn group(command: &mut std::process::Command) {
    use std::os::windows::process::CommandExt;
    command.creation_flags(NO_WINDOW);
}

/// Prepares a one-shot engine run whose output is read back.
#[cfg(windows)]
pub fn hidden(command: &mut tokio::process::Command) {
    command.creation_flags(NO_WINDOW);
}

/// Prepares a one-shot engine run whose output is read back.
#[cfg(unix)]
pub fn hidden(_command: &mut tokio::process::Command) {}

/// Prepares an engine spawn: the child leads a process group of its own,
/// so one signal reaches the processes it spawns in turn.
#[cfg(unix)]
pub fn group(command: &mut std::process::Command) {
    use std::os::unix::process::CommandExt;
    command.process_group(0);
}

/// Kills every recorded child that still runs an engine binary, then
/// empties the record.
pub fn sweep() {
    for pid in read() {
        if let Some(image) = image_of(pid) {
            if image.starts_with("llama-server") || image.starts_with("sd-cli") {
                tracing::warn!("sweeping stray engine child {image} (pid {pid})");
                kill(pid);
            }
        }
    }
    write(&[]);
}

/// Records a spawned engine child and, on Windows, binds it to the job.
pub fn adopt(child: &Child) {
    let mut pids = read();
    pids.push(child.id());
    write(&pids);
    #[cfg(windows)]
    job::assign(child);
}

/// Forgets a child that has exited.
pub fn release(pid: u32) {
    let pids: Vec<u32> = read().into_iter().filter(|p| *p != pid).collect();
    write(&pids);
}

#[cfg(windows)]
mod job {
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use std::sync::OnceLock;

    use windows_sys::Win32::Foundation::HANDLE;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    struct Job(HANDLE);
    unsafe impl Send for Job {}
    unsafe impl Sync for Job {}

    static JOB: OnceLock<Job> = OnceLock::new();

    /// The one job object, created on first use with kill-on-close, so
    /// the members die when this process ends however it ends.
    fn job() -> HANDLE {
        JOB.get_or_init(|| unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                &limits as *const _ as *const std::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            Job(handle)
        })
        .0
    }

    pub fn assign(child: &Child) {
        unsafe {
            AssignProcessToJobObject(job(), child.as_raw_handle() as HANDLE);
        }
    }
}
