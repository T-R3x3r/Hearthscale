//! The words queue: each file that waits is read, two at a time. Its
//! content is hashed first: the same content as before keeps its
//! passages, and the content of a file that went makes it that file's
//! rename. Other files are read in a child process (documents) or decoded
//! here (plain text), cut into passages and kept with their headers. A
//! file that cannot be read keeps the reason, and so does a file whose
//! cut stopped the program, once the index opens again; a page with no
//! text is noted for the status. Once nothing waits and no walk runs, the
//! files that went are removed.

use std::sync::Weak;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, UNIX_EPOCH};

use extract::Format;
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::io::AsyncReadExt;

use crate::Index;
use crate::files::{RenamedPassage, Waiting};
use crate::matrix::Key;
use crate::passages::{self, PageText, Passage};
use crate::text;

/// The files read at once.
const READERS: usize = 2;
/// The files one pick of the queue takes.
const PICK: usize = 16;
/// How long the queue waits for work before it looks again.
const IDLE: Duration = Duration::from_secs(60);
/// How long the queue waits when every file it took changed while it was
/// read.
const CHANGING: Duration = Duration::from_secs(5);
/// The largest document the index reads.
const MOST_DOCUMENT: u64 = 200 << 20;
/// The largest plain-text file the index reads.
const MOST_TEXT: u64 = 20 << 20;
/// The bytes of a passage's hash.
const HASH: usize = 16;
/// The bytes of a passage's header, which the embedding model reads
/// before its text.
pub(crate) const HEADER: usize = 512;

/// How one file's reading ended.
enum Read {
    Done,
    Changed {
        size: u64,
        modified: i64,
    },
    Unread {
        hash: Option<Vec<u8>>,
        reason: String,
    },
    Missing,
}

pub(crate) async fn run(index: Weak<Index>) {
    loop {
        let Some(me) = index.upgrade() else {
            return;
        };
        me.unpaused().await;
        let waiting = match me.files.waiting(PICK) {
            Ok(waiting) => waiting,
            Err(e) => {
                me.warn(&e);
                Vec::new()
            }
        };
        if waiting.is_empty() {
            me.live().reading = None;
            if me.live().scanning.is_empty() {
                match me.files.purge() {
                    Ok(lost) => me.matrix_remove(lost.into_iter().map(Key::Passage)),
                    Err(e) => me.warn(&e),
                }
            }
            me.changed_now();
            let _ = tokio::time::timeout(IDLE, me.words.notified()).await;
            continue;
        }
        let settled = AtomicUsize::new(0);
        futures_util::stream::iter(waiting)
            .for_each_concurrent(READERS, |file| {
                let me = me.clone();
                let settled = &settled;
                async move {
                    me.live().reading = Some(file.path());
                    let outcome = me.read_file(&file).await;
                    let changed = matches!(outcome, Read::Changed { .. });
                    if me.settle(&file, outcome) && !changed {
                        settled.fetch_add(1, Ordering::Relaxed);
                    }
                }
            })
            .await;
        me.meanings.notify_one();
        me.scans.notify_one();
        me.changed_now();
        if settled.load(Ordering::Relaxed) == 0 {
            tokio::time::sleep(CHANGING).await;
        }
    }
}

fn modified_ms(meta: &std::fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |since| since.as_millis() as i64)
}

/// A reason as a sentence.
fn sentence(words: &str) -> String {
    let mut chars = words.trim().chars();
    let Some(first) = chars.next() else {
        return String::new();
    };
    let mut out: String = first.to_uppercase().chain(chars).collect();
    if !out.ends_with(['.', '!', '?']) {
        out.push('.');
    }
    out
}

/// The header of a passage: the file's title, its folder and the one
/// above, the headings above the passage and its page's label, clipped to
/// `HEADER` bytes.
pub(crate) fn header_of(name: &str, folder: &str, heading: &str, label: Option<&str>) -> String {
    let title = name.rsplit_once('.').map_or(name, |(stem, _)| stem);
    let folders: Vec<&str> = std::path::Path::new(folder)
        .iter()
        .rev()
        .take(2)
        .filter_map(|part| part.to_str())
        .filter(|part| !part.ends_with(['\\', '/']) && !part.ends_with(':'))
        .collect();
    let folder: Vec<&str> = folders.into_iter().rev().collect();
    let mut header = [title, &folder.join("/"), heading, label.unwrap_or_default()]
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" | ");
    header.truncate(header.floor_char_boundary(HEADER));
    header
}

pub(crate) fn passage_hash(header: &str, text: &str) -> Vec<u8> {
    let mut digest = Sha256::new();
    digest.update(header.as_bytes());
    digest.update(b"\n");
    digest.update(text.as_bytes());
    digest.finalize()[..HASH].to_vec()
}

impl Index {
    async fn read_file(&self, file: &Waiting) -> Read {
        let path = file.path();
        let limit = if text::is_text_kind(&extension(&file.name)) {
            MOST_TEXT
        } else {
            MOST_DOCUMENT
        };
        let larger = || Read::Unread {
            hash: None,
            reason: format!("The file is larger than {} MB.", limit >> 20),
        };
        if file.size > limit {
            return larger();
        }
        let bytes = match read_most(&path, limit).await {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Read::Missing,
            Err(e) => {
                self.warn(&format!("{path} could not be opened: {e}"));
                return Read::Unread {
                    hash: None,
                    reason: "The file could not be opened.".into(),
                };
            }
        };
        if bytes.len() as u64 > limit {
            return larger();
        }
        if let Ok(meta) = tokio::fs::metadata(&path).await {
            let (size, modified) = (meta.len(), modified_ms(&meta));
            if size != file.size || modified != file.modified {
                return Read::Changed { size, modified };
            }
        }
        let hash = Sha256::digest(&bytes).to_vec();
        if file.hash.as_deref() == Some(hash.as_slice()) {
            return match self.files.unchanged(file.id) {
                Ok(()) => Read::Done,
                Err(e) => Read::Unread {
                    hash: Some(hash),
                    reason: e,
                },
            };
        }
        match self.files.gone_with(&hash, file.size) {
            Ok(Some(gone)) => return self.rename(file, gone),
            Ok(None) => {}
            Err(e) => self.warn(&e),
        }
        let pages = match Format::of(&file.name) {
            Some(format) => match format.pages(&bytes).await {
                Ok(pages) => pages,
                Err(extract::Error::Unreadable(why)) => {
                    self.warn(&format!("{path} cannot be read: {why}"));
                    return Read::Unread {
                        hash: Some(hash),
                        reason: "The file is damaged or cannot be read.".into(),
                    };
                }
                Err(e) => {
                    return Read::Unread {
                        hash: Some(hash),
                        reason: sentence(&e.to_string()),
                    };
                }
            },
            None => match text::decode(&bytes) {
                Some(text) => vec![extract::Page {
                    number: 1,
                    label: None,
                    text,
                }],
                None => {
                    return Read::Unread {
                        hash: Some(hash),
                        reason: "The file holds no text.".into(),
                    };
                }
            },
        };
        if let Err(e) = self.files.cutting(file.id) {
            return Read::Unread {
                hash: Some(hash),
                reason: e,
            };
        }
        let paged = matches!(Format::of(&file.name), Some(Format::Pdf | Format::Slides));
        let blank: Vec<String> = if paged {
            pages
                .iter()
                .filter(|page| extract::is_blank(&page.text))
                .map(|page| page.number.to_string())
                .collect()
        } else {
            Vec::new()
        };
        let numbered = Format::of(&file.name).is_some();
        let texts: Vec<PageText<'_>> = pages
            .iter()
            .map(|page| PageText {
                number: numbered.then_some(page.number as u32),
                label: page.label.as_deref(),
                text: &page.text,
            })
            .collect();
        let cut = passages::cut(&texts);
        let kept: Vec<(Passage, String, Vec<u8>)> = cut
            .into_iter()
            .map(|passage| {
                let header = header_of(
                    &file.name,
                    &file.folder,
                    &passage.heading,
                    passage.label.as_deref(),
                );
                let hash = passage_hash(&header, &passage.text);
                (passage, header, hash)
            })
            .collect();
        let blank = (!blank.is_empty()).then(|| blank.join(","));
        match self.files.read(file.id, &hash, blank.as_deref(), &kept) {
            Ok(lost) => {
                self.matrix_remove(lost.into_iter().map(Key::Passage));
                self.refill(file.id);
                Read::Done
            }
            Err(e) => Read::Unread {
                hash: Some(hash),
                reason: e,
            },
        }
    }

    /// A new file takes over a gone file with its content: the gone file's
    /// passages stay, with headers written for the new name and folder,
    /// and the passages the new file held leave the matrix with it.
    fn rename(&self, file: &Waiting, gone: i64) -> Read {
        let (moved, dropped): (Vec<RenamedPassage>, Vec<i64>) =
            match self.files.take_over(file, gone) {
                Ok(taken) => taken,
                Err(e) => {
                    return Read::Unread {
                        hash: None,
                        reason: e,
                    };
                }
            };
        let mut lost: Vec<Key> = dropped.into_iter().map(Key::Passage).collect();
        for passage in moved {
            let header = header_of(
                &file.name,
                &file.folder,
                &passage.heading,
                passage.label.as_deref(),
            );
            let text = match self.files.text_of(passage.id) {
                Ok(text) => text,
                Err(e) => {
                    self.warn(&e);
                    continue;
                }
            };
            if let Err(e) = self
                .files
                .rehead(passage.id, &header, &passage_hash(&header, &text))
            {
                self.warn(&e);
            }
            lost.push(Key::Passage(passage.id));
        }
        self.matrix_remove(lost);
        self.refill(gone);
        Read::Done
    }

    /// Keeps how a file's reading ended; answers whether it was kept.
    fn settle(&self, file: &Waiting, outcome: Read) -> bool {
        let done = match outcome {
            Read::Done => Ok(()),
            Read::Changed { size, modified } => self.files.restamp(file.id, size, modified),
            Read::Unread { hash, reason } => self
                .files
                .unread(file.id, hash.as_deref(), &reason)
                .map(|lost| self.matrix_remove(lost.into_iter().map(Key::Passage))),
            Read::Missing => self.files.lose_path(&file.folder, &file.name),
        };
        done.map_err(|e| self.warn(&e)).is_ok()
    }
}

/// The first `most` bytes of a file and the one after them, so a file
/// that grew past its limit since the walk is read only that far.
async fn read_most(path: &str, most: u64) -> std::io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    tokio::fs::File::open(path)
        .await?
        .take(most + 1)
        .read_to_end(&mut bytes)
        .await?;
    Ok(bytes)
}

fn extension(name: &str) -> String {
    name.rsplit_once('.')
        .map(|(_, extension)| extension.to_ascii_lowercase())
        .unwrap_or_default()
}
