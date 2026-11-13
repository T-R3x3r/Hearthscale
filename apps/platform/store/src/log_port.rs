//! The session store as the agent harness reads and appends to it.

use contract::session::{Entry, EntryBody, PostedMessage, ReplyDraft, SessionCell, SessionProcess};
use ports::sessions::{
    AppendOptions, CreateOptions, KeptMessage, SessionLog, SessionState, Summary,
};

use crate::index::{ListOptions, SpawnedBy};
use crate::sessions::{SessionStore, filed_project};
use contract::session::SessionRecord;

fn summary_of(record: SessionRecord) -> Summary {
    Summary {
        id: record.id,
        app: record.app,
        title: record.title,
        status: record.status,
        spawned_by: record.spawned_by,
        started_by: record.started_by,
        authority_session: record.authority_session,
        spent: record.spent,
    }
}

impl SessionLog for SessionStore {
    fn open(&self, id: &str) -> Result<Option<SessionState>, String> {
        self.with_session(id, |state| SessionState {
            created: state.created.clone(),
            entries: state.entries.clone(),
            leaf: state.leaf.clone(),
            titled: state.titled,
            model: state.model.clone(),
            reasoning: state.reasoning,
            place: state.place.clone(),
            project: filed_project(state),
            open_turn: state.open_turn.clone(),
            last_turn: state.last_turn.clone(),
            spent: state.spent,
            roots: state.roots.clone(),
            level: state.level,
            read_paths: state.read_paths.clone(),
            descriptions: state.descriptions.clone(),
            fold: state.fold,
            cleared: state.cleared,
        })
        .map_err(|e| e.to_string())
    }

    fn summary(&self, id: &str) -> Result<Option<Summary>, String> {
        SessionStore::summary(self, id)
            .map(|record| record.map(summary_of))
            .map_err(|e| e.to_string())
    }

    fn helpers(&self, id: &str) -> Result<Vec<Summary>, String> {
        SessionStore::helpers(self, id)
            .map(|records| records.into_iter().map(summary_of).collect())
            .map_err(|e| e.to_string())
    }

    fn leaf(&self, id: &str) -> Result<Option<String>, String> {
        SessionStore::leaf(self, id).map_err(|e| e.to_string())
    }

    fn leaf_path(&self, id: &str) -> Result<Vec<Entry>, String> {
        SessionStore::leaf_path(self, id).map_err(|e| e.to_string())
    }

    fn append(&self, id: &str, body: EntryBody, options: AppendOptions) -> Result<Entry, String> {
        SessionStore::append(self, id, body, options).map_err(|e| e.to_string())
    }

    fn append_kept(
        &self,
        id: &str,
        entry_id: &str,
        body: EntryBody,
        options: AppendOptions,
    ) -> Result<Option<Entry>, String> {
        SessionStore::append_kept(self, id, entry_id, body, options).map_err(|e| e.to_string())
    }

    fn keep_reply(&self, id: &str, reply: &ReplyDraft) -> Result<(), String> {
        SessionStore::keep_reply(self, id, reply).map_err(|e| e.to_string())
    }

    fn reply(&self, id: &str) -> Result<Option<ReplyDraft>, String> {
        SessionStore::reply(self, id).map_err(|e| e.to_string())
    }

    fn drop_reply(&self, id: &str) -> Result<(), String> {
        SessionStore::drop_reply(self, id).map_err(|e| e.to_string())
    }

    fn push_queued(&self, id: &str, message: &PostedMessage) -> Result<KeptMessage, String> {
        SessionStore::push_queued(self, id, message).map_err(|e| e.to_string())
    }

    fn keep_seen(&self, id: &str, seen: &serde_json::Value) -> Result<(), String> {
        SessionStore::keep_seen(self, id, seen).map_err(|e| e.to_string())
    }

    fn seen(&self, id: &str) -> Result<Option<serde_json::Value>, String> {
        SessionStore::seen(self, id).map_err(|e| e.to_string())
    }

    fn queued(&self, id: &str) -> Result<Vec<KeptMessage>, String> {
        SessionStore::queued(self, id).map_err(|e| e.to_string())
    }

    fn pop_queued(&self, id: &str, number: u64) -> Result<(), String> {
        SessionStore::pop_queued(self, id, number).map_err(|e| e.to_string())
    }

    fn clear_queued(&self, id: &str) -> Result<(), String> {
        SessionStore::clear_queued(self, id).map_err(|e| e.to_string())
    }

    fn queued_sessions(&self) -> Result<Vec<String>, String> {
        SessionStore::queued_sessions(self).map_err(|e| e.to_string())
    }

    fn mint_id(&self, id: &str) -> Result<String, String> {
        SessionStore::mint_id(self, id).map_err(|e| e.to_string())
    }

    fn create(&self, options: CreateOptions) -> Result<String, String> {
        SessionStore::create(self, options).map_err(|e| e.to_string())
    }

    fn open_turns(&self) -> Result<Vec<String>, String> {
        SessionStore::open_turns(self)
            .map(|rows| rows.into_iter().map(|row| row.id).collect())
            .map_err(|e| e.to_string())
    }

    fn running_processes(&self) -> Result<Vec<(String, Vec<SessionProcess>)>, String> {
        let listed = self
            .list(&ListOptions::default())
            .map_err(|e| e.to_string())?;
        Ok(listed
            .into_iter()
            .filter(|record| !record.processes.is_empty())
            .map(|record| (record.id, record.processes))
            .collect())
    }

    fn running_cells(&self) -> Result<Vec<(String, Vec<SessionCell>)>, String> {
        let listed = self
            .list_all(None, SpawnedBy::Any)
            .map_err(|e| e.to_string())?;
        Ok(listed
            .into_iter()
            .filter(|record| !record.cells.is_empty())
            .map(|record| (record.id, record.cells))
            .collect())
    }
}
