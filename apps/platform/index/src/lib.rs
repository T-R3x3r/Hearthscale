//! The shared index: one store of text for every app, in `search.db`. An
//! app puts a document under a source of its own naming, by page; the text
//! is cut into passages, each kept for keyword search (SQLite's FTS5) and,
//! where the app's embedding card answers, with its vector. A search ranks
//! the app's passages by keywords and by vectors, fuses the two orders, and
//! has the app's rerank card order the best of them where one answers;
//! each answer carries its source and page. An app may also watch a folder
//! of one of its mounts: every text file in it is indexed under
//! `file:<mount>/<path>`, and again when it changes. An app searches only
//! what it put and watched.

mod passages;
mod watch;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, Weak};

use contract::backend::{IndexDocument, IndexHit, IndexPage};
use contract::schema::JsNumber;
use models::{Models, Passage};
use ports::{CancellationToken, Log, LogLevel};
use rusqlite::{Connection, OptionalExtension, params};

/// Whether an app may read a place on disk now.
pub type Reach = Arc<dyn Fn(&str, &Path) -> bool + Send + Sync>;

/// Where an app stands for the index now.
pub enum Standing {
    /// It runs with `index` among its uses: its watches are armed.
    Runs,
    /// It holds `index` among its uses but does not run now, as while it
    /// is disabled or waits for a review: its watches rest.
    Rests,
    /// It is not installed or does not use the index: its documents and
    /// watches go.
    Gone,
}

/// Where each app stands for the index now.
pub type Stand = Arc<dyn Fn(&str) -> Standing + Send + Sync>;

/// The passages each half of a search takes before the two are fused.
const CANDIDATES: usize = 50;
/// The fused passages a rerank card orders.
const RERANKED: usize = 20;
/// The constant of reciprocal-rank fusion.
const FUSION: f64 = 60.0;

pub struct Index {
    db: Mutex<Connection>,
    models: Arc<Models>,
    log: Arc<dyn Log>,
    reach: Reach,
    stand: Stand,
    watching: Mutex<HashMap<(String, PathBuf), watch::Armed>>,
    /// The embedding card each app's watches were last brought in line
    /// with.
    cards: Mutex<HashMap<String, String>>,
    me: Weak<Index>,
}

/// One passage as a search ranks it.
struct Candidate {
    id: i64,
    text: String,
}

impl Index {
    /// Opens the store at `file`, making its tables on the first open.
    pub fn open(
        file: &Path,
        models: Arc<Models>,
        log: Arc<dyn Log>,
        reach: Reach,
        stand: Stand,
    ) -> Result<Arc<Index>, String> {
        let db = Connection::open(file).map_err(|e| format!("{}: {e}", file.display()))?;
        db.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS documents (
               id INTEGER PRIMARY KEY,
               app TEXT NOT NULL,
               source TEXT NOT NULL,
               title TEXT,
               stamp TEXT,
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
               USING fts5 (text, tokenize = 'unicode61 remove_diacritics 2');
             CREATE TABLE IF NOT EXISTS watches (
               app TEXT NOT NULL,
               root TEXT NOT NULL,
               path TEXT NOT NULL,
               place TEXT NOT NULL,
               PRIMARY KEY (app, place)
             );",
        )
        .map_err(|e| format!("{}: {e}", file.display()))?;
        Ok(Arc::new_cyclic(|me| Index {
            db: Mutex::new(db),
            models,
            log,
            reach,
            stand,
            watching: Mutex::new(HashMap::new()),
            cards: Mutex::new(HashMap::new()),
            me: me.clone(),
        }))
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn cards(&self) -> MutexGuard<'_, HashMap<String, String>> {
        self.cards.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Puts a document under its source, in place of what the app put
    /// under it before; answers the passages it holds.
    pub async fn put(
        &self,
        app: &str,
        document: &IndexDocument,
        cancel: &CancellationToken,
    ) -> Result<usize, String> {
        self.store(app, document, None, cancel).await
    }

    /// Puts a document with the stamp of the file it was read from.
    async fn store(
        &self,
        app: &str,
        document: &IndexDocument,
        stamp: Option<String>,
        cancel: &CancellationToken,
    ) -> Result<usize, String> {
        if document.source.is_empty() {
            return Err("\"source\" names the document".into());
        }
        let cut = passages::cut(&document.pages);
        let written: Vec<Passage<'_>> = cut
            .iter()
            .map(|(_, text)| Passage {
                header: document.title.as_deref().unwrap_or_default(),
                text,
            })
            .collect();
        let vectors = match self.models.embedder() {
            Ok(embedder) if !written.is_empty() => {
                let made = self
                    .models
                    .embed_passages(&embedder.identity, &written, cancel)
                    .await?;
                Some((embedder.identity, made))
            }
            _ => None,
        };
        let mut db = self.db();
        let tx = db.transaction().map_err(|e| e.to_string())?;
        remove_in(&tx, app, &document.source)?;
        tx.execute(
            "INSERT INTO documents (app, source, title, stamp) VALUES (?1, ?2, ?3, ?4)",
            params![app, document.source, document.title, stamp],
        )
        .map_err(|e| e.to_string())?;
        let id = tx.last_insert_rowid();
        for (at, (page, text)) in cut.iter().enumerate() {
            let (card, vector) = match &vectors {
                Some((card, all)) => (Some(card.as_str()), all.get(at).map(|v| bytes_of(v))),
                None => (None, None),
            };
            tx.execute(
                "INSERT INTO chunks (document, page, text, card, vector) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, page, text, card, vector],
            )
            .map_err(|e| e.to_string())?;
            let chunk = tx.last_insert_rowid();
            tx.execute(
                "INSERT INTO chunk_words (rowid, text) VALUES (?1, ?2)",
                params![chunk, text],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(cut.len())
    }

    /// Removes the document the app put under a source; answers whether
    /// there was one.
    pub fn remove(&self, app: &str, source: &str) -> Result<bool, String> {
        let mut db = self.db();
        let tx = db.transaction().map_err(|e| e.to_string())?;
        let removed = remove_in(&tx, app, source)?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(removed)
    }

    /// Removes every document and watch of an app.
    pub fn forget(&self, app: &str) {
        self.watching().retain(|(owner, _), _| owner != app);
        self.cards().remove(app);
        let mut db = self.db();
        let forgotten = db.transaction().and_then(|tx| {
            tx.execute(
                "DELETE FROM chunk_words WHERE rowid IN (SELECT c.id FROM chunks c JOIN documents d ON d.id = c.document WHERE d.app = ?1)",
                params![app],
            )?;
            tx.execute("DELETE FROM documents WHERE app = ?1", params![app])?;
            tx.execute("DELETE FROM watches WHERE app = ?1", params![app])?;
            tx.commit()
        });
        drop(db);
        if let Err(e) = forgotten {
            self.warn(app, &e.to_string());
        }
    }

    /// Forgets every app that put a document or a watch and no longer
    /// stands for the index.
    fn forget_gone(&self) {
        let apps: Vec<String> = {
            let db = self.db();
            let Ok(mut statement) =
                db.prepare("SELECT app FROM documents UNION SELECT app FROM watches")
            else {
                return;
            };
            match statement.query_map([], |row| row.get(0)) {
                Ok(rows) => rows.flatten().collect(),
                Err(_) => return,
            }
        };
        for app in apps {
            if matches!((self.stand)(&app), Standing::Gone) {
                self.forget(&app);
            }
        }
    }

    /// The app's passages that best answer the query, best first, at most
    /// `limit` of them.
    pub async fn search(
        &self,
        app: &str,
        query: &str,
        limit: usize,
        cancel: &CancellationToken,
    ) -> Result<Vec<IndexHit>, String> {
        let words = self.by_words(app, query)?;
        let query_vector = match query.trim() {
            "" => None,
            trimmed => match self.models.embedder() {
                Ok(embedder) => self
                    .models
                    .embed_queries(&embedder.identity, &[trimmed.to_string()], cancel)
                    .await?
                    .pop()
                    .map(|vector| (embedder.identity, vector)),
                Err(_) => None,
            },
        };
        let near = match query_vector {
            Some((card, vector)) => {
                let index = self.me.upgrade().ok_or("the index closed")?;
                let app = app.to_string();
                tokio::task::spawn_blocking(move || index.by_vector(&app, &card, &vector))
                    .await
                    .map_err(|e| e.to_string())??
            }
            None => Vec::new(),
        };
        let mut fused: HashMap<i64, (f64, String)> = HashMap::new();
        for list in [&words, &near] {
            for (rank, candidate) in list.iter().enumerate() {
                let entry = fused
                    .entry(candidate.id)
                    .or_insert_with(|| (0.0, candidate.text.clone()));
                entry.0 += 1.0 / (FUSION + rank as f64 + 1.0);
            }
        }
        let mut order: Vec<(i64, f64, String)> = fused
            .into_iter()
            .map(|(id, (score, text))| (id, score, text))
            .collect();
        order.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        order.truncate(RERANKED.max(limit));
        if !order.is_empty() && !query.trim().is_empty() {
            let texts: Vec<String> = order.iter().map(|(_, _, text)| text.clone()).collect();
            if let Some(ranked) = self.models.rerank_passages(query, &texts, cancel).await? {
                order = ranked
                    .into_iter()
                    .map(|(at, score)| (order[at].0, score, order[at].2.clone()))
                    .collect();
            }
        }
        order.truncate(limit);
        let db = self.db();
        let mut hits = Vec::with_capacity(order.len());
        for (id, score, text) in order {
            let found = db
                .query_row(
                    "SELECT d.source, d.title, c.page FROM chunks c JOIN documents d ON d.id = c.document WHERE c.id = ?1",
                    params![id],
                    |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            row.get::<_, Option<String>>(1)?,
                            row.get::<_, Option<u32>>(2)?,
                        ))
                    },
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if let Some((source, title, page)) = found {
                hits.push(IndexHit {
                    source,
                    title,
                    page,
                    text,
                    score: JsNumber(score),
                });
            }
        }
        Ok(hits)
    }

    /// The app's passages that hold the query's words, best first.
    fn by_words(&self, app: &str, query: &str) -> Result<Vec<Candidate>, String> {
        let terms: Vec<String> = query
            .split(|c: char| !c.is_alphanumeric())
            .filter(|word| !word.is_empty())
            .map(|word| format!("\"{word}\""))
            .collect();
        if terms.is_empty() {
            return Ok(Vec::new());
        }
        let db = self.db();
        let mut statement = db
            .prepare(
                "SELECT c.id, c.text FROM chunk_words
                 JOIN chunks c ON c.id = chunk_words.rowid
                 JOIN documents d ON d.id = c.document
                 WHERE chunk_words MATCH ?1 AND d.app = ?2
                 ORDER BY bm25(chunk_words) LIMIT ?3",
            )
            .map_err(|e| e.to_string())?;
        let rows = statement
            .query_map(params![terms.join(" OR "), app, CANDIDATES as i64], |row| {
                Ok(Candidate {
                    id: row.get(0)?,
                    text: row.get(1)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
    }

    /// The app's passages whose vectors on the card lie nearest the
    /// query's, nearest first; a passage at a right angle to the query or
    /// beyond it is not near. It reads every vector of the app, so it runs
    /// on a blocking thread; only the nearest passages' texts are read.
    fn by_vector(&self, app: &str, card: &str, query: &[f32]) -> Result<Vec<Candidate>, String> {
        let nearest_first = |scored: &mut Vec<(f64, i64)>| {
            scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
            scored.truncate(CANDIDATES);
        };
        let db = self.db();
        let mut statement = db
            .prepare(
                "SELECT c.id, c.vector FROM chunks c
                 JOIN documents d ON d.id = c.document
                 WHERE d.app = ?1 AND c.card = ?2 AND c.vector IS NOT NULL",
            )
            .map_err(|e| e.to_string())?;
        let rows = statement
            .query_map(params![app, card], |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, Vec<u8>>(1)?))
            })
            .map_err(|e| e.to_string())?;
        let mut scored = Vec::with_capacity(2 * CANDIDATES);
        for row in rows {
            let (id, bytes) = row.map_err(|e| e.to_string())?;
            let vector = vector_of(&bytes);
            let near = (vector.len() == query.len()).then(|| cosine(query, &vector));
            if let Some(near) = near.filter(|near| *near > 0.0) {
                scored.push((near, id));
                if scored.len() == 2 * CANDIDATES {
                    nearest_first(&mut scored);
                }
            }
        }
        nearest_first(&mut scored);
        let mut text_of = db
            .prepare("SELECT text FROM chunks WHERE id = ?1")
            .map_err(|e| e.to_string())?;
        scored
            .into_iter()
            .map(|(_, id)| {
                let text = text_of
                    .query_row(params![id], |row| row.get(0))
                    .map_err(|e| e.to_string())?;
                Ok(Candidate { id, text })
            })
            .collect()
    }

    fn watching(&self) -> MutexGuard<'_, HashMap<(String, PathBuf), watch::Armed>> {
        self.watching.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn warn(&self, app: &str, message: &str) {
        self.log.write(
            &format!("app:{app}"),
            LogLevel::Warn,
            &format!("index: {message}"),
        );
    }
}

/// Removes the documents at or under a source inside a transaction.
fn remove_under(tx: &rusqlite::Transaction<'_>, app: &str, source: &str) -> Result<(), String> {
    let under = format!("{source}/");
    tx.execute(
        "DELETE FROM chunk_words WHERE rowid IN (SELECT c.id FROM chunks c JOIN documents d ON d.id = c.document
         WHERE d.app = ?1 AND (d.source = ?2 OR substr(d.source, 1, length(?3)) = ?3))",
        params![app, source, under],
    )
    .map_err(|e| e.to_string())?;
    tx.execute(
        "DELETE FROM documents WHERE app = ?1 AND (source = ?2 OR substr(source, 1, length(?3)) = ?3)",
        params![app, source, under],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// Removes a document and its passages inside a transaction; answers
/// whether there was one.
fn remove_in(tx: &rusqlite::Transaction<'_>, app: &str, source: &str) -> Result<bool, String> {
    let id: Option<i64> = tx
        .query_row(
            "SELECT id FROM documents WHERE app = ?1 AND source = ?2",
            params![app, source],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let Some(id) = id else {
        return Ok(false);
    };
    tx.execute(
        "DELETE FROM chunk_words WHERE rowid IN (SELECT id FROM chunks WHERE document = ?1)",
        params![id],
    )
    .map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM documents WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(true)
}

fn bytes_of(vector: &[f32]) -> Vec<u8> {
    vector.iter().flat_map(|x| x.to_le_bytes()).collect()
}

fn vector_of(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .collect()
}

fn cosine(a: &[f32], b: &[f32]) -> f64 {
    let (mut dot, mut aa, mut bb) = (0.0f64, 0.0f64, 0.0f64);
    for (x, y) in a.iter().zip(b) {
        dot += f64::from(*x) * f64::from(*y);
        aa += f64::from(*x) * f64::from(*x);
        bb += f64::from(*y) * f64::from(*y);
    }
    if aa == 0.0 || bb == 0.0 {
        0.0
    } else {
        dot / (aa.sqrt() * bb.sqrt())
    }
}

/// A file's text as the index takes it: a file of at most a MiB that is
/// UTF-8 with no NUL, without the byte order mark it may start with; none
/// for any other.
fn text_of(file: &Path) -> Option<String> {
    const MOST: u64 = 1024 * 1024;
    let meta = std::fs::metadata(file).ok()?;
    if !meta.is_file() || meta.len() > MOST {
        return None;
    }
    let bytes = std::fs::read(file).ok()?;
    let text = String::from_utf8(bytes).ok()?;
    let text = match text.strip_prefix('\u{feff}') {
        Some(rest) => rest.to_string(),
        None => text,
    };
    (!text.contains('\0')).then_some(text)
}

/// A document of one file's text, under the watch's source for it.
fn file_document(source: String, file: &Path, text: String) -> IndexDocument {
    IndexDocument {
        source,
        title: file
            .file_name()
            .map(|name| name.to_string_lossy().into_owned()),
        pages: vec![IndexPage { text, page: None }],
    }
}
