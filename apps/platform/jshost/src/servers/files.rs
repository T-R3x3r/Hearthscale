//! The file operations of a server's `fs`, on the paths it sees, each
//! refused or failed in Node's words on that path, never on the real one.
//! The files it opens are kept here by number until it closes them or
//! ends.

use std::collections::HashMap;
use std::fs::{File, Metadata, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::Deserialize;
use serde_json::{Value, json};
use toolkit::files::node_words;
use toolkit::locked;

use super::folders::{Folders, Reach};
use crate::worker::Answer;

/// The most bytes one read of an open file answers.
const READ_MAX: usize = 16 * 1024 * 1024;

#[derive(Default)]
pub(super) struct Files {
    next: AtomicU64,
    open: Mutex<HashMap<u64, Arc<Mutex<File>>>>,
}

/// What a file is opened for, as the prelude reads Node's flags.
#[derive(Deserialize)]
struct Flags {
    #[serde(default)]
    read: bool,
    #[serde(default)]
    write: bool,
    #[serde(default)]
    append: bool,
    #[serde(default)]
    create: bool,
    #[serde(default)]
    truncate: bool,
    #[serde(default)]
    exclusive: bool,
}

fn text<'a>(params: &'a Value, name: &str) -> Result<&'a str, String> {
    params
        .get(name)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("\"{name}\" is a string"))
}

fn flag(params: &Value, name: &str) -> bool {
    params.get(name).and_then(Value::as_bool) == Some(true)
}

/// The bytes a write carries: `text` as it is, or `data` as base64.
fn bytes(params: &Value) -> Result<Vec<u8>, String> {
    if let Some(text) = params.get("text").and_then(Value::as_str) {
        return Ok(text.as_bytes().to_vec());
    }
    STANDARD
        .decode(text(params, "data")?)
        .map_err(|_| "the data is not base64".to_string())
}

/// A failure on an open file, which has no path to name.
fn unnamed(e: &io::Error, syscall: &str) -> String {
    format!("{e}, {syscall}")
}

fn millis(time: io::Result<SystemTime>) -> f64 {
    time.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0.0, |d| d.as_secs_f64() * 1000.0)
}

fn kind_of(file_type: std::fs::FileType) -> &'static str {
    if file_type.is_symlink() {
        "link"
    } else if file_type.is_dir() {
        "dir"
    } else if file_type.is_file() {
        "file"
    } else {
        "other"
    }
}

/// A file's stats as the prelude's `Stats` reads them.
fn stats(meta: &Metadata) -> Value {
    let kind = kind_of(meta.file_type());
    let format = match kind {
        "dir" => 0o040_000,
        "link" => 0o120_000,
        _ => 0o100_000,
    };
    let permissions = if meta.permissions().readonly() {
        0o444
    } else {
        0o666
    };
    let modified = millis(meta.modified());
    json!({
        "kind": kind,
        "size": meta.len(),
        "mode": format | permissions,
        "mtimeMs": modified,
        "atimeMs": millis(meta.accessed()),
        "ctimeMs": modified,
        "birthtimeMs": millis(meta.created()),
    })
}

impl Files {
    /// One operation of `fs`, by the name the prelude asks for.
    pub fn operate(&self, folders: &Folders, operation: &str, params: &Value) -> Answer {
        match operation {
            "read" => read(folders, params),
            "write" => write(folders, params),
            "mkdir" => mkdir(folders, params),
            "rename" => rename(folders, params),
            "rm" => remove(folders, params),
            "unlink" => {
                let path = text(params, "path")?;
                let real = folders.locate(path, Reach::Write, false, "unlink")?;
                std::fs::remove_file(&real)
                    .map_err(|e| node_words(&e, "unlink", Path::new(path)))?;
                Ok(Value::Null)
            }
            "rmdir" => {
                let path = text(params, "path")?;
                let real = folders.locate(path, Reach::Write, false, "rmdir")?;
                if folders.is_data(&real) {
                    return Err(super::folders::denied("rmdir", path));
                }
                std::fs::remove_dir(&real).map_err(|e| node_words(&e, "rmdir", Path::new(path)))?;
                Ok(Value::Null)
            }
            "stat" => {
                let path = text(params, "path")?;
                let follow = flag(params, "follow");
                let syscall = if follow { "stat" } else { "lstat" };
                let real = folders.locate(path, Reach::Read, follow, syscall)?;
                let meta = if follow {
                    std::fs::metadata(&real)
                } else {
                    std::fs::symlink_metadata(&real)
                };
                Ok(stats(
                    &meta.map_err(|e| node_words(&e, syscall, Path::new(path)))?,
                ))
            }
            "readdir" => {
                let path = text(params, "path")?;
                let real = folders.locate(path, Reach::Read, true, "scandir")?;
                let words = |e: io::Error| node_words(&e, "scandir", Path::new(path));
                let mut entries = Vec::new();
                for entry in std::fs::read_dir(&real).map_err(words)? {
                    let entry = entry.map_err(words)?;
                    let kind = entry.file_type().map_or("other", kind_of);
                    entries
                        .push(json!({ "name": entry.file_name().to_string_lossy(), "kind": kind }));
                }
                Ok(Value::Array(entries))
            }
            "access" => {
                let path = text(params, "path")?;
                let reach = if flag(params, "write") {
                    Reach::Write
                } else {
                    Reach::Read
                };
                let real = folders.locate(path, reach, true, "access")?;
                std::fs::metadata(&real).map_err(|e| node_words(&e, "access", Path::new(path)))?;
                Ok(Value::Null)
            }
            "open" => self.open(folders, params),
            "fread" => {
                let file = self.file(params, "read")?;
                let length = params
                    .get("length")
                    .and_then(Value::as_u64)
                    .map_or(0, |n| usize::try_from(n).unwrap_or(READ_MAX))
                    .min(READ_MAX);
                let mut file = locked(&file);
                seek(&mut file, params)?;
                let mut buffer = vec![0; length];
                let mut filled = 0;
                while filled < length {
                    match file.read(&mut buffer[filled..]) {
                        Ok(0) => break,
                        Ok(n) => filled += n,
                        Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
                        Err(e) => return Err(unnamed(&e, "read")),
                    }
                }
                buffer.truncate(filled);
                Ok(json!({ "data": STANDARD.encode(buffer) }))
            }
            "fwrite" => {
                let file = self.file(params, "write")?;
                let data = bytes(params)?;
                let mut file = locked(&file);
                seek(&mut file, params)?;
                file.write_all(&data).map_err(|e| unnamed(&e, "write"))?;
                Ok(json!({ "written": data.len() }))
            }
            "fstat" => {
                let file = self.file(params, "fstat")?;
                let meta = locked(&file).metadata().map_err(|e| unnamed(&e, "fstat"))?;
                Ok(stats(&meta))
            }
            "close" => {
                let fd = params.get("fd").and_then(Value::as_u64).unwrap_or_default();
                locked(&self.open)
                    .remove(&fd)
                    .map(|_| Value::Null)
                    .ok_or_else(|| "EBADF: bad file descriptor, close".to_string())
            }
            other => Err(format!("capability.denied: no method fs.{other}")),
        }
    }

    fn open(&self, folders: &Folders, params: &Value) -> Answer {
        let path = text(params, "path")?;
        let flags: Flags = serde_json::from_value(params.get("flags").cloned().unwrap_or_default())
            .map_err(|e| e.to_string())?;
        let writes = flags.write || flags.append || flags.create || flags.truncate;
        let reach = if writes { Reach::Write } else { Reach::Read };
        let real = folders.locate(path, reach, true, "open")?;
        let mut options = OpenOptions::new();
        options
            .read(flags.read || !writes)
            .write(flags.write)
            .append(flags.append)
            .truncate(flags.truncate);
        if flags.exclusive {
            options.create_new(true);
        } else {
            options.create(flags.create);
        }
        let file = options
            .open(&real)
            .map_err(|e| node_words(&e, "open", Path::new(path)))?;
        let fd = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        locked(&self.open).insert(fd, Arc::new(Mutex::new(file)));
        Ok(json!({ "fd": fd }))
    }

    fn file(&self, params: &Value, syscall: &str) -> Result<Arc<Mutex<File>>, String> {
        let fd = params.get("fd").and_then(Value::as_u64).unwrap_or_default();
        locked(&self.open)
            .get(&fd)
            .cloned()
            .ok_or_else(|| format!("EBADF: bad file descriptor, {syscall}"))
    }

    /// Closes every file the server left open.
    pub fn close_all(&self) {
        locked(&self.open).clear();
    }
}

/// Moves to the position a read or a write names; none keeps the file's
/// own position.
fn seek(file: &mut File, params: &Value) -> Result<(), String> {
    if let Some(position) = params.get("position").and_then(Value::as_u64) {
        file.seek(SeekFrom::Start(position))
            .map_err(|e| unnamed(&e, "seek"))?;
    }
    Ok(())
}

fn read(folders: &Folders, params: &Value) -> Answer {
    let path = text(params, "path")?;
    let real = folders.locate(path, Reach::Read, true, "open")?;
    let words = |e: io::Error| node_words(&e, "open", Path::new(path));
    if std::fs::metadata(&real).map_err(words)?.is_dir() {
        return Err(node_words(
            &io::Error::from(io::ErrorKind::IsADirectory),
            "read",
            Path::new(path),
        ));
    }
    let data = std::fs::read(&real).map_err(words)?;
    Ok(if flag(params, "text") {
        json!({ "text": String::from_utf8_lossy(&data) })
    } else {
        json!({ "data": STANDARD.encode(data) })
    })
}

fn write(folders: &Folders, params: &Value) -> Answer {
    let path = text(params, "path")?;
    let real = folders.locate(path, Reach::Write, true, "open")?;
    let data = bytes(params)?;
    let flag = params.get("flag").and_then(Value::as_str).unwrap_or("w");
    let mut options = OpenOptions::new();
    if flag.starts_with('a') {
        options.append(true);
    } else {
        options.write(true).truncate(true);
    }
    if flag.contains('x') {
        options.create_new(true);
    } else {
        options.create(true);
    }
    let words = |e: io::Error| node_words(&e, "open", Path::new(path));
    let mut file = options.open(&real).map_err(words)?;
    file.write_all(&data).map_err(words)?;
    Ok(Value::Null)
}

fn mkdir(folders: &Folders, params: &Value) -> Answer {
    let path = text(params, "path")?;
    let real = folders.locate(path, Reach::Write, true, "mkdir")?;
    let made = if flag(params, "recursive") {
        std::fs::create_dir_all(&real)
    } else {
        std::fs::create_dir(&real)
    };
    made.map_err(|e| node_words(&e, "mkdir", Path::new(path)))?;
    Ok(Value::Null)
}

fn rename(folders: &Folders, params: &Value) -> Answer {
    let from = text(params, "from")?;
    let to = text(params, "to")?;
    let real_from = folders.locate(from, Reach::Write, false, "rename")?;
    let real_to = folders.locate(to, Reach::Write, false, "rename")?;
    if folders.is_data(&real_from) || folders.is_data(&real_to) {
        return Err(super::folders::denied("rename", from));
    }
    std::fs::rename(&real_from, &real_to).map_err(|e| node_words(&e, "rename", Path::new(from)))?;
    Ok(Value::Null)
}

fn remove(folders: &Folders, params: &Value) -> Answer {
    let path = text(params, "path")?;
    let real = folders.locate(path, Reach::Write, false, "rm")?;
    if folders.is_data(&real) {
        return Err(super::folders::denied("rm", path));
    }
    let meta = match std::fs::symlink_metadata(&real) {
        Ok(meta) => meta,
        Err(e) if e.kind() == io::ErrorKind::NotFound && flag(params, "force") => {
            return Ok(Value::Null);
        }
        Err(e) => return Err(node_words(&e, "lstat", Path::new(path))),
    };
    let removed = if meta.is_dir() {
        if !flag(params, "recursive") {
            return Err(format!(
                "ERR_FS_EISDIR: Path is a directory: rm returned EISDIR (is a directory) {path}"
            ));
        }
        std::fs::remove_dir_all(&real)
    } else {
        std::fs::remove_file(&real)
    };
    removed.map_err(|e| node_words(&e, "rm", Path::new(path)))?;
    Ok(Value::Null)
}
