//! The pictures of the Hugging Face publishers whose models the Server
//! lists, read from the Hub with no token and kept under
//! `publisher-pictures/` in the data root: each owner's bytes in
//! `<owner>.picture` and, in `index.json`, each owner's media type (null
//! where the Hub names no picture) and when it was checked. Owners are
//! kept by their lowercase name, as the Hub matches them. A kept picture
//! is checked again after seven days and an owner without one after a
//! day; a check that cannot read the Hub leaves what is kept.

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock, Weak};

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::clock::unix_now;
use crate::huggingface::Reach;

/// The media types a picture is kept in.
pub(crate) const TYPES: [&str; 5] = [
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "image/svg+xml",
];

/// The most bytes a kept picture holds.
pub(crate) const MAX_BYTES: usize = 1024 * 1024;

const FOUND_FOR: u64 = 7 * 86400;
const MISSED_FOR: u64 = 86400;

/// The most owners kept; the ones checked longest ago go first.
const KEPT: usize = 2048;

pub struct Picture {
    pub media_type: String,
    pub bytes: Vec<u8>,
}

#[derive(Clone, Deserialize, Serialize)]
struct Entry {
    media_type: Option<String>,
    checked_at: u64,
}

fn folder() -> PathBuf {
    crate::paths::data_dir().join("publisher-pictures")
}

fn file(key: &str) -> PathBuf {
    folder().join(format!("{key}.picture"))
}

fn index() -> &'static Mutex<BTreeMap<String, Entry>> {
    static INDEX: OnceLock<Mutex<BTreeMap<String, Entry>>> = OnceLock::new();
    INDEX.get_or_init(|| {
        let read = || -> Result<BTreeMap<String, Entry>> {
            let text = match std::fs::read(folder().join("index.json")) {
                Ok(text) => text,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                    return Ok(BTreeMap::new())
                }
                Err(error) => return Err(error.into()),
            };
            let rows: BTreeMap<String, Entry> = serde_json::from_slice(&text)?;
            anyhow::ensure!(
                rows.iter().all(|(key, row)| {
                    crate::model_identity::valid_name(key)
                        && row
                            .media_type
                            .as_deref()
                            .is_none_or(|media_type| TYPES.contains(&media_type))
                }),
                "Invalid kept publisher picture"
            );
            Ok(rows)
        };
        Mutex::new(match read() {
            Ok(rows) => rows,
            Err(error) => {
                tracing::warn!("Reading the publisher pictures' index: {error:#}");
                BTreeMap::new()
            }
        })
    })
}

/// One check of an owner at a time: a request for an owner that is being
/// checked waits for that check's answer.
fn gate(key: &str) -> Arc<tokio::sync::Mutex<()>> {
    static GATES: OnceLock<Mutex<HashMap<String, Weak<tokio::sync::Mutex<()>>>>> = OnceLock::new();
    let mut gates = GATES.get_or_init(Default::default).lock().unwrap();
    gates.retain(|_, gate| gate.strong_count() > 0);
    if let Some(gate) = gates.get(key).and_then(Weak::upgrade) {
        return gate;
    }
    let gate = Arc::new(tokio::sync::Mutex::new(()));
    gates.insert(key.to_owned(), Arc::downgrade(&gate));
    gate
}

/// What is kept of an owner: its picture, or none where the Hub named
/// none. A picture whose file is gone is not kept.
struct Kept {
    picture: Option<Picture>,
    fresh: bool,
}

fn kept(key: &str) -> Option<Kept> {
    let entry = index().lock().unwrap().get(key).cloned()?;
    let age = unix_now().saturating_sub(entry.checked_at);
    match entry.media_type {
        Some(media_type) => Some(Kept {
            picture: Some(Picture {
                media_type,
                bytes: std::fs::read(file(key)).ok()?,
            }),
            fresh: age < FOUND_FOR,
        }),
        None => Some(Kept {
            picture: None,
            fresh: age < MISSED_FOR,
        }),
    }
}

fn remember(key: &str, found: Option<&Picture>) -> Result<()> {
    std::fs::create_dir_all(folder())?;
    match found {
        Some(picture) => crate::atomic::write(&file(key), &picture.bytes)?,
        None => match std::fs::remove_file(file(key)) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        },
    }
    let mut rows = index().lock().unwrap();
    rows.insert(
        key.to_owned(),
        Entry {
            media_type: found.map(|picture| picture.media_type.clone()),
            checked_at: unix_now(),
        },
    );
    if rows.len() > KEPT {
        let mut oldest: Vec<_> = rows
            .iter()
            .map(|(key, row)| (row.checked_at, key.clone()))
            .collect();
        oldest.sort();
        for (_, old) in oldest.into_iter().take(rows.len() - KEPT) {
            rows.remove(&old);
            let _ = std::fs::remove_file(file(&old));
        }
    }
    crate::atomic::write_json(&folder().join("index.json"), &*rows)
}

/// An owner's picture: the kept one while it is fresh, else the Hub's
/// answer, else the kept one where the Hub cannot be read.
pub async fn picture(http: &reqwest::Client, owner: &str) -> Option<Picture> {
    let key = owner.to_ascii_lowercase();
    let gate = gate(&key);
    let _checking = gate.lock().await;
    let kept = match kept(&key) {
        Some(Kept {
            picture,
            fresh: true,
        }) => return picture,
        kept => kept,
    };
    match crate::huggingface::publisher_picture(http, Reach::Public, owner).await {
        Ok(found) => {
            if let Err(error) = remember(&key, found.as_ref()) {
                tracing::warn!("Keeping the picture of {owner}: {error:#}");
            }
            found
        }
        Err(error) => {
            tracing::debug!("Reading the picture of {owner}: {error:#}");
            kept.and_then(|kept| kept.picture)
        }
    }
}
