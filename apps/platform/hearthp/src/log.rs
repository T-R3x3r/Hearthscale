//! The daemon's local log under `<data>/logs`, one line per event, grouped
//! by month and day: the daemon's own events, and the lines an app's
//! backend, its programs and its servers write. `hearthscale logs` follows
//! it. The log stays on this computer, and there is no crash reporter.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use ports::{Log, LogLevel};
use store::clock::now_iso;

pub struct LocalLog {
    root: PathBuf,
    /// Held while a line is written, so lines never interleave.
    writing: Mutex<()>,
}

impl LocalLog {
    pub fn new(root: &Path) -> LocalLog {
        LocalLog {
            root: root.to_path_buf(),
            writing: Mutex::new(()),
        }
    }
}

/// The file of the day a moment of `now_iso` falls on, under the log's
/// root.
pub fn day_file(root: &Path, now: &str) -> PathBuf {
    root.join(&now[..7]).join(format!("{}.log", &now[..10]))
}

impl Log for LocalLog {
    /// Appends one line; a write that fails is dropped, because the log is
    /// never a reason to stop the daemon.
    fn write(&self, source: &str, level: LogLevel, message: &str) {
        let now = now_iso();
        let file = day_file(&self.root, &now);
        let level = match level {
            LogLevel::Info => "INFO",
            LogLevel::Warn => "WARN",
            LogLevel::Error => "ERROR",
        };
        let line = format!("{now} {level:<5} [{source}] {message}\n");
        let _held = self.writing.lock().unwrap_or_else(|e| e.into_inner());
        let _ = file
            .parent()
            .map_or(Ok(()), fs::create_dir_all)
            .and_then(|()| OpenOptions::new().append(true).create(true).open(&file))
            .and_then(|mut f| f.write_all(line.as_bytes()));
    }
}
