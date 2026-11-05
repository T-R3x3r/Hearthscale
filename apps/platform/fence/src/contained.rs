//! One command in a container of Microsoft's MXC, as `hearthscale-fence`
//! starts it. The daemon writes the command's policy to a file of the run's own
//! folder, read before the command can reach that folder. A killed program ends
//! its container, which dies with it.

use std::ffi::OsString;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use mxc_sdk::v1::policy::{
    FilesystemPolicy, NetworkAction, NetworkEgressPolicy, NetworkIngressPolicy, NetworkPolicy,
    NetworkRuntimeConfig, UiPolicy,
};
use mxc_sdk::v1::{self, ContainerRequest, WaitResult};
use serde::{Deserialize, Serialize};

/// The exit code of a command that never started: what this program printed
/// says why.
pub const NOT_STARTED: i32 = 125;

/// The exit code of a program whose libraries did not start, so none of its
/// code ran. The MSYS runtime's start fails so about once in 150 in a
/// container.
const NEVER_RAN: u32 = 0xC000_0142;

/// How many times a command that never ran is started.
const STARTS: u32 = 3;

/// The input kept for a later start. A command is only started again before its
/// first program runs, so what comes past this is not needed.
const KEPT_INPUT: usize = 1024 * 1024;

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

impl Job {
    /// The arguments that start this job, after writing it into the run's folder.
    pub(crate) fn written_to(&self, own: &Path) -> Result<Vec<String>, String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let program =
            crate::dirname(&exe).join(format!("hearthscale-fence{}", std::env::consts::EXE_SUFFIX));
        let file = own.join(".job.json");
        let bytes = serde_json::to_vec(self).map_err(|e| e.to_string())?;
        std::fs::write(&file, bytes).map_err(|e| format!("{}: {e}", file.display()))?;
        Ok(vec![crate::text(&program), crate::text(&file)])
    }
}

/// Copies one stream as it arrives, until it ends.
fn pump(mut from: impl Read, mut to: impl Write) {
    let mut chunk = [0u8; 8192];
    while let Ok(read) = from.read(&mut chunk) {
        if read == 0 || to.write_all(&chunk[..read]).is_err() || to.flush().is_err() {
            break;
        }
    }
}

/// This program's input, which outlives a start of the command.
#[derive(Default)]
struct Input {
    to: Option<Box<dyn Write + Send>>,
    read: Vec<u8>,
    ended: bool,
}

/// Reads this program's input until it ends, for the start that runs now.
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
        if held.read.len() < KEPT_INPUT {
            held.read.extend_from_slice(&chunk[..read]);
        }
        if let Some(to) = held.to.as_mut()
            && (to.write_all(&chunk[..read]).is_err() || to.flush().is_err())
        {
            held.to = None;
        }
    }
}

fn request_of(job: Job) -> ContainerRequest {
    let text = |paths: Vec<PathBuf>| paths.iter().map(|p| crate::text(p)).collect();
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
    request.working_directory = std::env::current_dir().ok().map(|cwd| crate::text(&cwd));
    request.environment = Some(job.env);
    request.inherit_default_environment = Some(false);
    request
}

fn run(job: Job) -> i32 {
    let request = request_of(job);
    let input = Arc::new(Mutex::new(Input::default()));
    let reading = input.clone();
    // The thread stays blocked on this program's input until the exit.
    std::thread::spawn(move || feed(&reading));
    for start in 1..=STARTS {
        let mut process = match v1::spawn(request.clone(), Default::default()) {
            Ok(process) => process,
            Err(e) => {
                eprint!("{e}");
                return NOT_STARTED;
            }
        };
        if let Some(mut to) = process.take_stdin() {
            let mut held = input.lock().unwrap_or_else(|e| e.into_inner());
            let fed = to.write_all(&held.read).is_ok() && to.flush().is_ok();
            held.to = (fed && !held.ended).then_some(to);
        }
        let out = process
            .take_stdout()
            .map(|from| std::thread::spawn(move || pump(from, std::io::stdout())));
        let err = process
            .take_stderr()
            .map(|from| std::thread::spawn(move || pump(from, std::io::stderr())));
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
        if code as u32 != NEVER_RAN || start == STARTS {
            return code;
        }
    }
    NOT_STARTED
}

/// Starts the job in the file the first argument names; on Windows on a desktop
/// of its own, where the second argument says it is on it.
pub fn main(args: impl Iterator<Item = OsString>) -> i32 {
    let args: Vec<OsString> = args.skip(1).collect();
    let Some(path) = args.first() else {
        eprint!("usage: hearthscale-fence <job file>");
        return NOT_STARTED;
    };
    #[cfg(windows)]
    if args
        .get(1)
        .is_none_or(|word| word != crate::desktop::ON_DESKTOP)
    {
        return crate::desktop::rerun(path).unwrap_or_else(|why| {
            eprint!("{why}");
            NOT_STARTED
        });
    }
    let job = std::fs::read(path)
        .map_err(|e| e.to_string())
        .and_then(|bytes| serde_json::from_slice(&bytes).map_err(|e| e.to_string()));
    match job {
        Ok(job) => run(job),
        Err(why) => {
            eprint!("{}: {why}", Path::new(path).display());
            NOT_STARTED
        }
    }
}
