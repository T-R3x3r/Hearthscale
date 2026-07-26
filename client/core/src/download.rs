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

use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::fs;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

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
}

/// Emitted often enough to animate a progress bar; the caller decides how to
/// throttle it for a UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
}

impl DownloadProgress {
    pub fn fraction(&self) -> f64 {
        if self.total_bytes == 0 {
            return 0.0;
        }
        (self.downloaded_bytes as f64 / self.total_bytes as f64).clamp(0.0, 1.0)
    }
}

#[derive(Debug, Clone)]
pub struct Downloader {
    client: reqwest::Client,
}

impl Default for Downloader {
    fn default() -> Self {
        Self::new()
    }
}

impl Downloader {
    pub fn new() -> Self {
        Self { client: reqwest::Client::new() }
    }

    pub fn with_client(client: reqwest::Client) -> Self {
        Self { client }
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
        on_progress: &mut dyn FnMut(DownloadProgress),
    ) -> Result<PathBuf, DownloadError> {
        let final_path = Self::destination(models_dir, model);
        if fs::try_exists(&final_path).await.unwrap_or(false) {
            on_progress(DownloadProgress {
                downloaded_bytes: model.size_bytes,
                total_bytes: model.size_bytes,
            });
            return Ok(final_path);
        }

        fs::create_dir_all(models_dir)
            .await
            .map_err(|source| DownloadError::Io { path: models_dir.to_owned(), source })?;

        let part_path = final_path.with_extension("gguf.part");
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

        self.stream_to_part(model, &part_path, resume_from, on_progress).await?;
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
        on_progress: &mut dyn FnMut(DownloadProgress),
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
        });

        let mut stream = response.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk =
                chunk.map_err(|source| DownloadError::Http { url: model.url.clone(), source })?;
            file.write_all(&chunk)
                .await
                .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?;
            written += chunk.len() as u64;
            on_progress(DownloadProgress {
                downloaded_bytes: written,
                total_bytes: model.size_bytes,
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
