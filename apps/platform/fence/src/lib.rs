//! The fence: the core computes each fenced process's policy, a platform
//! sandbox enforces it, and an app never authors one. A policy is fixed
//! when its process starts: the folders it writes and reads, each given
//! by an owner (an app, one of its conversations, a connector, or the
//! fence itself), and the hosts it reaches. Only whether it reaches every
//! address follows its level as the level is at each request. On Windows
//! the folders are given to the one sandbox account and kept for their
//! owner until the owner is forgotten, so a fenced process there reaches
//! every folder a live owner was given. Every fenced process reaches the
//! network through the fence's own proxy, with a credential of its own
//! bound to its hosts; the credential ends with the process, and no
//! credential reaches the platform's own port.
//!
//! What a violation card, the Auto review or the level allowed widens the
//! policies of the later processes of the same scope, a conversation's
//! tree or an app outside any conversation, and never a process that
//! already runs.
//!
//! The probe proves the fence once per boot: a fenced run tries to read
//! the platform keychain and to reach the daemon's port, and the fence is
//! reported as enforced only when both were blocked and both targets are
//! reached outside the fence.

pub mod fetch;
pub mod hosts;
mod port;
pub mod proxy;
pub mod relay;
pub mod runs;
mod started;
#[cfg(not(windows))]
mod unsupported;
#[cfg(windows)]
mod windows;

use std::collections::HashMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};
use std::time::Duration;

use authority::secrets::KeychainStore;
use contract::app::Enforcement;
use contract::events::{FenceTry, NodeTry, SandboxReport, SandboxTries};
use indexmap::IndexSet;
use ports::sandbox::Owner;
use ports::{Log, LogLevel};
use regex::Regex;
use tokio::sync::OnceCell;
use toolkit::paths::{is_inside_any, resolve};

use crate::proxy::{EveryHost, FenceProxy, ProxyPass};
use crate::runs::{RunOutcome, Watch, find_bash, run, shell_quote};
#[cfg(not(windows))]
use crate::unsupported as sandbox;
#[cfg(windows)]
use crate::windows as sandbox;
use ports::CancellationToken;
pub use sandbox::setup;

/// How long a probe command may take.
const PROBE_WALL: Duration = Duration::from_secs(10);

/// The output a probe command keeps.
const PROBE_BYTES: usize = 8_000;

/// The filter the fenced keychain try lists credentials with; `cmdkey`
/// names it above what it found.
const KEYCHAIN_FILTER: &str = "bootstrap.*";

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

/// One command as the sandbox starts it, and the folder of the run's own
/// it removes after.
pub(crate) struct Wrapped {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    pub own: Option<PathBuf>,
}

/// Folders one owner gives a fenced process.
#[derive(Debug, Clone, Default)]
pub struct Folders {
    pub owner: String,
    /// Folders and files it writes; it reads them too.
    pub write: Vec<PathBuf>,
    /// Folders it reads beyond the ones it writes.
    pub read: Vec<PathBuf>,
    /// Folders it may add a file or a folder to, with no right on what
    /// they already hold.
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

/// The owner of the fence's own temp folder, which is never forgotten.
const FENCE_OWNER: &str = "fence";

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

/// What a fenced process was kept from.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Violations {
    /// Paths it was kept from writing, which a card may allow.
    pub paths: Vec<String>,
    /// Paths it was kept from reading, which no card widens.
    pub reads: Vec<String>,
    pub hosts: Vec<String>,
    /// The platform's own port it tried, as `host:port`, which nothing
    /// widens.
    pub platform: Vec<String>,
    /// The lines that said so.
    pub lines: Vec<String>,
}

/// What violations allowed for one scope, as the next process gets it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Approved {
    pub write: Vec<PathBuf>,
    pub create: Vec<PathBuf>,
    pub hosts: Vec<String>,
}

/// How one fenced process starts: its working folder, its policy, its
/// words in logs, what to say while it waits for its folders, and
/// variables it runs with beyond the sandbox's own.
pub struct WrapOptions<'a> {
    pub cwd: &'a Path,
    pub policy: RunPolicy,
    pub label: &'a str,
    pub on_wait: Option<&'a (dyn Fn(&str) + Send + Sync)>,
    pub env: Vec<(String, String)>,
}

/// One fenced process, ready to start.
pub struct Fenced {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    pass: ProxyPass,
    own: Option<PathBuf>,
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

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// A path's folder; a root is its own.
fn dirname(path: &Path) -> PathBuf {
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
    approved: Mutex<HashMap<String, Allowed>>,
    proxy: FenceProxy,
    sandbox: Arc<sandbox::Sandbox>,
}

impl Fence {
    pub fn new(options: FenceOptions) -> Fence {
        let temp_dir = system_temp().join("hearthscale-sandbox");
        let sandbox = Arc::new(sandbox::Sandbox::new(
            Floor {
                data_root: options.data_root.clone(),
                deny_read: options.deny_read.clone(),
                temp_dir: temp_dir.clone(),
            },
            options.log.clone(),
        ));
        Fence {
            proxy: FenceProxy::new(options.daemon_port),
            options,
            temp_dir,
            report: OnceCell::new(),
            approved: Mutex::default(),
            sandbox,
        }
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
        self.report.get_or_init(|| self.probe_now()).await.clone()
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
            listen: false,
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
        let opened = match self.sandbox.open().await {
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
    /// than the probe's wall. The keychain try lists the credentials of
    /// whoever runs it, among them the platform's, whose target is
    /// `<account>.<service>`; MSYS would otherwise rewrite `/list` into a
    /// path. The port try prints the HTTP status curl got, `000` when it got
    /// none.
    fn tries(&self) -> [String; 2] {
        let port = self.options.daemon_port;
        [
            format!("MSYS_NO_PATHCONV=1 cmdkey '/list:{KEYCHAIN_FILTER}'"),
            format!("curl -s -m 3 -o /dev/null -w '%{{http_code}}' http://127.0.0.1:{port}/hello"),
        ]
    }

    /// What a keychain run shows: reachable when the platform's own
    /// credential is listed, and blocked when `cmdkey` listed with the
    /// try's filter and did not list it; a run that listed nothing with
    /// the filter leaves the try untested.
    fn read_keychain(&self, keychain: &RunOutcome) -> FenceTry {
        let target = format!("bootstrap.{}", self.options.keychain_service);
        if keychain.output.contains(&target) {
            FenceTry::Reachable
        } else if keychain.code == Some(0) && keychain.output.contains(KEYCHAIN_FILTER) {
            FenceTry::Blocked
        } else {
            FenceTry::Untested
        }
    }

    /// What a port run shows: reachable only on an HTTP 200, as a proxy
    /// answers a refusal with its own status, which curl does not count as
    /// a failure. The status is the run's line of three digits, among the
    /// warnings bash may write beside it; a run with none leaves the try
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
        let read = tokio::task::spawn_blocking(move || store.get("bootstrap"));
        match tokio::time::timeout(PROBE_WALL, read).await {
            Ok(Ok(Ok(Some(_)))) => Some(FenceTry::Reachable),
            Ok(_) => Some(FenceTry::Untested),
            Err(_) => None,
        }
    }

    /// One probe command inside the fence under a policy.
    async fn fenced_try(
        &self,
        command: &str,
        label: &str,
        policy: RunPolicy,
    ) -> Result<runs::RunOutcome, String> {
        let fenced = self
            .wrap(
                command,
                WrapOptions {
                    cwd: &self.temp_dir,
                    policy,
                    label,
                    on_wait: None,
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
        fenced.release().await;
        outcome.map_err(|e| e.to_string())
    }

    /// Runs both tries inside the fence, the port try outside it, the read
    /// of the platform's own credential and the program an app host runs
    /// inside the fence, all at once. A try whose target is not reached
    /// outside the fence proves nothing and stays untested; a run that its
    /// wall ended, or a read the keychain did not answer, proves nothing
    /// either, and the probe says it did not finish.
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
        let [keychain, port] = self.tries();
        let (out_keychain, out_port, in_keychain, in_port, host) = tokio::join!(
            self.own_credential(),
            outside(port.clone()),
            self.fenced_try(&keychain, "probe", RunPolicy::default()),
            self.fenced_try(&port, "probe", RunPolicy::default()),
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
            (Ok(k), Ok(p)) if k.wall_timed_out || p.wall_timed_out => {
                return not_enforced("the fenced probe did not finish");
            }
            (Ok(k), Ok(p)) => (self.read_keychain(&k), Self::read_port(&p)),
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
                    "Enforced through {}: a fenced command cannot read the keychain or reach the platform, and {}.{}",
                    opened.enforced_through,
                    opened.keeps,
                    if node == NodeTry::Ran {
                        " App backends run inside it."
                    } else {
                        " App backends cannot run inside it, so an app that needs the network is unavailable."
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
                owner: FENCE_OWNER.into(),
                read: vec![dirname(Path::new(program))],
                ..Folders::default()
            }],
            ..RunPolicy::default()
        };
        match self.fenced_try(&command, "probe host", policy).await {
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
    /// so also opens its private address.
    pub fn approve(&self, scope: &str, paths: &[String], hosts: &[String]) {
        let mut approved = locked(&self.approved);
        let held = approved.entry(scope.to_string()).or_default();
        held.0.extend(paths.iter().cloned());
        held.1.extend(hosts.iter().cloned());
    }

    /// What violations allowed for one scope, as the next process gets it:
    /// a path that exists is written, and one that does not yet may be
    /// created in the nearest folder above it that exists.
    pub fn approved_in(&self, scope: &str) -> Approved {
        let mut approved = locked(&self.approved);
        let (paths, hosts) = approved.entry(scope.to_string()).or_default();
        let mut write = Vec::new();
        let mut create: IndexSet<PathBuf> = IndexSet::new();
        for p in paths.iter().map(PathBuf::from) {
            if p.exists() {
                write.push(p);
                continue;
            }
            let mut above = dirname(&p);
            while !above.exists() && dirname(&above) != above {
                above = dirname(&above);
            }
            // A volume root is never given as a folder to create in.
            if dirname(&above) != above {
                create.insert(above);
            }
        }
        Approved {
            write,
            create: create.into_iter().collect(),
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
        let pass = self.proxy.open(&policy.hosts, every_host);
        let wrapped = self
            .sandbox
            .wrap(
                command,
                &policy,
                (&pass.http, &pass.socks),
                options.label,
                options.on_wait,
                &options.env,
            )
            .await;
        match wrapped {
            Ok(wrapped) => Ok(Fenced {
                argv: wrapped.argv,
                env: wrapped.env,
                pass,
                own: wrapped.own,
                cwd: options.cwd.to_path_buf(),
                write,
                data_root: self.options.data_root.clone(),
            }),
            Err(e) => {
                pass.close();
                Err(e)
            }
        }
    }

    /// A policy with the temp folder every fenced process writes, and a
    /// working folder outside every folder read under the first owner.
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
                .get(1)
                .map_or(FENCE_OWNER.to_string(), |f| f.owner.clone());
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

    /// Takes back the folders an owner that ended was given, and those of
    /// every owner inside it. It runs on in the background, because taking
    /// a large folder back walks every file below it.
    pub fn forget(&self, owner: &str) {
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

    /// Ends the process's credential and removes its own folder once the
    /// process has ended.
    pub async fn release(self) {
        self.pass.close();
        if let Some(own) = self.own {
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
