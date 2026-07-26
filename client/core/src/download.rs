//! Fetching model weights: resumable, verified, and safe to interrupt.
//!
//! A 5 GB download over a home connection will be interrupted — by sleep, by
//! Wi-Fi, by the user quitting. Three properties make that survivable:
//!
//! 1. Bytes land in `<model>.gguf.part`, and the real filename only ever
//!    appears via `rename` **after** verification. A `.gguf` in the models
//!    directory is therefore always complete and always correct, so nothing
//!    downstream needs to re-check it.
//! 2. A restart resumes with `Range` from wherever the `.part` stopped.
//! 3. The SHA-256 in the catalog is checked before promotion. A resumed
//!    transfer that stitched together two different upstream files fails here
//!    rather than at `llama-server` load time, where the error would be
//!    "invalid GGUF magic" and mean nothing to anyone.
//! 4. **It retries by itself.** Resuming only helps if something calls it a
//!    second time. Fetching Qwen3-14B on 2026-07-26 died at 90% with a
//!    transport error, and a manual re-run finished in seconds — all the
//!    expensive machinery worked and only the loop was missing
//!    (`SHORTCUTS.md` §8.6b). A stall is treated the same way: no bytes for
//!    `idle_timeout` ends the attempt so the retry can resume it, rather than
//!    hanging forever on a connection that will never speak again (§8.6).

use std::path::{Path, PathBuf};
use std::time::Duration;

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::fs;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::backoff::{Backoff, BackoffConfig};
use crate::catalog::CatalogModel;

#[derive(Debug, thiserror::Error)]
pub enum DownloadError {
    #[error("http error fetching {url}: {source}")]
    Http { url: String, source: reqwest::Error },
    #[error("unexpected status {status} fetching {url}")]
    Status { url: String, status: u16 },
    #[error("io error on {path}: {source}")]
    Io { path: PathBuf, source: std::io::Error },
    #[error("{id} downloaded {actual} bytes, catalog says {expected}")]
    SizeMismatch { id: String, expected: u64, actual: u64 },
    #[error("{id} failed checksum: expected {expected}, got {actual}")]
    ChecksumMismatch { id: String, expected: String, actual: String },
    #[error("{url} sent no data for {after:?}")]
    Stalled { url: String, after: std::time::Duration },
    #[error("giving up on {url} after {attempts} attempts; last error: {last}")]
    Exhausted { url: String, attempts: u32, last: Box<DownloadError> },
}

impl DownloadError {
    /// Is another attempt worth making?
    ///
    /// Deliberately narrow. A dropped connection, a stall, a 5xx or a 429 are
    /// all "the network or the origin is having a moment". A 404 is not, and
    /// neither is a full disk — retrying those just delays the real message.
    ///
    /// Checksum and size failures are excluded on purpose. `verify` deletes the
    /// `.part`, so a retry would re-download the whole file from scratch; for a
    /// 9 GB model that is a very expensive way to repeat a failure that usually
    /// means the upstream file changed.
    fn is_retryable(&self) -> bool {
        match self {
            Self::Http { .. } | Self::Stalled { .. } => true,
            Self::Status { status, .. } => *status >= 500 || *status == 429,
            Self::Io { .. }
            | Self::SizeMismatch { .. }
            | Self::ChecksumMismatch { .. }
            | Self::Exhausted { .. } => false,
        }
    }
}

/// Emitted often enough to animate a progress bar; the caller decides how to
/// throttle it for a UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    /// 0 on the first try. Non-zero means the transfer dropped and resumed, so
    /// a UI can say "reconnecting" instead of appearing to stall.
    pub attempt: u32,
}

impl DownloadProgress {
    pub fn fraction(&self) -> f64 {
        if self.total_bytes == 0 {
            return 0.0;
        }
        (self.downloaded_bytes as f64 / self.total_bytes as f64).clamp(0.0, 1.0)
    }
}

/// How hard to try before giving up.
#[derive(Debug, Clone, Copy)]
pub struct DownloadPolicy {
    /// Consecutive failed attempts before surfacing the error.
    pub max_attempts: u32,
    /// No bytes for this long ends the attempt. Not a total timeout — a 9 GB
    /// download is legitimately long, and capping the whole transfer would
    /// punish a slow connection for being slow.
    pub idle_timeout: Duration,
    pub backoff: BackoffConfig,
}

impl Default for DownloadPolicy {
    fn default() -> Self {
        Self {
            // Enough to ride out a flaky few minutes; few enough that a
            // genuinely dead origin is reported rather than retried all day.
            max_attempts: 6,
            idle_timeout: Duration::from_secs(60),
            backoff: BackoffConfig::default(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct Downloader {
    client: reqwest::Client,
    policy: DownloadPolicy,
}

impl Default for Downloader {
    fn default() -> Self {
        Self::new()
    }
}

impl Downloader {
    pub fn new() -> Self {
        Self { client: reqwest::Client::new(), policy: DownloadPolicy::default() }
    }

    pub fn with_client(client: reqwest::Client) -> Self {
        Self { client, policy: DownloadPolicy::default() }
    }

    pub fn with_policy(mut self, policy: DownloadPolicy) -> Self {
        self.policy = policy;
        self
    }

    /// Where a model's weights live once complete.
    pub fn destination(models_dir: &Path, model: &CatalogModel) -> PathBuf {
        models_dir.join(model.file_name())
    }

    /// Download `model` into `models_dir`, resuming any partial transfer.
    ///
    /// Returns immediately if the model is already present: the file's mere
    /// existence is the proof, because nothing else can create it (see the
    /// module docs).
    pub async fn fetch(
        &self,
        model: &CatalogModel,
        models_dir: &Path,
        on_progress: &mut (dyn FnMut(DownloadProgress) + Send),
    ) -> Result<PathBuf, DownloadError> {
        let final_path = Self::destination(models_dir, model);
        if fs::try_exists(&final_path).await.unwrap_or(false) {
            on_progress(DownloadProgress {
                downloaded_bytes: model.size_bytes,
                total_bytes: model.size_bytes,
                attempt: 0,
            });
            return Ok(final_path);
        }

        fs::create_dir_all(models_dir)
            .await
            .map_err(|source| DownloadError::Io { path: models_dir.to_owned(), source })?;

        let part_path = final_path.with_extension("gguf.part");
        let mut backoff = Backoff::new(self.policy.backoff);

        for attempt in 0..self.policy.max_attempts {
            // Re-read the `.part` each time: the point of retrying is to pick
            // up from wherever the last attempt got to, so progress survives
            // even when several attempts in a row drop early.
            let already = match fs::metadata(&part_path).await {
                Ok(meta) => meta.len(),
                Err(_) => 0,
            };

            // A `.part` at or past the full size is not resumable — it is
            // evidence of a changed upstream file or a corrupt local one. Start
            // over rather than try to reason about it.
            let resume_from = if already >= model.size_bytes { 0 } else { already };
            if resume_from == 0 && already > 0 {
                fs::remove_file(&part_path)
                    .await
                    .map_err(|source| DownloadError::Io { path: part_path.clone(), source })?;
            }

            match self.stream_to_part(model, &part_path, resume_from, attempt, on_progress).await {
                Ok(()) => break,
                Err(error) => {
                    let last = attempt + 1 == self.policy.max_attempts;
                    if last || !error.is_retryable() {
                        return Err(if error.is_retryable() {
                            DownloadError::Exhausted {
                                url: model.url.clone(),
                                attempts: self.policy.max_attempts,
                                last: Box::new(error),
                            }
                        } else {
                            error
                        });
                    }
                    tracing::warn!(%error, attempt = attempt + 1, "download attempt failed; resuming");
                    tokio::time::sleep(backoff.next_delay()).await;
                }
            }
        }

        self.verify(model, &part_path).await?;

        // Atomic within a filesystem: no observer ever sees a partial .gguf.
        fs::rename(&part_path, &final_path)
            .await
            .map_err(|source| DownloadError::Io { path: final_path.clone(), source })?;

        Ok(final_path)
    }

    async fn stream_to_part(
        &self,
        model: &CatalogModel,
        part_path: &Path,
        resume_from: u64,
        attempt: u32,
        on_progress: &mut (dyn FnMut(DownloadProgress) + Send),
    ) -> Result<(), DownloadError> {
        let mut request = self.client.get(&model.url);
        if resume_from > 0 {
            request = request.header(reqwest::header::RANGE, format!("bytes={resume_from}-"));
        }

        let response = request
            .send()
            .await
            .map_err(|source| DownloadError::Http { url: model.url.clone(), source })?;

        let status = response.status();
        if !status.is_success() {
            return Err(DownloadError::Status { url: model.url.clone(), status: status.as_u16() });
        }

        // Asking to resume and getting 200 means the server ignored the range
        // — Hugging Face honours it, but a proxy in front of a corporate
        // network may not. Appending to the .part would corrupt it, so restart.
        let appending = resume_from > 0 && status == reqwest::StatusCode::PARTIAL_CONTENT;
        let mut written = if appending { resume_from } else { 0 };

        let mut file = if appending {
            fs::OpenOptions::new()
                .append(true)
                .open(part_path)
                .await
                .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?
        } else {
            fs::File::create(part_path)
                .await
                .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?
        };

        on_progress(DownloadProgress {
            downloaded_bytes: written,
            total_bytes: model.size_bytes,
            attempt,
        });

        let mut stream = response.bytes_stream();
        loop {
            // Bounded per chunk, not per transfer: an origin that stops sending
            // mid-file otherwise leaves this awaiting forever, which the user
            // reads as a frozen progress bar with no error and no retry.
            let next = tokio::time::timeout(self.policy.idle_timeout, stream.next()).await;
            let chunk = match next {
                Ok(Some(chunk)) => chunk
                    .map_err(|source| DownloadError::Http { url: model.url.clone(), source })?,
                Ok(None) => break,
                Err(_) => {
                    return Err(DownloadError::Stalled {
                        url: model.url.clone(),
                        after: self.policy.idle_timeout,
                    })
                }
            };

            file.write_all(&chunk)
                .await
                .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?;
            written += chunk.len() as u64;
            on_progress(DownloadProgress {
                downloaded_bytes: written,
                total_bytes: model.size_bytes,
                attempt,
            });
        }

        file.flush()
            .await
            .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?;

        Ok(())
    }

    /// Size first (cheap, and catches the common truncation), then the hash.
    ///
    /// The `.part` is deleted on failure. Keeping it would make the next
    /// attempt resume from a file already known to be wrong, which never
    /// recovers.
    async fn verify(&self, model: &CatalogModel, part_path: &Path) -> Result<(), DownloadError> {
        let discard = |err: DownloadError| async move {
            let _ = fs::remove_file(part_path).await;
            err
        };

        let actual_size = match fs::metadata(part_path).await {
            Ok(meta) => meta.len(),
            Err(source) => {
                return Err(DownloadError::Io { path: part_path.to_owned(), source });
            }
        };
        if actual_size != model.size_bytes {
            return Err(discard(DownloadError::SizeMismatch {
                id: model.id.clone(),
                expected: model.size_bytes,
                actual: actual_size,
            })
            .await);
        }

        let actual_hash = sha256_file(part_path).await?;
        if actual_hash != model.sha256 {
            return Err(discard(DownloadError::ChecksumMismatch {
                id: model.id.clone(),
                expected: model.sha256.clone(),
                actual: actual_hash,
            })
            .await);
        }

        Ok(())
    }
}

/// Streamed in 1 MiB chunks — these files do not fit in memory twice.
pub async fn sha256_file(path: &Path) -> Result<String, DownloadError> {
    let mut file = fs::File::open(path)
        .await
        .map_err(|source| DownloadError::Io { path: path.to_owned(), source })?;

    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 1024 * 1024];
    loop {
        let read = file
            .read(&mut buffer)
            .await
            .map_err(|source| DownloadError::Io { path: path.to_owned(), source })?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }

    Ok(hex::encode(hasher.finalize()))
}
