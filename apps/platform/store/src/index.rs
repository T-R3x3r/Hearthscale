//! The disposable SQLite index: derived, deletable, rebuildable. It has a
//! `format` constant and no schema version; a mismatch deletes the file
//! and rebuilds it, and there is no `ALTER TABLE` path, ever. The record is
//! the log; this only answers "which sessions", "where is seq N" and
//! "which sessions have an open turn" without parsing every file.

use std::fs;
use std::path::{Path, PathBuf};

use contract::principal::PrincipalRef;
use contract::session::{SessionCell, SessionProcess, SessionRoot, StopReason};
use rusqlite::types::Value as SqlValue;
use rusqlite::{Connection, OptionalExtension, Row, params, params_from_iter};
use serde::{Deserialize, Serialize};

use crate::Result;

const FORMAT: i64 = 7;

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

/// One session's row: the derived facts the list and the boot recovery
/// read without opening the log.
#[derive(Debug, Clone, PartialEq)]
pub struct SessionRow {
    pub id: String,
    pub app: String,
    pub app_version: String,
    pub agent: String,
    pub title: String,
    pub preview: String,
    pub model: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub entries: u64,
    pub bytes: u64,
    pub leaf: Option<String>,
    pub forked_from: Option<String>,
    pub spawned_by: Option<String>,
    /// The call of the parent's that started this session.
    pub spawned_by_call: Option<String>,
    pub authority_session: String,
    pub started_by: Option<PrincipalRef>,
    pub project: Option<String>,
    pub pinned: bool,
    pub archived: bool,
    pub rank: f64,
    /// The turn with a `turn.started` and no `turn.finished`, or none.
    pub open_turn: Option<String>,
    /// Whether the open turn waits on a card.
    pub waiting: bool,
    pub last_turn: Option<LastTurn>,
    pub spent: Spent,
    pub roots: Vec<SessionRoot>,
    /// The programs that run now.
    pub cells: Vec<SessionCell>,
    /// The commands that run in the background now.
    pub processes: Vec<SessionProcess>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EntryRow<'a> {
    pub seq: u64,
    pub session: &'a str,
    pub offset: u64,
    pub bytes: u64,
}

/// One entry's place, as the replay scan answers it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EntryPlace {
    pub seq: u64,
    pub session: String,
    pub offset: u64,
    pub bytes: u64,
}

/// Which sessions a list holds by their parent.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum SpawnedBy {
    /// Top-level sessions only.
    #[default]
    None,
    /// Every helper, whatever its parent.
    Any,
    /// The helpers of one parent.
    Parent(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ListOptions {
    pub app: Option<String>,
    pub archived: bool,
    pub spawned_by: SpawnedBy,
}

pub struct SessionIndex {
    db: Connection,
}

const SCHEMA: &str = "
CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER) STRICT;
CREATE TABLE session (
  id TEXT PRIMARY KEY,
  app TEXT NOT NULL,
  app_version TEXT NOT NULL,
  agent TEXT NOT NULL,
  title TEXT NOT NULL,
  preview TEXT NOT NULL,
  model TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  entries INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  leaf TEXT,
  forked_from TEXT,
  spawned_by TEXT,
  spawned_by_call TEXT,
  authority_session TEXT NOT NULL,
  started_by TEXT,
  project TEXT,
  pinned INTEGER NOT NULL,
  archived INTEGER NOT NULL,
  rank REAL NOT NULL,
  open_turn TEXT,
  waiting INTEGER NOT NULL,
  last_turn TEXT,
  spent TEXT NOT NULL,
  roots TEXT NOT NULL,
  cells TEXT NOT NULL,
  processes TEXT NOT NULL
) STRICT;
CREATE INDEX session_app_order ON session (app, archived, pinned, rank);
CREATE INDEX session_open_turn ON session (open_turn);
CREATE TABLE entry (
  seq INTEGER PRIMARY KEY,
  session TEXT NOT NULL,
  offset INTEGER NOT NULL,
  bytes INTEGER NOT NULL
) STRICT;
CREATE INDEX entry_session ON entry (session);
";

const PRAGMAS: &str = "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;";

const UPSERT: &str = "INSERT INTO session (id, app, app_version, agent, title, preview, model, created_at, updated_at,
   entries, bytes, leaf, forked_from, spawned_by, spawned_by_call, authority_session,
   started_by, project, pinned, archived, rank, open_turn, waiting, last_turn, spent,
   roots, cells, processes)
 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
 ON CONFLICT(id) DO UPDATE SET
   app = excluded.app, app_version = excluded.app_version, agent = excluded.agent,
   title = excluded.title, preview = excluded.preview, model = excluded.model,
   updated_at = excluded.updated_at, entries = excluded.entries, bytes = excluded.bytes,
   leaf = excluded.leaf, forked_from = excluded.forked_from,
   spawned_by = excluded.spawned_by, spawned_by_call = excluded.spawned_by_call,
   authority_session = excluded.authority_session,
   started_by = excluded.started_by, project = excluded.project, pinned = excluded.pinned,
   archived = excluded.archived, rank = excluded.rank, open_turn = excluded.open_turn,
   waiting = excluded.waiting, last_turn = excluded.last_turn, spent = excluded.spent,
   roots = excluded.roots, cells = excluded.cells, processes = excluded.processes";

const INSERT_ENTRY: &str =
    "INSERT OR REPLACE INTO entry (seq, session, offset, bytes) VALUES (?, ?, ?, ?)";

impl SessionIndex {
    pub fn open(file: &Path) -> Result<SessionIndex> {
        Ok(SessionIndex {
            db: open_or_recreate(file)?,
        })
    }

    pub fn upsert_session(&self, row: &SessionRow) -> Result<()> {
        upsert(&self.db, row)
    }

    /// One appended entry and its session row, one transaction.
    pub fn record_append(&mut self, row: &SessionRow, entry: EntryRow) -> Result<()> {
        let tx = self.db.transaction()?;
        tx.execute(
            INSERT_ENTRY,
            params![
                entry.seq as i64,
                entry.session,
                entry.offset as i64,
                entry.bytes as i64
            ],
        )?;
        upsert(&tx, row)?;
        tx.commit()?;
        Ok(())
    }

    pub fn replace_entries(&mut self, session: &str, entries: &[EntryRow]) -> Result<()> {
        let tx = self.db.transaction()?;
        tx.execute("DELETE FROM entry WHERE session = ?", [session])?;
        {
            let mut insert = tx.prepare(INSERT_ENTRY)?;
            for e in entries {
                insert.execute(params![
                    e.seq as i64,
                    e.session,
                    e.offset as i64,
                    e.bytes as i64
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    /// Archived sessions are listed only when asked for; the order is the
    /// sidebar's: pinned first, then the manual rank, highest first.
    pub fn list(&self, options: &ListOptions) -> Result<Vec<SessionRow>> {
        let mut clauses = vec!["archived = ?"];
        let mut args: Vec<SqlValue> = vec![SqlValue::Integer(i64::from(options.archived))];
        match &options.spawned_by {
            SpawnedBy::None => clauses.push("spawned_by IS NULL"),
            SpawnedBy::Any => clauses.push("spawned_by IS NOT NULL"),
            SpawnedBy::Parent(parent) => {
                clauses.push("spawned_by = ?");
                args.push(SqlValue::Text(parent.clone()));
            }
        }
        if let Some(app) = options.app.as_ref().filter(|a| !a.is_empty()) {
            clauses.push("app = ?");
            args.push(SqlValue::Text(app.clone()));
        }
        let sql = format!(
            "SELECT * FROM session WHERE {} ORDER BY pinned DESC, rank DESC",
            clauses.join(" AND ")
        );
        let mut statement = self.db.prepare(&sql)?;
        let rows = statement.query_map(params_from_iter(args), to_row)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    /// Every row, whatever its filing: the boot reconcile and the recovery
    /// read this.
    pub fn all(&self) -> Result<Vec<SessionRow>> {
        self.select("SELECT * FROM session")
    }

    /// The sessions whose turn was open when the log was last written.
    pub fn open_turns(&self) -> Result<Vec<SessionRow>> {
        self.select("SELECT * FROM session WHERE open_turn IS NOT NULL")
    }

    pub fn get(&self, id: &str) -> Result<Option<SessionRow>> {
        Ok(self
            .db
            .query_row("SELECT * FROM session WHERE id = ?", [id], to_row)
            .optional()?)
    }

    pub fn delete(&mut self, id: &str) -> Result<()> {
        let tx = self.db.transaction()?;
        tx.execute("DELETE FROM entry WHERE session = ?", [id])?;
        tx.execute("DELETE FROM session WHERE id = ?", [id])?;
        tx.commit()?;
        Ok(())
    }

    /// The replay scan behind `GET /events?after=`.
    pub fn entries_after(&self, seq: u64, limit: u64) -> Result<Vec<EntryPlace>> {
        let mut statement = self.db.prepare(
            "SELECT seq, session, offset, bytes FROM entry WHERE seq > ? ORDER BY seq LIMIT ?",
        )?;
        let rows = statement.query_map(params![seq as i64, limit as i64], |r| {
            Ok(EntryPlace {
                seq: r.get::<_, i64>(0)? as u64,
                session: r.get(1)?,
                offset: r.get::<_, i64>(2)? as u64,
                bytes: r.get::<_, i64>(3)? as u64,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    fn select(&self, sql: &str) -> Result<Vec<SessionRow>> {
        let mut statement = self.db.prepare(sql)?;
        let rows = statement.query_map([], to_row)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }
}

fn open_or_recreate(file: &Path) -> Result<Connection> {
    let existing = (|| -> rusqlite::Result<Option<Connection>> {
        let db = Connection::open(file)?;
        db.execute_batch(PRAGMAS)?;
        let format: Option<i64> = db
            .query_row("SELECT value FROM meta WHERE key = 'format'", [], |r| {
                r.get(0)
            })
            .optional()?;
        Ok((format == Some(FORMAT)).then_some(db))
    })();
    if let Ok(Some(db)) = existing {
        return Ok(db);
    }
    // The handle must drop before the file can, or the delete fails on
    // Windows; `existing` holds none by now.
    for suffix in ["", "-wal", "-shm"] {
        let mut name = file.as_os_str().to_owned();
        name.push(suffix);
        let _ = fs::remove_file(PathBuf::from(name));
    }
    let db = Connection::open(file)?;
    db.execute_batch(PRAGMAS)?;
    db.execute_batch(SCHEMA)?;
    db.execute(
        "INSERT INTO meta (key, value) VALUES ('format', ?)",
        [FORMAT],
    )?;
    Ok(db)
}

fn json<T: Serialize>(value: &T) -> String {
    serde_json::to_string(value).expect("an index column serializes")
}

fn upsert(db: &Connection, row: &SessionRow) -> Result<()> {
    db.execute(
        UPSERT,
        params![
            row.id,
            row.app,
            row.app_version,
            row.agent,
            row.title,
            row.preview,
            row.model,
            row.created_at,
            row.updated_at,
            row.entries as i64,
            row.bytes as i64,
            row.leaf,
            row.forked_from,
            row.spawned_by,
            row.spawned_by_call,
            row.authority_session,
            row.started_by.as_ref().map(json),
            row.project,
            i64::from(row.pinned),
            i64::from(row.archived),
            row.rank,
            row.open_turn,
            i64::from(row.waiting),
            row.last_turn.as_ref().map(json),
            json(&row.spent),
            json(&row.roots),
            json(&row.cells),
            json(&row.processes),
        ],
    )?;
    Ok(())
}

fn parsed<T: for<'de> Deserialize<'de>>(row: &Row, column: &str) -> rusqlite::Result<T> {
    let text: String = row.get(column)?;
    serde_json::from_str(&text).map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(e))
    })
}

fn parsed_opt<T: for<'de> Deserialize<'de>>(
    row: &Row,
    column: &str,
) -> rusqlite::Result<Option<T>> {
    match row.get::<_, Option<String>>(column)? {
        Some(_) => parsed(row, column).map(Some),
        None => Ok(None),
    }
}

fn to_row(row: &Row) -> rusqlite::Result<SessionRow> {
    Ok(SessionRow {
        id: row.get("id")?,
        app: row.get("app")?,
        app_version: row.get("app_version")?,
        agent: row.get("agent")?,
        title: row.get("title")?,
        preview: row.get("preview")?,
        model: row.get("model")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        entries: row.get::<_, i64>("entries")? as u64,
        bytes: row.get::<_, i64>("bytes")? as u64,
        leaf: row.get("leaf")?,
        forked_from: row.get("forked_from")?,
        spawned_by: row.get("spawned_by")?,
        spawned_by_call: row.get("spawned_by_call")?,
        authority_session: row.get("authority_session")?,
        started_by: parsed_opt(row, "started_by")?,
        project: row.get("project")?,
        pinned: row.get::<_, i64>("pinned")? == 1,
        archived: row.get::<_, i64>("archived")? == 1,
        rank: row.get("rank")?,
        open_turn: row.get("open_turn")?,
        waiting: row.get::<_, i64>("waiting")? == 1,
        last_turn: parsed_opt(row, "last_turn")?,
        spent: parsed(row, "spent")?,
        roots: parsed(row, "roots")?,
        cells: parsed(row, "cells")?,
        processes: parsed(row, "processes")?,
    })
}
