//! The log of use: one JSON line for each capture and watch that started
//! or stopped, each read, each action and each refusal, in
//! `sensors.jsonl`. The starts and stops are kept apart from the rest, so
//! no number of reads and actions pushes them out: the person reads the
//! newest `KEPT` of each, and past `MOST` lines the file is written again
//! with them.

use std::collections::VecDeque;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

use contract::sensors::{Sensor, SensorAct, SensorLogEntry};
use store::clock::now_iso;
use toolkit::files::atomic_write;

/// The entries of each part the person reads, and the file keeps after a
/// rewrite.
const KEPT: usize = 500;
/// The lines the file grows to before it is written again.
const MOST: usize = 2000;

#[derive(Default)]
struct Held {
    /// The newest starts and stops, each by its place in the log.
    marks: VecDeque<(u64, SensorLogEntry)>,
    /// The newest reads, actions and refusals, each by its place.
    rest: VecDeque<(u64, SensorLogEntry)>,
    next: u64,
    lines: usize,
}

impl Held {
    fn keep(&mut self, entry: SensorLogEntry) {
        let place = self.next;
        self.next += 1;
        let part = match entry.act {
            SensorAct::Started | SensorAct::Stopped => &mut self.marks,
            SensorAct::Read | SensorAct::Acted | SensorAct::Refused => &mut self.rest,
        };
        part.push_back((place, entry));
        if part.len() > KEPT {
            part.pop_front();
        }
    }

    /// Both parts, oldest first.
    fn newest(&self) -> Vec<&SensorLogEntry> {
        let mut all: Vec<&(u64, SensorLogEntry)> = self.marks.iter().chain(&self.rest).collect();
        all.sort_unstable_by_key(|(place, _)| *place);
        all.into_iter().map(|(_, entry)| entry).collect()
    }
}

pub(crate) struct UseLog {
    file: PathBuf,
    held: Mutex<Held>,
}

impl UseLog {
    /// The log in `file`; lines that do not parse are passed over.
    pub(crate) fn open(file: PathBuf) -> UseLog {
        let text = std::fs::read_to_string(&file).unwrap_or_default();
        let mut held = Held::default();
        for entry in text
            .lines()
            .filter_map(|line| serde_json::from_str(line).ok())
        {
            held.keep(entry);
        }
        held.lines = text.lines().count();
        UseLog {
            file,
            held: Mutex::new(held),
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
        held.keep(entry);
        held.lines += 1;
        if held.lines > MOST {
            let newest = held.newest();
            let text: String = newest
                .iter()
                .filter_map(|e| serde_json::to_string(e).ok())
                .map(|l| l + "\n")
                .collect();
            let kept = newest.len();
            if atomic_write(&self.file, text.as_bytes()).is_ok() {
                held.lines = kept;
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
        held.newest().into_iter().cloned().collect()
    }
}
