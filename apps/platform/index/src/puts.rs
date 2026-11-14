//! `search.db`: the documents apps put, which is their record. Each app
//! puts a document under a source of its own naming, by page; the text is
//! cut into passages kept for their words, and each passage gets the
//! vector of the device's embedding model from the meanings queue, with
//! that model's identity beside it. An app finds only what it put.

use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use contract::backend::IndexDocument;
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use sha2::{Digest, Sha256};

use crate::matrix::{Key, Row};
use crate::passages::{self, PageText};
use crate::words::HEADER;

pub(crate) struct PutsDb {
    db: Mutex<Connection>,
}

/// A passage an app put whose vector the model has not made.
pub(crate) struct Missing {
    pub row: Row,
    pub header: String,
    pub text: String,
}

/// A passage an app put, as a search answers it.
pub(crate) struct ChunkHit {
    pub source: String,
    pub title: Option<String>,
    pub page: Option<u32>,
    pub text: String,
}

fn sql(e: rusqlite::Error) -> String {
    e.to_string()
}

/// The owner the matrix knows an app's passages by.
pub(crate) fn owner_of(app: &str) -> i64 {
    let digest = Sha256::digest(app.as_bytes());
    i64::from_le_bytes(digest[..8].try_into().expect("eight bytes"))
}

impl PutsDb {
    pub(crate) fn open(file: &Path) -> Result<PutsDb, String> {
        let db = Connection::open(file).map_err(|e| format!("{}: {e}", file.display()))?;
        db.busy_timeout(std::time::Duration::from_secs(30))
            .map_err(sql)?;
        db.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS documents (
               id INTEGER PRIMARY KEY,
               app TEXT NOT NULL,
               source TEXT NOT NULL,
               title TEXT,
               UNIQUE (app, source)
             );
             CREATE TABLE IF NOT EXISTS chunks (
               id INTEGER PRIMARY KEY,
               document INTEGER NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
               page INTEGER,
               text TEXT NOT NULL,
               card TEXT,
               vector BLOB
             );
             CREATE INDEX IF NOT EXISTS chunks_document ON chunks (document);
             CREATE VIRTUAL TABLE IF NOT EXISTS chunk_words
               USING fts5 (text, tokenize = 'unicode61 remove_diacritics 2');",
        )
        .map_err(|e| format!("{}: {e}", file.display()))?;
        Ok(PutsDb { db: Mutex::new(db) })
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        toolkit::locked(&self.db)
    }

    /// The chunks of an app's documents at a source, and its id.
    fn chunks_of(
        tx: &Transaction<'_>,
        app: &str,
        source: &str,
    ) -> Result<(Option<i64>, Vec<i64>), String> {
        let id: Option<i64> = tx
            .query_row(
                "SELECT id FROM documents WHERE app = ?1 AND source = ?2",
                params![app, source],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?;
        let Some(id) = id else {
            return Ok((None, Vec::new()));
        };
        let mut statement = tx
            .prepare("SELECT id FROM chunks WHERE document = ?1")
            .map_err(sql)?;
        let rows = statement
            .query_map(params![id], |row| row.get(0))
            .map_err(sql)?;
        Ok((Some(id), rows.collect::<Result<_, _>>().map_err(sql)?))
    }

    fn remove_in(
        tx: &Transaction<'_>,
        app: &str,
        source: &str,
    ) -> Result<(bool, Vec<i64>), String> {
        let (id, chunks) = Self::chunks_of(tx, app, source)?;
        let Some(id) = id else {
            return Ok((false, chunks));
        };
        tx.execute(
            "DELETE FROM chunk_words WHERE rowid IN (SELECT id FROM chunks WHERE document = ?1)",
            params![id],
        )
        .map_err(sql)?;
        tx.execute("DELETE FROM documents WHERE id = ?1", params![id])
            .map_err(sql)?;
        Ok((true, chunks))
    }

    /// Puts a document in place of what the app put under its source;
    /// answers how many passages it holds and the chunks it replaced.
    pub(crate) fn put(
        &self,
        app: &str,
        document: &IndexDocument,
    ) -> Result<(usize, Vec<i64>), String> {
        if document.source.is_empty() {
            return Err("\"source\" names the document".into());
        }
        let pages: Vec<PageText<'_>> = document
            .pages
            .iter()
            .map(|page| PageText {
                number: page.page,
                label: None,
                text: &page.text,
            })
            .collect();
        let cut = passages::cut(&pages);
        let mut db = self.db();
        let tx = db.transaction().map_err(sql)?;
        let (_, replaced) = Self::remove_in(&tx, app, &document.source)?;
        tx.execute(
            "INSERT INTO documents (app, source, title) VALUES (?1, ?2, ?3)",
            params![app, document.source, document.title],
        )
        .map_err(sql)?;
        let id = tx.last_insert_rowid();
        for passage in &cut {
            tx.execute(
                "INSERT INTO chunks (document, page, text) VALUES (?1, ?2, ?3)",
                params![id, passage.page, passage.text],
            )
            .map_err(sql)?;
            let chunk = tx.last_insert_rowid();
            tx.execute(
                "INSERT INTO chunk_words (rowid, text) VALUES (?1, ?2)",
                params![chunk, passage.text],
            )
            .map_err(sql)?;
        }
        tx.commit().map_err(sql)?;
        Ok((cut.len(), replaced))
    }

    /// Removes what the app put under a source; answers whether there was
    /// a document and the chunks that went.
    pub(crate) fn remove(&self, app: &str, source: &str) -> Result<(bool, Vec<i64>), String> {
        let mut db = self.db();
        let tx = db.transaction().map_err(sql)?;
        let removed = Self::remove_in(&tx, app, source)?;
        tx.commit().map_err(sql)?;
        Ok(removed)
    }

    /// Removes every document of an app; answers the chunks that went.
    pub(crate) fn forget(&self, app: &str) -> Result<Vec<i64>, String> {
        let mut db = self.db();
        let tx = db.transaction().map_err(sql)?;
        let gone: Vec<i64> = {
            let mut statement = tx
                .prepare("SELECT c.id FROM chunks c JOIN documents d ON d.id = c.document WHERE d.app = ?1")
                .map_err(sql)?;
            let rows = statement
                .query_map(params![app], |row| row.get(0))
                .map_err(sql)?;
            rows.collect::<Result<_, _>>().map_err(sql)?
        };
        tx.execute(
            "DELETE FROM chunk_words WHERE rowid IN (SELECT c.id FROM chunks c JOIN documents d ON d.id = c.document WHERE d.app = ?1)",
            params![app],
        )
        .map_err(sql)?;
        tx.execute("DELETE FROM documents WHERE app = ?1", params![app])
            .map_err(sql)?;
        tx.commit().map_err(sql)?;
        Ok(gone)
    }

    /// The apps that put a document.
    pub(crate) fn apps(&self) -> Result<Vec<String>, String> {
        let db = self.db();
        let mut statement = db
            .prepare("SELECT DISTINCT app FROM documents")
            .map_err(sql)?;
        let rows = statement.query_map([], |row| row.get(0)).map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }

    /// The app's passages that hold the words of a query, best first,
    /// each with its document.
    pub(crate) fn by_words(
        &self,
        app: &str,
        query: &str,
        limit: usize,
    ) -> Result<Vec<(i64, i64)>, String> {
        let db = self.db();
        let mut statement = db
            .prepare_cached(
                "SELECT c.id, c.document FROM chunk_words
                 JOIN chunks c ON c.id = chunk_words.rowid
                 JOIN documents d ON d.id = c.document
                 WHERE chunk_words MATCH ?1 AND d.app = ?2
                 ORDER BY bm25(chunk_words) LIMIT ?3",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map(params![query, app, limit as i64], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }

    /// Passages after an id whose vector the model has not made, in id
    /// order.
    pub(crate) fn missing(
        &self,
        model: &str,
        after: i64,
        limit: usize,
    ) -> Result<Vec<Missing>, String> {
        let db = self.db();
        let mut statement = db
            .prepare_cached(
                "SELECT c.id, d.app, c.document, d.title, c.text FROM chunks c
                 JOIN documents d ON d.id = c.document
                 WHERE c.card IS NOT ?1 AND c.id > ?2 ORDER BY c.id LIMIT ?3",
            )
            .map_err(sql)?;
        let rows = statement
            .query_map(params![model, after, limit as i64], |row| {
                Ok(Missing {
                    row: Row {
                        key: Key::Chunk(row.get(0)?),
                        owner: owner_of(&row.get::<_, String>(1)?),
                        doc: row.get(2)?,
                    },
                    header: {
                        let mut title = row.get::<_, Option<String>>(3)?.unwrap_or_default();
                        title.truncate(title.floor_char_boundary(HEADER));
                        title
                    },
                    text: row.get(4)?,
                })
            })
            .map_err(sql)?;
        rows.collect::<Result<_, _>>().map_err(sql)
    }

    /// Keeps the model's vectors of passages, none for a passage the model
    /// refused; a passage removed meanwhile is passed over.
    pub(crate) fn keep_vectors(
        &self,
        model: &str,
        made: &[(i64, Option<Vec<u8>>)],
    ) -> Result<(), String> {
        let mut db = self.db();
        let tx = db.transaction().map_err(sql)?;
        {
            let mut update = tx
                .prepare_cached("UPDATE chunks SET card = ?1, vector = ?2 WHERE id = ?3")
                .map_err(sql)?;
            for (id, vector) in made {
                update.execute(params![model, vector, id]).map_err(sql)?;
            }
        }
        tx.commit().map_err(sql)
    }

    /// Every passage with the model's vector, for the matrix.
    pub(crate) fn load(&self, model: &str, mut each: impl FnMut(Row, &[u8])) -> Result<(), String> {
        let db = self.db();
        let mut statement = db
            .prepare(
                "SELECT c.id, d.app, c.document, c.vector FROM chunks c
                 JOIN documents d ON d.id = c.document
                 WHERE c.card = ?1 AND c.vector IS NOT NULL",
            )
            .map_err(sql)?;
        let mut rows = statement.query(params![model]).map_err(sql)?;
        while let Some(row) = rows.next().map_err(sql)? {
            let vector: &[u8] = row
                .get_ref(3)
                .map_err(sql)?
                .as_blob()
                .map_err(|e| e.to_string())?;
            each(
                Row {
                    key: Key::Chunk(row.get(0).map_err(sql)?),
                    owner: owner_of(&row.get::<_, String>(1).map_err(sql)?),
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
        let db = self.db();
        let mut statement = db
            .prepare_cached("SELECT vector FROM chunks WHERE id = ?1 AND card = ?2")
            .map_err(sql)?;
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some(vector) = statement
                .query_row(params![id, model], |row| row.get(0))
                .optional()
                .map_err(sql)?
            {
                out.push((*id, vector));
            }
        }
        Ok(out)
    }

    /// The app whose document holds a passage now.
    pub(crate) fn app_of(&self, chunk: i64) -> Result<Option<String>, String> {
        self.db()
            .query_row(
                "SELECT d.app FROM chunks c JOIN documents d ON d.id = c.document
                 WHERE c.id = ?1",
                params![chunk],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)
    }

    pub(crate) fn chunk_hit(&self, id: i64) -> Result<Option<ChunkHit>, String> {
        self.db()
            .query_row(
                "SELECT d.source, d.title, c.page, c.text FROM chunks c
                 JOIN documents d ON d.id = c.document WHERE c.id = ?1",
                params![id],
                |row| {
                    Ok(ChunkHit {
                        source: row.get(0)?,
                        title: row.get(1)?,
                        page: row.get(2)?,
                        text: row.get(3)?,
                    })
                },
            )
            .optional()
            .map_err(sql)
    }
}
