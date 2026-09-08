//! Checksummed, resumable downloads. A file downloads to its part file,
//! resumes with a Range request, verifies sha256, then renames into place.
//! Bytes that do not hash are never trusted: the part file is discarded and
//! the file is fetched once more from zero before the pull fails.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use anyhow::{Context, Result};
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncSeekExt, AsyncWriteExt};

use crate::fail::fail;

/// How a file's download ended. A cancelled one leaves its part file, so
/// the next pull of the same model carries on from where it stopped.
#[derive(PartialEq)]
pub enum Fetched {
    Landed,
    Cancelled,
}

/// Fetches one file. `bearer` is the repository token a gated source needs,
/// where one is stored.
pub async fn fetch(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    part: &Path,
    sha256: &str,
    bearer: Option<&str>,
    cancel: &AtomicBool,
    mut progress: impl FnMut(u64),
) -> Result<Fetched> {
    if dest.exists() {
        if file_sha256(dest)? == sha256 {
            return Ok(Fetched::Landed);
        }
        std::fs::remove_file(dest)?;
    }
    if let Some(dir) = part.parent() {
        std::fs::create_dir_all(dir)?;
    }

    for attempt in 1..=2 {
        if receive(client, url, part, bearer, cancel, &mut progress).await? == Fetched::Cancelled {
            return Ok(Fetched::Cancelled);
        }
        let got = file_sha256(part)?;
        if got == sha256 {
            if let Some(dir) = dest.parent() {
                std::fs::create_dir_all(dir)?;
            }
            std::fs::rename(part, dest).context("renaming verified download")?;
            return Ok(Fetched::Landed);
        }
        tracing::warn!("{url}: sha256 {got} is not {sha256}; attempt {attempt} discarded");
        std::fs::remove_file(part)?;
    }
    Err(fail(
        "checksum_mismatch",
        format!("{url} did not arrive with the checksum its listing publishes"),
    ))
}

/// One pass at the file: resumes the part file where it stands and writes
/// until the body ends or the pull is cancelled.
async fn receive(
    client: &reqwest::Client,
    url: &str,
    part: &Path,
    bearer: Option<&str>,
    cancel: &AtomicBool,
    progress: &mut impl FnMut(u64),
) -> Result<Fetched> {
    let mut offset = part.metadata().map(|m| m.len()).unwrap_or(0);

    let mut req = client.get(url);
    if let Some(bearer) = bearer {
        req = req.bearer_auth(bearer);
    }
    if offset > 0 {
        req = req.header("Range", format!("bytes={offset}-"));
    }
    let resp = req.send().await?.error_for_status()?;
    if offset > 0 && resp.status() != reqwest::StatusCode::PARTIAL_CONTENT {
        offset = 0;
    }

    let mut file = tokio::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(part)
        .await?;
    file.set_len(offset).await?;
    file.seek(std::io::SeekFrom::End(0)).await?;
    progress(offset);

    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        if cancel.load(Ordering::Relaxed) {
            file.flush().await?;
            return Ok(Fetched::Cancelled);
        }
        let chunk = chunk?;
        file.write_all(&chunk).await?;
        offset += chunk.len() as u64;
        progress(offset);
    }
    file.flush().await?;
    Ok(Fetched::Landed)
}

pub fn file_sha256(path: &Path) -> Result<String> {
    let mut hasher = Sha256::new();
    let mut file = std::fs::File::open(path)?;
    std::io::copy(&mut file, &mut hasher)?;
    Ok(hex::encode(hasher.finalize()))
}
