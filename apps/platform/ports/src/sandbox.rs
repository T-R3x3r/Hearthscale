//! The sandbox: the fence a shell command runs inside, what it was kept
//! from, the approvals of a conversation, and the operating system's hold
//! on a command's processes.

use std::ffi::OsString;
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::Arc;

use async_trait::async_trait;

/// Whose folders a policy names: the fence keeps the grants of one owner
/// together and takes them back with it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Owner {
    /// The app's own data and the roots its manifest names.
    App(String),
    /// What one conversation of an app reaches beyond those.
    Conversation { app: String, session: String },
}

/// The folders of one owner a fenced command reaches.
#[derive(Debug, Clone, PartialEq)]
pub struct Folders {
    pub owner: Owner,
    pub write: Vec<PathBuf>,
    pub read: Vec<PathBuf>,
    /// Files approved in a folder that may only gain them.
    pub create: Vec<PathBuf>,
}

/// Whether a command reaches every address, asked at each connection, so
/// a level that changes while the command runs counts.
pub type EveryHost = Arc<dyn Fn() -> bool + Send + Sync>;

/// Words to show while the fence waits for a command's grants.
pub type OnWait = Arc<dyn Fn(&str) + Send + Sync>;

/// Asks, while a fenced command runs, whether it may reach a host its
/// policy does not cover; its connection waits for the answer. Answers
/// whether it may, or none when nobody can be asked now.
pub type AskHost =
    Arc<dyn Fn(String) -> Pin<Box<dyn Future<Output = Option<bool>> + Send>> + Send + Sync>;

/// What a fenced command reaches.
#[derive(Clone)]
pub struct RunPolicy {
    pub folders: Vec<Folders>,
    pub hosts: Vec<String>,
    pub every_host: Option<EveryHost>,
}

/// What a scope was allowed so far.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Approved {
    pub write: Vec<PathBuf>,
    pub create: Vec<PathBuf>,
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
    /// The label the command's grants are kept under.
    pub label: String,
    pub on_wait: Option<OnWait>,
    /// Asks about a host the command meets; without it such a host is
    /// refused at once.
    pub ask_host: Option<AskHost>,
    pub env: Vec<(String, String)>,
}

/// A command wrapped by the fence: what to start, and the run it belongs to.
pub struct Wrapped {
    pub argv: Vec<String>,
    pub env: Vec<(OsString, OsString)>,
    pub run: Box<dyn FencedRun>,
}

#[async_trait]
pub trait FencedRun: Send + Sync {
    /// What the error output says the command was kept from.
    fn violations(&self, stderr: &str) -> Violations;
    /// Ends the run's hold on the fence, once its command ended.
    async fn release(self: Box<Self>);
}

#[async_trait]
pub trait Sandbox: Send + Sync {
    /// Whether the fence holds commands on this machine.
    fn enforced(&self) -> bool;
    /// Whether a fenced command reaches the home folder.
    fn reaches_home(&self) -> bool;
    /// The folder each app's own data lies in, one folder per app.
    fn app_data_dir(&self) -> PathBuf;
    /// What a scope, such as `session:<id>`, was allowed so far.
    fn approved_in(&self, scope: &str) -> Approved;
    /// Allows a scope's later commands the paths and hosts one was kept from.
    fn approve(&self, scope: &str, paths: &[String], hosts: &[String]);
    /// Gives the fence a label's folders ahead of its next command.
    fn ready(&self, label: &str, policy: RunPolicy);
    /// Takes back every grant one owner holds.
    fn forget(&self, owner: &Owner);
    /// The argv and environment that run a command inside the fence.
    async fn wrap(&self, command: &str, wrap: Wrap) -> Result<Wrapped, String>;
    /// The bash a command runs in.
    fn bash(&self) -> Result<PathBuf, String>;
    /// Ends a process with every process under it.
    fn kill_tree(&self, pid: u32);
    /// When a process started, as the operating system reports it; none
    /// for a process that is gone.
    fn started_at(&self, pid: u32) -> Option<String>;
}
