//! One argv run to its end: the combined output kept within a bound and
//! its tail clipped to the caller's cap, a wall, and the whole process
//! tree killed when the wall ends it. On Windows commands run through the
//! shell that ships with Hearthscale; the WSL stub in System32 is never used.

use std::collections::VecDeque;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::OnceLock;
use std::time::Duration;

use ports::CancellationToken;
use tokio::io::AsyncReadExt;
use tokio::process::Command;

/// The raw capture kept while a run streams; the front is dropped past it.
const CAPTURE_BYTES: usize = 400_000;

/// A process started with no console window of its own.
#[cfg(windows)]
pub(crate) const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// The bash every command runs through.
pub fn find_bash() -> Result<PathBuf, String> {
    static BASH: OnceLock<PathBuf> = OnceLock::new();
    if let Some(found) = BASH.get() {
        return Ok(found.clone());
    }
    let found = locate_bash()?;
    Ok(BASH.get_or_init(|| found).clone())
}

/// The `git` this program runs itself: on Windows the one in the shell that
/// ships, which every person has, and elsewhere the computer's.
pub fn git_program() -> Result<PathBuf, String> {
    #[cfg(windows)]
    return Ok(shell_root()?.join("ucrt64").join("bin").join("git.exe"));
    #[cfg(not(windows))]
    Ok(PathBuf::from("git"))
}

/// The shell that ships beside this program, whose runtime and programs are
/// built to start in a container.
#[cfg(windows)]
pub(crate) fn shell_root() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(crate::dirname(&exe).join("shell"))
}

#[cfg(windows)]
fn locate_bash() -> Result<PathBuf, String> {
    let bash = shell_root()?.join("usr").join("bin").join("bash.exe");
    if bash.is_file() {
        Ok(bash)
    } else {
        Err(format!(
            "the shell that ships with Hearthscale is missing: {}",
            bash.display()
        ))
    }
}

#[cfg(not(windows))]
fn locate_bash() -> Result<PathBuf, String> {
    Ok(PathBuf::from("/bin/bash"))
}

/// POSIX single-quoting, for an argv joined into one bash command.
pub fn shell_quote(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', "'\\''"))
}

/// Ends a process and every process under it: its tree on Windows, its
/// process group elsewhere, where every run starts one.
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid.to_string()])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }
    #[cfg(unix)]
    {
        let pid = pid as libc::pid_t;
        // SAFETY: kill takes plain integers and touches no memory.
        unsafe {
            if libc::kill(-pid, libc::SIGKILL) != 0 {
                libc::kill(pid, libc::SIGKILL);
            }
        }
    }
}

/// How a run ended.
#[derive(Debug)]
pub struct RunOutcome {
    /// The clipped combined output.
    pub output: String,
    /// The raw stderr tail, for callers that read refusals.
    pub stderr: String,
    pub code: Option<i32>,
    /// The wall ended the run.
    pub wall_timed_out: bool,
    /// The caller's stop ended the run.
    pub aborted: bool,
}

/// How often a run's output so far is handed to its watcher, at most.
const SNAPSHOT: Duration = Duration::from_millis(250);

/// What a run is stopped by and who hears its output while it runs.
pub struct Watch<'a> {
    pub stop: &'a CancellationToken,
    /// Hears the clipped output so far, at most once per snapshot window.
    pub on_update: Option<&'a (dyn Fn(String) + Send + Sync)>,
}

/// Chunks of output, the front dropped past the bound.
#[derive(Default)]
struct Capture {
    chunks: VecDeque<Vec<u8>>,
    size: usize,
}

impl Capture {
    fn push(&mut self, bytes: &[u8]) {
        self.chunks.push_back(bytes.to_vec());
        self.size += bytes.len();
        while self.size > CAPTURE_BYTES && self.chunks.len() > 1 {
            if let Some(front) = self.chunks.pop_front() {
                self.size -= front.len();
            }
        }
    }

    fn text(&self) -> String {
        String::from_utf8_lossy(&self.chunks.iter().flatten().copied().collect::<Vec<u8>>())
            .into_owned()
    }
}

/// Runs one argv to its end with exactly `env`; a nonzero exit is an
/// outcome, not an error. The stop kills the whole process tree.
pub async fn run(
    argv: &[String],
    env: &[(OsString, OsString)],
    cwd: &Path,
    wall: Duration,
    max_bytes: usize,
    watch: Watch<'_>,
) -> std::io::Result<RunOutcome> {
    let (program, args) = argv
        .split_first()
        .ok_or_else(|| std::io::Error::other("a run needs a program"))?;
    let mut command = Command::new(program);
    command
        .args(args)
        .current_dir(cwd)
        .env_clear()
        .envs(env.iter().map(|(k, v)| (k, v)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    #[cfg(unix)]
    command.process_group(0);
    let mut child = command.spawn()?;
    let pid = child.id();
    let (Some(mut out), Some(mut err)) = (child.stdout.take(), child.stderr.take()) else {
        return Err(std::io::Error::other("the run's output is not piped"));
    };
    let mut combined = Capture::default();
    let mut errors = Capture::default();
    let deadline = tokio::time::sleep(wall);
    tokio::pin!(deadline);
    let mut wall_timed_out = false;
    let mut aborted = watch.stop.is_cancelled();
    if aborted && let Some(pid) = pid {
        kill_tree(pid);
    }
    let snapshot = tokio::time::sleep(Duration::MAX);
    tokio::pin!(snapshot);
    let mut snapshot_armed = false;
    let (mut out_open, mut err_open) = (true, true);
    let mut out_buf = [0u8; 8192];
    let mut err_buf = [0u8; 8192];
    // A process can close its output and run on, so the wall and the stop
    // hold until it has exited, not only while its output is open.
    let status = loop {
        let open = out_open || err_open;
        tokio::select! {
            status = child.wait(), if !open => break status?,
            read = out.read(&mut out_buf), if out_open => match read {
                Ok(0) | Err(_) => out_open = false,
                Ok(n) => combined.push(&out_buf[..n]),
            },
            read = err.read(&mut err_buf), if err_open => match read {
                Ok(0) | Err(_) => err_open = false,
                Ok(n) => {
                    errors.push(&err_buf[..n]);
                    combined.push(&err_buf[..n]);
                }
            },
            _ = &mut deadline, if !wall_timed_out => {
                wall_timed_out = true;
                if let Some(pid) = pid {
                    kill_tree(pid);
                }
            }
            () = watch.stop.cancelled(), if !aborted => {
                aborted = true;
                if let Some(pid) = pid {
                    kill_tree(pid);
                }
            }
            () = &mut snapshot, if snapshot_armed && open => {
                snapshot_armed = false;
                if let Some(on_update) = watch.on_update {
                    on_update(toolkit::files::clip_tail(&combined.text(), max_bytes).0);
                }
            }
        }
        if watch.on_update.is_some() && !snapshot_armed && combined.size > 0 && open {
            snapshot_armed = true;
            snapshot
                .as_mut()
                .reset(tokio::time::Instant::now() + SNAPSHOT);
        }
    };
    Ok(RunOutcome {
        output: toolkit::files::clip_tail(&combined.text(), max_bytes).0,
        stderr: errors.text(),
        code: status.code(),
        wall_timed_out,
        aborted,
    })
}
