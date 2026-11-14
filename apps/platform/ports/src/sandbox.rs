//! The sandbox: the fence a shell command runs inside, what it was kept
//! from, the approvals of a conversation, and the operating system's hold
//! on a command's processes.

use std::ffi::OsString;
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::Arc;

use async_trait::async_trait;

/// The folders a fenced command reaches.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Folders {
    /// Folders and files it writes; it reads them too.
    pub write: Vec<PathBuf>,
    /// Folders it reads beyond the ones it writes.
    pub read: Vec<PathBuf>,
}

/// Whether a command reaches every address, asked at each connection, so
/// a level that changes while the command runs counts.
pub type EveryHost = Arc<dyn Fn() -> bool + Send + Sync>;

/// Asks, while a fenced command runs, whether it may reach a host its
/// policy does not cover; its connection waits for the answer. Answers
/// whether it may, or none when nobody can be asked now.
pub type AskHost =
    Arc<dyn Fn(String) -> Pin<Box<dyn Future<Output = Option<bool>> + Send>> + Send + Sync>;

/// What a fenced command reaches.
#[derive(Clone, Default)]
pub struct RunPolicy {
    pub folders: Folders,
    /// Hosts it reaches, as `host[:port]` or `*.domain[:port]`; a host named
    /// here also opens its private address.
    pub hosts: Vec<String>,
    /// Whether it reaches every address now, beyond its hosts; absent, it
    /// reaches its hosts alone.
    pub every_host: Option<EveryHost>,
}

/// What a scope was allowed so far.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Approved {
    pub write: Vec<PathBuf>,
    pub hosts: Vec<String>,
}

/// What a fenced command's error output says it was kept from.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Violations {
    /// Paths it was kept from writing.
    pub paths: Vec<String>,
    /// Paths it was kept from reading.
    pub reads: Vec<String>,
    pub hosts: Vec<String>,
    /// The platform's own addresses it tried to reach.
    pub platform: Vec<String>,
    /// The lines that said so.
    pub lines: Vec<String>,
}

/// How one command runs under the fence.
pub struct Wrap {
    pub cwd: PathBuf,
    pub policy: RunPolicy,
    /// Asks about a host the command meets; without it such a host is
    /// refused at once.
    pub ask_host: Option<AskHost>,
    pub env: Vec<(String, String)>,
    /// The app whose lasting Python environment the command's `python` and
    /// `pip` are, over the Python that ships with Hearthscale; without it
    /// the command finds neither.
    pub python: Option<String>,
}

/// The words that tell an agent which new paths an allowed violation made,
/// so that it does not make them again; empty when it made none.
pub fn made_words(made: &[String]) -> String {
    match made {
        [] => String::new(),
        [one] => format!(" {one} exists now, made empty: do not make it again."),
        many => format!(
            " {} exist now, made empty: do not make them again.",
            many.join(", ")
        ),
    }
}

/// The bash a command runs in outside the fence, and the whole environment
/// it starts with there.
pub struct Shell {
    pub bash: PathBuf,
    pub env: Vec<(OsString, OsString)>,
}

/// A command wrapped by the fence: what to start, and the run it belongs to.
pub struct Wrapped {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    pub run: Box<dyn FencedRun>,
}

#[async_trait]
pub trait FencedRun: Send + Sync {
    /// What the error output of the command, and whether it failed, say it
    /// was kept from.
    fn violations(&self, stderr: &str, failed: bool) -> Violations;
    /// Ends the run's hold on the fence, once its command ended.
    async fn release(self: Box<Self>);
}

#[async_trait]
pub trait Sandbox: Send + Sync {
    /// Whether the fence holds commands on this machine.
    fn enforced(&self) -> bool;
    /// The folder each app's own data lies in, one folder per app.
    fn app_data_dir(&self) -> PathBuf;
    /// What a scope, such as `session:<id>`, was allowed so far.
    fn approved_in(&self, scope: &str) -> Approved;
    /// Allows a scope's later commands the paths and hosts one was kept
    /// from; answers the new paths it made for them, empty.
    fn approve(&self, scope: &str, paths: &[String], hosts: &[String]) -> Vec<String>;
    /// Allows the next run of one command of a scope, which `run` names,
    /// the paths and hosts it was kept from, beside what its run before was
    /// allowed once; answers the new paths it made for it, empty.
    fn approve_once(
        &self,
        scope: &str,
        run: &str,
        paths: &[String],
        hosts: &[String],
    ) -> Vec<String>;
    /// What the next run of one command of a scope was allowed once, which
    /// a later run of it no longer gets.
    fn take_once(&self, scope: &str, run: &str) -> Approved;
    /// The argv and environment that run a command inside the fence.
    async fn wrap(&self, command: &str, wrap: Wrap) -> Result<Wrapped, String>;
    /// The bash a command runs in outside the fence, with its environment,
    /// and the Python of the app `python` names, as `Wrap` gives it.
    async fn unfenced(&self, python: Option<&str>) -> Result<Shell, String>;
    /// Ends a process with every process under it.
    fn kill_tree(&self, pid: u32);
    /// When a process started, as the operating system reports it; none
    /// for a process that is gone.
    fn started_at(&self, pid: u32) -> Option<String>;
}
