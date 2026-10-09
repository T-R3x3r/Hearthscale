//! `hearthscale logs [app]`: follows the daemon's local log, optionally
//! the lines of one app or one connector by its id, across midnight UTC.
//! It reads the files and needs no running daemon.

use std::io::Write;
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Duration;

use store::clock::now_iso;

use super::Outcome;
use super::terminal::printable;
use crate::log::day_file;

/// How often the log is read again.
const TICK: Duration = Duration::from_secs(1);

struct Tail {
    root: PathBuf,
    id: Option<String>,
    file: PathBuf,
    offset: usize,
}

impl Tail {
    /// Prints the whole lines written since the last read.
    fn read(&mut self) {
        let Ok(bytes) = std::fs::read(&self.file) else {
            return;
        };
        let end = bytes
            .iter()
            .rposition(|b| *b == b'\n')
            .map_or(0, |at| at + 1);
        if end <= self.offset {
            return;
        }
        let text = String::from_utf8_lossy(&bytes[self.offset..end]).into_owned();
        self.offset = end;
        let mut out = std::io::stdout().lock();
        for line in text.split('\n') {
            let shown = match &self.id {
                None => !line.is_empty(),
                Some(id) => {
                    !line.is_empty()
                        && (line.contains(&format!("[app:{id}]"))
                            || line.contains(&format!("[connector:{id}]")))
                }
            };
            if shown {
                let _ = writeln!(out, "{}", printable(line));
            }
        }
        let _ = out.flush();
    }

    /// The day's file is named on every read, so the tail moves to the new
    /// day's file with its first line.
    fn drain(&mut self) {
        self.read();
        let today = day_file(&self.root, &now_iso());
        if today == self.file {
            return;
        }
        self.file = today;
        self.offset = 0;
        self.read();
    }
}

pub async fn logs(data_root: PathBuf, id: Option<String>) -> Outcome {
    let root = data_root.join("logs");
    let mut tail = Tail {
        file: day_file(&root, &now_iso()),
        root,
        id: id.filter(|id| !id.is_empty()),
        offset: 0,
    };
    loop {
        tail.drain();
        tokio::select! {
            _ = tokio::signal::ctrl_c() => return Ok(ExitCode::SUCCESS),
            () = tokio::time::sleep(TICK) => {}
        }
    }
}
