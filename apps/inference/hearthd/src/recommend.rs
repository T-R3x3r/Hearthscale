//! The models Hearthscale's api recommends for this computer. The Server asks
//! with the computer's memory and the runtimes it has, and keeps the last answer
//! on disk, so a computer that went offline keeps what it was told. The rows of
//! the answer are offers in the library, each with the exact files it takes. A
//! Server that never had an answer offers nothing and says so in words.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, RwLock};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::contract::{ControlEvent, FirstInstall, ModelLicense, Recommendations};
use crate::library::ModelRecord;
use crate::state::SharedState;

/// How long an answer holds before the Server asks again.
const HOLDS: Duration = Duration::from_secs(24 * 60 * 60);
/// How long the Server waits after a question that got no answer.
const AFTER_FAILURE: Duration = Duration::from_secs(5 * 60);
/// How often the Server checks whether it should ask, with no answer yet and
/// with one.
const LOOK_WITHOUT: Duration = Duration::from_secs(5);
const LOOK_WITH: Duration = Duration::from_secs(60);
const ANSWER: Duration = Duration::from_secs(20);

const NO_ANSWER: &str =
    "The recommended models could not be read. Check this device's connection, or search for a model in Explore.";

/// The computer as the question states it.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Computer {
    pub system_mib: u64,
    pub graphics_mib: u64,
    pub shared_memory: bool,
    pub runtimes: Vec<String>,
}

/// A file models of one family usually load for one role, pinned to a revision,
/// which a download page offers where a model's repository leaves the role open.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsualPart {
    pub family: String,
    pub role: String,
    pub repo: String,
    pub path: String,
    pub revision: String,
    pub size_bytes: u64,
    pub sha256: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub license: Option<ModelLicense>,
}

/// The answer on the wire: a row this Server cannot read leaves the others.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Answered {
    version: String,
    kinds: BTreeMap<String, Vec<serde_json::Value>>,
    first_install: Vec<FirstInstall>,
    usual_parts: Vec<UsualPart>,
}

/// The answer as the Server keeps it.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Kept {
    computer: Computer,
    asked_at: u64,
    version: String,
    kinds: BTreeMap<String, Vec<ModelRecord>>,
    first_install: Vec<FirstInstall>,
    usual_parts: Vec<UsualPart>,
}

#[derive(Default)]
pub struct Recommender {
    kept: RwLock<Option<Kept>>,
    problem: Mutex<Option<String>>,
    asking: AtomicBool,
    /// When the last question got no answer.
    failed_at: Mutex<Option<Instant>>,
    /// One question at a time.
    turn: tokio::sync::Mutex<()>,
}

/// Hearthscale's api, unless `HEARTHSCALE_MODELS_API` names one that answers
/// this question alone.
fn api() -> String {
    std::env::var("HEARTHSCALE_MODELS_API").unwrap_or_else(|_| crate::link::api_base())
}

fn file() -> PathBuf {
    crate::paths::data_dir().join("recommended-models.json")
}

impl Recommender {
    /// What the last answer left on disk; a file that does not read counts as
    /// no answer, and the next question writes it again.
    pub fn load() -> Self {
        let kept = std::fs::read(file()).ok().and_then(|bytes| {
            serde_json::from_slice::<Kept>(&bytes)
                .inspect_err(|error| tracing::warn!("Reading the recommended models: {error}"))
                .ok()
        });
        Self {
            kept: RwLock::new(kept),
            ..Default::default()
        }
    }

    /// Every row of the answer, each kind's best first.
    pub fn rows(&self) -> Vec<ModelRecord> {
        self.kept
            .read()
            .unwrap()
            .iter()
            .flat_map(|kept| kept.kinds.values().flatten().cloned())
            .collect()
    }

    pub fn ids(&self) -> Vec<String> {
        self.rows().into_iter().map(|row| row.id).collect()
    }

    /// The row of the answer with this id.
    pub fn offer(&self, id: &str) -> Option<ModelRecord> {
        self.rows().into_iter().find(|row| row.id == id)
    }

    /// The version of the data behind the answer; empty with no answer.
    pub fn version(&self) -> String {
        self.kept
            .read()
            .unwrap()
            .as_ref()
            .map_or_else(String::new, |kept| kept.version.clone())
    }

    pub fn first_install(&self) -> Vec<FirstInstall> {
        self.kept
            .read()
            .unwrap()
            .as_ref()
            .map_or_else(Vec::new, |kept| kept.first_install.clone())
    }

    pub fn usual_parts(&self) -> Vec<UsualPart> {
        self.kept
            .read()
            .unwrap()
            .as_ref()
            .map_or_else(Vec::new, |kept| kept.usual_parts.clone())
    }

    pub fn document(&self) -> Recommendations {
        let kept = self.kept.read().unwrap();
        Recommendations {
            answered: kept.is_some(),
            asking: self.asking.load(Ordering::Acquire),
            problem: self.problem.lock().unwrap().clone(),
            ranked: kept
                .iter()
                .flat_map(|kept| &kept.kinds)
                .map(|(kind, rows)| {
                    (
                        kind.clone(),
                        rows.iter().map(|row| row.id.clone()).collect(),
                    )
                })
                .collect(),
            first_install: kept
                .as_ref()
                .map_or_else(Vec::new, |kept| kept.first_install.clone()),
        }
    }

    /// Whether the Server should ask now: it never had an answer, the last one
    /// is old, or the computer changed since, and no failure is fresh.
    fn due(&self, computer: &Computer) -> bool {
        if self
            .failed_at
            .lock()
            .unwrap()
            .is_some_and(|at| at.elapsed() < AFTER_FAILURE)
        {
            return false;
        }
        self.kept.read().unwrap().as_ref().is_none_or(|kept| {
            kept.computer != *computer
                || crate::clock::unix_millis().saturating_sub(kept.asked_at)
                    > HOLDS.as_millis() as u64
        })
    }
}

/// The computer as the Server measures it now, with the runtimes of its own
/// system. A Mac's one memory serves the processor and the graphics device alike. An integrated graphics device counts
/// for nothing elsewhere: it gives a model no more speed than the processor.
pub fn computer_of(state: &SharedState) -> Computer {
    let (devices, mut runtimes) = {
        let engines = state.engines.lock().unwrap();
        let runtimes: Vec<String> = engines
            .rows
            .iter()
            .filter(|row| crate::engines::ensure_host(&row.spec).is_ok())
            .map(|row| row.spec.engine.clone())
            .collect();
        (engines.devices.clone(), runtimes)
    };
    runtimes.sort();
    runtimes.dedup();
    let snapshot = crate::memory::probe::snapshot(&devices);
    let shared_memory = cfg!(target_os = "macos");
    let graphics_mib = if shared_memory {
        snapshot.system.total_mib
    } else {
        snapshot
            .devices
            .iter()
            .filter(|device| !device.unified)
            .map(|device| device.total_mib)
            .max()
            .unwrap_or(0)
    };
    Computer {
        system_mib: snapshot.system.total_mib,
        graphics_mib,
        shared_memory,
        runtimes,
    }
}

async fn question(state: &SharedState, computer: &Computer) -> Result<Kept> {
    let response = state
        .http
        .post(format!("{}/api/models/recommend", api()))
        .json(computer)
        .timeout(ANSWER)
        .send()
        .await?
        .error_for_status()?;
    let answer: Answered = response.json().await.context("the answer does not read")?;
    let kinds = answer
        .kinds
        .into_iter()
        .map(|(kind, rows)| {
            let rows = rows
                .into_iter()
                .filter_map(|row| {
                    let parsed = serde_json::from_value::<ModelRecord>(row)
                        .map_err(anyhow::Error::from)
                        .and_then(|record| crate::library::validate(&record).map(|()| record));
                    parsed
                        .inspect_err(|error| {
                            tracing::warn!("A recommended model does not read: {error:#}")
                        })
                        .ok()
                })
                .collect();
            (kind, rows)
        })
        .collect();
    Ok(Kept {
        computer: computer.clone(),
        asked_at: crate::clock::unix_millis(),
        version: answer.version,
        kinds,
        first_install: answer.first_install,
        usual_parts: answer.usual_parts,
    })
}

/// Asks the api and keeps the answer, in memory and, where the data folder
/// takes it, on disk. No answer leaves the last one in place, with the words
/// of why beside it.
pub async fn ask(state: &SharedState) -> Result<()> {
    let recommender = &state.recommended;
    let _turn = recommender.turn.lock().await;
    recommender.asking.store(true, Ordering::Release);
    state.events.control(ControlEvent::CatalogChanged);
    let computer = computer_of(state);
    let answer = question(state, &computer).await;
    recommender.asking.store(false, Ordering::Release);
    let kept = match answer {
        Ok(kept) => kept,
        Err(error) => {
            tracing::warn!("Asking for the recommended models: {error:#}");
            *recommender.failed_at.lock().unwrap() = Some(Instant::now());
            *recommender.problem.lock().unwrap() = Some(NO_ANSWER.to_owned());
            state.events.control(ControlEvent::CatalogChanged);
            return Err(error);
        }
    };
    if let Err(error) = crate::atomic::write_json(&file(), &kept) {
        tracing::warn!("Keeping the recommended models on disk: {error:#}");
    }
    *recommender.kept.write().unwrap() = Some(kept);
    *recommender.failed_at.lock().unwrap() = None;
    *recommender.problem.lock().unwrap() = None;
    tokio::task::block_in_place(|| state.reload_library())?;
    state.events.control(ControlEvent::CatalogChanged);
    Ok(())
}

/// Asks once the runtimes settled, and again when the answer is old or the
/// computer changed.
pub async fn watch(state: SharedState) {
    loop {
        let installing = state.engines.lock().unwrap().installing();
        if !installing && state.recommended.due(&computer_of(&state)) {
            // `ask` logs its own failure, and the next look tries again.
            let _ = ask(&state).await;
        }
        let answered = state.recommended.kept.read().unwrap().is_some();
        tokio::time::sleep(if answered { LOOK_WITH } else { LOOK_WITHOUT }).await;
    }
}
