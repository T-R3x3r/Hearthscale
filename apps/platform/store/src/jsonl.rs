//! One session's file on disk: `sessions/<id>/session.jsonl`, one JSON
//! entry per line, UTF-8, `\n` terminated. Line 1 is the `session.created`
//! entry, fsynced with its directory at creation, so a session that exists
//! in the index exists on disk. Later appends are fsynced where the
//! caller's write order requires it.

use std::fs::{self, File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use contract::session::Entry;
use serde_json::Value;
use serde_json::value::RawValue;

use crate::{Error, Result};
use toolkit::files::sync_folder;

pub struct OpenedLog {
    pub entries: Vec<Entry>,
    /// Byte offset of each entry line's start, aligned with `entries`.
    pub offsets: Vec<u64>,
    /// Bytes each entry line occupies including its newline.
    pub lengths: Vec<u64>,
    /// Total file bytes after any tail repair.
    pub bytes: u64,
    /// The bytes of a torn tail the read cut off.
    pub cut: u64,
}

pub fn session_file_path(dir: &Path) -> PathBuf {
    dir.join("session.jsonl")
}

fn line_of(entry: &Entry) -> Result<Vec<u8>> {
    let mut line = serde_json::to_vec(entry)?;
    line.push(b'\n');
    Ok(line)
}

/// Creates the session folder and its first line, fsyncing the file and
/// the directory. Answers the bytes written.
pub fn create_log(dir: &Path, first: &Entry) -> Result<u64> {
    fs::create_dir_all(dir)?;
    let line = line_of(first)?;
    let mut file = File::create(session_file_path(dir))?;
    file.write_all(&line)?;
    file.sync_all()?;
    drop(file);
    sync_folder(dir);
    Ok(line.len() as u64)
}

/// Whether a parsed line is an entry by the tail scan's rule: an object
/// with a string `id` and a numeric `seq`.
fn is_entry(value: &Value) -> bool {
    value.get("id").is_some_and(Value::is_string) && value.get("seq").is_some_and(Value::is_number)
}

/// Reads a session file with the tail scan: a crash can leave NUL bytes on
/// NTFS, so the reader walks back to the last byte offset where a complete
/// line parses and carries `id` and `seq`, and truncates there. Interior
/// unparseable lines are skipped. A line that passes the scan and is no
/// entry of this contract fails the read before anything is cut.
pub fn open_log(dir: &Path) -> Result<OpenedLog> {
    let path = session_file_path(dir);
    let raw = fs::read(&path)?;

    // Split on newlines by byte offset so offsets survive multi-byte text.
    let mut lines: Vec<(usize, usize)> = Vec::new();
    let mut start = 0;
    for (i, byte) in raw.iter().enumerate() {
        if *byte == b'\n' {
            lines.push((start, i + 1));
            start = i + 1;
        }
    }
    let trailing = start < raw.len();

    let mut values: Vec<Value> = Vec::new();
    let mut offsets: Vec<u64> = Vec::new();
    let mut lengths: Vec<u64> = Vec::new();
    // End of the last line that parsed as a complete entry.
    let mut known_good = 0;
    for &(begin, end) in &lines {
        let Ok(value) = serde_json::from_slice::<Value>(&raw[begin..end]) else {
            continue;
        };
        if is_entry(&value) {
            values.push(value);
            offsets.push(begin as u64);
            lengths.push((end - begin) as u64);
            known_good = end;
        }
    }
    if values
        .first()
        .and_then(|v| v.get("type"))
        .and_then(Value::as_str)
        != Some("session.created")
    {
        return Err(Error::Message(format!(
            "{} does not start with a session.created entry",
            path.display()
        )));
    }
    let mut entries = Vec::with_capacity(values.len());
    for (value, offset) in values.into_iter().zip(&offsets) {
        let entry = serde_json::from_value::<Entry>(value).map_err(|e| {
            Error::Message(format!(
                "{}: the line at byte {offset} is not an entry: {e}",
                path.display()
            ))
        })?;
        entries.push(entry);
    }

    // Anything past the last good line, a torn line or bytes with no
    // newline, is the tail a crash left; cut it.
    let torn = trailing || known_good < lines.last().map_or(known_good, |l| l.1);
    let cut = if torn { raw.len() - known_good } else { 0 };
    if cut > 0 {
        OpenOptions::new()
            .write(true)
            .open(&path)?
            .set_len(known_good as u64)?;
    }
    Ok(OpenedLog {
        entries,
        offsets,
        lengths,
        bytes: known_good as u64,
        cut: cut as u64,
    })
}

/// Appends one entry line, fsynced when asked; answers its byte length.
pub fn append_line(dir: &Path, entry: &Entry, fsync: bool) -> Result<u64> {
    let line = line_of(entry)?;
    let mut file = OpenOptions::new()
        .append(true)
        .create(true)
        .open(session_file_path(dir))?;
    file.write_all(&line)?;
    if fsync {
        file.sync_all()?;
    }
    Ok(line.len() as u64)
}

/// Reads one entry back by its recorded byte range: a positioned read,
/// never the whole file, so replay from the index stays one range scan
/// plus byte-range reads. The entry comes back as the file holds it.
pub fn read_entry_at(dir: &Path, offset: u64, bytes: u64) -> Result<Box<RawValue>> {
    let mut file = File::open(session_file_path(dir))?;
    file.seek(SeekFrom::Start(offset))?;
    let mut buffer = vec![0u8; bytes as usize];
    file.read_exact(&mut buffer)?;
    Ok(serde_json::from_slice(&buffer)?)
}
