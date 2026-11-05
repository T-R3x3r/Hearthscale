//! One command in a container of Microsoft's MXC, as `hearthscale-fence`
//! starts it: the daemon writes the command's policy to a file of the run's
//! own folder, which names everything the container reaches. A killed
//! program ends its container, which dies with it.

use std::ffi::OsString;
#[cfg(any(windows, target_os = "linux"))]
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
#[cfg(any(windows, target_os = "linux"))]
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(any(windows, target_os = "linux"))]
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

/// The exit code of a command that never started: what this program printed
/// says why.
pub const NOT_STARTED: i32 = 125;

/// The verb that answers whether this computer runs a container.
#[cfg(windows)]
pub const PROBE: &str = "probe";

/// The verb that lists the folders of the programs on the daemon's path.
#[cfg(windows)]
pub const TOOLS: &str = "tools";

/// The program that starts a container, beside this one.
pub(crate) fn program() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let program =
        crate::dirname(&exe).join(format!("hearthscale-fence{}", std::env::consts::EXE_SUFFIX));
    if program.is_file() {
        Ok(program)
    } else {
        Err(format!("{} is missing", program.display()))
    }
}

/// One command as the container starts it.
#[derive(Serialize, Deserialize)]
pub struct Job {
    pub command: String,
    pub read: Vec<PathBuf>,
    pub write: Vec<PathBuf>,
    pub denied: Vec<PathBuf>,
    /// The fence's proxy with the command's credential, the one address it
    /// reaches; none for a container with no network, whose command serves
    /// the proxy on its own loopback.
    pub proxy: Option<String>,
    pub env: Vec<(String, String)>,
}

/// The exit code of a program whose libraries did not start, so none of its
/// code ran. The MSYS runtime's start fails so about once in 150 in a
/// container, and the runtime itself starts a child again for it.
#[cfg(any(windows, target_os = "linux"))]
const NEVER_RAN: u32 = 0xC000_0142;

/// How many times a command that never ran is started.
#[cfg(any(windows, target_os = "linux"))]
const STARTS: u32 = 3;

/// The most input kept for a later start; past it a command is not started
/// again.
#[cfg(any(windows, target_os = "linux"))]
const KEPT_INPUT: usize = 1024 * 1024;

/// Copies one stream until it ends, as it arrives, and marks that some came.
#[cfg(any(windows, target_os = "linux"))]
fn pump(mut from: impl Read, mut to: impl Write, came: &AtomicBool) {
    let mut chunk = [0u8; 8192];
    while let Ok(read) = from.read(&mut chunk) {
        if read == 0 {
            break;
        }
        came.store(true, Ordering::SeqCst);
        if to.write_all(&chunk[..read]).is_err() || to.flush().is_err() {
            break;
        }
    }
}

/// This program's input, which outlives a start of the command.
#[cfg(any(windows, target_os = "linux"))]
#[derive(Default)]
struct Input {
    to: Option<Box<dyn Write + Send>>,
    read: Vec<u8>,
    ended: bool,
}

#[cfg(any(windows, target_os = "linux"))]
impl Input {
    /// Gives a new start all that was read so far, and what is read next.
    fn hand_to(&mut self, mut to: Box<dyn Write + Send>) {
        if to.write_all(&self.read).is_ok() && to.flush().is_ok() && !self.ended {
            self.to = Some(to);
        } else {
            self.to = None;
        }
    }

    fn kept_all(&self) -> bool {
        self.read.len() <= KEPT_INPUT
    }
}

/// Reads this program's input until it ends, for the start that runs now.
#[cfg(any(windows, target_os = "linux"))]
fn feed(input: &Mutex<Input>) {
    let mut chunk = [0u8; 8192];
    let mut stdin = std::io::stdin();
    loop {
        let read = stdin.read(&mut chunk).unwrap_or(0);
        let mut held = input.lock().unwrap_or_else(|e| e.into_inner());
        if read == 0 {
            held.ended = true;
            held.to = None;
            return;
        }
        if held.kept_all() {
            held.read.extend_from_slice(&chunk[..read]);
        }
        let written = match held.to.as_mut() {
            Some(to) => to.write_all(&chunk[..read]).is_ok() && to.flush().is_ok(),
            None => true,
        };
        if !written {
            held.to = None;
        }
    }
}

#[cfg(windows)]
fn probe() -> i32 {
    match mxc_sdk::v1::probe(None) {
        Ok(output) if output.error.is_none() && output.tier.is_some() => 0,
        Ok(output) => {
            eprint!(
                "{}",
                output
                    .error
                    .unwrap_or_else(|| "it has no container tier".into())
            );
            NOT_STARTED
        }
        Err(e) => {
            eprint!("{e}");
            NOT_STARTED
        }
    }
}

/// The folders of the programs on this program's path, one a line, which a
/// command runs as it would outside the fence. Each folder's permissions are
/// read, which takes seconds, so the daemon asks once.
#[cfg(windows)]
fn tools() -> i32 {
    use mxc_sdk::v1::policy::filesystem::{
        ToolsPolicyContainerType, ToolsPolicyOptions, available_tools_policy,
    };

    let found = available_tools_policy(
        None,
        ToolsPolicyOptions {
            container_type: Some(ToolsPolicyContainerType::ProcessContainer),
        },
    );
    for folder in found.readonly_paths {
        println!("{folder}");
    }
    0
}

#[cfg(any(windows, target_os = "linux"))]
fn run(job: Job) -> i32 {
    use mxc_sdk::v1::policy::{
        FilesystemPolicy, NetworkAction, NetworkEgressPolicy, NetworkIngressPolicy, NetworkPolicy,
        NetworkRuntimeConfig, UiPolicy,
    };
    use mxc_sdk::v1::{self, ContainerRequest, WaitResult};

    let text = |paths: Vec<PathBuf>| {
        paths
            .into_iter()
            .map(|p| p.to_string_lossy().into_owned())
            .collect::<Vec<_>>()
    };
    let mut request = ContainerRequest::new(job.command);
    request.filesystem = Some(FilesystemPolicy {
        readwrite_paths: text(job.write),
        readonly_paths: text(job.read),
        denied_paths: text(job.denied),
        ..Default::default()
    });
    // With a proxy, the open loopback is the proxy alone.
    let open = if job.proxy.is_some() {
        NetworkAction::Allow
    } else {
        NetworkAction::Deny
    };
    request.network = Some(NetworkPolicy {
        egress: Some(NetworkEgressPolicy {
            default: Some(NetworkAction::Deny),
            ..Default::default()
        }),
        ingress: Some(NetworkIngressPolicy {
            default: Some(open),
            host_loopback: Some(open),
        }),
        runtime_config: job.proxy.map(|proxy| NetworkRuntimeConfig {
            network_proxy: Some(proxy),
        }),
    });
    // With the desktop closed, every program that loads the user interface's
    // libraries fails at its start, a shell and `git` among them.
    request.ui = Some(UiPolicy {
        disable: false,
        ..Default::default()
    });
    request.working_directory = std::env::current_dir()
        .ok()
        .map(|cwd| cwd.to_string_lossy().into_owned());
    request.environment = Some(job.env);
    request.inherit_default_environment = Some(false);
    let input = Arc::new(Mutex::new(Input::default()));
    let reading = input.clone();
    // The thread stays blocked on this program's input until the exit.
    std::thread::spawn(move || feed(&reading));
    let mut start = 1;
    loop {
        let mut process = match v1::spawn(request.clone(), Default::default()) {
            Ok(process) => process,
            Err(e) => {
                eprint!("{e}");
                return NOT_STARTED;
            }
        };
        if let Some(to) = process.take_stdin() {
            input.lock().unwrap_or_else(|e| e.into_inner()).hand_to(to);
        }
        let came = Arc::new(AtomicBool::new(false));
        let out = process.take_stdout().map(|from| {
            let came = came.clone();
            std::thread::spawn(move || pump(from, std::io::stdout(), &came))
        });
        let err = process.take_stderr().map(|from| {
            let came = came.clone();
            std::thread::spawn(move || pump(from, std::io::stderr(), &came))
        });
        let code = match process.wait() {
            Ok(WaitResult::Exited(code)) => code,
            Ok(WaitResult::TimedOut) => 124,
            Err(e) => {
                eprint!("{e}");
                1
            }
        };
        for reader in [out, err].into_iter().flatten() {
            let _ = reader.join();
        }
        let kept = input.lock().unwrap_or_else(|e| e.into_inner()).kept_all();
        if code as u32 != NEVER_RAN || came.load(Ordering::SeqCst) || !kept || start == STARTS {
            return code;
        }
        start += 1;
    }
}

#[cfg(target_os = "macos")]
fn run(_job: Job) -> i32 {
    eprint!("hearthscale-fence does not run on macOS");
    NOT_STARTED
}

fn job_at(path: &Path) -> Result<Job, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    serde_json::from_slice(&bytes).map_err(|e| format!("{}: {e}", path.display()))
}

/// What the program does: on Windows `probe` or `tools`, or the job in the
/// file its one argument names.
pub fn main(args: impl Iterator<Item = OsString>) -> i32 {
    let args: Vec<OsString> = args.skip(1).collect();
    let [one] = args.as_slice() else {
        eprint!("usage: hearthscale-fence <probe | tools | job file>");
        return NOT_STARTED;
    };
    #[cfg(windows)]
    if one == PROBE {
        return probe();
    }
    #[cfg(windows)]
    if one == TOOLS {
        return tools();
    }
    match job_at(Path::new(one)) {
        Ok(job) => run(job),
        Err(why) => {
            eprint!("{why}");
            NOT_STARTED
        }
    }
}
