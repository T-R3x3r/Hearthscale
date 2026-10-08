//! A local record of what loads, requests and media jobs took on this
//! computer, one JSON line each in `measurements.jsonl`: how long a load
//! took and the memory the model held, how fast a prompt was read and an
//! answer written, how long a job ran. A record holds no prompt, answer,
//! file name or path. The broker reads load times from it, and the reports
//! a person may choose to share are built from it.

use std::io::Write;

use serde::{Deserialize, Serialize};

use crate::memory::Claim;

/// The size past which the record rotates: the one before stays beside it.
const CAP_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Record {
    #[serde(rename_all = "camelCase")]
    Load {
        /// Unix seconds.
        at: u64,
        model: String,
        /// The runtime build that loaded it, as the engine set names it.
        build: String,
        /// The context the engine allocated.
        context: Option<u32>,
        seconds: f64,
        ok: bool,
        planned: Claim,
        /// What it held once loaded; none for a failed load.
        measured: Option<Claim>,
        /// The system memory the runtime held of its own beside its
        /// buffers once loaded, in MiB, where the system reported it.
        base_mib: Option<u64>,
    },
    #[serde(rename_all = "camelCase")]
    Completion {
        at: u64,
        model: String,
        prompt_tokens: u32,
        /// Prompt tokens the engine reused from its cache and did not read.
        cached_tokens: u32,
        prompt_per_second: f64,
        answer_tokens: u32,
        answer_per_second: f64,
        /// How long the engine read the prompt before its first answer
        /// token.
        first_token_ms: f64,
    },
    #[serde(rename_all = "camelCase")]
    Job {
        at: u64,
        /// image, music, speech or transcription.
        job: String,
        model: String,
        seconds: f64,
        ok: bool,
        /// The graphics memory the broker gave it.
        budget_mib: Option<u64>,
    },
}

/// Appends one record, rotating the file past its cap. A record that
/// cannot be written is logged and dropped: it is a measurement, never a
/// reason for a request to fail.
pub fn append(record: &Record) {
    let path = crate::paths::measurements_file();
    let written = (|| -> std::io::Result<()> {
        if std::fs::metadata(&path).is_ok_and(|m| m.len() > CAP_BYTES) {
            std::fs::rename(&path, path.with_extension("1.jsonl"))?;
        }
        let mut line = serde_json::to_vec(record)?;
        line.push(b'\n');
        std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)?
            .write_all(&line)
    })();
    if let Err(e) = written {
        tracing::warn!("measurement not recorded: {e}");
    }
}

/// Every record from `since` (unix seconds) on, oldest first, across the
/// rotated file and the current one. A line that does not parse is left
/// out.
pub fn since(since: u64) -> Vec<Record> {
    let path = crate::paths::measurements_file();
    [path.with_extension("1.jsonl"), path]
        .iter()
        .filter_map(|file| std::fs::read_to_string(file).ok())
        .flat_map(|text| {
            text.lines()
                .filter_map(|line| serde_json::from_str::<Record>(line).ok())
                .collect::<Vec<_>>()
        })
        .filter(|record| record.at() >= since)
        .collect()
}

impl Record {
    pub fn at(&self) -> u64 {
        match self {
            Record::Load { at, .. } | Record::Completion { at, .. } | Record::Job { at, .. } => *at,
        }
    }
}
