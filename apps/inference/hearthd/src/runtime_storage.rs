//! Archive metadata accounts for extraction while the compressed file still exists.

use std::collections::BTreeMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use std::time::Instant;

use anyhow::{Context, Result};

use crate::engines::{self, EngineSpec};

static SIZES: LazyLock<Mutex<BTreeMap<(String, bool), u64>>> = LazyLock::new(Mutex::default);

pub fn needed(spec: &EngineSpec, deadline: Instant) -> Result<u64> {
    if engines::binary(spec).is_file() {
        return Ok(0);
    }
    let client = reqwest::blocking::Client::new();
    let mut installed = 0u64;
    let mut peak = 0;
    for asset in spec.assets.iter().filter(|asset| !engines::carried(asset)) {
        let key = (asset.sha256.clone(), engines::keeps_tree(&spec.engine));
        let cached = SIZES.lock().unwrap().get(&key).copied();
        let expanded = match cached {
            Some(size) => size,
            None => {
                let size = if asset.url.to_ascii_lowercase().ends_with(".zip") {
                    zip_size(RemoteArchive {
                        client: &client,
                        url: &asset.url,
                        length: asset.bytes,
                        position: 0,
                        ranges: BTreeMap::new(),
                        deadline,
                    })?
                } else {
                    let response = client
                        .get(&asset.url)
                        .timeout(remaining(deadline)?)
                        .send()?
                        .error_for_status()?;
                    tar_size(
                        Timed {
                            reader: response.take(asset.bytes.saturating_add(1)),
                            deadline,
                        },
                        &asset.url,
                        engines::keeps_tree(&spec.engine),
                    )?
                };
                SIZES.lock().unwrap().insert(key, size);
                size
            }
        };
        installed = installed
            .checked_add(expanded)
            .context("Runtime archive sizes overflow")?;
        peak = peak.max(
            installed
                .checked_add(asset.bytes)
                .context("Runtime archive sizes overflow")?,
        );
    }
    Ok(peak)
}

pub fn unpacked(archive: &Path, preserve_tree: bool) -> Result<u64> {
    let name = archive.to_string_lossy().to_ascii_lowercase();
    let file = std::fs::File::open(archive)?;
    if name.ends_with(".zip") {
        zip_size(file)
    } else {
        tar_size(file, &name, preserve_tree)
    }
}

fn zip_size(reader: impl Read + Seek) -> Result<u64> {
    let mut zip = zip::ZipArchive::new(reader)?;
    let mut total = 0u64;
    for index in 0..zip.len() {
        let entry = zip.by_index_raw(index)?;
        if !entry.is_dir() {
            total = total
                .checked_add(entry.size())
                .context("Runtime ZIP sizes overflow")?;
        }
    }
    Ok(total)
}

fn tar_size(reader: impl Read, name: &str, preserve_tree: bool) -> Result<u64> {
    let reader: Box<dyn Read + '_> = if name.ends_with(".tar.gz") {
        Box::new(flate2::read::GzDecoder::new(reader))
    } else if name.ends_with(".tar.bz2") {
        Box::new(bzip2::read::BzDecoder::new(reader))
    } else {
        anyhow::bail!("Unsupported runtime archive format");
    };
    let mut archive = tar::Archive::new(reader);
    let root = Path::new("runtime");
    let mut files = BTreeMap::<PathBuf, u64>::new();
    let mut links = Vec::new();
    let mut size = 0u64;
    for entry in archive.entries()? {
        let entry = entry?;
        let kind = entry.header().entry_type();
        if kind.is_dir() {
            continue;
        }
        let target = engines::archive_target(&entry.path()?, root, preserve_tree)?;
        if kind.is_file() {
            let bytes = entry.size();
            size = size
                .checked_add(bytes)
                .context("Runtime archive sizes overflow")?;
            files.insert(target, bytes);
        } else if kind.is_symlink() || kind.is_hard_link() {
            let link = entry.link_name()?.context("Archive link has no target")?;
            let source = if kind.is_symlink() && preserve_tree {
                engines::safe_link_target(
                    target.parent().context("Archive entry has no directory")?,
                    &link,
                    root,
                )?
            } else {
                engines::archive_target(&link, root, preserve_tree)?
            };
            links.push((source, target));
        } else {
            anyhow::bail!("Runtime archive contains an unsupported entry");
        }
    }
    while !links.is_empty() {
        let count = links.len();
        let mut pending = Vec::new();
        for (source, target) in links {
            if let Some(bytes) = files.get(&source).copied() {
                size = size
                    .checked_add(bytes)
                    .context("Runtime archive sizes overflow")?;
                files.insert(target, bytes);
            } else {
                pending.push((source, target));
            }
        }
        anyhow::ensure!(
            pending.len() < count,
            "Runtime archive contains unresolved file links"
        );
        links = pending;
    }
    Ok(size)
}

struct RemoteArchive<'a> {
    client: &'a reqwest::blocking::Client,
    url: &'a str,
    length: u64,
    position: u64,
    ranges: BTreeMap<u64, Vec<u8>>,
    deadline: Instant,
}

impl Read for RemoteArchive<'_> {
    fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
        let timeout = remaining(self.deadline)?;
        if into.is_empty() || self.position >= self.length {
            return Ok(0);
        }
        let start = self.position / (64 << 10) * (64 << 10);
        if !self.ranges.contains_key(&start) {
            let end = (start + (64 << 10)).min(self.length) - 1;
            if self.ranges.len() >= 256 {
                return Err(std::io::Error::other(
                    "Runtime ZIP inspection exceeds 256 ranges (16 MiB)",
                ));
            }
            let expected = format!("bytes {start}-{end}/{}", self.length);
            let mut response = self
                .client
                .get(self.url)
                .header(reqwest::header::RANGE, format!("bytes={start}-{end}"))
                .timeout(timeout)
                .header(reqwest::header::ACCEPT_ENCODING, "identity")
                .send()
                .map_err(std::io::Error::other)?;
            if response.status() != reqwest::StatusCode::PARTIAL_CONTENT
                || response
                    .headers()
                    .get(reqwest::header::CONTENT_RANGE)
                    .and_then(|value| value.to_str().ok())
                    != Some(expected.as_str())
            {
                return Err(std::io::Error::other(
                    "Runtime host did not return the requested archive range",
                ));
            }
            let mut buffer = Vec::new();
            (&mut response)
                .take(end - start + 2)
                .read_to_end(&mut buffer)?;
            if buffer.len() as u64 != end - start + 1 {
                return Err(std::io::Error::other(
                    "Runtime archive range has the wrong length",
                ));
            }
            self.ranges.insert(start, buffer);
        }
        let buffer = &self.ranges[&start];
        let offset = (self.position - start) as usize;
        let count = into.len().min(buffer.len() - offset);
        into[..count].copy_from_slice(&buffer[offset..offset + count]);
        self.position += count as u64;
        Ok(count)
    }
}

fn remaining(deadline: Instant) -> std::io::Result<std::time::Duration> {
    deadline
        .checked_duration_since(Instant::now())
        .filter(|left| !left.is_zero())
        .ok_or_else(|| {
            std::io::Error::new(
                std::io::ErrorKind::TimedOut,
                "Runtime storage inspection timed out; try again",
            )
        })
}

struct Timed<R> {
    reader: R,
    deadline: Instant,
}

impl<R: Read> Read for Timed<R> {
    fn read(&mut self, into: &mut [u8]) -> std::io::Result<usize> {
        remaining(self.deadline)?;
        self.reader.read(into)
    }
}

impl Seek for RemoteArchive<'_> {
    fn seek(&mut self, position: SeekFrom) -> std::io::Result<u64> {
        let position = match position {
            SeekFrom::Start(offset) => i128::from(offset),
            SeekFrom::End(offset) => i128::from(self.length) + i128::from(offset),
            SeekFrom::Current(offset) => i128::from(self.position) + i128::from(offset),
        };
        self.position =
            u64::try_from(position).map_err(|_| std::io::Error::other("Invalid archive seek"))?;
        Ok(self.position)
    }
}
