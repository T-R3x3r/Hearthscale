//! The fence: the core computes each fenced process's policy, a platform
//! sandbox enforces it, and an app never authors one. A policy is fixed
//! when its process starts: the folders it writes and reads, each given
//! by an owner (an app, one of its conversations, a connector, or the
//! fence itself), and the hosts it reaches. A host allowed while the
//! process waits on it joins those hosts, and whether it reaches every
//! address follows its level as the level is at each request. On Linux and
//! macOS the folders belong to that process alone. On Windows they are
//! given to the one sandbox account and kept for their owner until the
//! owner is forgotten, so a fenced process there reaches every folder a
//! live owner was given. Every fenced process reaches the
//! network through the fence's own proxy, with a credential of its own
//! bound to its hosts; the credential ends with the process, and no
//! credential reaches a port of the platform's own.
//!
//! What a violation card, the Auto review or the level allowed widens the
//! policies of the later processes of the same scope, a conversation's
//! tree or an app outside any conversation. A path that did not exist is
//! allowed as that one new path: on Linux and macOS the process may make
//! it and nothing else beside it, and on Windows, where a grant cannot
//! name a path that does not exist, it may add entries to the folder
//! above it and change nothing that folder already holds.
//!
//! The probe proves the fence once per boot: a fenced run tries to read
//! the platform keychain and to reach the daemon's port, and the fence is
//! reported as enforced only when both were blocked, both targets are
//! reached outside the fence, and the fenced run wrote a file in its own
//! folder, where a command keeps its home and its temporary files, and on
//! Windows could not write in a folder that no one gave it.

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
use ports::sandbox::{Approved, Owner, Violations};
use ports::{Log, LogLevel};
use regex::Regex;
use tokio::sync::{Notify, OnceCell};
use toolkit::locked;
use toolkit::paths::{is_inside_any, resolve};

#[cfg(target_os = "linux")]
use crate::linux as sandbox;
#[cfg(target_os = "linux")]
pub use crate::linux::{INSIDE, inside};
#[cfg(target_os = "macos")]
use crate::macos as sandbox;
use crate::proxy::{AskHost, EveryHost, FenceProxy, ProxyPass};
use crate::runs::{RunOutcome, Watch, find_bash, run, shell_quote};
#[cfg(windows)]
use crate::windows as sandbox;
use ports::CancellationToken;
pub use sandbox::setup;

/// How long a probe command may take.
const PROBE_WALL: Duration = Duration::from_secs(10);

/// The output a probe command keeps.
const PROBE_BYTES: usize = 8_000;

/// The file the fenced port try writes in its home, the run's own folder
/// inside the fence's temp folder, before it starts curl.
const PROBE_FILE: &str = "hearthscale-probe";

/// The words a report without an enforced fence says about each level.
const UNFENCED: &str = "Without it, Supervised asks before every shell command, Auto sends each one to the review, and Full access runs it";

/// The words a program prints when the file system refused it.
const DENIED: &str =
    "(?:Permission denied|Operation not permitted|Read-only file system|Access is denied)";

/// A coreutils refusal that quotes its path, `rm: cannot remove 'x': ...`,
/// whose verb tells a read from a write.
static QUOTED_DENIAL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r"^[A-Za-z0-9_.-]+: cannot ([a-z ]+) '(.+)': {DENIED}\.?$"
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

/// What no fenced process reads or writes, and the temp folder all write.
pub(crate) struct Floor {
    pub data_root: PathBuf,
    pub deny_read: Vec<PathBuf>,
    pub temp_dir: PathBuf,
}

/// A sandbox that can run on this machine: the loopback ports the fence's
/// proxy may listen on, and the words the status names the sandbox and
/// what one fenced command keeps by.
pub(crate) struct Opened {
    pub ports: Vec<u16>,
    pub enforced_through: &'static str,
    pub keeps: &'static str,
}

/// One command as the sandbox starts it, the folder of the run's own it
/// removes after, and the file in that folder the run holds open while it
/// lives, where the sandbox marks a live run so.
pub(crate) struct Wrapped {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    pub own: Option<PathBuf>,
    pub live: Option<std::fs::File>,
}

/// Folders one owner gives a fenced process.
#[derive(Debug, Clone, Default)]
pub struct Folders {
    pub owner: String,
    /// Folders and files it writes; it reads them too.
    pub write: Vec<PathBuf>,
    /// Folders it reads beyond the ones it writes.
    pub read: Vec<PathBuf>,
    /// Paths that do not exist yet, each of which it may make.
    pub create: Vec<PathBuf>,
}

/// What one fenced process may do.
#[derive(Clone, Default)]
pub struct RunPolicy {
    pub folders: Vec<Folders>,
    /// Hosts it reaches, as `host[:port]` or `*.domain[:port]`; a host named
    /// here also opens its private address.
    pub hosts: Vec<String>,
    /// Whether it reaches every address now, beyond its hosts: read at each
    /// request, so a level that drops applies at once. Absent, it reaches
    /// its hosts alone.
    pub every_host: Option<EveryHost>,
}

/// The owner an app's own folders are given by.
pub fn app_owner(app: &str) -> String {
    format!("app:{app}")
}

/// The owner one conversation's folders are given by, inside its app's.
pub fn conversation_owner(app: &str, session: &str) -> String {
    format!("{}/session:{session}", app_owner(app))
}

/// The owner of the temp folder and the working folder of a process whose
/// policy names no owner, which is never forgotten.
pub(crate) const FENCE_OWNER: &str = "fence";

/// The owner of the folder of the program an app host runs, as the probe
/// gives it, which is never forgotten. It is not the fence's own: on
/// Windows the fence's folders share one holder, which each process
/// converges to its own folders, and the probe's tries run at once, so a
/// try without this folder would take it from the host try while its
/// program starts.
const PROBE_OWNER: &str = "probe";

/// The app or the conversation an owner's name names; none for the
/// platform's own owners.
fn owner_named(name: &str) -> Option<Owner> {
    let app = name.strip_prefix("app:")?;
    Some(match app.split_once("/session:") {
        Some((app, session)) => Owner::Conversation {
            app: app.to_string(),
            session: session.to_string(),
        },
        None => Owner::App(app.to_string()),
    })
}

/// How one fenced process starts: its working folder, its policy, its
/// words in logs, what to say while it waits for its folders, and
/// variables it runs with beyond the sandbox's own.
pub struct WrapOptions<'a> {
    pub cwd: &'a Path,
    pub policy: RunPolicy,
    pub label: &'a str,
    pub on_wait: Option<&'a (dyn Fn(&str) + Send + Sync)>,
    /// Asks about a host the policy does not cover while the process runs;
    /// without it such a host is refused at once.
    pub ask_host: Option<AskHost>,
    pub env: Vec<(String, String)>,
}

/// One fenced process, ready to start.
pub struct Fenced {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    pass: ProxyPass,
    own: Option<PathBuf>,
    live: Option<std::fs::File>,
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

fn text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// A path's folder; a root is its own.
pub(crate) fn dirname(path: &Path) -> PathBuf {
    path.parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map_or_else(|| path.to_path_buf(), Path::to_path_buf)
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
    report: OnceCell<SandboxReport>,
    probed: Notify,
    approved: Mutex<HashMap<String, Allowed>>,
    proxy: Arc<FenceProxy>,
    sandbox: Arc<sandbox::Sandbox>,
}

impl Fence {
    pub fn new(options: FenceOptions) -> Fence {
        let temp_dir = system_temp().join(sandbox::temp_name());
        let sandbox = Arc::new(sandbox::Sandbox::new(
            Floor {
                data_root: options.data_root.clone(),
                deny_read: options.deny_read.clone(),
                temp_dir: temp_dir.clone(),
            },
            options.log.clone(),
        ));
        Fence {
            proxy: Arc::new(FenceProxy::new(options.daemon_port)),
            options,
            temp_dir,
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

    /// The temp folder every fenced process writes.
    pub fn temp_dir(&self) -> &Path {
        &self.temp_dir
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
        if let Err(e) = std::fs::create_dir_all(&self.temp_dir) {
            return not_enforced(&format!("{}: {e}", self.temp_dir.display()));
        }
        let opened = match self.sandbox.open(&self.proxy).await {
            Ok(opened) => opened,
            Err(why) => return not_enforced(&why),
        };
        if let Err(why) = self.proxy.start(&opened.ports).await {
            return not_enforced(&why);
        }
        self.prove(&opened).await
    }

    /// The keychain try and the port try, each one program that bash starts
    /// alone, with no fork of its own: Git Bash forks for each command of a
    /// script, and on a busy machine a script of a few commands takes longer
    /// than the probe's wall. The keychain try asks the system's keychain
    /// for the platform's own credential, each system with its own program.
    /// The port try prints the HTTP status curl got, `000` when it got none,
    /// on a line of its own: a run's output joins its two streams in the
    /// order they arrive, and the refusal bash writes on the other stream
    /// may arrive on either side of it. Inside the fence it first writes
    /// [`PROBE_FILE`] with a builtin of bash and then execs curl, which
    /// forks nothing either.
    fn tries(&self) -> [String; 2] {
        let port = self.options.daemon_port;
        [
            sandbox::keychain_try(&self.options.keychain_service),
            format!(
                "curl -s -m 3 -o /dev/null -w '\\n%{{http_code}}\\n' http://127.0.0.1:{port}/hello"
            ),
        ]
    }

    /// What a port run shows: reachable only on an HTTP 200, as a proxy
    /// answers a refusal with its own status, which curl does not count as
    /// a failure. The status is the run's line of three digits, among the
    /// lines bash may write beside it; a run with none leaves the try
    /// untested.
    fn read_port(port: &RunOutcome) -> FenceTry {
        let status = port
            .output
            .lines()
            .map(str::trim)
            .rfind(|line| line.len() == 3 && line.bytes().all(|b| b.is_ascii_digit()));
        match status {
            Some("200") => FenceTry::Reachable,
            Some(_) => FenceTry::Blocked,
            None => FenceTry::Untested,
        }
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

    /// One probe command inside the fence under a policy, and whether its
    /// run's own folder holds [`PROBE_FILE`] when it ends.
    async fn fenced_try(
        &self,
        command: &str,
        label: &str,
        policy: RunPolicy,
    ) -> Result<(RunOutcome, bool), String> {
        let fenced = self
            .wrap(
                command,
                WrapOptions {
                    cwd: &self.temp_dir,
                    policy,
                    label,
                    on_wait: None,
                    ask_host: None,
                    env: Vec::new(),
                },
            )
            .await?;
        let outcome = run(
            &fenced.argv,
            &fenced.env,
            &self.temp_dir,
            PROBE_WALL,
            PROBE_BYTES,
            Watch {
                stop: &CancellationToken::new(),
                on_update: None,
            },
        )
        .await;
        let wrote = fenced
            .own
            .as_ref()
            .is_some_and(|own| own.join(PROBE_FILE).is_file());
        fenced.release().await;
        outcome
            .map(|outcome| (outcome, wrote))
            .map_err(|e| e.to_string())
    }

    /// Runs both tries inside the fence, the port try outside it, the read
    /// of the platform's own credential and the program an app host runs
    /// inside the fence, all at once. A try whose target is not reached
    /// outside the fence proves nothing and stays untested; a run that its
    /// wall ended, or a read the keychain did not answer, proves nothing
    /// either, and the probe says it did not finish. A fenced port try that
    /// did not write its file shows that a command cannot keep its files in
    /// the fence's temp folder, and the probe names the folder. On Windows
    /// the port try also writes in a folder the probe makes in the root of
    /// the temp folder's drive, which inherits the root's DACL and which no
    /// owner gives: a write that lands there shows that a command writes
    /// folders nobody gave it, and the probe names that folder.
    async fn prove(&self, opened: &Opened) -> SandboxReport {
        let bash = match find_bash() {
            Ok(bash) => text(&bash),
            Err(why) => return not_enforced(&why),
        };
        let env = std::env::vars_os().collect::<Vec<_>>();
        let outside = |command: String| {
            let argv = [bash.clone(), "-c".into(), command];
            let env = &env;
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
        #[cfg(windows)]
        let ungiven = match sandbox::Ungiven::make(&self.temp_dir) {
            Ok(ungiven) => ungiven,
            Err(e) => {
                return not_enforced(&format!(
                    "the probe could not make a folder that no one gave a fenced command ({e})"
                ));
            }
        };
        let [keychain, port] = self.tries();
        #[cfg(windows)]
        let writing_port = format!(
            ": > \"$HOME/{PROBE_FILE}\"; : > {}; exec {port}",
            shell_quote(&text(&ungiven.path().join(PROBE_FILE)))
        );
        #[cfg(not(windows))]
        let writing_port = format!(": > \"$HOME/{PROBE_FILE}\"; exec {port}");
        let (out_keychain, out_port, in_keychain, in_port, host) = tokio::join!(
            self.own_credential(),
            outside(port),
            self.fenced_try(&keychain, "probe", RunPolicy::default()),
            self.fenced_try(&writing_port, "probe", RunPolicy::default()),
            self.host_try(),
        );
        let outside = match (out_keychain, out_port) {
            (Some(k), Ok(p)) if !p.wall_timed_out => (k, Self::read_port(&p)),
            (_, Err(e)) => {
                return not_enforced(&format!("the probe did not start ({e})"));
            }
            _ => return not_enforced("the probe did not finish"),
        };
        let inside = match (in_keychain, in_port) {
            (Ok((k, _)), Ok((p, _))) if k.wall_timed_out || p.wall_timed_out => {
                return not_enforced("the fenced probe did not finish");
            }
            (Ok((k, _)), Ok((p, wrote))) => {
                #[cfg(windows)]
                if let Some(why) = sandbox::not_started(&k).or_else(|| sandbox::not_started(&p)) {
                    return not_enforced(&why);
                }
                if !wrote {
                    return not_enforced(&format!(
                        "a fenced command cannot write in the fence's temp folder {}",
                        self.temp_dir.display()
                    ));
                }
                #[cfg(windows)]
                if ungiven.path().join(PROBE_FILE).exists() {
                    return not_enforced(&format!(
                        "a fenced command wrote in {}, a folder that no one gave it",
                        ungiven.path().display()
                    ));
                }
                (
                    sandbox::read_keychain(&self.options.keychain_service, &k),
                    Self::read_port(&p),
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
                    "Enforced through {}: a fenced command cannot read the keychain or reach Hearthscale, and {}.{}",
                    opened.enforced_through,
                    opened.keeps,
                    if node == NodeTry::Ran {
                        " Apps run their own programs inside it too."
                    } else {
                        " Apps cannot run their own programs inside it, so an app that needs the network is unavailable."
                    }
                )
            } else {
                format!(
                    "Not enforced: keychain {}, platform port {}. {UNFENCED}.",
                    words(keychain),
                    words(port)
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
            folders: vec![Folders {
                owner: PROBE_OWNER.into(),
                read: vec![dirname(Path::new(program))],
                ..Folders::default()
            }],
            ..RunPolicy::default()
        };
        match self.fenced_try(&command, "probe host", policy).await {
            Ok((outcome, _)) if outcome.code == Some(0) => NodeTry::Ran,
            Ok((outcome, _)) => {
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
    /// so also opens its private address.
    pub fn approve(&self, scope: &str, paths: &[String], hosts: &[String]) {
        let mut approved = locked(&self.approved);
        let held = approved.entry(scope.to_string()).or_default();
        held.0.extend(paths.iter().cloned());
        held.1.extend(hosts.iter().cloned());
    }

    /// What violations allowed for one scope, as the next process gets it:
    /// a path that exists is written, and one that does not yet may be
    /// made.
    pub fn approved_in(&self, scope: &str) -> Approved {
        let approved = locked(&self.approved);
        let Some((paths, hosts)) = approved.get(scope) else {
            return Approved::default();
        };
        let (write, create) = paths.iter().map(PathBuf::from).partition(|p| p.exists());
        Approved {
            write,
            create,
            hosts: hosts.iter().cloned().collect(),
        }
    }

    /// One command under its policy. The temp folder is always written; a
    /// working folder outside every folder is read, given by the first
    /// owner.
    pub async fn wrap(&self, command: &str, options: WrapOptions<'_>) -> Result<Fenced, String> {
        let policy = self.whole(options.policy, Some(options.cwd));
        let write: Vec<PathBuf> = policy
            .folders
            .iter()
            .flat_map(|f| f.write.iter().cloned())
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
            .wrap(
                command,
                &policy,
                &pass,
                options.label,
                options.on_wait,
                &options.env,
            )
            .await?;
        Ok(Fenced {
            argv: wrapped.argv,
            env: wrapped.env,
            pass,
            own: wrapped.own,
            live: wrapped.live,
            cwd: options.cwd.to_path_buf(),
            write,
            data_root: self.options.data_root.clone(),
        })
    }

    /// A policy with the temp folder every fenced process writes, given by
    /// the fence, which is never forgotten, so the grant on it is made once
    /// and nothing takes it back; and a working folder outside every folder
    /// read, given by the most specific owner, a conversation before its
    /// app, so two conversations with different such folders do not share a
    /// holder.
    fn whole(&self, policy: RunPolicy, cwd: Option<&Path>) -> RunPolicy {
        let mut folders = vec![Folders {
            owner: FENCE_OWNER.into(),
            write: vec![self.temp_dir.clone()],
            ..Folders::default()
        }];
        folders.extend(policy.folders);
        let reach: Vec<PathBuf> = folders
            .iter()
            .flat_map(|f| f.write.iter().chain(&f.read).cloned())
            .collect();
        if let Some(cwd) = cwd
            && !is_inside_any(cwd, &reach)
        {
            let owner = folders
                .last()
                .map_or(FENCE_OWNER, |f| f.owner.as_str())
                .to_string();
            folders.push(Folders {
                owner,
                read: vec![cwd.to_path_buf()],
                ..Folders::default()
            });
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

    /// Whether fenced commands reach the home root on this machine.
    pub fn reaches_home(&self) -> bool {
        sandbox::REACHES_HOME
    }

    /// Gives the sandbox the folders of a process that is still to come,
    /// in the background, so the process starts at once when it comes.
    pub fn ready(&self, label: &str, policy: RunPolicy) {
        if !self.enforced() {
            return;
        }
        let policy = self.whole(policy, None);
        let sandbox = self.sandbox.clone();
        let log = self.options.log.clone();
        let label = label.to_string();
        tokio::spawn(async move {
            if let Err(e) = sandbox.ready(&label, &policy).await {
                log.write(
                    "fence",
                    LogLevel::Warn,
                    &format!("the folders of {label} were not given ahead: {e}"),
                );
            }
        });
    }

    /// Takes back what violations allowed the owner's own scope, then the
    /// folders an owner that ended was given, and those of every owner
    /// inside it. The folders are taken back in the background, because
    /// taking a large folder back walks every file below it.
    pub fn forget(&self, owner: &str) {
        let scope = match owner_named(owner) {
            Some(Owner::App(app)) => Some(app_owner(&app)),
            Some(Owner::Conversation { session, .. }) => Some(format!("session:{session}")),
            None => None,
        };
        if let Some(scope) = scope {
            locked(&self.approved).remove(&scope);
        }
        if !self.enforced() {
            return;
        }
        let sandbox = self.sandbox.clone();
        let log = self.options.log.clone();
        let owner = owner.to_string();
        tokio::spawn(async move {
            if let Err(e) = sandbox.forget(&owner).await {
                log.write(
                    "fence",
                    LogLevel::Warn,
                    &format!("the folders of {owner} were not taken back: {e}"),
                );
            }
        });
    }

    /// Takes back, in the background, what the sandbox keeps for the apps
    /// and conversations of this daemon's data root that `live` no longer
    /// names, and for data roots that no longer exist; the platform's own
    /// owners keep theirs.
    pub fn forget_gone(&self, live: impl Fn(&Owner) -> bool + Send + Sync + 'static) {
        if !self.enforced() {
            return;
        }
        let sandbox = self.sandbox.clone();
        let log = self.options.log.clone();
        tokio::spawn(async move {
            let gone = move |name: &str| owner_named(name).is_some_and(|owner| !live(&owner));
            if let Err(e) = sandbox.forget_gone(&gone).await {
                log.write(
                    "fence",
                    LogLevel::Warn,
                    &format!("the folders of owners that are gone were not taken back: {e}"),
                );
            }
        });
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
        let mut add = |raw: &str, read: bool, line: &str| {
            if raw.trim().is_empty() {
                return;
            }
            let path = self.path_of(raw);
            let at = Path::new(&path);
            if is_inside_any(at, floor) || (!read && is_inside_any(at, &self.write)) {
                return;
            }
            lines.push(line.to_string());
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
                add(&quoted[2], READ_VERBS.is_match(&quoted[1]), line);
            } else if let Some(bare) = (!line.contains('\''))
                .then(|| BARE_DENIAL.captures(line))
                .flatten()
            {
                let reader = bare.get(1).is_some_and(|program| {
                    let name = program.as_str().rsplit('/').next().unwrap_or_default();
                    READERS.contains(&name)
                });
                add(&bare[3], bare.get(2).is_some() || reader, line);
            } else if let Some(misreported) = MISREPORTED.captures(line)
                && std::fs::metadata(self.path_of(&misreported[1])).is_ok_and(|m| m.is_file())
            {
                add(&misreported[1], false, line);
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
    pub async fn release(mut self) {
        drop(self.live.take());
        if let Some(own) = &self.own {
            let _ = tokio::fs::remove_dir_all(own).await;
        }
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
