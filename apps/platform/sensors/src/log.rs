//! The log of use: one JSON line for each capture and watch that started
//! or stopped, each read, each action and each refusal, in
//! `sensors.jsonl`. The file keeps the newest entries: past `MOST` lines it
//! is written again with the newest `KEPT`.

use std::collections::VecDeque;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

use contract::sensors::{Sensor, SensorAct, SensorLogEntry};
use store::clock::now_iso;
use toolkit::files::atomic_write;

/// The entries the person reads, and the file keeps after a rewrite.
const KEPT: usize = 500;
/// The lines the file grows to before it is written again.
const MOST: usize = 2000;

struct Held {
    newest: VecDeque<SensorLogEntry>,
    lines: usize,
}

pub(crate) struct UseLog {
    file: PathBuf,
    held: Mutex<Held>,
}

impl UseLog {
    /// The log in `file`; lines that do not parse are passed over.
    pub(crate) fn open(file: PathBuf) -> UseLog {
        let text = std::fs::read_to_string(&file).unwrap_or_default();
        let lines = text.lines().count();
        let mut newest: VecDeque<SensorLogEntry> = text
            .lines()
            .filter_map(|line| serde_json::from_str(line).ok())
            .collect();
        while newest.len() > KEPT {
            newest.pop_front();
        }
        UseLog {
            file,
            held: Mutex::new(Held { newest, lines }),
        }
    }

    pub(crate) fn record(&self, app: &str, sensor: Sensor, act: SensorAct, detail: Option<String>) {
        let entry = SensorLogEntry {
            at: now_iso(),
            app: app.into(),
            sensor,
            act,
            detail,
        };
        let Ok(line) = serde_json::to_string(&entry) else {
            return;
        };
        let mut held = self.held.lock().unwrap_or_else(|e| e.into_inner());
        held.newest.push_back(entry);
        if held.newest.len() > KEPT {
            held.newest.pop_front();
        }
        held.lines += 1;
        if held.lines > MOST {
            let text: String = held
                .newest
                .iter()
                .filter_map(|e| serde_json::to_string(e).ok())
                .map(|l| l + "\n")
                .collect();
            if atomic_write(&self.file, text.as_bytes()).is_ok() {
                held.lines = held.newest.len();
            }
            return;
        }
        let appended = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.file)
            .and_then(|mut file| writeln!(file, "{line}"));
        if appended.is_err() {
            held.lines -= 1;
        }
    }

    /// The newest entries, oldest first.
    pub(crate) fn newest(&self) -> Vec<SensorLogEntry> {
        let held = self.held.lock().unwrap_or_else(|e| e.into_inner());
        held.newest.iter().cloned().collect()
    }
}
