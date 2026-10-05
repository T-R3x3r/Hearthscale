//! The agent catalogue: the installed apps' agents, manifests and folders,
//! and the skill folders apps offer each other.

use std::path::PathBuf;

use contract::app::{AgentDefinition, Manifest};

/// An app's agent, with the app version and the revision a session pins.
#[derive(Debug, Clone, PartialEq)]
pub struct AgentOf {
    pub agent: AgentDefinition,
    pub version: String,
    /// The version plus the count of changes the person accepted since.
    pub revision: String,
}

pub trait Agents: Send + Sync {
    /// The agent of an app by its key (`agent` for the default one), or
    /// the reason in words a session of it cannot run.
    fn agent_of(&self, app: &str, agent: &str) -> Result<AgentOf, String>;
    /// The manifest of an installed app.
    fn manifest(&self, app: &str) -> Option<Manifest>;
    /// The folder an installed app's package lies in.
    fn dir(&self, app: &str) -> Option<PathBuf>;
    /// The skill folders other enabled apps offer to an app's agent, in id
    /// order, each with the app that offers it.
    fn offered_skills(&self, app: &str) -> Vec<(String, PathBuf)>;
}
