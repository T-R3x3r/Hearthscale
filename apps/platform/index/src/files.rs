//! `files.db`: what the index knows of the files of its places, derived
//! from them. Every file has its name, folder, size and time (the names
//! layer, searchable by any three letters of a name or its folder's
//! name); a file the index reads has its passages, searchable by their
//! words with the header weighted above the text; and each passage's
//! header and text, hashed, key the vectors each embedding model made of
//! it. The store carries its format: a store of another format is deleted
//! and built again from the places.

use std::path::{MAIN_SEPARATOR, Path};
use std::sync::{Mutex, MutexGuard};

use rusqlite::{Connection, OptionalExtension, Transaction, params};

use crate::matrix::{Key, Row};
use crate::passages::Passage;

const FORMAT: &str = "3";

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS folders (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY,
  place TEXT NOT NULL,
  folder INTEGER NOT NULL REFERENCES folders (id),
  name TEXT NOT NULL,
  parent TEXT NOT NULL,
  size INTEGER NOT NULL,
  modified INTEGER NOT NULL,
  hash BLOB,
  state TEXT NOT NULL,
  reason TEXT,
  blank TEXT,
  scan TEXT,
  UNIQUE (folder, name)
);
CREATE INDEX IF NOT EXISTS files_place_state ON files (place, state);
CREATE INDEX IF NOT EXISTS files_hash ON files (hash) WHERE hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS files_waiting ON files (id) WHERE state = 'waiting';
CREATE VIRTUAL TABLE IF NOT EXISTS names USING fts5 (
  name, parent, content = 'files', content_rowid = 'id',
  tokenize = 'trigram remove_diacritics 1'
);
CREATE TRIGGER IF NOT EXISTS files_added AFTER INSERT ON files BEGIN
  INSERT INTO names (rowid, name, parent) VALUES (new.id, new.name, new.parent);
END;
CREATE TRIGGER IF NOT EXISTS files_removed AFTER DELETE ON files BEGIN
  INSERT INTO names (names, rowid, name, parent) VALUES ('delete', old.id, old.name, old.parent);
END;
CREATE TRIGGER IF NOT EXISTS files_moved AFTER UPDATE OF name, parent ON files BEGIN
  INSERT INTO names (names, rowid, name, parent) VALUES ('delete', old.id, old.name, old.parent);
  INSERT INTO names (rowid, name, parent) VALUES (new.id, new.name, new.parent);
END;
CREATE TABLE IF NOT EXISTS passages (
  id INTEGER PRIMARY KEY,
  file INTEGER NOT NULL REFERENCES files (id) ON DELETE CASCADE,
  page INTEGER,
  label TEXT,
  heading TEXT NOT NULL,
  line_from INTEGER NOT NULL,
  line_to INTEGER NOT NULL,
  header TEXT NOT NULL,
  text TEXT NOT NULL,
  hash BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS passages_file ON passages (file, hash);
CREATE INDEX IF NOT EXISTS passages_hash ON passages (hash);
CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5 (
  header, text, content = 'passages', content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS passages_added AFTER INSERT ON passages BEGIN
  INSERT INTO words (rowid, header, text) VALUES (new.id, new.header, new.text);
END;
CREATE TRIGGER IF NOT EXISTS passages_removed AFTER DELETE ON passages BEGIN
  INSERT INTO words (words, rowid, header, text) VALUES ('delete', old.id, old.header, old.text);
END;
CREATE TRIGGER IF NOT EXISTS passages_moved AFTER UPDATE OF header, text ON passages BEGIN
  INSERT INTO words (words, rowid, header, text) VALUES ('delete', old.id, old.header, old.text);
  INSERT INTO words (rowid, header, text) VALUES (new.id, new.header, new.text);
END;
CREATE TABLE IF NOT EXISTS vectors (
  id INTEGER PRIMARY KEY,
  hash BLOB NOT NULL,
  model TEXT NOT NULL,
  vector BLOB NOT NULL,
  UNIQUE (hash, model)
);
";

/// What the index does with a file.
pub(crate) const NAMED: &str = "named";
pub(crate) const WAITING: &str = "waiting";
pub(crate) const READ: &str = "read";
pub(crate) const UNREAD: &str = "unread";
pub(crate) const CLOUD: &str = "cloud";
/// A file a walk no longer found; it goes once the words queue is empty,
/// unless a new file with its content took it over as a rename.
pub(crate) const GONE: &str = "gone";

/// Why a file whose cut into passages stopped the program is not read.
const STOPPED: &str = "Hearthscale stopped while the index read this file.";

pub(crate) struct FilesDb {
    writer: Mutex<Connection>,
    reader: Mutex<Connection>,
}

/// One entry a walk found in a folder.
pub(crate) struct Found {
    pub name: String,
    pub size: u64,
    pub modified: i64,
    pub cloud: bool,
    /// The index reads the file's words.
    pub words: bool,
}

/// A file whose words wait to be read.
pub(crate) struct Waiting {
    pub id: i64,
    pub folder: String,
    pub name: String,
    pub size: u64,
    pub modified: i64,
    pub hash: Option<Vec<u8>>,
    pub place: String,
}

impl Waiting {
    pub(crate) fn path(&self) -> String {
        join(&self.folder, &self.name)
    }
}

/// A passage whose vector the model has not made.
pub(crate) struct Missing {
    pub hash: Vec<u8>,
    pub header: String,
    pub text: String,
}

/// A passage as a search answers it.
pub(crate) struct PassageHit {
    pub path: String,
    pub name: String,
    pub place: String,
    pub page: Option<u32>,
    pub label: Option<String>,
    pub start: u32,
    pub end: u32,
    pub text: String,
}

/// Where a file a search found lies: its id, its folder's id and path,
/// and its name.
pub(crate) struct Spot {
    pub file: i64,
    pub folder: i64,
    pub path: String,
    pub name: String,
}

/// A file as a search by its name answers it.
pub(crate) struct FileHit {
    pub path: String,
    pub name: String,
    pub folder: String,
    pub place: String,
    pub size: u64,
    pub modified: i64,
}

/// The counts of one place, by state.
#[derive(Default, Clone)]
pub(crate) struct Counts {
    pub files: u64,
    pub read: u64,
    pub waiting: u64,
    pub unread: u64,
    pub cloud: u64,
    pub blank: u64,
    pub passages: u64,
    pub meanings: u64,
}

pub(crate) fn join(folder: &str, name: &str) -> String {
    if folder.ends_with(MAIN_SEPARATOR) {
        format!("{folder}{name}")
    } else {
        format!("{folder}{MAIN_SEPARATOR}{name}")
    }
}

/// The range of paths strictly below a folder, as `[low, high)`.
pub(crate) fn below(folder: &str) -> (String, String) {
    let base = folder.trim_end_matches(MAIN_SEPARATOR);
    let next =
        char::from_u32(MAIN_SEPARATOR as u32 + 1).expect("a character follows the separator");
    (format!("{base}{MAIN_SEPARATOR}"), format!("{base}{next}"))
}

fn sql(e: rusqlite::Error) -> String {
    e.to_string()
}

fn open_connection(file: &Path) -> Result<Connection, String> {
    let db = Connection::open(file).map_err(|e| format!("{}: {e}", file.display()))?;
    db.busy_timeout(std::time::Duration::from_secs(30))
        .map_err(sql)?;
    db.execute_batch(
        "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;",
    )
    .map_err(sql)?;
    Ok(db)
}

fn format_of(db: &Connection) -> Option<String> {
    db.query_row("SELECT value FROM meta WHERE key = 'format'", [], |row| {
        row.get(0)
    })
    .ok()
}

impl FilesDb {
    /// Opens the store, deleting one of another format first.
    pub(crate) fn open(file: &Path) -> Result<FilesDb, String> {
        if file.exists() {
            let current = open_connection(file).ok().and_then(|db| format_of(&db));
            if current.as_deref() != Some(FORMAT) {
                for suffix in ["", "-wal", "-shm"] {
                    let mut name = file.as_os_str().to_owned();
                    name.push(suffix);
                    match std::fs::remove_file(&name) {
                        Ok(()) => {}
                        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                        Err(e) => return Err(format!("{}: {e}", Path::new(&name).display())),
                    }
                }
            }
        }
        let writer = open_connection(file)?;
        writer.execute_batch(SCHEMA).map_err(sql)?;
        writer
            .execute(
                "INSERT OR IGNORE INTO meta (key, value) VALUES ('format', ?1)",
                params![FORMAT],
            )
            .map_err(sql)?;
        let reader = open_connection(file)?;
        reader
            .execute_batch(
                "CREATE VIRTUAL TABLE temp.vocabulary USING fts5vocab (main, words, 'row');",
            )
            .map_err(sql)?;
        let db = FilesDb {
            writer: Mutex::new(writer),
            reader: Mutex::new(reader),
        };
        let stopped: Option<String> = db
            .writer()
            .query_row("SELECT value FROM meta WHERE key = 'cutting'", [], |row| {
                row.get(0)
            })
            .optional()
            .map_err(sql)?;
        if let Some(id) = stopped.and_then(|id| id.parse().ok()) {
            db.unread(id, None, STOPPED)?;
        }
        Ok(db)
    }

    pub(crate) fn writer(&self) -> MutexGuard<'_, Connection> {
        toolkit::locked(&self.writer)
    }

    pub(crate) fn reader(&self) -> MutexGuard<'_, Connection> {
        toolkit::locked(&self.reader)
    }

    /// The embedding model whose meanings searches use; none before the
    /// first.
    pub(crate) fn active(&self) -> Result<Option<String>, String> {
        self.reader()
            .query_row("SELECT value FROM meta WHERE key = 'model'", [], |row| {
                row.get(0)
            })
            .optional()
            .map_err(sql)
    }

    // The walk.

    /// Notes a folder as seen by a walk; answers its id.
    pub(crate) fn folder(tx: &Transaction<'_>, path: &str, seen: i64) -> Result<i64, String> {
        tx.query_row(
            "INSERT INTO folders (path, seen) VALUES (?1, ?2)
             ON CONFLICT (path) DO UPDATE SET seen = ?2 RETURNING id",
            params![path, seen],
            |row| row.get(0),
        )
        .map_err(sql)
    }

    /// Brings one folder's files in line with what a walk found in it;
    /// answers how many now wait to be read.
    pub(crate) fn apply(
        tx: &Transaction<'_>,
        place: &str,
        folder: i64,
        parent: &str,
        found: &[Found],
    ) -> Result<usize, String> {
        struct Held {
            id: i64,
            size: u64,
            modified: i64,
            state: String,
            hashed: bool,
            place: String,
        }
        let mut held: std::collections::HashMap<String, Held> = {
            let mut statement = tx
                .prepare_cached(
                    "SELECT id, name, size, modified, state, hash IS NOT NULL, place
                     FROM files WHERE folder = ?1",
                )
                .map_err(sql)?;
            let rows = statement
                .query_map(params![folder], |row| {
                    Ok((
                        row.get::<_, String>(1)?,
                        Held {
                            id: row.get(0)?,
                            size: row.get::<_, i64>(2)? as u64,
                            modified: row.get(3)?,
                            state: row.get(4)?,
                            hashed: row.get(5)?,
                            place: row.get(6)?,
                        },
                    ))
                })
                .map_err(sql)?;
            rows.collect::<Result<_, _>>().map_err(sql)?
        };
        let mut waiting = 0;
        for entry in found {
            let fresh_state = if entry.cloud {
                CLOUD
            } else if entry.words {
                WAITING
            } else {
                NAMED
            };
            match held.remove(&entry.name) {
                Some(row)
                    if row.size == entry.size
                        && row.modified == entry.modified
                        && row.state != GONE
                        && (row.state == CLOUD) == entry.cloud =>
                {
                    if row.place != place {
                        tx.execute(
                            "UPDATE files SET place = ?1 WHERE id = ?2",
                            params![place, row.id],
                        )
                        .map_err(sql)?;
                    }
                }
                Some(row) => {
                    tx.prepare_cached(
                        "UPDATE files SET place = ?1, size = ?2, modified = ?3, state = ?4,
                         reason = NULL WHERE id = ?5",
                    )
                    .and_then(|mut s| {
                        s.execute(params![
                            place,
                            entry.size as i64,
                            entry.modified,
                            fresh_state,
                            row.id
                        ])
                    })
                    .map_err(sql)?;
                    waiting += usize::from(fresh_state == WAITING);
                }
                None => {
                    tx.prepare_cached(
                        "INSERT INTO files (place, folder, name, parent, size, modified, state)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    )
                    .and_then(|mut s| {
                        s.execute(params![
                            place,
                            folder,
                            entry.name,
                            parent,
                            entry.size as i64,
                            entry.modified,
                            fresh_state
                        ])
                    })
                    .map_err(sql)?;
                    waiting += usize::from(fresh_state == WAITING);
                }
            }
        }
        for row in held.into_values().filter(|row| row.place == place) {
            Self::lose(tx, row.id, row.hashed)?;
        }
        Ok(waiting)
    }

    /// A file a walk no longer finds: one whose content was hashed waits
    /// as gone, so a rename can take it over; any other goes now.
    fn lose(tx: &Transaction<'_>, id: i64, hashed: bool) -> Result<(), String> {
        if hashed {
            tx.execute("UPDATE files SET state = 'gone' WHERE id = ?1", params![id])
        } else {
            tx.execute("DELETE FROM files WHERE id = ?1", params![id])
        }
        .map(|_| ())
        .map_err(sql)
    }

    /// Loses the files of a place in each folder at or below a path that
    /// the walk with this mark did not see.
    pub(crate) fn lose_unseen(
        tx: &Transaction<'_>,
        place: &str,
        root: &str,
        seen: i64,
    ) -> Result<(), String> {
        let (low, high) = below(root);
        let lost: Vec<(i64, bool)> = {
            let mut statement = tx
                .prepare(
                    "SELECT f.id, f.hash IS NOT NULL FROM files f JOIN folders o ON o.id = f.folder
                     WHERE f.place = ?1 AND f.state != 'gone' AND o.seen < ?2
                     AND (o.path = ?3 OR (o.path >= ?4 AND o.path < ?5))",
                )
                .map_err(sql)?;
            let rows = statement
                .query_map(params![place, seen, root, low, high], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })
                .map_err(sql)?;
            rows.collect::<Result<_, _>>().map_err(sql)?
        };
        for (id, hashed) in lost {
            Self::lose(tx, id, hashed)?;
        }
        Ok(())
    }

    /// Loses one file of a place by its path, as an event that names a
    /// file that is gone does.
    pub(crate) fn lose_path(&self, folder: &str, name: &str) -> Result<(), String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        let found: Option<(i64, bool)> = tx
            .query_row(
                "SELECT f.id, f.hash IS NOT NULL FROM files f JOIN folders o ON o.id = f.folder
                 WHERE o.path = ?1 AND f.name = ?2",
                params![folder, name],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(sql)?;
        if let Some((id, hashed)) = found {
            Self::lose(&tx, id, hashed)?;
        }
        tx.commit().map_err(sql)
    }

    /// Hands every file at or below a folder to another place.
    pub(crate) fn hand_over(&self, root: &str, place: &str) -> Result<(), String> {
        let (low, high) = below(root);
        self.writer()
            .execute(
                "UPDATE files SET place = ?1 WHERE folder IN
                 (SELECT id FROM folders WHERE path = ?2 OR (path >= ?3 AND path < ?4))",
                params![place, root, low, high],
            )
            .map(|_| ())
            .map_err(sql)
    }

    /// Loses every file of a place; answers the passages of its files,
    /// which no search reads from then on.
    pub(crate) fn lose_place(&self, place: &str) -> Result<Vec<i64>, String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        let lost: Vec<i64> = {
            let mut statement = tx
                .prepare(
                    "SELECT p.id FROM passages p JOIN files f ON f.id = p.file WHERE f.place = ?1",
                )
                .map_err(sql)?;
            let rows = statement
                .query_map(params![place], |row| row.get(0))
                .map_err(sql)?;
            rows.collect::<Result<_, _>>().map_err(sql)?
        };
        tx.execute(
            "UPDATE files SET state = 'gone' WHERE place = ?1 AND hash IS NOT NULL",
            params![place],
        )
        .map_err(sql)?;
        tx.execute(
            "DELETE FROM files WHERE place = ?1 AND hash IS NULL",
            params![place],
        )
        .map_err(sql)?;
        tx.commit().map_err(sql)?;
        Ok(lost)
    }

    // The words queue.

    pub(crate) fn waiting(&self, limit: usize) -> Result<Vec<Waiting>, String> {
        let db = self.reader();
        let mut statement = db
            .prepare_cached(
                "SELECT f.id, o.path, f.name, f.size, f.modified, f.hash, f.place
                 FROM files f JOIN folders o ON o.id = f.folder
                 WHERE f.state = 'waiting' ORDER BY f.id LIMIT ?1",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map(params![limit as i64], |row| {
                Ok(Waiting {
                    id: row.get(0)?,
                    folder: row.get(1)?,
                    name: row.get(2)?,
                    size: row.get::<_, i64>(3)? as u64,
                    modified: row.get(4)?,
                    hash: row.get(5)?,
                    place: row.get(6)?,
                })
            })
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }

    /// Each folder with files that wait to be read, by its path, with how
    /// many.
    pub(crate) fn waiting_by_folder(&self) -> Result<Vec<(String, u64)>, String> {
        let db = self.reader();
        let mut statement = db
            .prepare_cached(
                "SELECT o.path, COUNT(*) FROM files f JOIN folders o ON o.id = f.folder
                 WHERE f.state = 'waiting' GROUP BY f.folder",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map([], |row| Ok((row.get(0)?, row.get::<_, i64>(1)? as u64)))
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }

    /// The ids of a file's passages.
    fn passages_of(tx: &Transaction<'_>, file: i64) -> Result<Vec<i64>, String> {
        let mut statement = tx
            .prepare_cached("SELECT id FROM passages WHERE file = ?1")
            .map_err(sql)?;
        let rows = statement
            .query_map(params![file], |row| row.get(0))
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }

    /// Notes a file's new size and time; it waits to be read again.
    pub(crate) fn restamp(&self, id: i64, size: u64, modified: i64) -> Result<(), String> {
        self.writer()
            .execute(
                "UPDATE files SET size = ?1, modified = ?2 WHERE id = ?3",
                params![size as i64, modified, id],
            )
            .map(|_| ())
            .map_err(sql)
    }

    /// A file whose content did not change: its passages stay.
    pub(crate) fn unchanged(&self, id: i64) -> Result<(), String> {
        self.writer()
            .execute(
                "UPDATE files SET state = 'read', reason = NULL WHERE id = ?1",
                params![id],
            )
            .map(|_| ())
            .map_err(sql)
    }

    /// Notes that a file's text is being cut into passages, until `read`
    /// or `unread` keeps how its reading ended. A file still noted when
    /// the store opens stopped the program that read it, and is kept as
    /// unread. The cut and its end run with no wait between them, so one
    /// file at a time is noted.
    pub(crate) fn cutting(&self, id: i64) -> Result<(), String> {
        self.writer()
            .execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('cutting', ?1)",
                params![id.to_string()],
            )
            .map(|_| ())
            .map_err(sql)
    }

    /// Notes why a file could not be read; answers the passages it lost.
    pub(crate) fn unread(
        &self,
        id: i64,
        hash: Option<&[u8]>,
        reason: &str,
    ) -> Result<Vec<i64>, String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        tx.execute("DELETE FROM meta WHERE key = 'cutting'", [])
            .map_err(sql)?;
        let lost = Self::passages_of(&tx, id)?;
        tx.execute("DELETE FROM passages WHERE file = ?1", params![id])
            .map_err(sql)?;
        tx.execute(
            "UPDATE files SET state = 'unread', reason = ?1, hash = ?2, blank = NULL WHERE id = ?3",
            params![reason, hash, id],
        )
        .map_err(sql)?;
        tx.commit().map_err(sql)?;
        Ok(lost)
    }

    /// Keeps a file's passages in place of its old ones; answers the old
    /// ones.
    pub(crate) fn read(
        &self,
        id: i64,
        hash: &[u8],
        blank: Option<&str>,
        passages: &[(Passage, String, Vec<u8>)],
    ) -> Result<Vec<i64>, String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        tx.execute("DELETE FROM meta WHERE key = 'cutting'", [])
            .map_err(sql)?;
        let lost = Self::passages_of(&tx, id)?;
        tx.execute("DELETE FROM passages WHERE file = ?1", params![id])
            .map_err(sql)?;
        {
            let mut insert = tx
                .prepare_cached(
                    "INSERT INTO passages (file, page, label, heading, line_from, line_to, header, text, hash)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                )
                .map_err(sql)?;
            for (passage, header, hash) in passages {
                insert
                    .execute(params![
                        id,
                        passage.page,
                        passage.label,
                        passage.heading,
                        passage.start,
                        passage.end,
                        header,
                        passage.text,
                        hash
                    ])
                    .map_err(sql)?;
            }
        }
        tx.execute(
            "UPDATE files SET state = 'read', reason = NULL, hash = ?1, blank = ?2, scan = NULL
             WHERE id = ?3",
            params![hash, blank, id],
        )
        .map_err(sql)?;
        tx.commit().map_err(sql)?;
        Ok(lost)
    }

    /// A gone file of the same size whose content has this hash, which a
    /// new file takes over as a rename.
    pub(crate) fn gone_with(&self, hash: &[u8], size: u64) -> Result<Option<i64>, String> {
        self.reader()
            .query_row(
                "SELECT id FROM files WHERE hash = ?1 AND size = ?2 AND state = 'gone' LIMIT 1",
                params![hash, size as i64],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)
    }

    /// Moves a gone file to where a new file with its content is, in the
    /// new file's place; answers the gone file's passages, whose headers
    /// the caller writes again, and the passages the new file held, which
    /// went.
    #[allow(clippy::type_complexity)]
    pub(crate) fn take_over(
        &self,
        new: &Waiting,
        gone: i64,
    ) -> Result<(Vec<RenamedPassage>, Vec<i64>), String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        let (folder, parent): (i64, String) = tx
            .query_row(
                "SELECT f.folder, f.parent FROM files f WHERE f.id = ?1",
                params![new.id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .map_err(sql)?;
        let dropped = Self::passages_of(&tx, new.id)?;
        tx.execute("DELETE FROM files WHERE id = ?1", params![new.id])
            .map_err(sql)?;
        tx.execute(
            "UPDATE files SET place = ?1, folder = ?2, name = ?3, parent = ?4, size = ?5,
             modified = ?6, state = 'read', reason = NULL WHERE id = ?7",
            params![
                new.place,
                folder,
                new.name,
                parent,
                new.size as i64,
                new.modified,
                gone
            ],
        )
        .map_err(sql)?;
        let moved = {
            let mut statement = tx
                .prepare("SELECT id, label, heading FROM passages WHERE file = ?1")
                .map_err(sql)?;
            let rows = statement
                .query_map(params![gone], |row| {
                    Ok(RenamedPassage {
                        id: row.get(0)?,
                        label: row.get(1)?,
                        heading: row.get(2)?,
                    })
                })
                .map_err(sql)?;
            rows.collect::<Result<Vec<_>, _>>().map_err(sql)?
        };
        tx.commit().map_err(sql)?;
        Ok((moved, dropped))
    }

    /// Writes a passage's header and hash again.
    pub(crate) fn rehead(&self, id: i64, header: &str, hash: &[u8]) -> Result<(), String> {
        self.writer()
            .execute(
                "UPDATE passages SET header = ?1, hash = ?2 WHERE id = ?3",
                params![header, hash, id],
            )
            .map(|_| ())
            .map_err(sql)
    }

    /// The text of a passage, for a header written again.
    pub(crate) fn text_of(&self, id: i64) -> Result<String, String> {
        self.reader()
            .query_row(
                "SELECT text FROM passages WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .map_err(sql)
    }

    /// Removes the gone files and the folders that hold no file; answers
    /// the passages that went with them.
    pub(crate) fn purge(&self) -> Result<Vec<i64>, String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        let lost: Vec<i64> = {
            let mut statement = tx
                .prepare(
                    "SELECT p.id FROM passages p JOIN files f ON f.id = p.file WHERE f.state = 'gone'",
                )
                .map_err(sql)?;
            let rows = statement.query_map([], |row| row.get(0)).map_err(sql)?;
            rows.collect::<Result<_, _>>().map_err(sql)?
        };
        tx.execute("DELETE FROM files WHERE state = 'gone'", [])
            .map_err(sql)?;
        tx.execute(
            "DELETE FROM folders WHERE NOT EXISTS (SELECT 1 FROM files WHERE files.folder = folders.id)",
            [],
        )
        .map_err(sql)?;
        tx.commit().map_err(sql)?;
        Ok(lost)
    }

    // The pages queue.

    /// A file whose pages with no text were not tried yet, of a place
    /// where one is named.
    pub(crate) fn next_scan(&self, place: Option<&str>) -> Result<Option<Scan>, String> {
        self.reader()
            .query_row(
                "SELECT f.id, o.path, f.name, f.hash, f.blank FROM files f
                 JOIN folders o ON o.id = f.folder
                 WHERE f.state = 'read' AND f.blank IS NOT NULL AND f.scan IS NULL
                   AND (?1 IS NULL OR f.place = ?1)
                 ORDER BY f.id LIMIT 1",
                params![place],
                |row| {
                    let blank: String = row.get(4)?;
                    Ok(Scan {
                        id: row.get(0)?,
                        folder: row.get(1)?,
                        name: row.get(2)?,
                        hash: row.get::<_, Option<Vec<u8>>>(3)?.unwrap_or_default(),
                        blank: blank
                            .split(',')
                            .filter_map(|page| page.parse().ok())
                            .collect(),
                    })
                },
            )
            .optional()
            .map_err(sql)
    }

    /// Keeps the passages of the pages a vision model read; the pages it
    /// did not read stay listed with why. Answers whether they were kept:
    /// they are not when the file was read again with other content
    /// meanwhile, or no longer counts as read.
    pub(crate) fn scanned(
        &self,
        id: i64,
        hash: &[u8],
        passages: &[(Passage, String, Vec<u8>)],
        blank: &[u32],
        why: &str,
    ) -> Result<bool, String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        let same: bool = tx
            .query_row(
                "SELECT EXISTS (SELECT 1 FROM files WHERE id = ?1 AND hash = ?2 AND state = 'read')",
                params![id, hash],
                |row| row.get(0),
            )
            .map_err(sql)?;
        if !same {
            return Ok(false);
        }
        {
            let mut insert = tx
                .prepare_cached(
                    "INSERT INTO passages (file, page, label, heading, line_from, line_to, header, text, hash)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                )
                .map_err(sql)?;
            for (passage, header, hash) in passages {
                insert
                    .execute(params![
                        id,
                        passage.page,
                        passage.label,
                        passage.heading,
                        passage.start,
                        passage.end,
                        header,
                        passage.text,
                        hash
                    ])
                    .map_err(sql)?;
            }
        }
        let blank = (!blank.is_empty()).then(|| {
            blank
                .iter()
                .map(u32::to_string)
                .collect::<Vec<_>>()
                .join(",")
        });
        tx.execute(
            "UPDATE files SET blank = ?1, scan = ?2 WHERE id = ?3",
            params![blank, why, id],
        )
        .map_err(sql)?;
        tx.commit().map_err(sql)?;
        Ok(true)
    }

    /// Lets the pages with no text of a place be tried again.
    pub(crate) fn rescan(&self, place: &str) -> Result<(), String> {
        self.writer()
            .execute(
                "UPDATE files SET scan = NULL WHERE place = ?1 AND blank IS NOT NULL",
                params![place],
            )
            .map(|_| ())
            .map_err(sql)
    }

    // The meanings queue.

    /// Hashes after a hash whose vector the model has not made, in hash
    /// order, each with one passage that has it; only the passages it
    /// answers are read whole.
    pub(crate) fn missing(
        &self,
        model: &str,
        after: &[u8],
        limit: usize,
    ) -> Result<Vec<Missing>, String> {
        let db = self.reader();
        let mut statement = db
            .prepare_cached(
                "SELECT p.hash, p.header, p.text
                 FROM (SELECT MIN(p.id) AS id FROM passages AS p INDEXED BY passages_hash
                       WHERE p.hash > ?1 AND NOT EXISTS
                         (SELECT 1 FROM vectors v WHERE v.hash = p.hash AND v.model = ?2)
                       GROUP BY p.hash ORDER BY p.hash LIMIT ?3) m
                 JOIN passages p ON p.id = m.id
                 ORDER BY p.hash",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map(params![after, model, limit as i64], |row| {
                Ok(Missing {
                    hash: row.get(0)?,
                    header: row.get(1)?,
                    text: row.get(2)?,
                })
            })
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }

    /// Every passage with one of the hashes, for the matrix: each with the
    /// place of its hash among them.
    pub(crate) fn rows_with(&self, hashes: &[&[u8]]) -> Result<Vec<(Row, usize)>, String> {
        let db = self.reader();
        let mut statement = db
            .prepare_cached(
                "SELECT p.id, f.folder, p.file FROM passages p JOIN files f ON f.id = p.file
                 WHERE p.hash = ?1",
            )
            .map_err(sql)?;
        let mut out = Vec::with_capacity(hashes.len());
        for (at, hash) in hashes.iter().enumerate() {
            let rows = statement
                .query_map(params![hash], |row| {
                    Ok(Row {
                        key: Key::Passage(row.get(0)?),
                        owner: row.get(1)?,
                        doc: row.get(2)?,
                    })
                })
                .map_err(sql)?;
            for row in rows {
                out.push((row.map_err(sql)?, at));
            }
        }
        Ok(out)
    }

    /// Keeps the model's vectors by hash. A vector of no bytes marks a
    /// passage the model refused: the queue asks for it no more and the
    /// matrix leaves it out.
    pub(crate) fn keep_vectors(
        &self,
        model: &str,
        made: &[(Vec<u8>, Vec<u8>)],
    ) -> Result<(), String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        {
            let mut insert = tx
                .prepare_cached(
                    "INSERT OR REPLACE INTO vectors (hash, model, vector) VALUES (?1, ?2, ?3)",
                )
                .map_err(sql)?;
            for (hash, vector) in made {
                insert.execute(params![hash, model, vector]).map_err(sql)?;
            }
        }
        tx.commit().map_err(sql)
    }

    /// The passages the model covered, and all.
    pub(crate) fn covered(&self, model: &str) -> Result<(u64, u64), String> {
        self.reader()
            .query_row(
                "SELECT COUNT(v.hash), COUNT(*) FROM passages p
                 LEFT JOIN vectors v ON v.hash = p.hash AND v.model = ?1",
                params![model],
                |row| Ok((row.get::<_, i64>(0)? as u64, row.get::<_, i64>(1)? as u64)),
            )
            .map_err(sql)
    }

    /// Makes the model the one searches use, and drops every other
    /// model's vectors.
    pub(crate) fn activate(&self, model: &str) -> Result<(), String> {
        let mut db = self.writer();
        let tx = db.transaction().map_err(sql)?;
        tx.execute(
            "INSERT OR REPLACE INTO meta (key, value) VALUES ('model', ?1)",
            params![model],
        )
        .map_err(sql)?;
        tx.execute("DELETE FROM vectors WHERE model != ?1", params![model])
            .map_err(sql)?;
        tx.commit().map_err(sql)
    }

    /// Drops the vectors of passages that are gone.
    pub(crate) fn drop_stray_vectors(&self) -> Result<(), String> {
        self.writer()
            .execute(
                "DELETE FROM vectors WHERE NOT EXISTS
                 (SELECT 1 FROM passages p WHERE p.hash = vectors.hash)",
                [],
            )
            .map(|_| ())
            .map_err(sql)
    }

    /// Every passage with the model's vector, of one file or of all, for
    /// the matrix.
    pub(crate) fn load(
        &self,
        model: &str,
        file: Option<i64>,
        mut each: impl FnMut(Row, &[u8]),
    ) -> Result<(), String> {
        const ALL: &str = "SELECT p.id, f.folder, p.file, v.vector FROM passages p
                           JOIN files f ON f.id = p.file
                           JOIN vectors v ON v.hash = p.hash AND v.model = ?1
                             AND length(v.vector) > 0";
        let db = self.reader();
        let mut statement = match file {
            Some(_) => db.prepare_cached(&format!("{ALL} WHERE p.file = ?2")),
            None => db.prepare_cached(ALL),
        }
        .map_err(sql)?;
        let mut rows = match file {
            Some(file) => statement.query(params![model, file]),
            None => statement.query(params![model]),
        }
        .map_err(sql)?;
        while let Some(row) = rows.next().map_err(sql)? {
            let vector: &[u8] = row
                .get_ref(3)
                .map_err(sql)?
                .as_blob()
                .map_err(|e| e.to_string())?;
            each(
                Row {
                    key: Key::Passage(row.get(0).map_err(sql)?),
                    owner: row.get(1).map_err(sql)?,
                    doc: row.get(2).map_err(sql)?,
                },
                vector,
            );
        }
        Ok(())
    }

    /// The model's vectors of some passages.
    pub(crate) fn vectors_of(
        &self,
        model: &str,
        ids: &[i64],
    ) -> Result<Vec<(i64, Vec<u8>)>, String> {
        let db = self.reader();
        let mut statement = db
            .prepare_cached(
                "SELECT v.vector FROM passages p JOIN vectors v ON v.hash = p.hash AND v.model = ?1
                 WHERE p.id = ?2",
            )
            .map_err(sql)?;
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some(vector) = statement
                .query_row(params![model, id], |row| row.get(0))
                .optional()
                .map_err(sql)?
            {
                out.push((*id, vector));
            }
        }
        Ok(out)
    }

    // The search.

    /// How many passages hold each word, given in the form the words of
    /// the passages are kept in.
    pub(crate) fn passages_with(&self, words: &[String]) -> Result<Vec<u64>, String> {
        let db = self.reader();
        let mut statement = db
            .prepare_cached("SELECT doc FROM vocabulary WHERE term = ?1")
            .map_err(sql)?;
        words
            .iter()
            .map(|word| {
                statement
                    .query_row(params![word], |row| row.get::<_, i64>(0))
                    .optional()
                    .map(|count| count.unwrap_or(0) as u64)
                    .map_err(sql)
            })
            .collect()
    }

    pub(crate) fn passage_count(&self) -> Result<u64, String> {
        self.reader()
            .query_row("SELECT COUNT(*) FROM passages", [], |row| {
                row.get::<_, i64>(0)
            })
            .map(|count| count as u64)
            .map_err(sql)
    }

    /// Passages that hold the words of a query, best first, each with
    /// where its read file lies, while `take` answers that it wants more.
    pub(crate) fn by_words(
        &self,
        query: &str,
        mut take: impl FnMut(i64, Spot) -> bool,
    ) -> Result<(), String> {
        let db = self.reader();
        let mut ranked = db
            .prepare_cached(
                "SELECT rowid FROM words WHERE words MATCH ?1 ORDER BY bm25(words, 3.0, 1.0)",
            )
            .map_err(sql)?;
        let mut spot = db
            .prepare_cached(
                "SELECT p.file, f.folder, o.path, f.name FROM passages p
                 JOIN files f ON f.id = p.file JOIN folders o ON o.id = f.folder
                 WHERE p.id = ?1 AND f.state = 'read'",
            )
            .map_err(sql)?;
        let mut rows = ranked.query(params![query]).map_err(sql)?;
        while let Some(row) = rows.next().map_err(sql)? {
            let passage: i64 = row.get(0).map_err(sql)?;
            let found = spot
                .query_row(params![passage], |row| {
                    Ok(Spot {
                        file: row.get(0)?,
                        folder: row.get(1)?,
                        path: row.get(2)?,
                        name: row.get(3)?,
                    })
                })
                .optional()
                .map_err(sql)?;
            if let Some(found) = found
                && !take(passage, found)
            {
                break;
            }
        }
        Ok(())
    }

    /// Files whose name or folder's name holds the query's words, best
    /// first, each with where it lies, while `take` answers that it wants
    /// more.
    pub(crate) fn by_names(
        &self,
        query: &str,
        mut take: impl FnMut(Spot) -> bool,
    ) -> Result<(), String> {
        let db = self.reader();
        let mut ranked = db
            .prepare_cached(
                "SELECT rowid FROM names WHERE names MATCH ?1 ORDER BY bm25(names, 2.0, 1.0)",
            )
            .map_err(sql)?;
        let mut spot = db
            .prepare_cached(
                "SELECT f.folder, o.path, f.name FROM files f JOIN folders o ON o.id = f.folder
                 WHERE f.id = ?1 AND f.state != 'gone'",
            )
            .map_err(sql)?;
        let mut rows = ranked.query(params![query]).map_err(sql)?;
        while let Some(row) = rows.next().map_err(sql)? {
            let file: i64 = row.get(0).map_err(sql)?;
            let found = spot
                .query_row(params![file], |row| {
                    Ok(Spot {
                        file,
                        folder: row.get(0)?,
                        path: row.get(1)?,
                        name: row.get(2)?,
                    })
                })
                .optional()
                .map_err(sql)?;
            if let Some(found) = found
                && !take(found)
            {
                break;
            }
        }
        Ok(())
    }

    pub(crate) fn passage_hit(&self, id: i64) -> Result<Option<PassageHit>, String> {
        self.reader()
            .query_row(
                "SELECT o.path, f.name, f.place, p.page, p.label, p.line_from, p.line_to, p.text
                 FROM passages p JOIN files f ON f.id = p.file JOIN folders o ON o.id = f.folder
                 WHERE p.id = ?1 AND f.state = 'read'",
                params![id],
                |row| {
                    let folder: String = row.get(0)?;
                    let name: String = row.get(1)?;
                    Ok(PassageHit {
                        path: join(&folder, &name),
                        name,
                        place: row.get(2)?,
                        page: row.get(3)?,
                        label: row.get(4)?,
                        start: row.get(5)?,
                        end: row.get(6)?,
                        text: row.get(7)?,
                    })
                },
            )
            .optional()
            .map_err(sql)
    }

    pub(crate) fn file_hit(&self, id: i64) -> Result<Option<FileHit>, String> {
        self.reader()
            .query_row(
                "SELECT o.path, f.name, f.place, f.size, f.modified
                 FROM files f JOIN folders o ON o.id = f.folder WHERE f.id = ?1",
                params![id],
                |row| {
                    let folder: String = row.get(0)?;
                    let name: String = row.get(1)?;
                    Ok(FileHit {
                        path: join(&folder, &name),
                        name,
                        folder,
                        place: row.get(2)?,
                        size: row.get::<_, i64>(3)? as u64,
                        modified: row.get(4)?,
                    })
                },
            )
            .optional()
            .map_err(sql)
    }

    /// Where a passage lies now, and whether its file is read.
    pub(crate) fn lies_in(&self, passage: i64) -> Result<Option<(Spot, bool)>, String> {
        self.reader()
            .query_row(
                "SELECT p.file, f.folder, o.path, f.name, f.state = 'read' FROM passages p
                 JOIN files f ON f.id = p.file JOIN folders o ON o.id = f.folder
                 WHERE p.id = ?1",
                params![passage],
                |row| {
                    Ok((
                        Spot {
                            file: row.get(0)?,
                            folder: row.get(1)?,
                            path: row.get(2)?,
                            name: row.get(3)?,
                        },
                        row.get(4)?,
                    ))
                },
            )
            .optional()
            .map_err(sql)
    }

    /// The file a passage lies in.
    pub(crate) fn file_of(&self, passage: i64) -> Result<Option<i64>, String> {
        self.reader()
            .query_row(
                "SELECT file FROM passages WHERE id = ?1",
                params![passage],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)
    }

    /// The passages of a read file in order, each with its page and label,
    /// while their text has at most `most` characters; none for a longer
    /// file.
    #[allow(clippy::type_complexity)]
    pub(crate) fn file_pages(
        &self,
        file: i64,
        most: usize,
    ) -> Result<Option<Vec<(Option<u32>, Option<String>, String)>>, String> {
        let db = self.reader();
        let length: i64 = db
            .query_row(
                "SELECT COALESCE(SUM(LENGTH(p.text)), 0) FROM passages p
                 JOIN files f ON f.id = p.file WHERE p.file = ?1 AND f.state = 'read'",
                params![file],
                |row| row.get(0),
            )
            .map_err(sql)?;
        if length == 0 || length as usize > most {
            return Ok(None);
        }
        let mut statement = db
            .prepare_cached(
                "SELECT page, label, text FROM passages WHERE file = ?1
                 ORDER BY page, line_from, id",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map(params![file], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map(Some).map_err(sql)
    }

    /// The text of a page of the read files with the content of a hash,
    /// its passages in order, from the copy that holds the most.
    pub(crate) fn page_text(&self, hash: &[u8], page: u32) -> Result<String, String> {
        let db = self.reader();
        let mut statement = db
            .prepare_cached(
                "SELECT p.file, p.text FROM passages p JOIN files f ON f.id = p.file
                 WHERE f.hash = ?1 AND f.state = 'read' AND p.page = ?2
                 ORDER BY p.file, p.line_from, p.id",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map(params![hash, page], |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(sql)?;
        let mut copies: Vec<(i64, String)> = Vec::new();
        for row in rows {
            let (file, text) = row.map_err(sql)?;
            match copies.last_mut() {
                Some((held, joined)) if *held == file => {
                    joined.push_str("\n\n");
                    joined.push_str(&text);
                }
                _ => copies.push((file, text)),
            }
        }
        Ok(copies
            .into_iter()
            .map(|(_, text)| text)
            .max_by_key(String::len)
            .unwrap_or_default())
    }

    // The status.

    /// The counts of each place, with the meanings of the model.
    pub(crate) fn counts(
        &self,
        model: Option<&str>,
    ) -> Result<std::collections::HashMap<String, Counts>, String> {
        let db = self.reader();
        let mut out: std::collections::HashMap<String, Counts> = std::collections::HashMap::new();
        {
            let mut statement = db
                .prepare_cached("SELECT place, state, COUNT(*) FROM files GROUP BY place, state")
                .map_err(sql)?;
            let mut rows = statement.query([]).map_err(sql)?;
            while let Some(row) = rows.next().map_err(sql)? {
                let place: String = row.get(0).map_err(sql)?;
                let state: String = row.get(1).map_err(sql)?;
                let count = row.get::<_, i64>(2).map_err(sql)? as u64;
                let counts = out.entry(place).or_default();
                if state != GONE {
                    counts.files += count;
                }
                match state.as_str() {
                    READ => counts.read += count,
                    WAITING => counts.waiting += count,
                    UNREAD => counts.unread += count,
                    CLOUD => counts.cloud += count,
                    _ => {}
                }
            }
        }
        {
            let mut statement = db
                .prepare_cached(
                    "SELECT place, SUM(length(blank) - length(replace(blank, ',', '')) + 1)
                     FROM files WHERE blank IS NOT NULL AND state = 'read' GROUP BY place",
                )
                .map_err(sql)?;
            let mut rows = statement.query([]).map_err(sql)?;
            while let Some(row) = rows.next().map_err(sql)? {
                let place: String = row.get(0).map_err(sql)?;
                out.entry(place).or_default().blank = row.get::<_, i64>(1).map_err(sql)? as u64;
            }
        }
        {
            let mut statement = db
                .prepare_cached(
                    "SELECT f.place, COUNT(*), COUNT(v.hash) FROM passages p
                     JOIN files f ON f.id = p.file
                     LEFT JOIN vectors v ON v.hash = p.hash AND v.model = ?1
                     GROUP BY f.place",
                )
                .map_err(sql)?;
            let mut rows = statement.query(params![model]).map_err(sql)?;
            while let Some(row) = rows.next().map_err(sql)? {
                let place: String = row.get(0).map_err(sql)?;
                let counts = out.entry(place).or_default();
                counts.passages = row.get::<_, i64>(1).map_err(sql)? as u64;
                counts.meanings = row.get::<_, i64>(2).map_err(sql)? as u64;
            }
        }
        Ok(out)
    }

    /// The files of a place the index could not read, or read only in
    /// part, each with why; at most `limit`.
    pub(crate) fn unread_of(
        &self,
        place: &str,
        limit: usize,
    ) -> Result<Vec<(String, String)>, String> {
        let db = self.reader();
        let mut statement = db
            .prepare_cached(
                "SELECT o.path, f.name, f.state, f.reason, f.blank, f.scan FROM files f
                 JOIN folders o ON o.id = f.folder
                 WHERE f.place = ?1 AND (f.state IN ('unread', 'cloud')
                   OR (f.state = 'read' AND f.blank IS NOT NULL))
                 ORDER BY o.path, f.name LIMIT ?2",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map(params![place, limit as i64], |row| {
                let folder: String = row.get(0)?;
                let name: String = row.get(1)?;
                let state: String = row.get(2)?;
                let reason: Option<String> = row.get(3)?;
                let blank: Option<String> = row.get(4)?;
                let scan: Option<String> = row.get(5)?;
                let why = match state.as_str() {
                    CLOUD => {
                        "The file is kept only in the cloud, so it is not downloaded.".to_string()
                    }
                    UNREAD => reason.unwrap_or_default(),
                    _ => [
                        blank_words(blank.as_deref().unwrap_or_default()),
                        scan.unwrap_or_default(),
                    ]
                    .into_iter()
                    .filter(|words| !words.is_empty())
                    .collect::<Vec<_>>()
                    .join(" "),
                };
                Ok((join(&folder, &name), why))
            })
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }
}

/// A file with pages that hold no text, whose pictures wait to be read.
pub(crate) struct Scan {
    pub id: i64,
    pub folder: String,
    pub name: String,
    pub hash: Vec<u8>,
    pub blank: Vec<u32>,
}

impl Scan {
    pub(crate) fn path(&self) -> String {
        join(&self.folder, &self.name)
    }
}

/// A passage of a file taken over as a rename.
pub(crate) struct RenamedPassage {
    pub id: i64,
    pub label: Option<String>,
    pub heading: String,
}

/// The words for the pages of a file that hold no text.
fn blank_words(pages: &str) -> String {
    let count = pages.split(',').filter(|page| !page.is_empty()).count();
    if count == 1 {
        format!("Page {pages} holds no text.")
    } else {
        format!("Pages {} hold no text.", pages.replace(',', ", "))
    }
}
