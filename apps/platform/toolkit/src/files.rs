//! Writing the platform's own files so a crash leaves the old content or
//! the new, never a torn one.

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

use crate::ids::random_hex;

/// Writes a sibling temp file, then renames it over the target; a failure
/// leaves the target as it was and no temp file behind.
pub fn atomic_write(target: &Path, data: &[u8]) -> io::Result<()> {
    write_beside(target, false, |file| file.write_all(data))
}

/// Writes as `atomic_write` does, with what `fill` writes into the temp
/// file as the content.
pub fn atomic_write_with(
    target: &Path,
    fill: impl FnOnce(&mut File) -> io::Result<()>,
) -> io::Result<()> {
    write_beside(target, false, fill)
}

/// Writes as `atomic_write` does, with the content and the rename on the
/// disk before it answers, so a power loss leaves the old content or the
/// new.
pub fn durable_write(target: &Path, data: &[u8]) -> io::Result<()> {
    write_beside(target, true, |file| file.write_all(data))
}

fn write_beside(
    target: &Path,
    durable: bool,
    fill: impl FnOnce(&mut File) -> io::Result<()>,
) -> io::Result<()> {
    let name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let temp = target.with_file_name(format!(".{name}.{}.tmp", random_hex(4)));
    let written = (|| {
        let mut file = File::create(&temp)?;
        fill(&mut file)?;
        if durable {
            file.sync_all()?;
        }
        drop(file);
        fs::rename(&temp, target)
    })();
    if let Err(e) = written {
        let _ = fs::remove_file(&temp);
        return Err(e);
    }
    if durable && let Some(folder) = target.parent() {
        sync_folder(folder);
    }
    Ok(())
}

/// The words of a folder where a file was asked for.
pub const NOT_A_FILE: &str = "This is a folder, not a file.";

/// What a panel reads: a folder or a file.
#[derive(Clone, Copy)]
pub enum Kind {
    Folder,
    File,
}

impl Kind {
    fn word(self) -> &'static str {
        match self {
            Kind::Folder => "folder",
            Kind::File => "file",
        }
    }
}

/// A failed read of a folder or a file in a panel's words; a failure of
/// another kind keeps Node's words for it.
pub fn read_words(error: &io::Error, kind: Kind, syscall: &str, path: &Path) -> String {
    use io::ErrorKind::*;
    let what = kind.word();
    match error.kind() {
        NotFound => format!("This {what} does not exist."),
        NotADirectory => "This is a file, not a folder.".into(),
        IsADirectory => NOT_A_FILE.into(),
        PermissionDenied => format!("You do not have permission to open this {what}."),
        ResourceBusy => format!("Another program is using this {what}."),
        _ => node_words(error, syscall, path),
    }
}

/// A failed file operation as one line with the error code first, such as
/// `ENOENT: no such file or directory, open 'C:\notes\a.md'`. A model and
/// an app's backend read these lines, so the shape stays the same for
/// every file tool.
pub fn node_words(error: &io::Error, syscall: &str, path: &Path) -> String {
    use io::ErrorKind::*;
    let (code, words) = match error.kind() {
        NotFound => ("ENOENT", "no such file or directory"),
        PermissionDenied => ("EPERM", "operation not permitted"),
        AlreadyExists => ("EEXIST", "file already exists"),
        IsADirectory => ("EISDIR", "illegal operation on a directory"),
        NotADirectory => ("ENOTDIR", "not a directory"),
        DirectoryNotEmpty => ("ENOTEMPTY", "directory not empty"),
        ResourceBusy => ("EBUSY", "resource busy or locked"),
        StorageFull => ("ENOSPC", "no space left on device"),
        _ => return format!("{error}, {syscall} '{}'", path.display()),
    };
    format!("{code}: {words}, {syscall} '{}'", path.display())
}

/// Fsyncs a folder, so a file created or renamed in it stays after a
/// crash. Windows refuses a folder handle; the file's own fsync stands.
pub fn sync_folder(dir: &Path) {
    if let Ok(folder) = File::open(dir) {
        let _ = folder.sync_all();
    }
}

/// The last lines of a capture within `max_bytes`, CRLF normalised first,
/// and whether any were left out.
pub fn clip_tail(raw: &str, max_bytes: usize) -> (String, bool) {
    let normal = raw.replace("\r\n", "\n");
    let lines: Vec<&str> = normal
        .strip_suffix('\n')
        .unwrap_or(&normal)
        .split('\n')
        .collect();
    let mut start = 0;
    let mut size = 0;
    for i in (0..lines.len()).rev() {
        size += lines[i].len() + 1;
        if size > max_bytes {
            start = i + 1;
            break;
        }
    }
    let count = lines.len();
    if start >= count {
        let last = lines[count - 1].as_bytes();
        let tail = String::from_utf8_lossy(&last[last.len().saturating_sub(max_bytes)..]);
        let kb = (max_bytes as f64 / 1000.0).round();
        return (
            format!(
                "{}\n\n[Showing the last {kb} KB of one output line of {count} lines.]",
                tail.trim_start_matches('\u{FFFD}')
            ),
            true,
        );
    }
    let text = lines[start..].join("\n");
    if start == 0 {
        return (text, false);
    }
    (
        format!(
            "{text}\n\n[Showing the last {} of {count} output lines.]",
            count - start
        ),
        true,
    )
}
