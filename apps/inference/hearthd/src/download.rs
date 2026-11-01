//! Checksummed, resumable downloads. A file downloads to its part file,
//! resumes with a Range request, verifies sha256, then renames into place.
//! Bytes that do not hash are never trusted: the part file is discarded and
//! the file is fetched once more from zero before the pull fails.

use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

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

pub fn existing(dest: &Path, sha256: &str, cancel: &AtomicBool) -> Result<Option<Fetched>> {
    if cancel.load(Ordering::Acquire) {
        return Ok(Some(Fetched::Cancelled));
    }
    if !dest.try_exists()? {
        return Ok(None);
    }
    let Some(got) = cancellable_sha256(dest, cancel)? else {
        return Ok(Some(Fetched::Cancelled));
    };
    if cancel.load(Ordering::Acquire) {
        return Ok(Some(Fetched::Cancelled));
    }
    if got.eq_ignore_ascii_case(sha256) {
        return Ok(Some(Fetched::Landed));
    }
    std::fs::remove_file(dest)?;
    Ok(None)
}

/// Copies a locally available asset into an independent file, verifying
/// its published digest before promotion and leaving resumable parts intact.
pub fn reuse(
    source: &Path,
    dest: &Path,
    sha256: &str,
    cancel: &AtomicBool,
    mut progress: impl FnMut(u64),
) -> Result<Fetched> {
    let staged = dest.with_extension(format!("{}.copy", hex::encode(rand::random::<[u8; 8]>())));
    let result = (|| -> Result<Fetched> {
        if let Some(directory) = dest.parent() {
            std::fs::create_dir_all(directory)?;
        }
        let mut input = std::fs::File::open(source)?;
        let mut output = std::fs::File::create(&staged)?;
        let mut hasher = Sha256::new();
        let mut copied = 0;
        let mut buffer = vec![0; 1024 * 1024];
        loop {
            if cancel.load(Ordering::Acquire) {
                return Ok(Fetched::Cancelled);
            }
            let count = input.read(&mut buffer)?;
            if count == 0 {
                break;
            }
            output.write_all(&buffer[..count])?;
            hasher.update(&buffer[..count]);
            copied += count as u64;
            progress(copied);
        }
        anyhow::ensure!(
            hex::encode(hasher.finalize()) == sha256,
            "Local asset does not match its published checksum"
        );
        output.sync_all()?;
        drop(output);
        if cancel.load(Ordering::Acquire) {
            return Ok(Fetched::Cancelled);
        }
        std::fs::rename(&staged, dest).context("Promoting reused model asset")?;
        Ok(Fetched::Landed)
    })();
    if staged.exists() {
        let _ = std::fs::remove_file(staged);
    }
    result
}

/// Fetches one file. `bearer` is the repository token a gated source needs,
/// where one is stored.
#[allow(clippy::too_many_arguments)]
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
    if let Some(fetched) = tokio::task::block_in_place(|| existing(dest, sha256, cancel))? {
        if fetched == Fetched::Landed {
            progress(dest.metadata()?.len());
        }
        return Ok(fetched);
    }
    if let Some(dir) = part.parent() {
        std::fs::create_dir_all(dir)?;
    }

    for attempt in 1..=2 {
        if receive(client, url, part, bearer, cancel, &mut progress).await? == Fetched::Cancelled {
            return Ok(Fetched::Cancelled);
        }
        let Some(got) = tokio::task::block_in_place(|| cancellable_sha256(part, cancel))? else {
            return Ok(Fetched::Cancelled);
        };
        if cancel.load(Ordering::Relaxed) {
            return Ok(Fetched::Cancelled);
        }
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

/// How long a download keeps trying again after the network or the server
/// fails, from the last byte that arrived.
const PATIENCE: Duration = Duration::from_secs(5 * 60);

/// The longest wait between two tries.
const LONGEST_WAIT: Duration = Duration::from_secs(30);

/// Writes the file into its part file until the body ends or the pull is
/// cancelled. A pass the network or the server cuts short is tried again
/// from where the part file stands, after a wait that doubles, until
/// [`PATIENCE`] has passed with no byte arriving.
async fn receive(
    client: &reqwest::Client,
    url: &str,
    part: &Path,
    bearer: Option<&str>,
    cancel: &AtomicBool,
    progress: &mut impl FnMut(u64),
) -> Result<Fetched> {
    let held = || part.metadata().map(|m| m.len()).unwrap_or(0);
    let mut since = Instant::now();
    let mut wait = Duration::from_secs(2);
    loop {
        let before = held();
        let failed = match pass(client, url, part, bearer, cancel, progress).await {
            Ok(Some(fetched)) => return Ok(fetched),
            Ok(None) => None,
            Err(error) if transient(&error) => Some(error),
            Err(error) => return Err(error),
        };
        if held() > before {
            since = Instant::now();
            wait = Duration::from_secs(2);
        }
        let Some(error) = failed else { continue };
        if since.elapsed() >= PATIENCE {
            return Err(error);
        }
        tracing::warn!("{url}: {error:#}; trying again in {} s", wait.as_secs());
        tokio::select! {
            biased;
            _ = cancelled(cancel) => return Ok(Fetched::Cancelled),
            _ = tokio::time::sleep(wait) => {}
        }
        wait = (wait * 2).min(LONGEST_WAIT);
    }
}

/// Whether a pass may succeed when tried again: the network or the server
/// failed, not the request itself.
fn transient(error: &anyhow::Error) -> bool {
    error.chain().any(|cause| {
        cause.is::<tokio::time::error::Elapsed>()
            || cause.downcast_ref::<reqwest::Error>().is_some_and(|error| {
                // A body cut short reaches the stream as a decode error.
                error.is_timeout()
                    || error.is_connect()
                    || error.is_request()
                    || error.is_body()
                    || error.is_decode()
                    || error.status().is_some_and(|status| {
                        status.is_server_error() || status == reqwest::StatusCode::TOO_MANY_REQUESTS
                    })
            })
    })
}

/// One pass at the file: resumes the part file where it stands and writes
/// one requested range. `None` asks for the next range.
async fn pass(
    client: &reqwest::Client,
    url: &str,
    part: &Path,
    bearer: Option<&str>,
    cancel: &AtomicBool,
    progress: &mut impl FnMut(u64),
) -> Result<Option<Fetched>> {
    let mut offset = part.metadata().map(|m| m.len()).unwrap_or(0);
    if cancel.load(Ordering::Relaxed) {
        return Ok(Some(Fetched::Cancelled));
    }
    let mut req = client
        .get(url)
        .header(reqwest::header::ACCEPT_ENCODING, "identity");
    if let Some(bearer) = bearer {
        req = req.bearer_auth(bearer);
    }
    let requested_end = offset
        .checked_add(32 * 1024 * 1024 - 1)
        .context("download offset overflow")?;
    req = req.header("Range", format!("bytes={offset}-{requested_end}"));
    let resp = tokio::select! {
        biased;
        _ = cancelled(cancel) => return Ok(Some(Fetched::Cancelled)),
        response = tokio::time::timeout(Duration::from_secs(60), req.send()) => response.context("download server did not respond within 60 seconds")??,
    };
    if offset > 0 && resp.status() == reqwest::StatusCode::RANGE_NOT_SATISFIABLE {
        let total = resp
            .headers()
            .get(reqwest::header::CONTENT_RANGE)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.strip_prefix("bytes */"))
            .and_then(|value| value.parse::<u64>().ok());
        if total == Some(offset) {
            progress(offset);
            return Ok(Some(Fetched::Landed));
        }
    }
    let resp = resp.error_for_status()?;
    if offset > 0 && resp.status() != reqwest::StatusCode::PARTIAL_CONTENT {
        offset = 0;
    }
    let mut range_total = None;
    let range_end = if resp.status() == reqwest::StatusCode::PARTIAL_CONTENT {
        let (range, total) = resp
            .headers()
            .get(reqwest::header::CONTENT_RANGE)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.strip_prefix("bytes "))
            .and_then(|value| value.split_once('/'))
            .context("download server omitted its byte range")?;
        let (start, end) = range
            .split_once('-')
            .context("invalid download byte range")?;
        let start = start
            .parse::<u64>()
            .context("invalid download range start")?;
        let end = end.parse::<u64>().context("invalid download range end")?;
        anyhow::ensure!(
            start == offset && end >= start && end < u64::MAX,
            "download server returned a different byte range"
        );
        if total != "*" {
            let total = total
                .parse::<u64>()
                .context("invalid download total size")?;
            anyhow::ensure!(end < total, "download range exceeds its total size");
            range_total = Some(total);
        }
        Some(end + 1)
    } else {
        None
    };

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
    loop {
        let next = tokio::select! {
            biased;
            _ = cancelled(cancel) => {
                file.flush().await?;
                return Ok(Some(Fetched::Cancelled));
            },
            next = tokio::time::timeout(Duration::from_secs(60), stream.next()) => next.context("download received no data for 60 seconds; resume to continue")?,
        };
        let Some(chunk) = next else { break };
        let chunk = chunk?;
        anyhow::ensure!(
            range_end.is_none_or(|end| chunk.len() as u64 <= end.saturating_sub(offset)),
            "download body exceeds its announced byte range"
        );
        file.write_all(&chunk).await?;
        offset += chunk.len() as u64;
        progress(offset);
    }
    file.flush().await?;
    if cancel.load(Ordering::Relaxed) {
        return Ok(Some(Fetched::Cancelled));
    }
    anyhow::ensure!(
        range_end.is_none_or(|end| offset == end),
        "download ended before its announced byte range"
    );
    Ok((range_end.is_none() || range_total == Some(offset)).then_some(Fetched::Landed))
}

pub(crate) async fn cancelled(cancel: &AtomicBool) {
    while !cancel.load(Ordering::Relaxed) {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
}

fn cancellable_sha256(path: &Path, cancel: &AtomicBool) -> Result<Option<String>> {
    let mut hasher = Sha256::new();
    let mut file = std::fs::File::open(path)?;
    let mut buffer = vec![0; 1024 * 1024];
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Ok(None);
        }
        let bytes = file.read(&mut buffer)?;
        if bytes == 0 {
            return Ok(Some(hex::encode(hasher.finalize())));
        }
        hasher.update(&buffer[..bytes]);
    }
}

pub fn file_sha256(path: &Path) -> Result<String> {
    let mut hasher = Sha256::new();
    let mut file = std::fs::File::open(path)?;
    std::io::copy(&mut file, &mut hasher)?;
    Ok(hex::encode(hasher.finalize()))
}
