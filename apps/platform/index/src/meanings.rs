//! The meanings queue: each passage of a file, then each passage an app
//! put, gets the vector of the device's embedding model, kept with that
//! model's identity. Searches use the meanings of one model, the active
//! one. When the device's model changes, the new model covers every
//! passage first while searches keep the active model's meanings; then it
//! becomes the active model in one step and the earlier vectors go. While
//! no model answers, the queue says why in the status and tries again; a
//! passage the model refuses on its own stays without a meaning.

use std::sync::Weak;
use std::time::{Duration, Instant};

use contract::index::IndexSwitch;
use models::Passage;
use ports::CancellationToken;

use crate::Index;
use crate::matrix::{Matrix, Row, vector_bytes};

/// The passages one request to the Server carries.
const BATCH: usize = 64;
/// How long the queue waits after the model did not answer.
const RETRY: Duration = Duration::from_secs(60);
/// How long the queue waits for work before it looks again.
const IDLE: Duration = Duration::from_secs(600);
/// How often the progress of a change of model is counted.
const PROGRESS: Duration = Duration::from_secs(5);
/// The rounds in which the passages of a batch the model refused are
/// asked one at a time.
const ALONE: usize = 2;
/// A text that tells a model that refuses every passage of a batch from a
/// model that does not answer.
const WORD: &str = "index";

pub(crate) async fn run(index: Weak<Index>) {
    {
        let Some(me) = index.upgrade() else {
            return;
        };
        match me.files.active() {
            Ok(Some(active)) => me.load_matrix(&active).await,
            Ok(None) => {}
            Err(e) => me.warn(&e),
        }
    }
    let never = CancellationToken::new();
    let mut cursor: Vec<u8> = Vec::new();
    let mut model: Option<String> = None;
    let mut counted: Option<Instant> = None;
    loop {
        let Some(me) = index.upgrade() else {
            return;
        };
        me.unpaused().await;
        let embedder = match me.models.embedder() {
            Ok(embedder) => embedder,
            Err(reason) => {
                me.unavailable(Some(reason));
                let _ = tokio::time::timeout(RETRY, me.meanings.notified()).await;
                continue;
            }
        };
        me.live().embedder = Some((embedder.model.clone(), embedder.server.clone()));
        let identity = embedder.identity;
        if model.as_deref() != Some(identity.as_str()) {
            cursor.clear();
            model = Some(identity.clone());
            counted = None;
        }
        let active = match me.files.active() {
            Ok(Some(active)) => active,
            Ok(None) => {
                if let Err(e) = me.files.activate(&identity) {
                    me.warn(&e);
                    continue;
                }
                me.load_matrix(&identity).await;
                identity.clone()
            }
            Err(e) => {
                me.warn(&e);
                let _ = tokio::time::timeout(RETRY, me.meanings.notified()).await;
                continue;
            }
        };
        let switching = active != identity;
        if !switching {
            me.live().switching = None;
        }
        let batch = match me.files.missing(&identity, &cursor, BATCH) {
            Ok(batch) => batch,
            Err(e) => {
                me.warn(&e);
                Vec::new()
            }
        };
        if let Some(last) = batch.last() {
            let after = last.hash.clone();
            let passages: Vec<Passage<'_>> = batch
                .iter()
                .map(|missing| Passage {
                    header: &missing.header,
                    text: &missing.text,
                })
                .collect();
            let embedded = me.embed(&identity, &passages, &never).await;
            drop(passages);
            match embedded {
                Ok(vectors) => {
                    me.unavailable(None);
                    let kept: Vec<(Vec<u8>, Vec<u8>)> = batch
                        .into_iter()
                        .zip(vectors)
                        .map(|(missing, vector)| {
                            (
                                missing.hash,
                                vector.as_deref().map_or_else(Vec::new, vector_bytes),
                            )
                        })
                        .collect();
                    if let Err(e) = me.files.keep_vectors(&identity, &kept) {
                        me.warn(&e);
                        continue;
                    }
                    if !switching {
                        let made: Vec<(&[u8], &[u8])> = kept
                            .iter()
                            .filter(|(_, bytes)| !bytes.is_empty())
                            .map(|(hash, bytes)| (hash.as_slice(), bytes.as_slice()))
                            .collect();
                        let hashes: Vec<&[u8]> = made.iter().map(|(hash, _)| *hash).collect();
                        match me.files.rows_with(&hashes) {
                            Ok(rows) => me.matrix_add(
                                &identity,
                                rows.into_iter().map(|(row, at)| (row, made[at].1)),
                            ),
                            Err(e) => me.warn(&e),
                        }
                    }
                    cursor = after;
                }
                Err(reason) => {
                    me.unavailable(Some(reason));
                    let _ = tokio::time::timeout(RETRY, me.meanings.notified()).await;
                    continue;
                }
            }
            if switching && counted.is_none_or(|at| at.elapsed() >= PROGRESS) {
                counted = Some(Instant::now());
                if let Ok((done, total)) = me.files.covered(&identity) {
                    me.live().switching = Some(IndexSwitch {
                        model: embedder.model.clone(),
                        done,
                        total,
                    });
                }
            }
            me.changed_now();
            continue;
        }
        if !cursor.is_empty() {
            cursor.clear();
            continue;
        }
        let put = if switching {
            me.switch(&identity, &never).await
        } else {
            me.embed_puts(&identity, &never).await
        };
        match put {
            Ok(true) => {
                me.changed_now();
                continue;
            }
            Ok(false) => {}
            Err(reason) => {
                me.unavailable(Some(reason));
                let _ = tokio::time::timeout(RETRY, me.meanings.notified()).await;
                continue;
            }
        }
        if let Err(e) = me.files.drop_stray_vectors() {
            me.warn(&e);
        }
        me.changed_now();
        let _ = tokio::time::timeout(IDLE, me.meanings.notified()).await;
    }
}

impl Index {
    fn unavailable(&self, reason: Option<String>) {
        let mut live = self.live();
        if live.unavailable != reason {
            if reason.is_some() {
                live.embedder = None;
            }
            live.unavailable = reason;
            drop(live);
            self.changed_now();
        }
    }

    /// The vectors of a batch of passages, asked together, and where the
    /// model does not answer that, one passage at a time in `ALONE`
    /// rounds. A passage it refuses alone while it answers another or a
    /// word has none, and stays without a meaning; an error when it
    /// answers nothing.
    async fn embed(
        &self,
        model: &str,
        passages: &[Passage<'_>],
        cancel: &CancellationToken,
    ) -> Result<Vec<Option<Vec<f32>>>, String> {
        let reason = match self.models.embed_passages(model, passages, cancel).await {
            Ok(vectors) => return Ok(vectors.into_iter().map(Some).collect()),
            Err(reason) => reason,
        };
        let mut out: Vec<Option<Vec<f32>>> = vec![None; passages.len()];
        for _ in 0..ALONE {
            for (passage, held) in passages.iter().zip(out.iter_mut()) {
                if held.is_none() {
                    *held = self
                        .models
                        .embed_passages(model, std::slice::from_ref(passage), cancel)
                        .await
                        .ok()
                        .and_then(|mut vectors| vectors.pop());
                }
            }
        }
        if out.iter().all(Option::is_none) {
            let word = Passage {
                header: "",
                text: WORD,
            };
            self.models
                .embed_passages(model, &[word], cancel)
                .await
                .map_err(|_| reason)?;
        }
        Ok(out)
    }

    /// Adds rows of a model's vectors to the matrix, while it holds that
    /// model's.
    fn matrix_add<'a>(&self, model: &str, rows: impl IntoIterator<Item = (Row, &'a [u8])>) {
        let mut matrix = self.matrix.write().unwrap_or_else(|e| e.into_inner());
        if let Some(matrix) = matrix.as_mut().filter(|matrix| matrix.model == model) {
            for (row, bytes) in rows {
                if let Err(e) = matrix.add(row, bytes) {
                    self.warn(&e);
                }
            }
        }
    }

    /// Puts the passages of a file whose vectors the matrix's model made
    /// into the matrix, in place of the rows they had: a file read again
    /// keeps the meanings of its passages that did not change.
    pub(crate) fn refill(&self, file: i64) {
        let Some(model) = self
            .matrix
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .as_ref()
            .map(|matrix| matrix.model.clone())
        else {
            return;
        };
        let mut rows: Vec<(Row, Vec<u8>)> = Vec::new();
        if let Err(e) = self.files.load(&model, Some(file), |row, bytes| {
            rows.push((row, bytes.to_vec()))
        }) {
            self.warn(&e);
            return;
        }
        self.matrix_add(
            &model,
            rows.iter().map(|(row, bytes)| (*row, bytes.as_slice())),
        );
    }

    /// Reads every vector of the model into a new matrix, which then
    /// takes the place of the one before.
    async fn load_matrix(&self, model: &str) {
        let Some(index) = self.me.upgrade() else {
            return;
        };
        let model = model.to_string();
        let loaded = tokio::task::spawn_blocking(move || {
            let mut matrix = Matrix::new(model.clone(), index.bits_only);
            let mut failed = None;
            let mut add = |row: Row, bytes: &[u8]| {
                if let Err(e) = matrix.add(row, bytes) {
                    failed.get_or_insert(e);
                }
            };
            index.files.load(&model, None, &mut add)?;
            index.puts.load(&model, &mut add)?;
            if let Some(e) = failed {
                index.warn(&e);
            }
            Ok::<Matrix, String>(matrix)
        })
        .await;
        match loaded {
            Ok(Ok(matrix)) => {
                *self.matrix.write().unwrap_or_else(|e| e.into_inner()) = Some(matrix);
            }
            Ok(Err(e)) => self.warn(&e),
            Err(e) => self.warn(&e.to_string()),
        }
    }

    /// Gives one batch of the passages apps put the model's vectors;
    /// answers whether there was one.
    async fn embed_puts(&self, model: &str, cancel: &CancellationToken) -> Result<bool, String> {
        let batch = self.puts.missing(model, 0, BATCH)?;
        if batch.is_empty() {
            return Ok(false);
        }
        let passages: Vec<Passage<'_>> = batch
            .iter()
            .map(|missing| Passage {
                header: &missing.header,
                text: &missing.text,
            })
            .collect();
        let vectors = self.embed(model, &passages, cancel).await?;
        drop(passages);
        let made: Vec<(Row, Option<Vec<u8>>)> = batch
            .into_iter()
            .zip(vectors)
            .map(|(missing, vector)| (missing.row, vector.as_deref().map(vector_bytes)))
            .collect();
        self.puts.keep_vectors(
            model,
            &made
                .iter()
                .map(|(row, bytes)| (row.key.id(), bytes.clone()))
                .collect::<Vec<_>>(),
        )?;
        self.matrix_add(
            model,
            made.iter()
                .filter_map(|(row, bytes)| Some((*row, bytes.as_deref()?))),
        );
        Ok(true)
    }

    /// Makes the new model the active one once it covers every passage of
    /// a file: the passages apps put get its vectors first, all in one
    /// write, so no search loses them meanwhile. Answers whether it
    /// switched.
    async fn switch(&self, model: &str, cancel: &CancellationToken) -> Result<bool, String> {
        let (done, total) = self.files.covered(model)?;
        if done < total {
            return Ok(false);
        }
        let mut made: Vec<(i64, Option<Vec<u8>>)> = Vec::new();
        let mut after = 0;
        loop {
            let batch = self.puts.missing(model, after, BATCH)?;
            let Some(last) = batch.last() else {
                break;
            };
            after = last.row.key.id();
            let passages: Vec<Passage<'_>> = batch
                .iter()
                .map(|missing| Passage {
                    header: &missing.header,
                    text: &missing.text,
                })
                .collect();
            let vectors = self.embed(model, &passages, cancel).await?;
            drop(passages);
            made.extend(batch.iter().zip(vectors).map(|(missing, vector)| {
                (missing.row.key.id(), vector.as_deref().map(vector_bytes))
            }));
        }
        self.puts.keep_vectors(model, &made)?;
        self.files.activate(model)?;
        self.load_matrix(model).await;
        self.live().switching = None;
        self.log.write(
            "index",
            ports::LogLevel::Info,
            "index: searches use the meanings of the new embedding model",
        );
        Ok(true)
    }
}
