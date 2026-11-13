//! The traits through which the platform's crates reach what the daemon
//! supplies, and the eleven the agent harness sees the platform through:
//! the session log, model completion, tool resolve and call, the agent
//! catalogue, the capability index, the policy, the sandbox, the isolates
//! its programs run in, the outlet for events and assets, what the
//! windows show, and the file index. The harness
//! depends on this crate alone; the platform implements each trait over
//! its own crates.

pub mod agents;
pub mod capabilities;
pub mod cells;
pub mod index;
pub mod models;
pub mod outlet;
pub mod policy;
pub mod sandbox;
pub mod sessions;
pub mod tools;
pub mod workspace;

use std::sync::Arc;

pub use async_trait::async_trait;
pub use contract;
pub use tokio_util::sync::CancellationToken;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogLevel {
    Info,
    Warn,
    Error,
}

/// The daemon's local log: one line per event. Prompts, tool arguments and
/// file paths never enter it. A write that fails loses the line, never the
/// caller's work.
pub trait Log: Send + Sync {
    fn write(&self, source: &str, level: LogLevel, message: &str);
}

/// Every port the harness runs on, as the platform supplies them.
#[derive(Clone)]
pub struct Ports {
    pub log: Arc<dyn Log>,
    pub sessions: Arc<dyn sessions::SessionLog>,
    pub models: Arc<dyn models::Models>,
    pub tools: Arc<dyn tools::Tools>,
    pub agents: Arc<dyn agents::Agents>,
    pub capabilities: Arc<dyn capabilities::CapabilityIndex>,
    pub policy: Arc<dyn policy::Policy>,
    pub sandbox: Arc<dyn sandbox::Sandbox>,
    pub cells: Arc<dyn cells::Cells>,
    pub outlet: Arc<dyn outlet::Outlet>,
    pub workspace: Arc<dyn workspace::Workspace>,
    pub index: Arc<dyn index::FileIndex>,
}
