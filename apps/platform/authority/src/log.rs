//! The append-only authority log, `<data>/authority.jsonl`: one line per
//! act that creates, moves or removes authority, with the answering
//! principal. The state files are state; this is history, and it has a
//! reader because a write-only log answers nothing.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use contract::authority::{AuthorityAct, AuthorityEntry};
use contract::principal::PrincipalRef;
use serde_json::Value;
use store::clock::now_iso;

pub struct AuthorityLog {
    file: PathBuf,
    /// The last sequence number written; held while a line is written, so
    /// the lines keep their numbers' order.
    seq: Mutex<u64>,
    /// Told the number of each act once its line is on disk.
    appended: Box<dyn Fn(u64) + Send + Sync>,
}

impl AuthorityLog {
    /// Opens the log and reads the last sequence number so new lines
    /// continue it.
    pub fn open(file: &Path, appended: impl Fn(u64) + Send + Sync + 'static) -> AuthorityLog {
        let last = entries(&fs::read_to_string(file).unwrap_or_default())
            .last()
            .and_then(|entry| entry.get("seq").and_then(Value::as_u64))
            .unwrap_or(0);
        AuthorityLog {
            file: file.to_path_buf(),
            seq: Mutex::new(last),
            appended: Box::new(appended),
        }
    }

    pub fn append(&self, by: PrincipalRef, act: AuthorityAct) -> std::io::Result<AuthorityEntry> {
        let mut seq = self.seq.lock().unwrap_or_else(|e| e.into_inner());
        *seq += 1;
        let entry = AuthorityEntry {
            seq: *seq,
            at: now_iso(),
            by,
            act,
        };
        let mut line = serde_json::to_vec(&entry)?;
        line.push(b'\n');
        OpenOptions::new()
            .append(true)
            .create(true)
            .open(&self.file)?
            .write_all(&line)?;
        drop(seq);
        (self.appended)(entry.seq);
        Ok(entry)
    }

    /// The entries after a sequence number, at most `limit`, as the file
    /// holds them; the lines past the last one answered are not parsed.
    pub fn after(&self, seq: u64, limit: usize) -> Vec<Value> {
        entries(&fs::read_to_string(&self.file).unwrap_or_default())
            .filter(|entry| {
                entry
                    .get("seq")
                    .and_then(Value::as_f64)
                    .is_some_and(|s| s > seq as f64)
            })
            .take(limit)
            .collect()
    }
}

/// The acts of the log's text, each parsed when it is reached.
fn entries(text: &str) -> impl Iterator<Item = Value> + '_ {
    // A torn last line from a crash is not an act.
    text.split('\n')
        .filter(|line| !line.is_empty())
        .filter_map(|line| serde_json::from_str(line).ok())
}
