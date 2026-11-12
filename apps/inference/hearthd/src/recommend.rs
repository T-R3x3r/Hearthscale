//! The models Hearthscale's api recommends for this computer. The Server asks
//! with the computer's memory and the runtimes it has, and keeps the last answer
//! on disk, so a computer that went offline keeps what it was told. The rows of
//! the answer are offers in the library, each with the exact files it takes. A
//! Server that never had an answer offers nothing and says so in words.
//!
//! The api ranks by the files' sizes alone. A chat row is offered only once
//! this computer's own planning holds it with the context the shell's turns
//! ask: the answer's figure, or more where the platform asked more of this
//! Server. The selected build's fit tool reads the row's header from the Hub,
//! and the broker plans the load with nothing else in memory, as it plans a
//! real one. A row that fails gives its place to the next one.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::contract::{ControlEvent, FirstInstall, ModelLicense, Recommendations};
use crate::library::ModelRecord;
use crate::state::{AppState, SharedState};

/// How long an answer holds before the Server asks again.
const HOLDS: Duration = Duration::from_secs(24 * 60 * 60);
/// How long the Server waits after a question that got no answer, or whose
/// chat rows it could not check.
const AFTER_FAILURE: Duration = Duration::from_secs(5 * 60);
/// How often the Server checks whether it should ask, with no answer yet and
/// with one.
const LOOK_WITHOUT: Duration = Duration::from_secs(5);
const LOOK_WITH: Duration = Duration::from_secs(60);
const ANSWER: Duration = Duration::from_secs(20);

/// The kind whose rows must hold the shell's turns.
const CHAT: &str = "chat";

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
    kinds: BTreeMap<String, Vec<serde_json::Value>>,
    first_install: Vec<FirstInstall>,
    usual_parts: Vec<UsualPart>,
    context_tokens: u32,
}

/// One chat row's check: what it weighed, and whether this computer holds it.
#[derive(Clone, Serialize, Deserialize)]
struct Check {
    key: String,
    holds: bool,
}

/// The answer as the Server keeps it.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Kept {
    computer: Computer,
    asked_at: u64,
    kinds: BTreeMap<String, Vec<ModelRecord>>,
    first_install: Vec<FirstInstall>,
    usual_parts: Vec<UsualPart>,
    /// The context a chat model must hold, in tokens, as the answer states it.
    context_tokens: u32,
    /// Each chat row's check, by the row's id; a row with none is not offered.
    checks: BTreeMap<String, Check>,
}

impl Kept {
    /// Whether a row is offered: a chat row only once its check passed.
    fn offered(&self, kind: &str, row: &ModelRecord) -> bool {
        kind != CHAT || self.checks.get(&row.id).is_some_and(|check| check.holds)
    }

    /// Each kind's offered rows, best first.
    fn rows(&self) -> impl Iterator<Item = (&String, Vec<&ModelRecord>)> {
        self.kinds.iter().map(|(kind, rows)| {
            (
                kind,
                rows.iter().filter(|row| self.offered(kind, row)).collect(),
            )
        })
    }

    /// The first install's models, a chat row that is not offered replaced by
    /// the best chat row that is, or left out where none is.
    fn first_install(&self) -> Vec<FirstInstall> {
        let chat = self.kinds.get(CHAT).map(Vec::as_slice).unwrap_or_default();
        let next = chat.iter().find(|row| self.offered(CHAT, row));
        self.first_install
            .iter()
            .filter_map(|offer| {
                let held = chat.iter().any(|row| row.id == offer.id);
                if !held || self.checks.get(&offer.id).is_some_and(|check| check.holds) {
                    return Some(offer.clone());
                }
                next.map(|row| FirstInstall {
                    id: row.id.clone(),
                    ..offer.clone()
                })
            })
            .collect()
    }

    /// Whether a chat row has no check yet: one that could not be read.
    fn unchecked(&self) -> bool {
        self.kinds
            .get(CHAT)
            .into_iter()
            .flatten()
            .any(|row| !self.checks.contains_key(&row.id))
    }
}

#[derive(Default)]
pub struct Recommender {
    kept: RwLock<Option<Kept>>,
    problem: Mutex<Option<String>>,
    /// The most context, in tokens, the platform has asked of this Server in
    /// any request.
    heard: Mutex<u32>,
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

fn heard_file() -> PathBuf {
    crate::paths::data_dir().join("asked-context.json")
}

impl Recommender {
    /// What the last answer and the platform's requests left on disk; a file
    /// that does not read counts as none, and the next question writes it
    /// again.
    pub fn load() -> Self {
        let kept = std::fs::read(file()).ok().and_then(|bytes| {
            serde_json::from_slice::<Kept>(&bytes)
                .inspect_err(|error| tracing::warn!("Reading the recommended models: {error}"))
                .ok()
        });
        let heard = std::fs::read(heard_file())
            .ok()
            .and_then(|bytes| serde_json::from_slice::<u32>(&bytes).ok())
            .unwrap_or(0);
        Self {
            kept: RwLock::new(kept),
            heard: Mutex::new(heard),
            ..Default::default()
        }
    }

    /// Every offered row of the answer, each kind's best first.
    pub fn rows(&self) -> Vec<ModelRecord> {
        self.kept
            .read()
            .unwrap()
            .iter()
            .flat_map(|kept| {
                kept.rows()
                    .flat_map(|(_, rows)| rows.into_iter().cloned())
                    .collect::<Vec<_>>()
            })
            .collect()
    }

    pub fn ids(&self) -> Vec<String> {
        self.rows().into_iter().map(|row| row.id).collect()
    }

    /// The offered row of the answer with this id.
    pub fn offer(&self, id: &str) -> Option<ModelRecord> {
        self.rows().into_iter().find(|row| row.id == id)
    }

    pub fn first_install(&self) -> Vec<FirstInstall> {
        self.kept
            .read()
            .unwrap()
            .as_ref()
            .map_or_else(Vec::new, Kept::first_install)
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
            problem: self.problem.lock().unwrap().clone(),
            ranked: kept
                .iter()
                .flat_map(|kept| kept.rows().collect::<Vec<_>>())
                .map(|(kind, rows)| {
                    (
                        kind.clone(),
                        rows.into_iter().map(|row| row.id.clone()).collect(),
                    )
                })
                .collect(),
            first_install: kept.as_ref().map_or_else(Vec::new, Kept::first_install),
        }
    }

    /// Keeps the context a request asked, where it is more than any before,
    /// and checks the chat rows again against it.
    pub fn hear(&self, state: &Arc<AppState>, tokens: u32) {
        {
            let mut heard = self.heard.lock().unwrap();
            if tokens <= *heard {
                return;
            }
            *heard = tokens;
            if let Err(error) = crate::atomic::write_json(&heard_file(), &tokens) {
                tracing::warn!("Keeping the asked context on disk: {error:#}");
            }
        }
        let state = state.clone();
        tokio::spawn(async move { recheck(&state).await });
    }

    /// Whether the Server should ask now: it never had an answer, the last one
    /// is old, the computer changed since, or a chat row could not be
    /// checked, and no failure is fresh.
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
                || kept.unchecked()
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
        kinds,
        first_install: answer.first_install,
        usual_parts: answer.usual_parts,
        context_tokens: answer.context_tokens,
        checks: BTreeMap::new(),
    })
}

/// What one check weighs: the row's files at their revisions, the context,
/// the build that plans the load and the computer.
fn check_key(row: &ModelRecord, context: u32, build: &str, computer: &Computer) -> String {
    let files: Vec<String> = row
        .files
        .iter()
        .map(|file| {
            let source = file.source.as_ref().unwrap_or(&row.source);
            format!("{}@{}/{}", source.repo, source.revision, file.path)
        })
        .collect();
    format!(
        "{context}\n{build}\n{} {} {}\n{}",
        computer.system_mib,
        computer.graphics_mib,
        computer.shared_memory,
        files.join("\n")
    )
}

/// Whether this computer holds `row` at `context` tokens by the rule of
/// `memory::holds_load`, whatever is free now and whatever limits the person
/// set. The selected build's fit tool reads the row's weights from their
/// headers, each file's rest a hole, and the broker's plan at that context
/// states what the load takes.
async fn holds(state: &SharedState, row: &ModelRecord, context: u32) -> Result<bool> {
    let (server, build, spacing) = {
        let engines = state.engines.lock().unwrap();
        (
            engines.selected_binary(&row.engine)?,
            engines
                .selected
                .get(&row.engine)
                .cloned()
                .unwrap_or_default(),
            engines
                .checkpoint_spacing(&row.engine)
                .context("the selected build publishes no spacing of its context checkpoints")?,
        )
    };
    let folder = tempfile::tempdir_in(crate::paths::data_dir())?;
    let mut weights = None;
    for file in row
        .files
        .iter()
        .filter(|file| matches!(file.part.as_str(), "weights" | "shard"))
    {
        let source = file.source.as_ref().unwrap_or(&row.source);
        let name = file.path.rsplit('/').next().unwrap_or(&file.path);
        let into = folder.path().join(name);
        crate::huggingface::header_file(
            &state.http,
            &source.repo,
            &source.revision,
            &file.path,
            file.size_bytes,
            &into,
        )
        .await?;
        weights.get_or_insert(into);
    }
    let weights = weights.context("the row names no weights")?;
    let config = crate::load::LoadConfig {
        context_length: Some(context),
        ..state.resolved_settings(row).load
    };
    let plan = state
        .plan_load(
            row,
            &config,
            Some(context),
            &[],
            None,
            &build,
            spacing,
            Some((&server, &weights)),
        )
        .await?;
    let limits = crate::memory::unlimited(&crate::memory::limits(&state.settings.read().unwrap()));
    Ok(crate::memory::holds_load(
        &plan.snapshot,
        &limits,
        &plan.planned.need,
    ))
}

/// Checks each chat row of `kept` against the context the shell's turns ask,
/// taking a check of the same row from `earlier` or `kept` where it weighed
/// the same. A row that could not be read is left unchecked.
async fn check(state: &SharedState, kept: &mut Kept, earlier: Option<&Kept>) {
    let context = kept
        .context_tokens
        .max(*state.recommended.heard.lock().unwrap());
    let known: Vec<Check> = kept
        .checks
        .values()
        .chain(
            earlier
                .into_iter()
                .flat_map(|earlier| earlier.checks.values()),
        )
        .cloned()
        .collect();
    let mut checks = BTreeMap::new();
    for row in kept.kinds.get(CHAT).into_iter().flatten() {
        let build = state
            .engines
            .lock()
            .unwrap()
            .selected
            .get(&row.engine)
            .cloned()
            .unwrap_or_default();
        let key = check_key(row, context, &build, &kept.computer);
        let found = known
            .iter()
            .find(|check| check.key == key)
            .map(|check| check.holds);
        let holds = match found {
            Some(holds) => Some(holds),
            None => match holds(state, row, context).await {
                Ok(holds) => {
                    tracing::info!(
                        "{} {} {} tokens of context on this computer",
                        row.id,
                        if holds { "holds" } else { "does not hold" },
                        context
                    );
                    Some(holds)
                }
                Err(error) => {
                    tracing::warn!("Checking {} on this computer: {error:#}", row.id);
                    None
                }
            },
        };
        if let Some(holds) = holds {
            checks.insert(row.id.clone(), Check { key, holds });
        }
    }
    kept.checks = checks;
}

/// Keeps a checked answer in memory and, where the data folder takes it, on
/// disk, and offers its rows.
fn keep(state: &SharedState, kept: Kept) {
    let recommender = &state.recommended;
    if let Err(error) = crate::atomic::write_json(&file(), &kept) {
        tracing::warn!("Keeping the recommended models on disk: {error:#}");
    }
    let unchecked = kept.unchecked();
    *recommender.kept.write().unwrap() = Some(kept);
    *recommender.failed_at.lock().unwrap() = unchecked.then(Instant::now);
    tokio::task::block_in_place(|| state.reload_library());
    state.events.control(ControlEvent::CatalogChanged);
}

/// Asks the api, checks the chat rows of the answer on this computer and
/// keeps it. No answer leaves the last one in place, with the words of why
/// beside it.
pub async fn ask(state: &SharedState) -> Result<()> {
    let recommender = &state.recommended;
    let _turn = recommender.turn.lock().await;
    let computer = computer_of(state);
    let answer = question(state, &computer).await;
    let mut kept = match answer {
        Ok(kept) => kept,
        Err(error) => {
            tracing::warn!("Asking for the recommended models: {error:#}");
            *recommender.failed_at.lock().unwrap() = Some(Instant::now());
            *recommender.problem.lock().unwrap() = Some(NO_ANSWER.to_owned());
            state.events.control(ControlEvent::CatalogChanged);
            return Err(error);
        }
    };
    let earlier = recommender.kept.read().unwrap().clone();
    check(state, &mut kept, earlier.as_ref()).await;
    *recommender.problem.lock().unwrap() = None;
    keep(state, kept);
    Ok(())
}

/// Checks the kept answer's chat rows again, after the platform asked more
/// context than any check weighed.
async fn recheck(state: &SharedState) {
    let recommender = &state.recommended;
    let _turn = recommender.turn.lock().await;
    let Some(mut kept) = recommender.kept.read().unwrap().clone() else {
        return;
    };
    check(state, &mut kept, None).await;
    keep(state, kept);
}

/// Asks once the runtimes settled, and again when the answer is old, the
/// computer changed or a chat row could not be checked.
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
