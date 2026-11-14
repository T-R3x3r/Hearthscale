//! The session store over the append-only log: every durable fact is one
//! numbered entry in `sessions/<id>/session.jsonl`, the disposable index
//! answers lists, cursors and open turns, and nothing rewrites history.
//! One writer per data root; appends run one after another. Beside the log,
//! `reply.json` keeps the words of the reply a turn is writing, written
//! again as they grow and removed once the reply is in the log, and
//! `queued/` keeps each message posted to a running turn in a file of its
//! own, numbered in the order they came, until the log holds it, and
//! `seen.json` keeps the prefix the conversation sends and what its model
//! was told, which the next turn sends and compares.

use std::collections::{HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use contract::app::Reasoning;
use contract::authority::PermissionLevel;
use contract::harness::SpentTokens;
use contract::schema::JsNumber;
use contract::session::{
    Entry, EntryBody, LastTurn, PostedMessage, ReplyDraft, SessionCell, SessionProcess,
    SessionRecord, SessionRoot, SessionStatus, UserPart,
};
use ports::sessions::{AppendOptions, CreateOptions, Created, KeptMessage};
use ports::{Log, LogLevel};
use serde_json::value::RawValue;

use crate::clock::{millis_of, now_iso};
use toolkit::files::{atomic_write, durable_write};
use toolkit::ids::{random_hex, short_id};

use crate::ids::uuidv7;
use crate::index::{EntryPlace, EntryRow, ListOptions, SessionIndex, SessionRow, SpawnedBy};
use crate::jsonl::{append_line, create_log, open_log, read_entry_at, session_file_path};
use crate::seq::Sequence;
use crate::{Error, Result};

/// How long a transcript stays resident after its last read or append.
const SESSION_IDLE: Duration = Duration::from_secs(120);

/// The filing a `session.filing` entry wrote.
#[derive(Debug, Clone, PartialEq)]
pub struct Filing {
    pub project: Option<String>,
    pub pinned: bool,
    pub archived: bool,
    pub rank: f64,
}

/// One session as the store holds it in memory.
#[derive(Debug, Clone)]
pub struct Loaded {
    pub created: Created,
    pub entries: Vec<Entry>,
    /// The index of each entry in `entries`, by its id.
    pub by_id: HashMap<String, usize>,
    /// Every turn id and call id the log names, and every one `mint_id`
    /// answered.
    pub named: HashSet<String>,
    pub bytes: u64,
    pub leaf: Option<String>,
    pub title: String,
    /// Whether a `session.title` entry named the session.
    pub titled: bool,
    pub preview: String,
    pub model: Option<String>,
    pub reasoning: Option<Reasoning>,
    pub place: Option<String>,
    pub filing: Option<Filing>,
    pub open_turn: Option<String>,
    /// The asks of the open turn without an answer.
    pub open_asks: HashSet<String>,
    pub last_turn: Option<LastTurn>,
    /// The usage the log holds, and the loop requests it holds.
    pub spent: SpentTokens,
    /// The folders attached to the session by `session.roots` entries.
    pub roots: Vec<SessionRoot>,
    /// The level the newest `session.level` entry holds.
    pub level: Option<PermissionLevel>,
    /// Every path a completed call read or wrote, for the overwrite rule.
    pub read_paths: HashSet<String>,
    /// The newest description of each image, by asset id: the index of its
    /// `asset.described` entry.
    pub descriptions: HashMap<String, usize>,
    /// The newest fold and the newest clearing watermark, by entry index.
    pub fold: Option<usize>,
    pub cleared: Option<usize>,
    /// The programs that run now: a started cell without its end, by cell.
    pub cells: Vec<(u64, String)>,
    /// The commands that run in the background now, by process.
    pub processes: Vec<(u64, String)>,
}

impl Loaded {
    pub fn entry(&self, id: &str) -> Option<&Entry> {
        self.by_id.get(id).map(|&i| &self.entries[i])
    }
}

struct Inner {
    /// Absent once the store is closed.
    index: Option<SessionIndex>,
    seq: Sequence,
    loaded: HashMap<String, Loaded>,
    /// The sessions whose appends are refused for the process's life: one
    /// failed and the file could not be truncated back to its last
    /// known-good offset, so a torn line may end it until a restart cuts
    /// it.
    frozen: HashSet<String>,
    last_opened: HashMap<String, Instant>,
    /// The calls of open turns that wait for a window to run their surface
    /// command, by session; the session reads `requires_action` while any
    /// does. The wait is in memory: a restart settles the call.
    held_calls: HashMap<String, HashSet<String>>,
}

/// A kept message's file: the id its entry takes in the log, and the
/// message.
#[derive(serde::Serialize, serde::Deserialize)]
struct KeptFile {
    entry: String,
    message: PostedMessage,
}

fn closed() -> Error {
    Error::Message("the session store is closed".into())
}

impl Inner {
    fn index(&mut self) -> Result<&mut SessionIndex> {
        self.index.as_mut().ok_or_else(closed)
    }

    /// The index row of a resident session, as its transcript derives it.
    fn row(&self, id: &str) -> Result<SessionRow> {
        let index = self.index.as_ref().ok_or_else(closed)?;
        row_of(index, id, &self.loaded[id])
    }
}

pub struct SessionStore {
    root: PathBuf,
    log: Arc<dyn Log>,
    inner: Mutex<Inner>,
    /// Held while a kept reply is written, read or removed: on Windows a
    /// read of a file that a rename replaces at the same time is denied.
    replies: Mutex<()>,
}

impl SessionStore {
    pub fn open(
        root: &Path,
        index_file: &Path,
        seq_file: &Path,
        log: Arc<dyn Log>,
    ) -> Result<SessionStore> {
        Ok(SessionStore {
            root: root.to_path_buf(),
            log,
            inner: Mutex::new(Inner {
                index: Some(SessionIndex::open(index_file)?),
                seq: Sequence::open(seq_file)?,
                loaded: HashMap::new(),
                frozen: HashSet::new(),
                last_opened: HashMap::new(),
                held_calls: HashMap::new(),
            }),
            replies: Mutex::new(()),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn current_seq(&self) -> u64 {
        self.lock().seq.current()
    }

    /// Boot: sweep interrupted deletes, then reconcile the index against
    /// the files, re-reading only the ones whose size differs.
    pub fn init(&self) -> Result<()> {
        self.sweep_deleting()?;
        self.reconcile()
    }

    fn sweep_deleting(&self) -> Result<()> {
        for node in fs::read_dir(&self.root)? {
            let node = node?;
            if node.file_type()?.is_dir()
                && node.file_name().to_string_lossy().ends_with(".deleting")
            {
                fs::remove_dir_all(node.path())?;
            }
        }
        Ok(())
    }

    fn reconcile(&self) -> Result<()> {
        let mut inner = self.lock();
        let mut known: HashMap<String, SessionRow> = inner
            .index()?
            .all()?
            .into_iter()
            .map(|row| (row.id.clone(), row))
            .collect();
        for node in fs::read_dir(&self.root)? {
            let node = node?;
            if !node.file_type()?.is_dir() {
                continue;
            }
            let id = node.file_name().to_string_lossy().into_owned();
            let row = known.remove(&id);
            // A transcript read here is not kept: it is read again when a
            // window or a turn opens it.
            let checked = fs::metadata(session_file_path(&self.dir(&id)))
                .map_err(Error::from)
                .and_then(|meta| {
                    if row.is_none_or(|r| r.bytes != meta.len()) {
                        self.reindex(&mut inner, &id)?;
                        inner.loaded.remove(&id);
                    }
                    Ok(())
                });
            if let Err(e) = checked {
                self.log
                    .write("sessions", LogLevel::Warn, &format!("session {id}: {e}"));
            }
        }
        // Rows whose folder is gone describe nothing.
        for id in known.keys() {
            inner.index()?.delete(id)?;
        }
        Ok(())
    }

    /// Re-reads one session file into the index and the cache.
    fn reindex(&self, inner: &mut Inner, id: &str) -> Result<()> {
        let opened = open_log(&self.dir(id))?;
        if opened.cut > 0 {
            self.log.write(
                "sessions",
                LogLevel::Warn,
                &format!("{id}: a torn tail of {} bytes was cut", opened.cut),
            );
        }
        let rows: Vec<EntryRow> = opened
            .entries
            .iter()
            .enumerate()
            .map(|(i, entry)| EntryRow {
                seq: entry.seq,
                session: id,
                offset: opened.offsets[i],
                bytes: opened.lengths[i],
            })
            .collect();
        inner.index()?.replace_entries(id, &rows)?;
        inner
            .loaded
            .insert(id.to_string(), build_state(opened.entries, opened.bytes)?);
        let row = inner.row(id)?;
        inner.index()?.upsert_session(&row)
    }

    fn dir(&self, id: &str) -> PathBuf {
        self.root.join(id)
    }

    pub fn create(&self, options: CreateOptions) -> Result<String> {
        let mut inner = self.lock();
        let id = uuidv7();
        let first = Entry {
            body: EntryBody::SessionCreated {
                app: options.app,
                app_version: options.app_version,
                agent: options.agent,
                authority_session: options.authority_session.unwrap_or_else(|| id.clone()),
                project: options.project.filter(|p| !p.is_empty()),
                forked_from: options.forked_from,
                spawned_by: options.spawned_by,
                started_by: options.started_by,
            },
            seq: inner.seq.allocate()?,
            id: short_id(),
            at: now_iso(),
            session: id.clone(),
            by: options.by,
            origin: options.origin,
        };
        let bytes = create_log(&self.dir(&id), &first)?;
        let seq = first.seq;
        inner
            .loaded
            .insert(id.clone(), build_state(vec![first], bytes)?);
        inner.last_opened.insert(id.clone(), Instant::now());
        let row = inner.row(&id)?;
        inner.index()?.record_append(
            &row,
            EntryRow {
                seq,
                session: &id,
                offset: 0,
                bytes,
            },
        )?;
        Ok(id)
    }

    pub fn list(&self, options: &ListOptions) -> Result<Vec<SessionRecord>> {
        let mut inner = self.lock();
        let rows = inner.index()?.list(options)?;
        Ok(rows.iter().map(|row| to_session(row, &inner)).collect())
    }

    /// The sessions a list names, archived or not.
    pub fn list_all(
        &self,
        app: Option<String>,
        spawned_by: SpawnedBy,
    ) -> Result<Vec<SessionRecord>> {
        let mut options = ListOptions {
            app,
            archived: false,
            spawned_by,
        };
        let mut all = self.list(&options)?;
        options.archived = true;
        all.extend(self.list(&options)?);
        Ok(all)
    }

    pub fn hold_call(&self, id: &str, call_id: &str) {
        self.lock()
            .held_calls
            .entry(id.to_string())
            .or_default()
            .insert(call_id.to_string());
    }

    pub fn release_call(&self, id: &str, call_id: &str) {
        let mut inner = self.lock();
        let Some(held) = inner.held_calls.get_mut(id) else {
            return;
        };
        held.remove(call_id);
        if held.is_empty() {
            inner.held_calls.remove(id);
        }
    }

    /// The helpers a session started, archived or not; a helper starts
    /// none of its own.
    pub fn helpers(&self, id: &str) -> Result<Vec<SessionRecord>> {
        self.list_all(None, SpawnedBy::Parent(id.to_string()))
    }

    pub fn summary(&self, id: &str) -> Result<Option<SessionRecord>> {
        let mut inner = self.lock();
        let row = inner.index()?.get(id)?;
        Ok(row.map(|row| to_session(&row, &inner)))
    }

    /// The sessions whose log holds an open turn: what the boot recovery
    /// reads before turns are admitted.
    pub fn open_turns(&self) -> Result<Vec<SessionRow>> {
        self.lock().index()?.open_turns()
    }

    /// Opens a session's transcript, reading its file when it is not
    /// resident, and answers what `read` takes from it; none for a session
    /// the index does not hold.
    pub fn with_session<T>(&self, id: &str, read: impl FnOnce(&Loaded) -> T) -> Result<Option<T>> {
        let mut inner = self.lock();
        Ok(self.opened(&mut inner, id)?.map(read))
    }

    fn opened<'a>(&self, inner: &'a mut Inner, id: &str) -> Result<Option<&'a Loaded>> {
        inner.last_opened.insert(id.to_string(), Instant::now());
        if !inner.loaded.contains_key(id) {
            if inner.index()?.get(id)?.is_none() {
                return Ok(None);
            }
            self.reindex(inner, id)?;
        }
        Ok(inner.loaded.get(id))
    }

    /// Drops the transcripts nobody has opened for `SESSION_IDLE`, except
    /// those named busy, and answers their ids; the next open re-reads the
    /// file.
    pub fn evict_idle(&self, busy: &HashSet<String>) -> Vec<String> {
        let mut inner = self.lock();
        let idle: Vec<String> = inner
            .last_opened
            .iter()
            .filter(|(id, at)| !busy.contains(*id) && at.elapsed() >= SESSION_IDLE)
            .map(|(id, _)| id.clone())
            .collect();
        for id in &idle {
            inner.loaded.remove(id);
            inner.last_opened.remove(id);
        }
        if !idle.is_empty() {
            inner.loaded.shrink_to_fit();
            inner.last_opened.shrink_to_fit();
        }
        idle
    }

    pub fn entries(&self, id: &str) -> Result<Option<Vec<Entry>>> {
        self.with_session(id, |state| state.entries.clone())
    }

    /// Appends one entry, assigning the envelope, after the appends before
    /// it. Tree entries carry the parent the caller chose. A failed append
    /// truncates the file back to its last known-good offset, so a full
    /// disk is a state, not a crash, and a later append tries again; a
    /// truncate that fails too freezes the session.
    pub fn append(&self, id: &str, body: EntryBody, options: AppendOptions) -> Result<Entry> {
        let mut inner = self.lock();
        let Some(state) = self.opened(&mut inner, id)? else {
            return Err(Error::Message(format!("no session {id}")));
        };
        let mut entry_id = short_id();
        while state.by_id.contains_key(&entry_id) {
            entry_id = short_id();
        }
        self.append_as(&mut inner, id, entry_id, body, options)
    }

    /// Appends a kept message's entry under the id it was kept with; none
    /// where the log holds that id already, as after a delivery cut short
    /// before its kept file went.
    pub fn append_kept(
        &self,
        id: &str,
        entry_id: &str,
        body: EntryBody,
        options: AppendOptions,
    ) -> Result<Option<Entry>> {
        let mut inner = self.lock();
        let Some(state) = self.opened(&mut inner, id)? else {
            return Err(Error::Message(format!("no session {id}")));
        };
        if state.by_id.contains_key(entry_id) {
            return Ok(None);
        }
        self.append_as(&mut inner, id, entry_id.to_string(), body, options)
            .map(Some)
    }

    /// `append` under an entry id the opened session does not hold.
    fn append_as(
        &self,
        inner: &mut Inner,
        id: &str,
        entry_id: String,
        body: EntryBody,
        options: AppendOptions,
    ) -> Result<Entry> {
        if inner.frozen.contains(id) {
            return Err(Error::Frozen);
        }
        let good = inner.loaded[id].bytes;
        let entry = Entry {
            body,
            seq: inner.seq.allocate()?,
            id: entry_id,
            at: now_iso(),
            session: id.to_string(),
            by: options.by,
            origin: options.origin,
        };
        let bytes = match append_line(&self.dir(id), &entry, options.fsync) {
            Ok(bytes) => bytes,
            Err(e) => {
                let truncated = OpenOptions::new()
                    .write(true)
                    .open(session_file_path(&self.dir(id)))
                    .and_then(|file| file.set_len(good));
                if truncated.is_err() {
                    inner.frozen.insert(id.to_string());
                }
                return Err(e);
            }
        };
        let state = inner.loaded.get_mut(id).expect("the session was opened");
        let offset = state.bytes;
        state.by_id.insert(entry.id.clone(), state.entries.len());
        state.entries.push(entry.clone());
        state.bytes += bytes;
        apply_entry(state, state.entries.len() - 1);
        let row = inner.row(id)?;
        inner.index()?.record_append(
            &row,
            EntryRow {
                seq: entry.seq,
                session: id,
                offset,
                bytes,
            },
        )?;
        Ok(entry)
    }

    fn reply_path(&self, id: &str) -> PathBuf {
        self.dir(id).join("reply.json")
    }

    /// Keeps the words of the reply a turn is writing in place of the words
    /// kept before; a write cut short leaves the words before.
    pub fn keep_reply(&self, id: &str, reply: &ReplyDraft) -> Result<()> {
        if !self.dir(id).is_dir() {
            return Err(Error::Message(format!("no session {id}")));
        }
        let bytes = serde_json::to_vec(reply)?;
        let _held = self.replies.lock().unwrap_or_else(|e| e.into_inner());
        atomic_write(&self.reply_path(id), &bytes)?;
        Ok(())
    }

    /// The words of the reply a turn is writing, as far as they were kept;
    /// none while no reply is being written.
    pub fn reply(&self, id: &str) -> Result<Option<ReplyDraft>> {
        let read = {
            let _held = self.replies.lock().unwrap_or_else(|e| e.into_inner());
            fs::read(self.reply_path(id))
        };
        match read {
            Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes)?)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    /// Removes the kept words once the reply is in the log.
    pub fn drop_reply(&self, id: &str) -> Result<()> {
        let _held = self.replies.lock().unwrap_or_else(|e| e.into_inner());
        match fs::remove_file(self.reply_path(id)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }

    fn seen_path(&self, id: &str) -> PathBuf {
        self.dir(id).join("seen.json")
    }

    /// Keeps what the session's last turn saw in place of what was kept
    /// before.
    pub fn keep_seen(&self, id: &str, seen: &serde_json::Value) -> Result<()> {
        if !self.dir(id).is_dir() {
            return Err(Error::Message(format!("no session {id}")));
        }
        atomic_write(&self.seen_path(id), &serde_json::to_vec(seen)?)?;
        Ok(())
    }

    /// What the session's last turn saw; none before its first turn.
    pub fn seen(&self, id: &str) -> Result<Option<serde_json::Value>> {
        match fs::read(self.seen_path(id)) {
            Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes)?)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    fn queued_dir(&self, id: &str) -> PathBuf {
        self.dir(id).join("queued")
    }

    /// Keeps a message posted to the session's running turn after the
    /// ones kept before it, with the id its entry takes in the log, and
    /// answers it as kept.
    pub fn push_queued(&self, id: &str, message: &PostedMessage) -> Result<KeptMessage> {
        let mut inner = self.lock();
        let Some(state) = self.opened(&mut inner, id)? else {
            return Err(Error::Message(format!("no session {id}")));
        };
        let mut entry = short_id();
        while state.by_id.contains_key(&entry) {
            entry = short_id();
        }
        let dir = self.queued_dir(id);
        fs::create_dir_all(&dir)?;
        let number = queued_files(&dir)?.last().map_or(0, |(n, _)| n + 1);
        let file = KeptFile {
            entry,
            message: message.clone(),
        };
        durable_write(&queued_file(&dir, number), &serde_json::to_vec(&file)?)?;
        Ok(KeptMessage {
            number,
            entry: file.entry,
            message: file.message,
        })
    }

    /// The messages kept for the session, oldest first. A file that does
    /// not parse is renamed out of the queue and logged, so the messages
    /// after it still reach the session.
    pub fn queued(&self, id: &str) -> Result<Vec<KeptMessage>> {
        let _held = self.lock();
        let mut kept = Vec::new();
        for (number, path) in queued_files(&self.queued_dir(id))? {
            match serde_json::from_slice::<KeptFile>(&fs::read(&path)?) {
                Ok(KeptFile { entry, message }) => kept.push(KeptMessage {
                    number,
                    entry,
                    message,
                }),
                Err(e) => {
                    let aside = path.with_extension(format!("{}.unreadable", random_hex(4)));
                    fs::rename(&path, &aside)?;
                    self.log.write(
                        "sessions",
                        LogLevel::Error,
                        &format!(
                            "session {id}: a kept message did not parse and is set aside as {}: {e}",
                            aside.display()
                        ),
                    );
                }
            }
        }
        Ok(kept)
    }

    /// Removes the message kept under `number`, once the log holds it.
    /// Removing a file needs no room on the disk.
    pub fn pop_queued(&self, id: &str, number: u64) -> Result<()> {
        let _held = self.lock();
        match fs::remove_file(queued_file(&self.queued_dir(id), number)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }

    /// Removes every kept message of the session.
    pub fn clear_queued(&self, id: &str) -> Result<()> {
        let _held = self.lock();
        match fs::remove_dir_all(self.queued_dir(id)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }

    /// The sessions with a kept message, read without the store's lock:
    /// `queued` reads each of them again under it. A session whose kept
    /// messages do not list is logged and left out.
    pub fn queued_sessions(&self) -> Result<Vec<String>> {
        let mut found = Vec::new();
        for folder in fs::read_dir(&self.root)?.flatten() {
            let name = folder.file_name().to_string_lossy().into_owned();
            if !folder.file_type().is_ok_and(|kind| kind.is_dir()) || name.ends_with(".deleting") {
                continue;
            }
            match queued_files(&folder.path().join("queued")) {
                Ok(files) if !files.is_empty() => found.push(name),
                Ok(_) => {}
                Err(e) => self.log.write(
                    "sessions",
                    LogLevel::Error,
                    &format!("session {name}: its kept messages do not list: {e}"),
                ),
            }
        }
        found.sort();
        Ok(found)
    }

    /// The current leaf's chain, root first: what the model and the
    /// transcript follow.
    pub fn leaf_path(&self, id: &str) -> Result<Vec<Entry>> {
        self.with_session(id, |state| path_to(state, state.leaf.as_deref()))?
            .ok_or_else(|| Error::Message(format!("no session {id}")))
    }

    pub fn leaf(&self, id: &str) -> Result<Option<String>> {
        self.with_session(id, |state| state.leaf.clone())?
            .ok_or_else(|| Error::Message(format!("no session {id}")))
    }

    /// A turn id or a call id for the session that its log names nowhere
    /// and that no earlier mint answered.
    pub fn mint_id(&self, id: &str) -> Result<String> {
        let mut inner = self.lock();
        if self.opened(&mut inner, id)?.is_none() {
            return Err(Error::Message(format!("no session {id}")));
        }
        let state = inner.loaded.get_mut(id).expect("the session was opened");
        loop {
            let fresh = short_id();
            if state.named.insert(fresh.clone()) {
                return Ok(fresh);
            }
        }
    }

    /// Whether the session refuses every append until the daemon starts
    /// again.
    pub fn frozen(&self, id: &str) -> bool {
        self.lock().frozen.contains(id)
    }

    pub fn entry_exists(&self, id: &str, entry_id: &str) -> Result<bool> {
        Ok(self
            .with_session(id, |state| state.by_id.contains_key(entry_id))?
            .unwrap_or(false))
    }

    /// Delete renames the folder first, so a rename that fails leaves the
    /// session whole; then it removes the index row and the folder. An
    /// interrupted delete resumes at the next start.
    pub fn delete(&self, id: &str) -> Result<()> {
        let mut inner = self.lock();
        let dir = self.dir(id);
        let mut doomed = dir.as_os_str().to_owned();
        doomed.push(".deleting");
        let present = dir.exists();
        if present {
            fs::rename(&dir, &doomed)?;
        }
        inner.index()?.delete(id)?;
        inner.loaded.remove(id);
        inner.frozen.remove(id);
        inner.last_opened.remove(id);
        if present {
            fs::remove_dir_all(&doomed)?;
        }
        Ok(())
    }

    /// Byte-range replay rows for `GET /events?after=`.
    pub fn replay_after(&self, seq: u64, limit: u64) -> Result<Vec<EntryPlace>> {
        self.lock().index()?.entries_after(seq, limit)
    }

    /// One replayed entry, as its session's file holds it.
    pub fn read_replay_entry(&self, place: &EntryPlace) -> Result<Box<RawValue>> {
        read_entry_at(&self.dir(&place.session), place.offset, place.bytes)
    }

    pub fn close(&self) {
        self.lock().index = None;
    }
}

/// The title a session shows: its own, or while a fork has none, the
/// title of the session it was forked from.
fn title_of(index: &SessionIndex, state: &Loaded) -> Result<String> {
    match &state.created.forked_from {
        Some(source) if !state.titled => Ok(index
            .get(&source.session)?
            .map_or_else(|| state.title.clone(), |row| row.title)),
        _ => Ok(state.title.clone()),
    }
}

fn row_of(index: &SessionIndex, id: &str, state: &Loaded) -> Result<SessionRow> {
    let created = &state.created;
    let rank = match &state.filing {
        Some(filing) => filing.rank,
        None => millis_of(&created.at).map_or(f64::NAN, |ms| ms as f64),
    };
    Ok(SessionRow {
        id: id.to_string(),
        app: created.app.clone(),
        app_version: created.app_version.clone(),
        agent: created.agent.clone(),
        title: title_of(index, state)?,
        preview: state.preview.clone(),
        model: state.model.clone(),
        reasoning: state.reasoning,
        place: state.place.clone(),
        created_at: created.at.clone(),
        updated_at: state
            .entries
            .last()
            .map_or_else(|| created.at.clone(), |e| e.at.clone()),
        entries: state.entries.len() as u64,
        bytes: state.bytes,
        leaf: state.leaf.clone(),
        forked_from: created.forked_from.as_ref().map(|f| f.session.clone()),
        spawned_by: created.spawned_by.as_ref().map(|s| s.session.clone()),
        spawned_by_call: created.spawned_by.as_ref().map(|s| s.call_id.clone()),
        authority_session: created.authority_session.clone(),
        started_by: created.started_by.clone(),
        project: filed_project(state),
        pinned: state.filing.as_ref().is_some_and(|f| f.pinned),
        archived: state.filing.as_ref().is_some_and(|f| f.archived),
        rank,
        open_turn: state.open_turn.clone(),
        waiting: !state.open_asks.is_empty(),
        last_turn: state.last_turn.clone(),
        spent: state.spent,
        roots: state.roots.clone(),
        cells: state
            .cells
            .iter()
            .map(|(cell, call_id)| SessionCell {
                cell: *cell,
                call_id: call_id.clone(),
            })
            .collect(),
        processes: state
            .processes
            .iter()
            .map(|(process, call_id)| SessionProcess {
                process: *process,
                call_id: call_id.clone(),
            })
            .collect(),
    })
}

fn build_state(entries: Vec<Entry>, bytes: u64) -> Result<Loaded> {
    let created = match entries.first().map(|e| (&e.body, &e.at)) {
        Some((
            EntryBody::SessionCreated {
                app,
                app_version,
                agent,
                authority_session,
                project,
                forked_from,
                spawned_by,
                started_by,
            },
            at,
        )) => Created {
            at: at.clone(),
            app: app.clone(),
            app_version: app_version.clone(),
            agent: agent.clone(),
            authority_session: authority_session.clone(),
            project: project.clone(),
            forked_from: forked_from.clone(),
            spawned_by: spawned_by.clone(),
            started_by: started_by.clone(),
        },
        _ => {
            return Err(Error::Message(
                "a session starts with session.created".into(),
            ));
        }
    };
    let mut state = Loaded {
        created,
        entries: Vec::with_capacity(entries.len()),
        by_id: HashMap::with_capacity(entries.len()),
        named: HashSet::new(),
        bytes,
        leaf: None,
        title: "New conversation".into(),
        titled: false,
        preview: String::new(),
        model: None,
        reasoning: None,
        place: None,
        filing: None,
        open_turn: None,
        open_asks: HashSet::new(),
        last_turn: None,
        spent: SpentTokens::default(),
        roots: Vec::new(),
        level: None,
        read_paths: HashSet::new(),
        descriptions: HashMap::new(),
        fold: None,
        cleared: None,
        cells: Vec::new(),
        processes: Vec::new(),
    };
    for entry in entries {
        state.by_id.insert(entry.id.clone(), state.entries.len());
        state.entries.push(entry);
        let at = state.entries.len() - 1;
        apply_entry(&mut state, at);
    }
    Ok(state)
}

/// Folds one entry, by its index in the transcript, into the derived
/// state: the leaf, the title, the preview, the model choice, the open
/// turn.
fn apply_entry(state: &mut Loaded, at: usize) {
    let entry = &state.entries[at];
    if entry.tree_parent().is_some() {
        state.leaf = Some(entry.id.clone());
    }
    match &entry.body {
        EntryBody::TurnStarted { turn: id, .. }
        | EntryBody::TurnFinished { turn: id, .. }
        | EntryBody::AgentMessage { turn: id, .. }
        | EntryBody::CallPrepared { call_id: id, .. }
        | EntryBody::ToolResult { call_id: id, .. } => {
            state.named.insert(id.clone());
        }
        _ => {}
    }
    match &entry.body {
        EntryBody::SessionLeaf { to } => state.leaf = to.clone(),
        EntryBody::SessionTitle { title } => {
            state.title = title.clone();
            state.titled = true;
        }
        EntryBody::SessionFiling {
            project,
            pinned,
            archived,
            rank,
        } => {
            state.filing = Some(Filing {
                project: project.clone(),
                pinned: *pinned,
                archived: *archived,
                rank: rank.0,
            });
        }
        EntryBody::SessionSettings {
            model,
            reasoning,
            place,
        } => {
            if let Some(model) = model {
                state.model = model.clone();
            }
            if let Some(reasoning) = reasoning {
                state.reasoning = *reasoning;
            }
            if let Some(place) = place {
                state.place = place.clone();
            }
        }
        EntryBody::SessionRoots { attached } => state.roots = attached.clone(),
        EntryBody::SessionLevel { level } => state.level = Some(*level),
        EntryBody::TurnStarted { turn, .. } => {
            state.open_turn = Some(turn.clone());
            state.open_asks.clear();
        }
        EntryBody::TurnFinished { turn, stop_reason } => {
            if state.open_turn.as_ref() == Some(turn) {
                state.open_turn = None;
            }
            state.open_asks.clear();
            state.last_turn = Some(LastTurn {
                id: turn.clone(),
                stop_reason: *stop_reason,
            });
        }
        EntryBody::AgentMessage { usage, stop, .. } => {
            // A refused turn writes its reply before any request.
            if *stop != contract::session::AgentStop::Refused {
                state.spent.rounds += 1;
            }
            if let Some(usage) = usage {
                state.spent.tokens += usage.total();
            }
        }
        EntryBody::AskOpened { ask } => {
            state.open_asks.insert(ask.id.clone());
        }
        EntryBody::AskClosed { ask, .. } => {
            state.open_asks.remove(ask);
        }
        EntryBody::ToolResult {
            read, wrote, usage, ..
        } => {
            for path in read.iter().flatten().chain(wrote.iter().flatten()) {
                state.read_paths.insert(path_key(path));
            }
            if let Some(usage) = usage {
                state.spent.tokens += usage.total();
            }
        }
        EntryBody::AssetDescribed { asset, usage, .. } => {
            state.descriptions.insert(asset.clone(), at);
            if let Some(usage) = usage {
                state.spent.tokens += usage.total();
            }
        }
        EntryBody::CompactionFolded { usage, .. } => {
            state.fold = Some(at);
            if let Some(usage) = usage {
                state.spent.tokens += usage.total();
            }
        }
        EntryBody::CompactionCleared { .. } => state.cleared = Some(at),
        EntryBody::CellStarted { cell, call_id, .. } => {
            set_running(&mut state.cells, *cell, call_id);
        }
        EntryBody::CellEnded { cell, .. } => state.cells.retain(|(c, _)| c != cell),
        EntryBody::ProcessStarted {
            process, call_id, ..
        } => set_running(&mut state.processes, *process, call_id),
        EntryBody::ProcessEnded { process, .. } => state.processes.retain(|(p, _)| p != process),
        EntryBody::UserMessage { parts, .. } if state.preview.is_empty() => {
            let text = parts
                .iter()
                .map(|p| match p {
                    UserPart::Text { text } => text.as_str(),
                    _ => "",
                })
                .collect::<Vec<_>>()
                .join(" ");
            let text = text.trim();
            if !text.is_empty() {
                state.preview = utf16_prefix(text, 200);
            }
        }
        _ => {}
    }
}

fn queued_file(dir: &Path, number: u64) -> PathBuf {
    dir.join(format!("{number:020}.json"))
}

/// The kept messages in a `queued/` folder by their number, oldest first;
/// none when the folder is missing.
fn queued_files(dir: &Path) -> Result<Vec<(u64, PathBuf)>> {
    let listing = match fs::read_dir(dir) {
        Ok(listing) => listing,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };
    let mut files = Vec::new();
    for file in listing {
        let path = file?.path();
        let number = path
            .file_name()
            .and_then(|n| n.to_str())
            .and_then(|n| n.strip_suffix(".json"))
            .and_then(|n| n.parse::<u64>().ok());
        if let Some(number) = number {
            files.push((number, path));
        }
    }
    files.sort();
    Ok(files)
}

/// Sets a running program or command, keeping the order the first start
/// of each gave it.
fn set_running(running: &mut Vec<(u64, String)>, key: u64, call_id: &str) {
    match running.iter_mut().find(|(k, _)| *k == key) {
        Some(slot) => slot.1 = call_id.to_string(),
        None => running.push((key, call_id.to_string())),
    }
}

/// The first `units` UTF-16 code units of a text, as a JavaScript slice
/// cuts it.
fn utf16_prefix(text: &str, units: usize) -> String {
    let cut: Vec<u16> = text.encode_utf16().take(units).collect();
    String::from_utf16_lossy(&cut)
}

/// The form a path is remembered in: Windows paths compare
/// case-insensitively.
pub fn path_key(path: &str) -> String {
    if cfg!(windows) {
        path.to_lowercase()
    } else {
        path.to_string()
    }
}

/// The project a session is filed in: the newest filing's, where one was
/// written, else the one it was created in; none for none.
pub fn filed_project(state: &Loaded) -> Option<String> {
    match &state.filing {
        Some(filing) => filing.project.clone(),
        None => state.created.project.clone(),
    }
}

pub fn path_to(state: &Loaded, leaf: Option<&str>) -> Vec<Entry> {
    let mut path = Vec::new();
    let mut cursor = leaf.map(String::from);
    while let Some(id) = cursor {
        let Some(entry) = state.entry(&id) else { break };
        let Some(parent) = entry.tree_parent() else {
            break;
        };
        cursor = parent.map(String::from);
        path.push(entry.clone());
    }
    path.reverse();
    path
}

/// A session as a list names it; `held` says a call of the open turn waits
/// for a window to run its surface command.
fn to_session(row: &SessionRow, inner: &Inner) -> SessionRecord {
    let held = inner.held_calls.contains_key(&row.id);
    SessionRecord {
        id: row.id.clone(),
        app: row.app.clone(),
        app_version: row.app_version.clone(),
        agent: row.agent.clone(),
        project: row.project.clone().filter(|p| !p.is_empty()),
        started_by: row.started_by.clone(),
        title: row.title.clone(),
        preview: row.preview.clone(),
        model: row.model.clone().filter(|m| !m.is_empty()),
        reasoning: row.reasoning,
        place: row.place.clone(),
        created_at: row.created_at.clone(),
        updated_at: row.updated_at.clone(),
        status: match &row.open_turn {
            Some(_) if row.waiting || held => SessionStatus::RequiresAction,
            Some(_) => SessionStatus::Running,
            None => SessionStatus::Idle,
        },
        stop_reason: match (&row.last_turn, &row.open_turn) {
            (Some(last), None) => Some(last.stop_reason),
            _ => None,
        },
        leaf: row.leaf.clone(),
        entries: row.entries,
        bytes: row.bytes,
        pinned: row.pinned,
        archived: row.archived,
        rank: JsNumber(row.rank),
        forked_from: row.forked_from.clone().filter(|f| !f.is_empty()),
        spawned_by: row.spawned_by.clone().filter(|s| !s.is_empty()),
        spawned_by_call: row.spawned_by_call.clone().filter(|s| !s.is_empty()),
        authority_session: row.authority_session.clone(),
        spent: row.spent,
        roots: row.roots.clone(),
        last_turn: row.last_turn.clone(),
        cells: row.cells.clone(),
        processes: row.processes.clone(),
    }
}
