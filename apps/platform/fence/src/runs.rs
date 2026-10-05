//! One argv run to its end: the combined output kept within a bound and
//! its tail clipped to the caller's cap, a wall, and the whole process
//! tree killed when the wall ends it. On Windows commands run through Git
//! Bash; the WSL stub in System32 is never used.

use std::collections::VecDeque;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::OnceLock;
use std::time::Duration;

use tokio::io::AsyncReadExt;
use tokio::process::Command;

/// The raw capture kept while a run streams; the front is dropped past it.
const CAPTURE_BYTES: usize = 400_000;

/// A process started with no console window of its own.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// The bash every command runs through.
pub fn find_bash() -> Result<PathBuf, String> {
    static BASH: OnceLock<PathBuf> = OnceLock::new();
    if let Some(found) = BASH.get() {
        return Ok(found.clone());
    }
    let found = locate_bash()
        .ok_or("no bash shell was found; install Git for Windows or add bash to PATH")?;
    Ok(BASH.get_or_init(|| found).clone())
}

#[cfg(windows)]
fn locate_bash() -> Option<PathBuf> {
    let git = |var: &str| {
        std::env::var_os(var).map(|dir| PathBuf::from(dir).join("Git").join("bin").join("bash.exe"))
    };
    let path = std::env::var("PATH").unwrap_or_default();
    let on_path = path
        .split(';')
        .filter(|dir| {
            let lower = dir.to_lowercase();
            !dir.is_empty()
                && !lower.contains("\\windows\\system32")
                && !lower.contains("\\windows\\sysnative")
        })
        .map(|dir| PathBuf::from(dir).join("bash.exe"));
    [git("ProgramFiles"), git("ProgramFiles(x86)")]
        .into_iter()
        .flatten()
        .chain(on_path)
        .find(|candidate| candidate.exists())
}

#[cfg(not(windows))]
fn locate_bash() -> Option<PathBuf> {
    Some(PathBuf::from("/bin/bash"))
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

/// The last lines of a capture within `max_bytes`, CRLF normalised first,
/// and whether any were left out.
pub fn clip_tail(raw: &str, max_bytes: usize) -> (String, bool) {
    let normal = raw.replace("\r\n", "\n");
    let lines: Vec<&str> = normal
        .strip_suffix('\n')
        .unwrap_or(&normal)
        .split('\n')
        .collect();
    let mut start = 0;
    let mut size = 0;
    for i in (0..lines.len()).rev() {
        size += lines[i].len() + 1;
        if size > max_bytes {
            start = i + 1;
            break;
        }
    }
    let count = lines.len();
    if start >= count {
        let last = lines[count - 1].as_bytes();
        let tail = String::from_utf8_lossy(&last[last.len().saturating_sub(max_bytes)..]);
        let kb = (max_bytes as f64 / 1000.0).round();
        return (
            format!(
                "{}\n\n[Showing the last {kb} KB of one output line of {count} lines.]",
                tail.trim_start_matches('\u{FFFD}')
            ),
            true,
        );
    }
    let text = lines[start..].join("\n");
    if start == 0 {
        return (text, false);
    }
    (
        format!(
            "{text}\n\n[Showing the last {} of {count} output lines.]",
            count - start
        ),
        true,
    )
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
/// outcome, not an error.
pub async fn run(
    argv: &[String],
    env: &[(OsString, OsString)],
    cwd: &Path,
    wall: Duration,
    max_bytes: usize,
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
    let (mut out_open, mut err_open) = (true, true);
    let mut out_buf = [0u8; 8192];
    let mut err_buf = [0u8; 8192];
    while out_open || err_open {
        tokio::select! {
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
        }
    }
    let status = child.wait().await?;
    Ok(RunOutcome {
        output: clip_tail(&combined.text(), max_bytes).0,
        stderr: errors.text(),
        code: status.code(),
        wall_timed_out,
    })
}
