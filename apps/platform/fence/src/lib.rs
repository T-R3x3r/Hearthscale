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
//! What the Auto review, the level or an app program's card allowed widens
//! the policies of the later processes of the same scope, a conversation's
//! tree or an app outside any conversation. What a card allowed once
//! widens the next run of the same command of the scope alone, together
//! with what its run before was allowed once. A path that did not exist is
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
use std::ops::Range;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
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
use toolkit::paths::{is_inside, is_inside_any, resolve, same_path};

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

/// The marks a program quotes a path with, in any language.
const QUOTES: [char; 12] = ['\'', '"', '`', '‘', '’', '“', '”', '„', '«', '»', '‹', '›'];

/// Whether a quote mark closes the stretch another opened, as each
/// language pairs them.
fn closes(open: char, mark: char) -> bool {
    match open {
        '`' => matches!(mark, '`' | '\''),
        '‘' => mark == '’',
        '“' => mark == '”',
        '„' => matches!(mark, '“' | '”'),
        '«' => mark == '»',
        '»' => mark == '«',
        '‹' => mark == '›',
        '›' => mark == '‹',
        _ => mark == open,
    }
}

/// The shell's builtins whose refusal is a read.
const READING_BUILTINS: [&str; 3] = ["cd", "source", "."];

/// The programs whose refusal is a write: each changes the paths it names
/// and reads none of them.
const WRITERS: [&str; 7] = ["mkdir", "rmdir", "rm", "unlink", "touch", "truncate", "tee"];

/// The programs whose refusal is of the folders that hold the paths it
/// names: a move takes a path out of one folder and puts it into another.
const MOVERS: [&str; 1] = ["mv"];

/// The programs whose refusal is a read.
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

/// What a system says of a refused access, asked of it for the language a
/// command runs in.
pub(crate) struct Words {
    /// Its words for a refused access.
    pub refused: Vec<String>,
    /// Its words for a refused access that only a write meets.
    pub refused_write: Vec<String>,
    /// The codes of a refused access as its programs print them, as a
    /// pattern.
    pub codes: String,
    /// The codes of a refused access that only a write meets, as a pattern.
    pub write_codes: String,
    /// Its words for a folder where a file was meant.
    pub is_directory: Vec<String>,
}

/// How a refused access reads in one command's output.
struct Refusal {
    /// A refusal in a line: the errno names and numbers and the system's
    /// codes, which no language changes, or the system's own words.
    said: Regex,
    /// A refusal that only a write meets, as a read-only file system gives.
    write: Regex,
    /// The system's words for a folder where a file was meant, which the
    /// shell on Windows prints for a write refused on a file.
    is_directory: Vec<String>,
}

/// A system's words without the white space and full stop around them.
fn trimmed(words: &str) -> String {
    words.trim().trim_end_matches('.').trim_end().to_string()
}

/// The pattern of a refusal: errno names and numbers, a system's codes and
/// its words.
fn refusal_pattern<'a>(
    errnos: &[(&str, libc::c_int)],
    codes: &[&str],
    words: impl Iterator<Item = &'a String>,
) -> Regex {
    let names = errnos.iter().map(|(name, _)| *name).collect::<Vec<_>>();
    let numbers = errnos
        .iter()
        .map(|(_, n)| n.to_string())
        .collect::<Vec<_>>();
    let mut said = vec![
        format!(r"\b(?:{})\b", names.join("|")),
        format!(r"(?i:\berrno\b\s*[=:]?\s*-?(?:{})\b)", numbers.join("|")),
    ];
    said.extend(codes.iter().map(|codes| format!("(?i:{codes})")));
    said.extend(
        words
            .map(|w| trimmed(w))
            .filter(|w| !w.is_empty())
            .map(|w| format!("(?i:{})", regex::escape(&w))),
    );
    Regex::new(&said.join("|")).expect("the refusal pattern compiles")
}

impl Refusal {
    fn of(env: &[(OsString, OsString)]) -> Refusal {
        let words = sandbox::refusal_words(env);
        let read_only = ("EROFS", libc::EROFS);
        Refusal {
            said: refusal_pattern(
                &[("EACCES", libc::EACCES), ("EPERM", libc::EPERM), read_only],
                &[&words.codes, &words.write_codes],
                words.refused.iter().chain(&words.refused_write),
            ),
            write: refusal_pattern(
                &[read_only],
                &[&words.write_codes],
                words.refused_write.iter(),
            ),
            is_directory: words
                .is_directory
                .iter()
                .map(|w| trimmed(w).to_lowercase())
                .filter(|w| !w.is_empty())
                .collect(),
        }
    }
}

/// The stretches of a text between two quote marks that pair, with the
/// doubled backslashes of a Python string taken as one, and the text
/// outside the stretches that are absolute paths, each of which a line
/// break stands for.
fn quoted(text: &str) -> (Vec<String>, String) {
    let mut found = Vec::new();
    let mut outside = String::new();
    let mut open: Option<(char, usize, usize)> = None;
    let mut rest_from = 0;
    for (at, c) in text.char_indices() {
        if !QUOTES.contains(&c) {
            continue;
        }
        match open {
            None => open = Some((c, at, at + c.len_utf8())),
            Some((mark, quote, start)) if closes(mark, c) => {
                open = None;
                let stretch = unescaped(text[start..at].trim());
                if is_absolute_like(&stretch) {
                    outside.push_str(&text[rest_from..quote]);
                    outside.push('\n');
                    rest_from = at + c.len_utf8();
                }
                found.push(stretch);
            }
            Some(_) => {}
        }
    }
    outside.push_str(&text[rest_from..]);
    (found, outside)
}

/// The paths a command names: each quoted stretch, and each absolute path
/// among the words outside the quoted paths, as the shell splits them.
fn paths_in(command: &str) -> Vec<String> {
    let (mut found, outside) = quoted(command);
    found.extend(
        outside
            .split_whitespace()
            .map(|word| {
                unescaped(
                    word.trim_matches(|c: char| QUOTES.contains(&c) || "()[]{},;:".contains(c))
                        .trim_end_matches('.'),
                )
            })
            .filter(|word| is_absolute_like(word)),
    );
    found
}

/// A field of a refusing line from where an absolute path starts in it,
/// at its start or after white space, to its end, and whether that is the
/// whole field.
fn field_path(field: &str) -> Option<(String, bool)> {
    let field = field
        .trim_matches(|c: char| c.is_whitespace() || QUOTES.contains(&c) || "()[]{},;:".contains(c))
        .trim_end_matches('.');
    let start = std::iter::once(0)
        .chain(
            field
                .char_indices()
                .filter(|(_, c)| c.is_whitespace())
                .map(|(at, c)| at + c.len_utf8()),
        )
        .find(|&at| is_absolute_like(&field[at..]))?;
    Some((unescaped(&field[start..]), start == 0))
}

fn unescaped(text: &str) -> String {
    if text.contains("\\\\") {
        text.replace("\\\\", "\\")
    } else {
        text.to_string()
    }
}

/// A line as C programs and shells print a refusal, `program: …: path:
/// words`: the program, the field before the path, and the path, each
/// where the line has it.
struct Fields<'a> {
    program: Option<&'a str>,
    before_path: Option<&'a str>,
    path: Option<&'a str>,
}

impl<'a> Fields<'a> {
    /// The fields of a line whose refusal starts at `at`.
    fn of(line: &'a str, at: usize) -> Fields<'a> {
        let program = line
            .split_once(": ")
            .map(|(first, _)| first)
            .filter(|first| !first.is_empty() && !first.contains(char::is_whitespace))
            .map(|first| first.rsplit(['/', '\\']).next().unwrap_or(first));
        let head: Vec<&str> = line[..at]
            .trim_end()
            .strip_suffix(':')
            .map(|head| head.split(": ").collect())
            .unwrap_or_default();
        Fields {
            program,
            before_path: head.len().checked_sub(2).map(|i| head[i]),
            path: head.last().copied(),
        }
    }

    /// Whether the refusal is of a read: a reading program's or builtin's.
    fn read(&self) -> bool {
        self.program.is_some_and(|p| READERS.contains(&p))
            || self
                .before_path
                .is_some_and(|b| READING_BUILTINS.contains(&b))
    }

    /// Whether the refusal is of a write: a writing program's.
    fn write(&self) -> bool {
        self.program.is_some_and(|p| WRITERS.contains(&p))
    }

    /// Whether the path is a folder the program makes.
    fn folder(&self) -> bool {
        self.program == Some("mkdir")
    }

    /// Whether the refusal is of a move.
    fn moves(&self) -> bool {
        self.program.is_some_and(|p| MOVERS.contains(&p))
    }
}

/// A line past the program that prints it, `program: `.
fn past_program(line: &str) -> &str {
    match line.split_once(": ") {
        Some((first, rest)) if !first.contains(char::is_whitespace) => rest,
        _ => line,
    }
}

/// One fenced process, ready to start.
pub struct Fenced {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    command: String,
    pass: ProxyPass,
    own: PathBuf,
    cwd: PathBuf,
    write: Vec<PathBuf>,
    /// What it reads beyond what it writes.
    read: Vec<PathBuf>,
    /// What no fenced process reads, even inside what it reads.
    hidden: Vec<PathBuf>,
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
    /// The folder of each app's Python environment and caches, which no
    /// app's backend reaches but through its programs.
    pub python_dir: PathBuf,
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

/// The paths and hosts violations allowed.
type Allowed = (IndexSet<String>, IndexSet<String>);

/// What violations allowed one command of a scope once: what its next run
/// gets, and what its last run got, which a later allowance for that run
/// keeps.
#[derive(Default)]
struct Once {
    next: Allowed,
    last: Allowed,
}

/// What a process gets of an allowance: each of its paths that exists, to
/// write, and its hosts.
fn granted((paths, hosts): &Allowed) -> Approved {
    Approved {
        write: paths
            .iter()
            .map(PathBuf::from)
            .filter(|p| p.exists())
            .collect(),
        hosts: hosts.iter().cloned().collect(),
    }
}

/// Makes each new path an allowance names whose folder exists, empty, as a
/// folder where it ends in a separator, since a sandbox gives only what
/// exists; answers the paths it made.
fn make_new(paths: &[String]) -> Vec<String> {
    paths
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
        .collect()
}

pub struct Fence {
    options: FenceOptions,
    temp_dir: PathBuf,
    /// The folder of the runs of this data root, which one daemon holds at a
    /// time, while every daemon of the user shares the temp folder.
    runs: PathBuf,
    report: OnceCell<SandboxReport>,
    probed: Notify,
    /// What the later processes of each scope were allowed.
    approved: Mutex<HashMap<String, Allowed>>,
    /// What one command of a scope was allowed once, by scope and command.
    once: Mutex<HashMap<(String, String), Once>>,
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
            once: Mutex::default(),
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

    /// The Python of an app's commands; one that could not be made is
    /// logged, and the command runs without it.
    async fn python(&self, app: Option<&str>) -> python::Python {
        let Some(app) = app else {
            return python::Python::default();
        };
        match python::ready(&self.options.python_dir.join(app)).await {
            Ok(python) => python,
            Err(why) => {
                self.options
                    .log
                    .write("fence", LogLevel::Warn, &format!("{app}: {why}"));
                python::Python::unavailable(&why)
            }
        }
    }

    /// The bash a command runs in outside the fence, with the Python of the
    /// app `python` names.
    pub async fn unfenced(&self, python: Option<&str>) -> Result<ports::sandbox::Shell, String> {
        unfenced(self.python(python).await)
    }

    /// Removes the Python environment and caches of an app that was
    /// removed.
    pub fn remove_python(&self, app: &str) {
        let folder = self.options.python_dir.join(app);
        if let Err(e) = std::fs::remove_dir_all(&folder)
            && e.kind() != std::io::ErrorKind::NotFound
        {
            self.options.log.write(
                "fence",
                LogLevel::Warn,
                &format!("{}: {e}", folder.display()),
            );
        }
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
        let shell = match self.unfenced(None).await {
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
    /// so also opens its private address. Each new path is made as
    /// `make_new` makes it; answers the paths it made.
    pub fn approve(&self, scope: &str, paths: &[String], hosts: &[String]) -> Vec<String> {
        let made = make_new(paths);
        let mut approved = locked(&self.approved);
        let held = approved.entry(scope.to_string()).or_default();
        held.0.extend(paths.iter().cloned());
        held.1.extend(hosts.iter().cloned());
        made
    }

    /// An allowed violation widens the next run of one command of a scope,
    /// which `run` names, by the paths and hosts it named and by what the
    /// last run of that command was allowed once. Each new path is made as
    /// `make_new` makes it; answers the paths it made.
    pub fn approve_once(
        &self,
        scope: &str,
        run: &str,
        paths: &[String],
        hosts: &[String],
    ) -> Vec<String> {
        let made = make_new(paths);
        let mut once = locked(&self.once);
        let held = once
            .entry((scope.to_string(), run.to_string()))
            .or_default();
        let (last_paths, last_hosts) = std::mem::take(&mut held.last);
        held.next
            .0
            .extend(last_paths.into_iter().chain(paths.iter().cloned()));
        held.next
            .1
            .extend(last_hosts.into_iter().chain(hosts.iter().cloned()));
        made
    }

    /// What violations allowed for one scope, as the next process gets it.
    pub fn approved_in(&self, scope: &str) -> Approved {
        locked(&self.approved)
            .get(scope)
            .map(granted)
            .unwrap_or_default()
    }

    /// What violations allowed the next run of one command of a scope
    /// once, as that run gets it; a later run of the command gets it no
    /// more.
    pub fn take_once(&self, scope: &str, run: &str) -> Approved {
        let key = (scope.to_string(), run.to_string());
        let mut once = locked(&self.once);
        let Some(held) = once.get_mut(&key) else {
            return Approved::default();
        };
        held.last = std::mem::take(&mut held.next);
        let taken = granted(&held.last);
        if held.last.0.is_empty() && held.last.1.is_empty() {
            once.remove(&key);
        }
        taken
    }

    /// One command under its policy, with a new folder of its own as its home,
    /// which it alone reaches; a working folder outside every folder is read.
    pub async fn wrap(&self, command: &str, options: Wrap) -> Result<Fenced, String> {
        let python = self.python(options.python.as_deref()).await;
        let own = self.runs.join(random_hex(8));
        std::fs::create_dir_all(&own).map_err(|e| format!("{}: {e}", own.display()))?;
        let mut policy = self.whole(options.policy, &options.cwd);
        policy.folders.read.extend(python.read);
        policy.folders.write.extend(python.write);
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
            command: command.to_string(),
            pass,
            own,
            cwd: options.cwd,
            write,
            read: policy.folders.read,
            hidden: self
                .options
                .deny_read
                .iter()
                .chain([&self.temp_dir])
                .cloned()
                .collect(),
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
        locked(&self.once).retain(|(held, _), _| held != scope);
    }

    /// Ends the proxy and every credential it holds.
    pub fn close(&self) {
        self.proxy.close();
    }
}

impl Fenced {
    /// The paths and hosts the process was kept from. A line of its error
    /// output tells a refused access by a code of the refusal, which no
    /// language changes, or by the system's own words for it in the
    /// language the command runs in, and names its paths as `named_in`
    /// reads them. A failed command whose refusals name no path was kept
    /// from the new files the command names by absolute paths. A refusal is
    /// a write only where something shows one: a code or words that only a
    /// write meets, a writing program, or a path `shows_write` finds; a
    /// reading program's or builtin's refusal, and any other, is a read. A
    /// path inside the data root or one the process writes, or a read of
    /// one it reads, is a plain error of the program rather than the
    /// fence's, and is left out. A move is kept from the folders that hold
    /// its paths, and a write refused on a file the process was given alone
    /// is kept from the folder that holds the file.
    pub fn violations(&self, stderr: &str, failed: bool) -> Violations {
        let refusal = Refusal::of(&self.env);
        let mut writes: IndexSet<String> = IndexSet::new();
        let mut reads: IndexSet<String> = IndexSet::new();
        let mut lines = Vec::new();
        let floor = std::slice::from_ref(&self.data_root);
        let holder = |raw: &str| text(&dirname(Path::new(&self.path_of(raw))));
        let mut add = |raw: &str, read: bool, folder: bool| -> bool {
            let alone = !read && self.given_alone(Path::new(&self.path_of(raw)));
            let (mut path, folder) = if alone {
                (holder(raw), true)
            } else {
                (self.path_of(raw), folder)
            };
            let at = Path::new(&path);
            if is_inside_any(at, floor)
                || self.reaches(at, &self.write)
                || (read && self.reaches(at, &self.read))
            {
                return false;
            }
            if folder && !path.ends_with(std::path::MAIN_SEPARATOR) {
                path.push(std::path::MAIN_SEPARATOR);
            }
            // On Windows a write to a path Git Bash keeps outside the drives,
            // such as /usr/bin, names no folder a card can allow.
            if !read && cfg!(windows) && path.starts_with('/') {
                return true;
            }
            if read {
                reads.insert(path);
            } else {
                writes.insert(path);
            }
            true
        };
        let mut named = false;
        let mut unnamed: Vec<&str> = Vec::new();
        for raw in stderr.split('\n') {
            let line = raw.trim();
            if let Some(found) = refusal.said.find(line) {
                let fields = Fields::of(line, found.start());
                let paths = self.named_in(line, found.range(), &fields);
                if paths.is_empty() {
                    unnamed.push(line);
                }
                named |= !paths.is_empty();
                let said_write = refusal.write.is_match(line) || fields.write();
                let mut kept = false;
                for path in paths {
                    kept |= if fields.moves() {
                        add(&holder(&path), false, true)
                    } else {
                        let read = fields.read() || !(said_write || self.shows_write(&path));
                        add(&path, read, fields.folder())
                    };
                }
                if kept {
                    lines.push(line.to_string());
                }
            } else if let Some(path) = misreported(line, &refusal.is_directory)
                && std::fs::metadata(self.path_of(path)).is_ok_and(|m| m.is_file())
            {
                named = true;
                let said = line.rfind(": ").map_or(0, |at| at + 2);
                if add(path, Fields::of(line, said).read(), false) {
                    lines.push(line.to_string());
                }
            }
        }
        if failed && !named && !unnamed.is_empty() {
            let mut kept = false;
            for path in self.new_files_named() {
                kept |= add(&path, false, false);
            }
            if kept {
                lines.extend(unnamed.iter().map(|line| line.to_string()));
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

    /// The paths a refusing line names past its program: its quoted
    /// stretches, and its bare absolute paths. Programs print a bare path
    /// as a field of `program: …: path: words`, which the refusal ends too,
    /// so a bare path runs from where it starts to the end of its field,
    /// white space included. It counts where it is the whole field, and
    /// where it starts inside one, only where it exists or the command names
    /// it. A relative path counts where the command names it.
    fn named_in(&self, line: &str, refused: Range<usize>, fields: &Fields) -> Vec<String> {
        let from = line.len() - past_program(line).len();
        let pieces = [
            line.get(from..refused.start).unwrap_or_default(),
            line.get(refused.end.max(from)..).unwrap_or_default(),
        ];
        let mut found: IndexSet<String> = IndexSet::new();
        for piece in pieces {
            let (stretches, outside) = quoted(piece);
            found.extend(stretches);
            found.extend(
                outside
                    .split(": ")
                    .flat_map(|field| field.split('\n'))
                    .filter_map(field_path)
                    .filter(|(path, whole)| {
                        *whole
                            || self.command.contains(path.as_str())
                            || Path::new(&self.path_of(path)).exists()
                    })
                    .map(|(path, _)| path),
            );
        }
        found.extend(
            fields
                .path
                .map(|path| unescaped(path.trim().trim_matches(|c| QUOTES.contains(&c)))),
        );
        found
            .into_iter()
            .filter(|path| {
                !path.is_empty() && (is_absolute_like(path) || self.command.contains(path.as_str()))
            })
            .collect()
    }

    /// Whether a refused path shows a write by where it lies: where the
    /// process reads, so that its read was allowed; at a path that does
    /// not exist, which only a write makes; or where the command sends
    /// output, `> path`.
    fn shows_write(&self, raw: &str) -> bool {
        let at = PathBuf::from(self.path_of(raw));
        let sent = self.command.match_indices(raw).any(|(start, _)| {
            self.command[..start]
                .trim_end_matches(&QUOTES[..])
                .trim_end()
                .ends_with('>')
        });
        self.reaches(&at, &self.read) || !at.exists() || sent
    }

    /// Whether the process writes a path only as a file it was given, with
    /// no folder it writes around it: a move or a rename of the file needs
    /// the folder that holds it.
    fn given_alone(&self, at: &Path) -> bool {
        let (files, folders): (Vec<PathBuf>, Vec<PathBuf>) =
            self.write.iter().cloned().partition(|p| p.is_file());
        files.iter().any(|file| same_path(file, at)) && !self.reaches(at, &folders)
    }

    /// Whether the fence lets the process reach a path through `folders`:
    /// the deepest of them that holds it lies deeper than each hidden
    /// folder that holds it, since a folder given inside a hidden one is
    /// reached again.
    fn reaches(&self, at: &Path, folders: &[PathBuf]) -> bool {
        let deepest = |set: &[PathBuf]| {
            set.iter()
                .filter(|folder| is_inside(at, folder))
                .map(|folder| resolve(folder).components().count())
                .max()
        };
        deepest(folders) > deepest(&self.hidden)
    }

    /// The new files the command names by absolute paths: each path, quoted
    /// or bare, that does not exist and whose folder does.
    fn new_files_named(&self) -> Vec<String> {
        paths_in(&self.command)
            .into_iter()
            .collect::<IndexSet<_>>()
            .into_iter()
            .filter(|path| is_absolute_like(path))
            .filter(|path| {
                let at = PathBuf::from(self.path_of(path));
                !at.exists() && at.parent().is_some_and(Path::is_dir)
            })
            .collect()
    }

    /// Removes the process's own folder once the process has ended; its
    /// credential ends as the run is dropped.
    pub async fn release(self) {
        let _ = tokio::fs::remove_dir_all(&self.own).await;
    }
}

/// The path of a line that says a folder is where a file was meant, `…:
/// path: words`, which a write refused on a file can print.
fn misreported<'a>(line: &'a str, words: &[String]) -> Option<&'a str> {
    let (head, said) = line.rsplit_once(": ")?;
    words
        .contains(&trimmed(said).to_lowercase())
        .then(|| head.rsplit_once(": ").map_or(head, |(_, path)| path))
        .filter(|path| !path.trim().is_empty())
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
