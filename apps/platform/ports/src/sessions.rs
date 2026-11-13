//! The session log: the sessions a turn reads and appends to, and the
//! helpers a session started.

use std::collections::{HashMap, HashSet};

use contract::app::Reasoning;
use contract::authority::PermissionLevel;
use contract::harness::SpentTokens;
use contract::principal::{Origin, PrincipalRef};
use contract::session::{
    Entry, EntryBody, ForkPoint, LastTurn, PostedMessage, ReplyDraft, SessionCell, SessionProcess,
    SessionRoot, SessionStatus, SpawnPoint,
};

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

/// A message kept beside a session's log, under the number of its file.
#[derive(Debug, Clone, PartialEq)]
pub struct KeptMessage {
    pub number: u64,
    /// The id the message's entry takes in the log, so a message the log
    /// holds already is not appended again.
    pub entry: String,
    pub message: PostedMessage,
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
    /// The level the person chose for the session's turns to think at.
    pub reasoning: Option<Reasoning>,
    /// The id of the index's place the person chose for the session's
    /// searches.
    pub place: Option<String>,
    /// The project the session is filed in now.
    pub project: Option<String>,
    pub open_turn: Option<String>,
    pub last_turn: Option<LastTurn>,
    pub spent: SpentTokens,
    /// The folders attached to the session by `session.roots` entries.
    pub roots: Vec<SessionRoot>,
    /// The level the newest `session.level` entry holds.
    pub level: Option<PermissionLevel>,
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
    pub spent: SpentTokens,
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
    /// Appends a kept message's entry under the id it was kept with; none
    /// where the log holds that id already.
    fn append_kept(
        &self,
        id: &str,
        entry_id: &str,
        body: EntryBody,
        options: AppendOptions,
    ) -> Result<Option<Entry>, String>;
    /// Keeps the words of the reply a turn is writing, in place of the ones
    /// kept before, beside the log: a crash keeps them, and the log holds
    /// only the reply once it is whole.
    fn keep_reply(&self, id: &str, reply: &ReplyDraft) -> Result<(), String>;
    /// The words of the reply a turn is writing, as far as they were kept.
    fn reply(&self, id: &str) -> Result<Option<ReplyDraft>, String>;
    /// Removes the kept words once the reply is in the log.
    fn drop_reply(&self, id: &str) -> Result<(), String>;
    /// Keeps what the session's last turn saw, which the next turn compares,
    /// in place of what was kept before.
    fn keep_seen(&self, id: &str, seen: &serde_json::Value) -> Result<(), String>;
    /// What the session's last turn saw, as kept; none before a first turn.
    fn seen(&self, id: &str) -> Result<Option<serde_json::Value>, String>;
    /// Keeps a message posted to the session's running turn, after the
    /// ones kept before it, until the log holds it: a crash keeps it. It
    /// answers the message as kept.
    fn push_queued(&self, id: &str, message: &PostedMessage) -> Result<KeptMessage, String>;
    /// The messages kept for the session, oldest first; a file that does
    /// not parse is set aside and logged.
    fn queued(&self, id: &str) -> Result<Vec<KeptMessage>, String>;
    /// Removes the message kept under `number`, once the log holds it.
    fn pop_queued(&self, id: &str, number: u64) -> Result<(), String>;
    /// Removes every kept message of the session.
    fn clear_queued(&self, id: &str) -> Result<(), String>;
    /// The sessions with a kept message.
    fn queued_sessions(&self) -> Result<Vec<String>, String>;
    /// A turn id or a call id for the session that its log names nowhere
    /// and that no earlier mint answered.
    fn mint_id(&self, id: &str) -> Result<String, String>;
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
