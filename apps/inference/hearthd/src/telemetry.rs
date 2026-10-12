//! Usage data: the Server's identity and the person's Share usage data
//! switch, which covers the Server's usage events and the weekly
//! performance reports. The switch is on from the first start and stays as
//! the person set it across restarts. `<data>/telemetry/` holds the record,
//! the events not sent yet (`queue.jsonl`) and the last ones sent
//! (`sent.jsonl`), each line the bytes it was queued as.
//!
//! The shapes mirror `packages/contract/src/telemetry.ts`.

use std::path::PathBuf;
use std::sync::Mutex;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;

use crate::reports::Report;
use crate::state::SharedState;

/// What `/local/telemetry` answers.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryState {
    pub sharing: bool,
    pub server_id: String,
    /// The events not sent yet, newest first.
    pub queue: Vec<Box<RawValue>>,
    /// The last events sent, newest first, exactly as they left.
    pub sent: Vec<Box<RawValue>>,
    pub next_report: Option<Report>,
    pub sent_reports: Vec<Report>,
}

/// `<data>/telemetry/server.json`.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Record {
    /// A random UUID made at the first start, never the iroh key.
    server_id: String,
    sharing: bool,
    /// The installation of this computer's desktop client, once it told
    /// the Server.
    #[serde(skip_serializing_if = "Option::is_none")]
    installation_id: Option<String>,
    /// The version that ran last.
    version: String,
}

pub struct Telemetry {
    record: Mutex<Record>,
}

pub fn dir() -> PathBuf {
    crate::paths::data_dir().join("telemetry")
}

fn record_file() -> PathBuf {
    dir().join("server.json")
}

fn queue_file() -> PathBuf {
    dir().join("queue.jsonl")
}

fn sent_file() -> PathBuf {
    dir().join("sent.jsonl")
}

const VERSION: &str = env!("CARGO_PKG_VERSION");

impl Telemetry {
    /// The record, made at the first start with a new Server id and the
    /// switch on. The weekly reports follow the switch.
    pub fn open() -> Result<Telemetry> {
        std::fs::create_dir_all(dir())?;
        let path = record_file();
        let mut record = match std::fs::read(&path) {
            Ok(bytes) => serde_json::from_slice::<Record>(&bytes)
                .with_context(|| format!("reading {}", path.display()))?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Record {
                server_id: uuid::Uuid::new_v4().to_string(),
                sharing: true,
                installation_id: None,
                version: VERSION.to_owned(),
            },
            Err(e) => return Err(e).with_context(|| format!("reading {}", path.display())),
        };
        record.version = VERSION.to_owned();
        crate::atomic::write_json(&path, &record)?;
        crate::reports::follow(record.sharing)?;
        Ok(Telemetry {
            record: Mutex::new(record),
        })
    }

    pub fn server_id(&self) -> String {
        self.record.lock().unwrap().server_id.clone()
    }

    pub fn sharing(&self) -> bool {
        self.record.lock().unwrap().sharing
    }

    fn change(&self, edit: impl FnOnce(&mut Record)) -> Result<()> {
        let mut record = self.record.lock().unwrap();
        let mut changed = record.clone();
        edit(&mut changed);
        crate::atomic::write_json(&record_file(), &changed)?;
        *record = changed;
        Ok(())
    }
}

/// The lines of a JSON Lines file that parse, newest first.
fn lines(path: &std::path::Path) -> Vec<Box<RawValue>> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    text.lines()
        .rev()
        .filter_map(|line| serde_json::from_str(line).ok())
        .collect()
}

pub fn state(state: &SharedState) -> TelemetryState {
    TelemetryState {
        sharing: state.telemetry.sharing(),
        server_id: state.telemetry.server_id(),
        queue: lines(&queue_file()),
        sent: lines(&sent_file()),
        next_report: crate::reports::next(state),
        sent_reports: crate::reports::sent(),
    }
}

/// Turns the switch on from now, or off: off deletes the events not sent
/// yet and a weekly report not sent yet.
pub async fn share(state: &SharedState, on: bool) -> Result<TelemetryState> {
    {
        let _turn = state.reports.lock().await;
        state.telemetry.change(|record| record.sharing = on)?;
        crate::reports::follow(on)?;
        if !on {
            match std::fs::remove_file(queue_file()) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.into()),
                _ => {}
            }
        }
    }
    Ok(self::state(state))
}

/// Keeps the installation id this computer's desktop client told.
pub fn tell_installation(state: &SharedState, installation_id: uuid::Uuid) -> Result<()> {
    state
        .telemetry
        .change(|record| record.installation_id = Some(installation_id.to_string()))
}
