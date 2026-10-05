//! The session log: the sessions a turn reads and appends to, and the
//! helpers a session started.

use std::collections::{HashMap, HashSet};

use contract::principal::{Origin, PrincipalRef};
use contract::session::{
    Entry, EntryBody, ForkPoint, SessionCell, SessionProcess, SessionRoot, SessionStatus,
    SpawnPoint, StopReason,
};
use serde::{Deserialize, Serialize};

/// The facts of a session's `session.created` entry.
#[derive(Debug, Clone, PartialEq)]
pub struct Created {
    pub at: String,
    pub app: String,
    pub app_version: String,
    pub agent: String,
    pub authority_session: String,
    pub project: Option<String>,
    pub forked_from: Option<ForkPoint>,
    pub spawned_by: Option<SpawnPoint>,
    pub started_by: Option<PrincipalRef>,
}

/// The turn a session ended last, and why.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LastTurn {
    pub id: String,
    pub stop_reason: StopReason,
}

/// What a conversation's requests have spent, by the log.
#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize, Deserialize)]
pub struct Spent {
    pub tokens: u64,
    pub rounds: u64,
}

pub struct AppendOptions {
    pub by: PrincipalRef,
    pub origin: Origin,
    /// Fsync the line before answering: the write order of turns and calls
    /// needs it before anything the line promises runs.
    pub fsync: bool,
}

pub struct CreateOptions {
    pub app: String,
    pub app_version: String,
    pub agent: String,
    pub project: Option<String>,
    pub started_by: Option<PrincipalRef>,
    pub forked_from: Option<ForkPoint>,
    /// A helper: the session and the `spawn_agent` call that started it.
    pub spawned_by: Option<SpawnPoint>,
    pub authority_session: Option<String>,
    pub by: PrincipalRef,
    pub origin: Origin,
}

/// One session as a turn reads it: its log, and what the log derives.
#[derive(Debug, Clone)]
pub struct SessionState {
    pub created: Created,
    pub entries: Vec<Entry>,
    pub leaf: Option<String>,
    /// Whether a `session.title` entry named the session.
    pub titled: bool,
    /// The model the person chose for the session.
    pub model: Option<String>,
    /// The project the session is filed in now.
    pub project: Option<String>,
    pub open_turn: Option<String>,
    pub last_turn: Option<LastTurn>,
    pub spent: Spent,
    /// The folders attached to the session by `session.roots` entries.
    pub roots: Vec<SessionRoot>,
    /// Every path a completed call read or wrote, in the form two paths
    /// compare in.
    pub read_paths: HashSet<String>,
    /// The newest description of each image, by asset id: the index of its
    /// `asset.described` entry in `entries`.
    pub descriptions: HashMap<String, usize>,
    /// The newest fold and the newest clearing watermark, by entry index.
    pub fold: Option<usize>,
    pub cleared: Option<usize>,
}

/// A session as the index lists it.
#[derive(Debug, Clone, PartialEq)]
pub struct Summary {
    pub id: String,
    pub app: String,
    pub title: String,
    pub status: SessionStatus,
    pub spawned_by: Option<String>,
    pub started_by: Option<PrincipalRef>,
    pub authority_session: String,
    pub spent: Spent,
}

/// The append-only log every durable fact of a session is one entry of.
/// Appends run one after another; a failure is answered in words.
pub trait SessionLog: Send + Sync {
    /// A session's state; none for a session the log does not hold.
    fn open(&self, id: &str) -> Result<Option<SessionState>, String>;
    /// A session's row; none for a session the log does not hold.
    fn summary(&self, id: &str) -> Result<Option<Summary>, String>;
    /// The helpers a session started, archived or not.
    fn helpers(&self, id: &str) -> Result<Vec<Summary>, String>;
    fn leaf(&self, id: &str) -> Result<Option<String>, String>;
    /// The current leaf's chain, root first: what the model follows.
    fn leaf_path(&self, id: &str) -> Result<Vec<Entry>, String>;
    /// Appends one entry after the appends before it; tree entries carry
    /// the parent the caller chose.
    fn append(&self, id: &str, body: EntryBody, options: AppendOptions) -> Result<Entry, String>;
    /// Creates a session and answers its id.
    fn create(&self, options: CreateOptions) -> Result<String, String>;
    /// The sessions whose log holds an open turn.
    fn open_turns(&self) -> Result<Vec<String>, String>;
    /// Every session whose log shows commands running in the background,
    /// with those commands.
    fn running_processes(&self) -> Result<Vec<(String, Vec<SessionProcess>)>, String>;
    /// Every session whose log shows programs running, with those
    /// programs.
    fn running_cells(&self) -> Result<Vec<(String, Vec<SessionCell>)>, String>;
}
