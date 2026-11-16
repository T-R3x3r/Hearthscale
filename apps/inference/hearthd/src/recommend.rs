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

    /// Every offered row, each kind's best first.
    fn offers(&self) -> Vec<ModelRecord> {
        self.rows()
            .flat_map(|(_, rows)| rows.into_iter().cloned())
            .collect()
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

    /// Whether each chat row the first install names holds on this computer.
    fn first_install_holds(&self) -> bool {
        let chat = self.kinds.get(CHAT).map(Vec::as_slice).unwrap_or_default();
        self.first_install
            .iter()
            .filter(|offer| chat.iter().any(|row| row.id == offer.id))
            .all(|offer| self.checks.get(&offer.id).is_some_and(|check| check.holds))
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
    /// One question, and one change of the kept answer, at a time.
    turn: tokio::sync::Mutex<()>,
    /// The checks under way, by key, each with its result once it ends:
    /// whether the row holds, none where it could not be read. No other
    /// check repeats one.
    checking: Mutex<BTreeMap<String, tokio::sync::watch::Receiver<Option<Option<bool>>>>>,
    /// Whether the first install of a question has settled since the Server
    /// started, or an answer was on disk.
    asked: tokio::sync::watch::Sender<bool>,
}

/// The keys a check holds in `Recommender::checking` until it ends.
struct Checking<'a> {
    recommender: &'a Recommender,
    keys: Vec<String>,
}

impl Drop for Checking<'_> {
    fn drop(&mut self) {
        let mut checking = self.recommender.checking.lock().unwrap();
        for key in &self.keys {
            checking.remove(key);
        }
    }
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
            asked: tokio::sync::watch::Sender::new(kept.is_some()),
            kept: RwLock::new(kept),
            heard: Mutex::new(heard),
            ..Default::default()
        }
    }

    /// Returns once the first install of a question has settled since the
    /// Server started, at once where an answer was on disk.
    pub async fn asked(&self) {
        let _ = self.asked.subscribe().wait_for(|asked| *asked).await;
    }

    /// Every offered row of the answer, each kind's best first.
    pub fn rows(&self) -> Vec<ModelRecord> {
        self.kept
            .read()
            .unwrap()
            .as_ref()
            .map_or_else(Vec::new, Kept::offers)
    }

    pub fn ids(&self) -> Vec<String> {
        self.rows().into_iter().map(|row| row.id).collect()
    }

    /// The offered row of the answer with this id.
    pub fn offer(&self, id: &str) -> Option<ModelRecord> {
        self.rows().into_iter().find(|row| row.id == id)
    }

    /// Each kind's best offered row of the answer, by kind.
    pub fn best(&self) -> Vec<(String, String)> {
        self.kept
            .read()
            .unwrap()
            .as_ref()
            .map_or_else(Vec::new, |kept| {
                kept.rows()
                    .filter_map(|(kind, rows)| Some((kind.clone(), rows.first()?.id.clone())))
                    .collect()
            })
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
    Computer {
        system_mib: snapshot.system.total_mib,
        graphics_mib: graphics_mib(&snapshot),
        shared_memory: SHARED_MEMORY,
        runtimes,
    }
}

/// Whether the graphics device shares the system's memory.
const SHARED_MEMORY: bool = cfg!(target_os = "macos");

/// The memory of this computer's largest graphics device of its own, or
/// the system's where the graphics device shares it; 0 with no graphics
/// device.
pub fn graphics_mib(snapshot: &crate::memory::probe::Snapshot) -> u64 {
    if SHARED_MEMORY {
        return snapshot.system.total_mib;
    }
    snapshot
        .devices
        .iter()
        .filter(|device| !device.unified)
        .map(|device| device.total_mib)
        .max()
        .unwrap_or(0)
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

/// A row's weights as the fit tool reads them: each file's header from the
/// Hub, the rest of the file a hole, in a folder that goes with this value.
struct Headers {
    _folder: tempfile::TempDir,
    /// The first weights file, which names the others.
    weights: PathBuf,
}

/// Reads the headers of all of a row's weights files at once.
async fn headers(state: &SharedState, row: &ModelRecord) -> Result<Headers> {
    let folder = tempfile::tempdir_in(crate::paths::data_dir())?;
    let files = row
        .files
        .iter()
        .filter(|file| matches!(file.part.as_str(), "weights" | "shard"))
        .map(|file| {
            let source = file.source.as_ref().unwrap_or(&row.source);
            let name = file.path.rsplit('/').next().unwrap_or(&file.path);
            let into = folder.path().join(name);
            async move {
                crate::huggingface::header_file(
                    &state.http,
                    &source.repo,
                    &source.revision,
                    &file.path,
                    file.size_bytes,
                    &into,
                )
                .await
                .map(|()| into)
            }
        });
    let weights = futures_util::future::try_join_all(files)
        .await?
        .into_iter()
        .next()
        .context("the row names no weights")?;
    Ok(Headers {
        _folder: folder,
        weights,
    })
}

/// The selected build that plans a row's load: its server, whose fit tool
/// lies beside it, its selection and the spacing of its context checkpoints.
struct FitTool {
    server: PathBuf,
    build: String,
    spacing: u32,
}

/// The build that plans `row`, where one is installed and runs here.
fn fit_tool(state: &SharedState, row: &ModelRecord) -> Result<FitTool> {
    let engines = state.engines.lock().unwrap();
    Ok(FitTool {
        server: engines.selected_binary(&row.engine)?,
        build: engines
            .selected
            .get(&row.engine)
            .cloned()
            .unwrap_or_default(),
        spacing: engines
            .checkpoint_spacing(&row.engine)
            .context("the selected build publishes no spacing of its context checkpoints")?,
    })
}

/// Whether this computer holds `row` at `context` tokens by the rule of
/// `memory::holds_load`, whatever is free now and whatever limits the person
/// set. The build's fit tool reads the row's weights from their headers, and
/// the broker's plan at that context states what the load takes.
async fn holds(
    state: &SharedState,
    row: &ModelRecord,
    context: u32,
    tool: &FitTool,
    weights: &std::path::Path,
) -> Result<bool> {
    let config = crate::load::LoadConfig {
        context_length: Some(context),
        ..state.resolved_settings(row).load
    };
    let plan = state
        .plan_load(
            row,
            &config,
            crate::state::Asked {
                least: Some(context),
                wish: None,
            },
            &[],
            None,
            &tool.build,
            tool.spacing,
            Some((&tool.server, weights)),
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
/// the same, and the result of a check under way elsewhere once it ends. The
/// rows' headers come from the Hub all at once, and then the fit tools run
/// all at once under the load lock, as model reads do, so no load meets them
/// on the devices. A row that could not be read is left unchecked, and so is
/// a row `this` leaves out.
async fn check(
    state: &SharedState,
    kept: &mut Kept,
    earlier: Option<&Kept>,
    this: impl Fn(&ModelRecord) -> bool,
) {
    let recommender = &state.recommended;
    let context = kept.context_tokens.max(*recommender.heard.lock().unwrap());
    let mut claimed = Checking {
        recommender,
        keys: Vec::new(),
    };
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
    let mut mine = Vec::new();
    let mut theirs = Vec::new();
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
        if let Some(check) = known.iter().find(|check| check.key == key) {
            checks.insert(row.id.clone(), check.clone());
            continue;
        }
        if !this(row) {
            continue;
        }
        let mut checking = recommender.checking.lock().unwrap();
        match checking.get(&key) {
            Some(under_way) => theirs.push((row, key, under_way.clone())),
            None => {
                let (result, under_way) = tokio::sync::watch::channel(None);
                checking.insert(key.clone(), under_way);
                claimed.keys.push(key.clone());
                mine.push((row, key, result));
            }
        }
    }
    if !mine.is_empty() {
        // A row whose build cannot plan its load reads nothing from the Hub.
        let read = futures_util::future::join_all(mine.iter().map(|(row, _, _)| async move {
            let tool = fit_tool(state, row)?;
            let headers = headers(state, row).await?;
            anyhow::Ok((tool, headers))
        }))
        .await;
        let planned = {
            let _load = state.loads.lock().await;
            futures_util::future::join_all(mine.iter().zip(read).map(
                |((row, _, _), read)| async move {
                    let (tool, headers) = read?;
                    holds(state, row, context, &tool, &headers.weights).await
                },
            ))
            .await
        };
        for ((row, key, result), holds) in mine.into_iter().zip(planned) {
            match &holds {
                Ok(holds) => tracing::info!(
                    "{} {} {} tokens of context on this computer",
                    row.id,
                    if *holds { "holds" } else { "does not hold" },
                    context
                ),
                Err(error) => tracing::warn!("Checking {} on this computer: {error:#}", row.id),
            }
            let holds = holds.ok();
            result.send_replace(Some(holds));
            if let Some(holds) = holds {
                checks.insert(row.id.clone(), Check { key, holds });
            }
        }
    }
    for (row, key, mut under_way) in theirs {
        let ended = under_way.wait_for(Option::is_some).await;
        if let Some(holds) = ended.ok().and_then(|ended| (*ended).flatten()) {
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
    // The library takes the answer's rows before the answer is kept, so a
    // document that states the answer lists its rows.
    tokio::task::block_in_place(|| state.load_library(&kept.offers()));
    *recommender.kept.write().unwrap() = Some(kept);
    *recommender.failed_at.lock().unwrap() = unchecked.then(Instant::now);
    state.events.control(ControlEvent::CatalogChanged);
}

/// Asks now, and returns once the first install of the answer has settled;
/// the rest of its checks go on behind.
pub async fn ask(state: &SharedState) {
    let (sender, mut settled) = tokio::sync::watch::channel(false);
    let state = state.clone();
    tokio::spawn(async move {
        // `pass` logs its own failure, and the document states it in words.
        let _ = pass(&state, &sender).await;
        sender.send_replace(true);
        state.recommended.asked.send_replace(true);
    });
    let _ = settled.wait_for(|settled| *settled).await;
}

/// Asks the api, checks the chat rows of the answer on this computer and
/// keeps it. The first install's chat rows are checked in the turn, and the
/// answer is kept at once; where they hold, `settled` turns true, so an offer
/// waits for no other row. The other rows are checked outside the turn, so a
/// question asked meanwhile waits for none of them, and their checks are
/// merged into the answer kept by then. No answer leaves the last one in
/// place, with the words of why beside it.
async fn pass(state: &SharedState, settled: &tokio::sync::watch::Sender<bool>) -> Result<()> {
    let recommender = &state.recommended;
    let (mut rest, earlier, first) = {
        let _turn = recommender.turn.lock().await;
        let computer = computer_of(state);
        let mut kept = match question(state, &computer).await {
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
        *recommender.problem.lock().unwrap() = None;
        let first: Vec<String> = kept
            .first_install
            .iter()
            .map(|offer| offer.id.clone())
            .collect();
        check(state, &mut kept, earlier.as_ref(), |row| {
            first.contains(&row.id)
        })
        .await;
        keep(state, kept.clone());
        if kept.first_install_holds() {
            settled.send_replace(true);
            recommender.asked.send_replace(true);
        }
        (kept, earlier, first)
    };
    check(state, &mut rest, earlier.as_ref(), |row| {
        !first.contains(&row.id)
    })
    .await;
    let _turn = recommender.turn.lock().await;
    let Some(mut kept) = recommender.kept.read().unwrap().clone() else {
        return Ok(());
    };
    check(state, &mut kept, Some(&rest), |_| false).await;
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
    check(state, &mut kept, None, |_| true).await;
    keep(state, kept);
}

/// Asks once the text engine's build is on disk, whose devices the question
/// states, and again when the answer is old, the computer changed or a chat
/// row could not be checked. A change of the runtimes wakes the look at
/// once.
pub async fn watch(state: SharedState) {
    let mut changes = state.events.control.subscribe();
    loop {
        let arriving = state.engines.lock().unwrap().arriving("llama.cpp");
        if !arriving && state.recommended.due(&computer_of(&state)) {
            // A failed question is logged, and the next look tries again.
            ask(&state).await;
        }
        let answered = state.recommended.kept.read().unwrap().is_some();
        let look = if answered { LOOK_WITH } else { LOOK_WITHOUT };
        let _ = tokio::time::timeout(look, runtimes_change(&mut changes)).await;
    }
}

/// Returns at the next change of the runtimes.
async fn runtimes_change(changes: &mut tokio::sync::broadcast::Receiver<ControlEvent>) {
    use tokio::sync::broadcast::error::RecvError;
    loop {
        match changes.recv().await {
            Ok(ControlEvent::EngineState { .. }) | Err(RecvError::Lagged(_)) => return,
            Ok(_) => {}
            Err(RecvError::Closed) => std::future::pending().await,
        }
    }
}
