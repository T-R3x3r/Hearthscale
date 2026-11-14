//! The walk of a place: every folder at or below a path, read with one
//! listing each, its files noted in `files.db` folder by folder. A walk
//! passes over links and junctions, what the rules leave out, the folders
//! of deeper places (their own walks read them), and, on the device, file
//! systems that are not a fixed drive. A file that is kept only in the
//! cloud is noted as such and never opened.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::files::{FilesDb, Found};
use crate::rules::{Rules, comparable};
use crate::text::is_text_kind;

/// The folders one write to the store holds at most.
const BATCH: usize = 200;

#[cfg(windows)]
const FILE_ATTRIBUTE_OFFLINE: u32 = 0x1000;
#[cfg(windows)]
const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x4_0000;
#[cfg(windows)]
const FILE_ATTRIBUTE_PINNED: u32 = 0x8_0000;
#[cfg(windows)]
const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x40_0000;

/// What a walk of one place needs.
pub(crate) struct Walk<'a> {
    pub place: &'a str,
    /// The root of the place the walk is in: a folder place's folder, or
    /// the drive of the device.
    pub root: &'a Path,
    pub device: bool,
    pub rules: &'a Rules,
    /// The roots of the deeper places, in the form paths compare in.
    pub deeper: &'a HashSet<String>,
    /// Where the device's fixed drives are mounted.
    pub mounts: &'a [PathBuf],
    /// Whether to stop the walk; it waits while the index pauses.
    pub stopped: &'a (dyn Fn() -> bool + Sync),
    /// Whether the place is still held, asked at once inside each write,
    /// so no write lands after the place's files were let go.
    pub held: &'a (dyn Fn() -> bool + Sync),
    pub seen: i64,
}

/// One folder a walk listed.
struct Listed {
    path: String,
    parent: String,
    found: Vec<Found>,
}

/// Whether the index reads a file's words, by its name.
pub(crate) fn reads_words(name: &str) -> bool {
    extract::Format::of(name).is_some()
        || name
            .rsplit_once('.')
            .is_some_and(|(_, extension)| is_text_kind(&extension.to_ascii_lowercase()))
}

fn modified_ms(meta: &std::fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |since| since.as_millis() as i64)
}

#[cfg(windows)]
fn attributes(meta: &std::fs::Metadata) -> u32 {
    std::os::windows::fs::MetadataExt::file_attributes(meta)
}

#[cfg(not(windows))]
fn attributes(_meta: &std::fs::Metadata) -> u32 {
    0
}

#[cfg(windows)]
fn in_cloud(attributes: u32) -> bool {
    attributes & FILE_ATTRIBUTE_PINNED == 0
        && attributes
            & (FILE_ATTRIBUTE_OFFLINE
                | FILE_ATTRIBUTE_RECALL_ON_OPEN
                | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS)
            != 0
}

#[cfg(not(windows))]
fn in_cloud(_attributes: u32) -> bool {
    false
}

#[cfg(unix)]
fn device_of(meta: &std::fs::Metadata) -> u64 {
    std::os::unix::fs::MetadataExt::dev(meta)
}

#[cfg(not(unix))]
fn device_of(_meta: &std::fs::Metadata) -> u64 {
    0
}

/// The names of a path below the root.
fn names_below(root: &Path, path: &Path) -> Vec<String> {
    path.strip_prefix(root)
        .map(|rest| {
            rest.iter()
                .map(|name| name.to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default()
}

impl Walk<'_> {
    /// Whether the rules leave out a path below the root or a folder
    /// above it.
    pub(crate) fn leaves_out(&self, path: &Path) -> bool {
        if self.rules.denied(path) {
            return true;
        }
        let names = names_below(self.root, path);
        let mut walked = self.root.to_path_buf();
        for (at, name) in names.iter().enumerate() {
            walked.push(name);
            let folder = at + 1 < names.len() || walked.is_dir();
            let attributes = std::fs::symlink_metadata(&walked)
                .map(|meta| attributes(&meta))
                .unwrap_or(0);
            if self.rules.skips(name, folder, attributes)
                || (self.device && self.rules.skips_on_device(&names[..=at]))
            {
                return true;
            }
        }
        false
    }

    /// Lists folders from a path, all of them below it when `deep`, and
    /// notes what they hold; answers how many files now wait to be read,
    /// or none when the walk was stopped. A deep walk that ends loses the
    /// files of the folders it did not see. A path that cannot be listed,
    /// such as a disk that is not connected, keeps its files as they were.
    pub(crate) fn run(
        &self,
        db: &FilesDb,
        from: &Path,
        deep: bool,
    ) -> Result<Option<usize>, String> {
        let mut waiting = 0;
        let start_device = std::fs::metadata(from)
            .map(|meta| device_of(&meta))
            .unwrap_or(0);
        let mut folders: Vec<(PathBuf, u64)> = Vec::new();
        let first = match self.list(from, start_device, deep.then_some(&mut folders)) {
            Ok(first) => first,
            Err(_) if !deep => return Ok(Some(0)),
            Err(e) => {
                return Err(format!(
                    "{} could not be listed, so its files stay as they were: {e}",
                    from.display()
                ));
            }
        };
        let mut batch: Vec<Listed> = vec![first];
        while let Some((folder, device)) = folders.pop() {
            if (self.stopped)() {
                return Ok(None);
            }
            let listed = self.list(&folder, device, deep.then_some(&mut folders));
            batch.extend(listed.ok());
            if batch.len() >= BATCH {
                let Some(written) = self.write(db, &mut batch)? else {
                    return Ok(None);
                };
                waiting += written;
            }
        }
        let Some(written) = self.write(db, &mut batch)? else {
            return Ok(None);
        };
        waiting += written;
        if deep {
            let mut writer = db.writer();
            let tx = writer.transaction().map_err(|e| e.to_string())?;
            if !(self.held)() {
                return Ok(None);
            }
            FilesDb::lose_unseen(&tx, self.place, &from.to_string_lossy(), self.seen)?;
            tx.commit().map_err(|e| e.to_string())?;
        }
        Ok(Some(waiting))
    }

    /// Notes a batch of listed folders; answers how many files now wait
    /// to be read, or none when the place is no longer held.
    fn write(&self, db: &FilesDb, batch: &mut Vec<Listed>) -> Result<Option<usize>, String> {
        if batch.is_empty() {
            return Ok(Some(0));
        }
        let mut writer = db.writer();
        let tx = writer.transaction().map_err(|e| e.to_string())?;
        if !(self.held)() {
            return Ok(None);
        }
        let mut waiting = 0;
        for listed in batch.drain(..) {
            let folder = FilesDb::folder(&tx, &listed.path, self.seen)?;
            waiting += FilesDb::apply(&tx, self.place, folder, &listed.parent, &listed.found)?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(Some(waiting))
    }

    /// One folder's files, and its folders pushed to walk next.
    fn list(
        &self,
        folder: &Path,
        device: u64,
        mut next: Option<&mut Vec<(PathBuf, u64)>>,
    ) -> std::io::Result<Listed> {
        let entries = std::fs::read_dir(folder)?;
        let below = names_below(self.root, folder);
        let near_root = self.device && below.len() < self.rules.device_depth();
        let near_denied = self.rules.may_hold_denied(&comparable(folder));
        let mut found = Vec::new();
        for entry in entries.flatten() {
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_symlink() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let attributes = attributes(&meta);
            if self.rules.skips(&name, kind.is_dir(), attributes) {
                continue;
            }
            if near_root {
                let mut names = below.clone();
                names.push(name.clone());
                if self.rules.skips_on_device(&names) {
                    continue;
                }
            }
            let path = entry.path();
            if near_denied && self.rules.denied(&path) {
                continue;
            }
            if kind.is_dir() {
                let Some(next) = next.as_deref_mut() else {
                    continue;
                };
                if self.deeper.contains(&comparable(&path)) {
                    continue;
                }
                let inner = device_of(&meta);
                if self.device && inner != device && !self.mounts.iter().any(|mount| mount == &path)
                {
                    continue;
                }
                next.push((path, inner));
            } else if kind.is_file() {
                found.push(Found {
                    words: reads_words(&name),
                    cloud: in_cloud(attributes),
                    size: meta.len(),
                    modified: modified_ms(&meta),
                    name,
                });
            }
        }
        Ok(Listed {
            path: folder.to_string_lossy().into_owned(),
            parent: folder
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default(),
            found,
        })
    }
}
