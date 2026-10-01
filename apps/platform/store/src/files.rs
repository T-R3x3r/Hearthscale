//! Writing the platform's own files so a crash leaves the old content or
//! the new, never a torn one.

use std::fs::{self, File};
use std::io;
use std::path::Path;

use crate::ids::random_hex;

/// Writes a sibling temp file, then renames it over the target; a rename
/// that fails leaves no temp file behind.
pub fn atomic_write(target: &Path, data: &[u8]) -> io::Result<()> {
    let name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let temp = target.with_file_name(format!(".{name}.{}.tmp", random_hex(4)));
    fs::write(&temp, data)?;
    fs::rename(&temp, target).inspect_err(|_| {
        let _ = fs::remove_file(&temp);
    })
}

/// Fsyncs a folder, so a file created or renamed in it stays after a
/// crash. Windows refuses a folder handle; the file's own fsync stands.
pub fn sync_folder(dir: &Path) {
    if let Ok(folder) = File::open(dir) {
        let _ = folder.sync_all();
    }
}
