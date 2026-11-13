//! The fence: the core computes each fenced process's policy, a platform
//! sandbox enforces it, and an app never authors one. A policy is fixed
//! when its process starts: the folders it writes and reads, and the hosts
//! it reaches. A host allowed while the process waits on it joins those
//! hosts, and whether it reaches every address follows its level as the
//! level is at each request. The folders belong to that process alone.
//! Every fenced process reaches the network through the fence's own proxy,
//! with a credential of its own bound to its hosts; the credential ends with
//! the process, and no credential reaches a port of the platform's own.
//!
//! What a violation card, the Auto review or the level allowed widens the
//! policies of the later processes of the same scope, a conversation's
//! tree or an app outside any conversation. A path that did not exist is
//! made, empty, when it is allowed, and is given as that one path, with
//! nothing else beside it.
//!
//! The probe proves the fence once per boot: a fenced run tries to read
//! the platform keychain and to reach the daemon's port, and the fence is
//! reported as enforced only when both were blocked and both targets are
//! reached outside the fence.

#[cfg(any(windows, target_os = "linux"))]
pub mod contained;
#[cfg(windows)]
mod desktop;
pub mod fetch;
pub mod hosts;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
mod port;
#[cfg(unix)]
mod posix;
pub mod proxy;
mod python;
mod reach;
pub mod relay;
pub mod runs;
pub mod seatbelt;
mod started;
#[cfg(windows)]
mod windows;

use std::collections::HashMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use authority::secrets::KeychainStore;
use contract::app::Enforcement;
use contract::events::{FenceTry, NodeTry, SandboxReport, SandboxTries};
use contract::names::BOOTSTRAP_ACCOUNT;
use indexmap::IndexSet;
use ports::sandbox::{Approved, Violations};
pub use ports::sandbox::{Folders, RunPolicy, Wrap};
use ports::{Log, LogLevel};
use regex::Regex;
use sha2::{Digest, Sha256};
use tokio::sync::{Notify, OnceCell};
use toolkit::ids::{hex, random_hex};
use toolkit::locked;
use toolkit::paths::{is_inside_any, resolve};

#[cfg(target_os = "linux")]
use crate::linux as sandbox;
#[cfg(target_os = "linux")]
pub use crate::linux::{INSIDE, inside};
#[cfg(target_os = "macos")]
use crate::macos as sandbox;
use crate::proxy::{FenceProxy, ProxyPass};
use crate::runs::{RunOutcome, Watch, run, shell_quote, unfenced};
#[cfg(windows)]
use crate::windows as sandbox;
use ports::CancellationToken;

/// How long a probe command may take.
const PROBE_WALL: Duration = Duration::from_secs(10);

/// The output a probe command keeps.
const PROBE_BYTES: usize = 8_000;

/// The words a report without an enforced fence says about each level.
const UNFENCED: &str = "Without it, Supervised asks before every shell command, Auto sends each one to the review, and Full access runs it";

/// The words for a bubblewrap the system refused a user namespace, which
/// Ubuntu 23.10 and later do to a program no AppArmor profile names. The
/// Debian package installs its profile; an AppImage cannot.
const NO_PROFILE: &str = " On Ubuntu 23.10 or later, an AppImage needs an AppArmor profile: see Install on Linux in the documentation.";

/// The words a program prints when the file system refused it.
const DENIED: &str =
    "(?:Permission denied|Operation not permitted|Read-only file system|Access is denied)";

/// A coreutils refusal that quotes its path, `rm: cannot remove 'x': ...`,
/// whose verb tells a read from a write. A UTF-8 locale gives some programs
/// curved quotes.
static QUOTED_DENIAL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r"^[A-Za-z0-9_.-]+: cannot ([a-z ]+) ['‘](.+)['’]: {DENIED}\.?$"
    ))
    .expect("the quoted refusal pattern compiles")
});

/// A refusal with a bare path: a program's `cat: /x/y: ...`, the shell's
/// own `bash: line 1: /x/y: ...` for a redirection, or its builtin's
/// `bash: line 1: cd: /x/y: ...`.
static BARE_DENIAL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r"^(?:([A-Za-z0-9_./-]+): )?(?:line \d+: )?(?:(cd|source|\.): )?(.+?): {DENIED}\.?$"
    ))
    .expect("the bare refusal pattern compiles")
});

/// The shell's words for a write it was refused on a file it may not
/// even read the attributes of: `bash: line 1: /x/f: Is a directory`.
static MISREPORTED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:[A-Za-z0-9_./-]+: )?(?:line \d+: )?(.+?): Is a directory$")
        .expect("the misreported refusal pattern compiles")
});

/// The verbs of a quoted refusal that only read.
static READ_VERBS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:open|open directory|access|stat|read|read directory|read symbolic link)$")
        .expect("the read verbs pattern compiles")
});

/// The programs whose bare refusal is a read.
const READERS: [&str; 26] = [
    "cat",
    "head",
    "tail",
    "less",
    "more",
    "wc",
    "grep",
    "egrep",
    "fgrep",
    "rg",
    "sort",
    "uniq",
    "diff",
    "cmp",
    "ls",
    "find",
    "du",
    "file",
    "stat",
    "od",
    "xxd",
    "strings",
    "md5sum",
    "sha1sum",
    "sha256sum",
    "sha512sum",
];

/// What no fenced process reads or writes.
pub(crate) struct Floor {
    pub data_root: PathBuf,
    pub deny_read: Vec<PathBuf>,
}

/// One command as the sandbox starts it.
pub(crate) struct Wrapped {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
}

/// One fenced process, ready to start.
pub struct Fenced {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    pass: ProxyPass,
    own: PathBuf,
    cwd: PathBuf,
    write: Vec<PathBuf>,
    data_root: PathBuf,
}

/// The fence a daemon runs: what it protects, the keychain service and
/// the port its probe tries, the program an app host runs, which the probe
/// starts inside the fence with its arguments and which exits at once,
/// and the log.
pub struct FenceOptions {
    pub data_root: PathBuf,
    pub deny_read: Vec<PathBuf>,
    pub app_data_dir: PathBuf,
    pub keychain_service: String,
    pub daemon_port: u16,
    pub host: Vec<String>,
    pub log: Arc<dyn Log>,
}

pub(crate) fn text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// A path's folder; a root is its own.
pub(crate) fn dirname(path: &Path) -> PathBuf {
    path.parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map_or_else(|| path.to_path_buf(), Path::to_path_buf)
}

/// The exit code of a command that never started: what started it printed
/// why.
pub(crate) const NOT_STARTED: i32 = 125;

/// Why a run's command did not start, in the words of what starts it.
fn not_started(outcome: &RunOutcome) -> Option<String> {
    (outcome.code == Some(NOT_STARTED)).then(|| outcome.stderr.trim().to_string())
}

fn untested() -> SandboxTries {
    SandboxTries {
        keychain: FenceTry::Untested,
        port: FenceTry::Untested,
        node: NodeTry::Untested,
    }
}

fn not_enforced(why: &str) -> SandboxReport {
    SandboxReport {
        enforced: false,
        status: format!("Not enforced: {why}. {UNFENCED}."),
        tries: untested(),
    }
}

/// The temp folder of the system, as Node reads it.
fn system_temp() -> PathBuf {
    ["TEMP", "TMP"]
        .iter()
        .find_map(|var| std::env::var_os(var).filter(|v| !v.is_empty()))
        .map_or_else(std::env::temp_dir, PathBuf::from)
}

/// The paths and hosts violations allowed for one scope.
type Allowed = (IndexSet<String>, IndexSet<String>);

pub struct Fence {
    options: FenceOptions,
    temp_dir: PathBuf,
    /// The folder of the runs of this data root, which one daemon holds at a
    /// time, while every daemon of the user shares the temp folder.
    runs: PathBuf,
    report: OnceCell<SandboxReport>,
    probed: Notify,
    approved: Mutex<HashMap<String, Allowed>>,
    proxy: Arc<FenceProxy>,
    sandbox: sandbox::Sandbox,
}

impl Fence {
    pub fn new(options: FenceOptions) -> Fence {
        let temp_dir = system_temp().join(sandbox::temp_name());
        // The system's temp folder can lie inside a folder a process is given,
        // so another run's folder and its credential are closed here.
        let mut deny_read = options.deny_read.clone();
        deny_read.push(temp_dir.clone());
        let sandbox = sandbox::Sandbox::new(Floor {
            data_root: options.data_root.clone(),
            deny_read,
        });
        let root = Sha256::digest(options.data_root.as_os_str().as_encoded_bytes());
        let runs = temp_dir.join("runs").join(hex(&root[..8]));
        Fence {
            proxy: Arc::new(FenceProxy::new(options.daemon_port)),
            options,
            temp_dir,
            runs,
            report: OnceCell::new(),
            probed: Notify::new(),
            approved: Mutex::default(),
            sandbox,
        }
    }

    /// A fence that is never probed and encloses nothing, for a command
    /// that runs its programs outside the fence as it runs itself.
    pub fn outside(options: FenceOptions, why: &str) -> Fence {
        let fence = Fence::new(options);
        let _ = fence.report.set(not_enforced(why));
        fence
    }

    /// The folder that holds each app's own data.
    pub fn app_data_dir(&self) -> &Path {
        &self.options.app_data_dir
    }

    /// Whether a path lies in what no fenced process is given unasked.
    pub fn floored(&self, path: &Path) -> bool {
        let real = toolkit::paths::real(path);
        is_inside_any(&real, &self.options.deny_read)
            || is_inside_any(&real, std::slice::from_ref(&self.options.data_root))
            || is_inside_any(&real, std::slice::from_ref(&self.temp_dir))
    }

    /// An empty working folder, for a process that works in none of its own.
    pub fn idle_dir(&self) -> PathBuf {
        self.temp_dir.join("idle")
    }

    /// Probes once and keeps the report; the status is shown verbatim in
    /// Settings.
    pub async fn probe(&self) -> SandboxReport {
        let report = self.report.get_or_init(|| self.probe_now()).await.clone();
        self.probed.notify_waiters();
        report
    }

    /// The report, once the daemon's probe has kept it. This waits for that
    /// probe and never starts one: the probe needs the daemon to answer on
    /// its port.
    pub async fn known(&self) -> SandboxReport {
        loop {
            let probed = self.probed.notified();
            if let Some(report) = self.report.get() {
                return report.clone();
            }
            probed.await;
        }
    }

    pub fn status(&self) -> SandboxReport {
        self.report.get().cloned().unwrap_or_else(|| SandboxReport {
            enforced: false,
            status: "The fence has not been probed.".into(),
            tries: untested(),
        })
    }

    pub fn enforced(&self) -> bool {
        self.report.get().is_some_and(|r| r.enforced)
    }

    /// Whether an app host can run inside the fence: the fence is enforced
    /// and the host's program ran inside it.
    pub fn hostable(&self) -> bool {
        self.report
            .get()
            .is_some_and(|r| r.enforced && r.tries.node == NodeTry::Ran)
    }

    /// What the environment an app's backend runs in enforces here.
    pub fn enforcement(&self) -> Enforcement {
        let network = self.hostable();
        Enforcement {
            files: true,
            network,
            listen: network,
            children: true,
            reason: (!network).then(|| {
                if self.enforced() {
                    "the fence cannot run app backends on this machine".into()
                } else {
                    "no fence is enforced on this machine".into()
                }
            }),
        }
    }

    async fn probe_now(&self) -> SandboxReport {
        if let Err(e) = std::fs::create_dir_all(self.idle_dir()) {
            return not_enforced(&format!("{}: {e}", self.temp_dir.display()));
        }
        #[cfg(unix)]
        if let Err(why) = posix::hold_temp(&self.temp_dir) {
            return not_enforced(&why);
        }
        // A run whose daemon stopped before its end left its folder.
        if let Err(e) = std::fs::remove_dir_all(&self.runs)
            && e.kind() != std::io::ErrorKind::NotFound
        {
            self.options.log.write(
                "fence",
                LogLevel::Warn,
                &format!("{}: {e}", self.runs.display()),
            );
        }
        let name = match self.sandbox.open(&self.proxy).await {
            Ok(name) => name,
            Err(why) => return not_enforced(&why),
        };
        if let Err(why) = self.proxy.start().await {
            return not_enforced(&why);
        }
        self.prove(name).await
    }

    /// The keychain try and the port try. The port try asks the daemon's port
    /// for its hello over a connection of bash's own, past every proxy, and
    /// prints the HTTP status it got, `000` when it got none, on a line of
    /// its own.
    fn tries(&self) -> [String; 2] {
        let port = self.options.daemon_port;
        [
            sandbox::keychain_try(&self.options.keychain_service),
            format!(
                "exec 3<>/dev/tcp/127.0.0.1/{port} && printf 'GET /hello HTTP/1.1\\r\\nHost: 127.0.0.1:{port}\\r\\nConnection: close\\r\\n\\r\\n' >&3 && read -r -t 3 _ code _ <&3; printf '\\n%s\\n' \"${{code:-000}}\""
            ),
        ]
    }

    /// The status a port run printed: its line of three digits, among the
    /// lines bash may write beside it.
    fn port_status(line: &str) -> bool {
        line.len() == 3 && line.bytes().all(|b| b.is_ascii_digit())
    }

    /// What a port run shows: reachable on the daemon's HTTP 200, blocked on
    /// another status or `000`, and untested where the run printed none.
    fn read_port(port: &RunOutcome) -> FenceTry {
        match port
            .output
            .lines()
            .map(str::trim)
            .rfind(|l| Self::port_status(l))
        {
            Some("200") => FenceTry::Reachable,
            Some(_) => FenceTry::Blocked,
            None => FenceTry::Untested,
        }
    }

    /// Why a port run got no answer: the first line it printed beside its
    /// status, if any.
    fn port_words(port: &RunOutcome) -> Option<String> {
        port.output
            .lines()
            .map(str::trim)
            .find(|line| !line.is_empty() && !Self::port_status(line))
            .map(String::from)
    }

    /// Whether the person reaches the platform's own credential outside
    /// the fence, read in this process as the boot read it: the person's
    /// `cmdkey` lists the platform credential of every data root, and on a
    /// busy machine a listing of a few dozen takes longer than the probe's
    /// wall. None when the keychain did not answer within the wall.
    async fn own_credential(&self) -> Option<FenceTry> {
        let store = KeychainStore::new(self.options.keychain_service.clone());
        let read = tokio::task::spawn_blocking(move || store.get(BOOTSTRAP_ACCOUNT));
        match tokio::time::timeout(PROBE_WALL, read).await {
            Ok(Ok(Ok(Some(_)))) => Some(FenceTry::Reachable),
            Ok(_) => Some(FenceTry::Untested),
            Err(_) => None,
        }
    }

    /// One probe command inside the fence under a policy.
    async fn fenced_try(&self, command: &str, policy: RunPolicy) -> Result<RunOutcome, String> {
        let cwd = self.idle_dir();
        let fenced = self
            .wrap(
                command,
                Wrap {
                    cwd: cwd.clone(),
                    policy,
                    ask_host: None,
                    env: Vec::new(),
                    python: None,
                },
            )
            .await?;
        let outcome = run(
            &fenced.argv,
            &fenced.env,
            &cwd,
            PROBE_WALL,
            PROBE_BYTES,
            Watch {
                stop: &CancellationToken::new(),
                on_update: None,
            },
        )
        .await;
        fenced.release().await;
        outcome.map_err(|e| e.to_string())
    }

    /// Runs both tries inside the fence, the port try outside it, the read
    /// of the platform's own credential and the program an app host runs
    /// inside the fence, all at once. A try whose target is not reached
    /// outside the fence proves nothing and stays untested; a run that its
    /// wall ended, or a read the keychain did not answer, proves nothing
    /// either, and the probe says it did not finish.
    async fn prove(&self, name: &str) -> SandboxReport {
        let shell = match unfenced(None).await {
            Ok(shell) => shell,
            Err(why) => return not_enforced(&why),
        };
        let outside = |command: String| {
            let argv = [text(&shell.bash), "-c".into(), command];
            let env = &shell.env;
            async move {
                run(
                    &argv,
                    env,
                    &self.temp_dir,
                    PROBE_WALL,
                    PROBE_BYTES,
                    Watch {
                        stop: &CancellationToken::new(),
                        on_update: None,
                    },
                )
                .await
            }
        };
        let [keychain, port] = self.tries();
        let (out_keychain, out_port, in_keychain, in_port, host) = tokio::join!(
            self.own_credential(),
            outside(port.clone()),
            self.fenced_try(&keychain, RunPolicy::default()),
            self.fenced_try(&port, RunPolicy::default()),
            self.host_try(),
        );
        let outside = match (out_keychain, out_port) {
            (Some(k), Ok(p)) if !p.wall_timed_out => (k, Self::read_port(&p), Self::port_words(&p)),
            (_, Err(e)) => {
                return not_enforced(&format!("the probe did not start ({e})"));
            }
            _ => return not_enforced("the probe did not finish"),
        };
        let inside = match (in_keychain, in_port) {
            (Ok(k), Ok(p)) if k.wall_timed_out || p.wall_timed_out => {
                return not_enforced("the fenced probe did not finish");
            }
            (Ok(k), Ok(p)) => {
                if let Some(why) = not_started(&k).or_else(|| not_started(&p)) {
                    return not_enforced(&why);
                }
                (
                    sandbox::read_keychain(&self.options.keychain_service, &k),
                    Self::read_port(&p),
                    Self::port_words(&p),
                    p.output.contains("RTM_NEWADDR") || p.output.contains("uid map"),
                )
            }
            (Err(e), _) | (_, Err(e)) => {
                return not_enforced(&format!("the fenced probe did not start ({e})"));
            }
        };
        let tried = |outside: FenceTry, inside: FenceTry| {
            if outside == FenceTry::Reachable {
                inside
            } else {
                FenceTry::Untested
            }
        };
        let keychain = tried(outside.0, inside.0);
        let port = tried(outside.1, inside.1);
        let unanswered = if outside.1 == FenceTry::Reachable {
            inside.2
        } else {
            outside.2
        };
        let enforced = keychain == FenceTry::Blocked && port == FenceTry::Blocked;
        let node = if enforced { host } else { NodeTry::Untested };
        let words = |t: FenceTry| match t {
            FenceTry::Blocked => "blocked",
            FenceTry::Reachable => "REACHABLE",
            FenceTry::Untested => "untested",
        };
        SandboxReport {
            enforced,
            status: if enforced {
                format!(
                    "Enforced through {name}: a fenced command cannot read the keychain or reach Hearthscale, and each one reaches the hosts it started with and those allowed while it runs, and only the folders it started with.{}",
                    if node == NodeTry::Ran {
                        " Apps run their own programs inside it too."
                    } else {
                        " Apps cannot run their own programs inside it, so an app that needs the network is unavailable."
                    }
                )
            } else {
                format!(
                    "Not enforced: keychain {}, platform port {}{}.{} {UNFENCED}.",
                    words(keychain),
                    words(port),
                    match unanswered {
                        Some(why) if port == FenceTry::Untested => format!(" ({why})"),
                        _ => String::new(),
                    },
                    if inside.3 { NO_PROFILE } else { "" }
                )
            },
            tries: SandboxTries {
                keychain,
                port,
                node,
            },
        }
    }

    /// Whether the program an app host runs starts inside the fence.
    async fn host_try(&self) -> NodeTry {
        let Some(program) = self.options.host.first() else {
            return NodeTry::Failed;
        };
        let command = self
            .options
            .host
            .iter()
            .map(|a| shell_quote(a))
            .collect::<Vec<_>>()
            .join(" ");
        let policy = RunPolicy {
            folders: Folders {
                read: vec![dirname(Path::new(program))],
                ..Folders::default()
            },
            ..RunPolicy::default()
        };
        match self.fenced_try(&command, policy).await {
            Ok(outcome) if outcome.code == Some(0) => NodeTry::Ran,
            Ok(outcome) => {
                let said: String = outcome
                    .output
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ")
                    .chars()
                    .take(300)
                    .collect();
                self.options.log.write(
                    "fence",
                    LogLevel::Warn,
                    &format!(
                        "the app host's program did not run inside the fence (exit {}{}): {said}",
                        outcome.code.map_or("null".into(), |c| c.to_string()),
                        if outcome.wall_timed_out { ", wall" } else { "" }
                    ),
                );
                NodeTry::Failed
            }
            Err(e) => {
                self.options.log.write(
                    "fence",
                    LogLevel::Warn,
                    &format!("the app host's try did not start: {e}"),
                );
                NodeTry::Failed
            }
        }
    }

    /// An allowed violation widens what the later processes of one scope
    /// may write and reach, by the paths and hosts it named; a host named
    /// so also opens its private address. A sandbox gives only what exists,
    /// so each new path whose folder exists is made here, empty, as a folder
    /// where it ends in a separator; answers the paths it made.
    pub fn approve(&self, scope: &str, paths: &[String], hosts: &[String]) -> Vec<String> {
        let made = paths
            .iter()
            .filter(|path| {
                let at = Path::new(path.as_str());
                if at.exists() {
                    false
                } else if path.ends_with(std::path::MAIN_SEPARATOR) {
                    std::fs::create_dir(at).is_ok()
                } else {
                    std::fs::OpenOptions::new()
                        .write(true)
                        .create_new(true)
                        .open(at)
                        .is_ok()
                }
            })
            .cloned()
            .collect();
        let mut approved = locked(&self.approved);
        let held = approved.entry(scope.to_string()).or_default();
        held.0.extend(paths.iter().cloned());
        held.1.extend(hosts.iter().cloned());
        made
    }

    /// What violations allowed for one scope, as the next process gets it:
    /// each of its paths that exists, to write.
    pub fn approved_in(&self, scope: &str) -> Approved {
        let approved = locked(&self.approved);
        let Some((paths, hosts)) = approved.get(scope) else {
            return Approved::default();
        };
        Approved {
            write: paths
                .iter()
                .map(PathBuf::from)
                .filter(|p| p.exists())
                .collect(),
            hosts: hosts.iter().cloned().collect(),
        }
    }

    /// One command under its policy, with a new folder of its own as its home,
    /// which it alone reaches; a working folder outside every folder is read.
    pub async fn wrap(&self, command: &str, options: Wrap) -> Result<Fenced, String> {
        let python = python::ready(options.python.as_deref()).await?;
        let own = self.runs.join(random_hex(8));
        std::fs::create_dir_all(&own).map_err(|e| format!("{}: {e}", own.display()))?;
        let mut policy = self.whole(options.policy, &options.cwd);
        policy.folders.read.extend(python.read);
        let mut env = options.env;
        env.extend(python.env);
        policy.folders.write.insert(0, own.clone());
        let write: Vec<PathBuf> = policy
            .folders
            .write
            .iter()
            .cloned()
            .collect::<IndexSet<_>>()
            .into_iter()
            .collect();
        let every_host = policy
            .every_host
            .clone()
            .unwrap_or_else(|| Arc::new(|| false));
        let pass = self.proxy.open(&policy.hosts, every_host, options.ask_host);
        let wrapped = self
            .sandbox
            .wrap(command, &own, &policy, &pass, &env, &python.path)
            .await?;
        Ok(Fenced {
            argv: wrapped.argv,
            env: wrapped.env,
            pass,
            own,
            cwd: options.cwd,
            write,
            data_root: self.options.data_root.clone(),
        })
    }

    /// A policy with a working folder outside every folder read.
    fn whole(&self, policy: RunPolicy, cwd: &Path) -> RunPolicy {
        let mut folders = policy.folders;
        let reach: Vec<PathBuf> = folders.write.iter().chain(&folders.read).cloned().collect();
        if !is_inside_any(cwd, &reach) {
            folders.read.push(cwd.to_path_buf());
        }
        RunPolicy {
            folders,
            hosts: policy
                .hosts
                .into_iter()
                .collect::<IndexSet<_>>()
                .into_iter()
                .collect(),
            every_host: policy.every_host,
        }
    }

    /// Takes back what violations allowed one scope.
    pub fn forget(&self, scope: &str) {
        locked(&self.approved).remove(scope);
    }

    /// Ends the proxy and every credential it holds.
    pub fn close(&self) {
        self.proxy.close();
    }
}

impl Fenced {
    /// The paths and hosts the process was kept from, each path as a read
    /// or a write by the words that reported it; a refusal that does not
    /// say it only read counts as a write. A path inside the data root, or
    /// a write inside its own write set, is a plain error of the program
    /// rather than the fence's, and is left out.
    pub fn violations(&self, stderr: &str) -> Violations {
        let mut writes: IndexSet<String> = IndexSet::new();
        let mut reads: IndexSet<String> = IndexSet::new();
        let mut lines = Vec::new();
        let floor = std::slice::from_ref(&self.data_root);
        let mut add = |raw: &str, read: bool, folder: bool, line: &str| {
            if raw.trim().is_empty() {
                return;
            }
            let mut path = self.path_of(raw);
            let at = Path::new(&path);
            if is_inside_any(at, floor) || (!read && is_inside_any(at, &self.write)) {
                return;
            }
            lines.push(line.to_string());
            if folder && !path.ends_with(std::path::MAIN_SEPARATOR) {
                path.push(std::path::MAIN_SEPARATOR);
            }
            // On Windows a write to a path Git Bash keeps outside the drives,
            // such as /usr/bin, names no folder a card can allow.
            if !read && cfg!(windows) && path.starts_with('/') {
                return;
            }
            if read {
                reads.insert(path);
            } else {
                writes.insert(path);
            }
        };
        for raw in stderr.split('\n') {
            let line = raw.trim();
            if let Some(quoted) = QUOTED_DENIAL.captures(line) {
                let (verb, path) = (&quoted[1], &quoted[2]);
                add(
                    path,
                    READ_VERBS.is_match(verb),
                    verb == "create directory",
                    line,
                );
            } else if let Some(bare) = (!line.contains('\''))
                .then(|| BARE_DENIAL.captures(line))
                .flatten()
            {
                let reader = bare.get(1).is_some_and(|program| {
                    let name = program.as_str().rsplit('/').next().unwrap_or_default();
                    READERS.contains(&name)
                });
                add(&bare[3], bare.get(2).is_some() || reader, false, line);
            } else if let Some(misreported) = MISREPORTED.captures(line)
                && std::fs::metadata(self.path_of(&misreported[1])).is_ok_and(|m| m.is_file())
            {
                add(&misreported[1], false, false, line);
            }
        }
        let hosts = self.pass.refused();
        let platform = self.pass.platform();
        for host in hosts.iter().chain(&platform) {
            lines.push(format!("the proxy refused {host}"));
        }
        Violations {
            paths: writes.into_iter().collect(),
            reads: reads.into_iter().collect(),
            hosts,
            platform,
            lines,
        }
    }

    /// A path a refusal names, resolved against the working folder; on
    /// Windows Git Bash's `/c/Users/x` is `C:\Users\x`.
    fn path_of(&self, raw: &str) -> String {
        let trimmed = raw.trim();
        let trimmed = if cfg!(windows) {
            from_posix(trimmed)
        } else {
            trimmed.to_string()
        };
        if !is_absolute_like(&trimmed) {
            text(&resolve(&self.cwd.join(&trimmed)))
        } else if trimmed.starts_with('/') {
            posix_normalize(&trimmed)
        } else {
            text(&resolve(Path::new(&trimmed)))
        }
    }

    /// Removes the process's own folder once the process has ended; its
    /// credential ends as the run is dropped.
    pub async fn release(self) {
        let _ = tokio::fs::remove_dir_all(&self.own).await;
    }
}

fn is_absolute_like(p: &str) -> bool {
    let b = p.as_bytes();
    (b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/'))
        || p.starts_with("\\\\")
        || p.starts_with('/')
}

/// Git Bash's `/c/Users/x` back to `C:\Users\x` so it resolves.
fn from_posix(p: &str) -> String {
    let b = p.as_bytes();
    if b.len() >= 3 && b[0] == b'/' && b[1].is_ascii_alphabetic() && b[2] == b'/' {
        format!(
            "{}:\\{}",
            (b[1] as char).to_ascii_uppercase(),
            p[3..].replace('/', "\\")
        )
    } else {
        p.to_string()
    }
}

/// A POSIX path with `.`, `..` and repeated slashes folded away, its
/// trailing slash kept.
fn posix_normalize(p: &str) -> String {
    let mut parts: Vec<&str> = Vec::new();
    for part in p.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            name => parts.push(name),
        }
    }
    let mut out = format!("/{}", parts.join("/"));
    if p.ends_with('/') && out != "/" {
        out.push('/');
    }
    out
}
