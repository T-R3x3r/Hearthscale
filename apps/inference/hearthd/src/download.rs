//! Checksummed, resumable downloads. A file downloads to its part file,
//! resumes with a Range request, verifies sha256, then renames into place.
//! A finished file whose checksum fails is deleted and fetched again from
//! zero — there is no partial trust.

use std::path::Path;

use anyhow::{bail, Context, Result};
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncSeekExt, AsyncWriteExt};

pub async fn fetch(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    part: &Path,
    sha256: &str,
    mut progress: impl FnMut(u64),
) -> Result<()> {
    if dest.exists() {
        if file_sha256(dest)? == sha256 {
            return Ok(());
        }
        std::fs::remove_file(dest)?;
    }
    if let Some(dir) = part.parent() {
        std::fs::create_dir_all(dir)?;
    }

    let mut offset = part.metadata().map(|m| m.len()).unwrap_or(0);

    let mut req = client.get(url);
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

    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        file.write_all(&chunk).await?;
        offset += chunk.len() as u64;
        progress(offset);
    }
    file.flush().await?;
    drop(file);

    let got = file_sha256(part)?;
    if got != sha256 {
        std::fs::remove_file(part)?;
        bail!("checksum mismatch for {url}: got {got}");
    }
    if let Some(dir) = dest.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::rename(part, dest).context("renaming verified download")?;
    Ok(())
}

pub fn file_sha256(path: &Path) -> Result<String> {
    let mut hasher = Sha256::new();
    let mut file = std::fs::File::open(path)?;
    std::io::copy(&mut file, &mut hasher)?;
    Ok(hex::encode(hasher.finalize()))
}
