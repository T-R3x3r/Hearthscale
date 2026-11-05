//! The fence on Windows, through Microsoft's MXC: every fenced process runs
//! in a container of its own, which reaches the folders it started with and
//! the fence's proxy. A command runs through the shell that ships with
//! Hearthscale, whose runtime and programs are built to start in a container.
//!
//! `hearthscale-fence` beside this program starts the container, so a process
//! is one program to its caller, its streams and its exit code the command's.

use std::fs::{File, OpenOptions};
use std::os::windows::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use contract::events::FenceTry;
use indexmap::IndexMap;
use toolkit::ids::random_hex;

use crate::contained::{Job, NOT_STARTED, PROBE, TOOLS};
use crate::proxy::{FenceProxy, ProxyPass};
use crate::reach::reach;
use crate::runs::{CREATE_NO_WINDOW, RunOutcome, find_bash, shell_root};
use crate::{Floor, Opened, RunPolicy, Wrapped, dirname};

/// The name of the fence's temp folder, inside the user's own temp.
pub fn temp_name() -> String {
    "hearthscale-sandbox".into()
}

/// The filter the fenced keychain try lists credentials with; `cmdkey`
/// names it above what it found.
const KEYCHAIN_FILTER: &str = "bootstrap.*";

/// The keychain try: a listing of the credentials of whoever runs it,
/// among them the platform's, whose target is `<account>.<service>`; MSYS
/// would otherwise rewrite `/list` into a path.
pub fn keychain_try(_service: &str) -> String {
    format!("MSYS_NO_PATHCONV=1 cmdkey '/list:{KEYCHAIN_FILTER}'")
}

/// What a keychain run shows: reachable when the platform's own
/// credential is listed, and blocked when `cmdkey` listed with the try's
/// filter and did not list it; a run that listed nothing with the filter
/// leaves the try untested.
pub fn read_keychain(service: &str, keychain: &RunOutcome) -> FenceTry {
    if keychain.output.contains(&format!("bootstrap.{service}")) {
        FenceTry::Reachable
    } else if keychain.code == Some(0) && keychain.output.contains(KEYCHAIN_FILTER) {
        FenceTry::Blocked
    } else {
        FenceTry::Untested
    }
}

/// Why a run's command did not start: the words of `hearthscale-fence`.
pub fn not_started(outcome: &RunOutcome) -> Option<String> {
    (outcome.code == Some(NOT_STARTED)).then(|| outcome.stderr.trim().to_string())
}

fn text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// The program that starts a container, beside this one.
fn fence_program() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let program = dirname(&exe).join("hearthscale-fence.exe");
    if program.is_file() {
        Ok(program)
    } else {
        Err(format!("{} is missing", program.display()))
    }
}

/// The file a live run holds open in its own folder, shared with no other
/// opener, so no other process removes it while the run lives.
const LIVE: &str = ".live";

/// Marks a run's own folder as a live run's until the file is closed.
fn live_mark(own: &Path) -> Result<File, String> {
    let file = own.join(LIVE);
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .share_mode(0)
        .open(&file)
        .map_err(|e| format!("{}: {e}", file.display()))
}

/// Removes the run folders whose live mark no run holds, the folders of
/// runs that ended without a release (a killed daemon). Missing or
/// unreadable folders are nothing to sweep.
fn sweep(temp_dir: &Path) {
    let Ok(entries) = std::fs::read_dir(temp_dir.join("runs")) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            let _ = std::fs::remove_file(&path);
            continue;
        }
        match std::fs::remove_file(path.join(LIVE)) {
            // A run makes its folder before its mark, so a young folder with
            // no mark is a run that starts.
            Err(e) if e.kind() == std::io::ErrorKind::NotFound && younger(&path) => {}
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {}
            _ => {
                let _ = std::fs::remove_dir_all(&path);
            }
        }
    }
}

/// How long a run folder with no live mark is taken for a run that starts.
const MARK_GRACE: Duration = Duration::from_secs(60);

/// Whether the folder changed within [`MARK_GRACE`]; a folder whose time
/// does not read is not young.
fn younger(path: &Path) -> bool {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| std::time::SystemTime::now().duration_since(t).ok())
        .is_some_and(|age| age < MARK_GRACE)
}

/// One argument of a command line, as Windows programs read it back.
fn quoted(arg: &str) -> String {
    let mut out = String::from("\"");
    let mut slashes = 0;
    for ch in arg.chars() {
        match ch {
            '\\' => slashes += 1,
            '"' => {
                out.extend(std::iter::repeat_n('\\', slashes * 2 + 1));
                out.push('"');
                slashes = 0;
            }
            _ => {
                out.extend(std::iter::repeat_n('\\', slashes));
                out.push(ch);
                slashes = 0;
            }
        }
    }
    out.extend(std::iter::repeat_n('\\', slashes * 2));
    out.push('"');
    out
}

/// The variables of the daemon's environment a fenced command starts with:
/// what Windows programs need to run, and its locale and time zone. Windows
/// points a container's `LOCALAPPDATA`, `APPDATA` and temp folder at a private
/// folder of the container's own, which goes with it, and `/tmp` is that temp
/// folder.
const PASSED: [&str; 14] = [
    "SystemRoot",
    "SystemDrive",
    "windir",
    "ComSpec",
    "PATHEXT",
    "OS",
    "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE",
    "ProgramData",
    "LOCALAPPDATA",
    "APPDATA",
    "LANG",
    "LANGUAGE",
    "TZ",
];

/// The program that starts a container, and the folders of the programs on
/// the daemon's path, which every command reads.
struct Found {
    program: PathBuf,
    tools: Vec<PathBuf>,
}

pub struct Sandbox {
    floor: Floor,
    found: OnceLock<Found>,
}

impl Sandbox {
    pub fn new(floor: Floor) -> Sandbox {
        Sandbox {
            floor,
            found: OnceLock::new(),
        }
    }

    /// Whether this computer runs a container and holds the shell, or why
    /// not; a build of Windows before the first with MXC's container says so
    /// here.
    pub async fn open(&self, _proxy: &Arc<FenceProxy>) -> Result<Opened, String> {
        let program = fence_program()?;
        find_bash()?;
        let answer = tokio::process::Command::new(&program)
            .arg(PROBE)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .await
            .map_err(|e| format!("{}: {e}", program.display()))?;
        if !answer.status.success() {
            return Err(format!(
                "this version of Windows runs no container for a fenced command: {}",
                String::from_utf8_lossy(&answer.stderr).trim()
            ));
        }
        let listed = tokio::process::Command::new(&program)
            .arg(TOOLS)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .await
            .map_err(|e| format!("{}: {e}", program.display()))?;
        let tools = String::from_utf8_lossy(&listed.stdout)
            .lines()
            .map(PathBuf::from)
            .collect();
        let temp_dir = self.floor.temp_dir.clone();
        tokio::task::spawn_blocking(move || sweep(&temp_dir));
        let _ = self.found.set(Found { program, tools });
        Ok(Opened {
            ports: vec![0, 0],
            enforced_through: "a Windows container",
            keeps: "each one reaches the hosts it started with and those allowed while it runs, and only the folders it started with",
        })
    }

    /// One command under a policy, with the run's own folder as its home.
    /// The program starts in the folder its own process starts in, so the
    /// working folder reaches it through the spawn.
    pub async fn wrap(
        &self,
        command: &str,
        policy: &RunPolicy,
        pass: &ProxyPass,
        env: &[(String, String)],
    ) -> Result<Wrapped, String> {
        let found = self.found.get().ok_or("the sandbox is not open")?;
        let own = self.floor.temp_dir.join("runs").join(random_hex(8));
        std::fs::create_dir_all(&own).map_err(|e| format!("{}: {e}", own.display()))?;
        let live = live_mark(&own)?;
        let run_temp = own.join("tmp");
        std::fs::create_dir_all(&run_temp).map_err(|e| format!("{}: {e}", run_temp.display()))?;
        // Schannel checks a certificate's revocation over a connection of
        // its own, which ignores the proxy and meets the container: curl,
        // which reads its home's .curlrc, checks it where it can, and git
        // speaks TLS through OpenSSL, which does not check it.
        std::fs::write(own.join(".curlrc"), "ssl-revoke-best-effort\n")
            .map_err(|e| format!("{}: {e}", own.display()))?;

        let mut reach = reach(&self.floor, policy);
        // A container is given only what exists, so a new path the process
        // may make is made here as an empty file and given alone.
        let made: Vec<PathBuf> = reach
            .create
            .drain(..)
            .filter(|path| {
                OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(path)
                    .is_ok()
            })
            .collect();
        reach.write.extend(made);
        let shell = shell_root()?;
        let mut read = reach.read;
        read.push(shell.clone());
        read.extend(found.tools.iter().cloned());

        let path = std::env::var("PATH").unwrap_or_default();
        let mut all: IndexMap<String, String> = PASSED
            .iter()
            .filter_map(|key| Some(((*key).to_string(), std::env::var(key).ok()?)))
            .collect();
        all.extend(env.iter().cloned());
        for (key, value) in [
            (
                "PATH",
                format!(
                    "{};{};{path}",
                    text(&shell.join("ucrt64").join("bin")),
                    text(&shell.join("usr").join("bin"))
                ),
            ),
            ("HOME", text(&own)),
            ("USERPROFILE", text(&own)),
            ("TMPDIR", text(&run_temp)),
            ("HTTP_PROXY", pass.http.clone()),
            ("HTTPS_PROXY", pass.http.clone()),
            ("http_proxy", pass.http.clone()),
            ("https_proxy", pass.http.clone()),
            (
                "GIT_CONFIG_PARAMETERS",
                "'http.proxyAuthMethod=basic' 'http.sslBackend=openssl' 'safe.directory=*'".into(),
            ),
        ] {
            all.insert(key.into(), value);
        }
        let job = Job {
            command: format!("{} -c {}", quoted(&text(&find_bash()?)), quoted(command)),
            read,
            write: reach.write,
            denied: reach.hidden,
            proxy: pass.http.clone(),
            env: all.into_iter().collect(),
        };
        let file = own.join(".job.json");
        let bytes = serde_json::to_vec(&job).map_err(|e| e.to_string())?;
        std::fs::write(&file, bytes).map_err(|e| format!("{}: {e}", file.display()))?;
        Ok(Wrapped {
            argv: vec![text(&found.program), text(&file)],
            env: std::env::vars_os()
                .filter(|(key, _)| {
                    let key = key.to_string_lossy();
                    PASSED.iter().any(|passed| key.eq_ignore_ascii_case(passed))
                })
                .collect(),
            own: Some(own),
            live: Some(live),
        })
    }
}
