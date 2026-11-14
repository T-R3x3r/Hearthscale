//! Newer builds of each family's selected build: the check that reads the
//! families' releases, by hand and on its own once a day for each source,
//! one notice for each newer version, and the install that puts a newer
//! build in the selected build's place when the person chooses it. The
//! check lists builds and downloads none. The same install moves a family
//! from a default to the faster build the engine set names for the
//! device's graphics card once setup is done.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::clock::unix_now;
use crate::contract::ControlEvent;
use crate::engines::{self, selection_name, Compat, EngineRow, EngineSpec, Progress, Shape};
use crate::fail::fail;
use crate::fit::Unreadable;
use crate::library;
use crate::load::{self, LoadConfig};
use crate::runtime_catalog::RefreshSummary;
use crate::state::{AppState, Ended, SharedState};

/// How long a source's releases stay unread before the Server reads them
/// again on its own, in seconds.
const DAY: u64 = 24 * 3600;

/// When each source was last read, and what the person was told of newer
/// builds.
#[derive(Default, Serialize, Deserialize)]
struct Record {
    /// When each source's releases were last read with no failure, in Unix
    /// seconds, by `<family> <repository>`.
    read: BTreeMap<String, u64>,
    /// Family → the tag of the newer build its last notice named.
    noticed: BTreeMap<String, String>,
    /// The families whose notice the person has not seen.
    unseen: BTreeSet<String>,
    /// The Server version whose shipped builds the families last took;
    /// none before a version first took them.
    release: Option<String>,
    /// The families the upgrade to a faster build leaves alone: those it
    /// moved, found unable to run here or saw cancelled, and those whose
    /// build the person chose.
    #[serde(default)]
    settled: BTreeSet<String>,
}

#[derive(Default)]
pub struct Updates {
    record: Mutex<Record>,
    /// Family → why its last update left the build in use in place.
    failures: Mutex<BTreeMap<String, String>>,
    /// The family an upgrade moves now. Held while an upgrade starts, so a
    /// setting turned off meanwhile finds the upgrade it stops.
    upgrading: Mutex<Option<String>>,
    /// Wakes the upgrade to look for a family to move.
    wake: tokio::sync::Notify,
}

/// A family's newer build, as the Runtime page, the tray and the command
/// line show it: the build an update under way puts in place, else the
/// newest.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeUpdate {
    /// The selected build, by selection name.
    pub from: String,
    /// The newer build, by selection name.
    pub to: String,
    /// The newer build's tag.
    pub build: String,
    /// Whether the person has not seen the notice of the newest version.
    pub unseen: bool,
    /// Whether an update puts the newer build in place now.
    pub installing: bool,
    /// Why the family's last update left the build in use in place.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn file() -> PathBuf {
    crate::paths::engines_dir().join("updates.json")
}

fn source(engine: &str, repo: &str) -> String {
    format!("{engine} {repo}")
}

impl Updates {
    /// The record as the last run left it; a record that cannot be read
    /// is logged and started again, so every source is read and each newer
    /// version is noticed once more.
    pub fn load() -> Updates {
        let record = match std::fs::read_to_string(file()) {
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|error| {
                tracing::error!("reading the runtime updates failed: {error}");
                Record::default()
            }),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Record::default(),
            Err(error) => {
                tracing::error!("reading the runtime updates failed: {error}");
                Record::default()
            }
        };
        Updates {
            record: Mutex::new(record),
            ..Default::default()
        }
    }
}

fn save(record: &Record) {
    if let Err(error) = crate::atomic::write_json(&file(), record) {
        tracing::error!("saving the runtime updates failed: {error:#}");
    }
}

/// Each family's newer build, by family.
pub fn listing(state: &AppState) -> BTreeMap<String, RuntimeUpdate> {
    let engines = state.engines.lock().unwrap();
    let record = state.updates.record.lock().unwrap();
    let failures = state.updates.failures.lock().unwrap();
    let switches = state.switches.lock().unwrap();
    engines
        .updates()
        .into_iter()
        .map(|(from, newest)| {
            let kind = from.spec.engine.clone();
            let from_name = selection_name(&from.spec);
            let under_way = switches
                .get(&kind)
                .filter(|switch| switch.update && switch.to != from_name)
                .and_then(|switch| engines.row(&switch.to))
                .filter(|row| row.spec.name == from.spec.name);
            let to = under_way.unwrap_or(newest);
            let update = RuntimeUpdate {
                from: from_name,
                to: selection_name(&to.spec),
                build: to.spec.build.clone(),
                unseen: record.unseen.contains(&kind)
                    && record.noticed.get(&kind) == Some(&newest.spec.build),
                installing: under_way.is_some(),
                error: failures.get(&kind).cloned(),
            };
            (kind, update)
        })
        .collect()
}

/// Raises a notice for each family whose newest version no notice named
/// yet, so each version is told of once whatever build of it the family
/// runs on; a new version clears the words of the family's last update.
pub fn notice(state: &AppState) {
    let newer: Vec<(String, String)> = state
        .engines
        .lock()
        .unwrap()
        .updates()
        .into_iter()
        .map(|(from, to)| (from.spec.engine.clone(), to.spec.build.clone()))
        .collect();
    let told = {
        let mut record = state.updates.record.lock().unwrap();
        let mut failures = state.updates.failures.lock().unwrap();
        let mut told = false;
        for (kind, build) in newer {
            if record.noticed.get(&kind) != Some(&build) {
                tracing::info!("{kind}: a newer version is available, {build}");
                record.noticed.insert(kind.clone(), build);
                record.unseen.insert(kind.clone());
                failures.remove(&kind);
                told = true;
            }
        }
        if told {
            save(&record);
        }
        told
    };
    if told {
        state.events.control(ControlEvent::CatalogChanged);
    }
}

/// Marks every notice seen.
pub fn seen(state: &AppState) {
    {
        let mut record = state.updates.record.lock().unwrap();
        if record.unseen.is_empty() {
            return;
        }
        record.unseen.clear();
        save(&record);
    }
    state.events.control(ControlEvent::CatalogChanged);
}

/// Reads the releases of one family's sources, or of every family's, at
/// once.
pub async fn check(state: &AppState, kind: Option<&str>) -> Result<RefreshSummary> {
    let sources: Vec<(String, String)> = state
        .engines
        .lock()
        .unwrap()
        .sources()
        .into_iter()
        .filter(|(engine, _)| kind.is_none_or(|kind| engine == kind))
        .collect();
    if let Some(kind) = kind {
        if sources.is_empty() {
            return Err(fail(
                "invalid_request",
                format!("{kind} has no releases the Server reads"),
            ));
        }
    }
    read(state, sources).await
}

/// Reads sources' releases and lists the builds they carry for this
/// computer; each source read with no failure is stamped, and a newer
/// build of a family's selected build raises its notice.
async fn read(state: &AppState, sources: Vec<(String, String)>) -> Result<RefreshSummary> {
    let discovered = crate::runtime_catalog::discover(&state.http, sources).await;
    let read = discovered.read.clone();
    let summary = state.engines.lock().unwrap().merge_catalog(discovered)?;
    for failure in &summary.failures {
        tracing::warn!(
            "reading the releases of {} failed: {}",
            failure.engine,
            failure.error
        );
    }
    {
        let mut record = state.updates.record.lock().unwrap();
        let now = unix_now();
        for (engine, repo) in read {
            record.read.insert(source(&engine, &repo), now);
        }
        save(&record);
    }
    notice(state);
    state.events.control(ControlEvent::CatalogChanged);
    Ok(summary)
}

/// Notices the newer builds the engine set and the listed releases carry,
/// then reads each source whose last read with no failure is a day old or
/// never was: at start, so a restart reads nothing again, and each hour.
pub async fn run(state: SharedState) {
    notice(&state);
    loop {
        let sources = state.engines.lock().unwrap().sources();
        let stale: Vec<(String, String)> = {
            let record = state.updates.record.lock().unwrap();
            let now = unix_now();
            sources
                .into_iter()
                .filter(|(engine, repo)| {
                    record
                        .read
                        .get(&source(engine, repo))
                        .is_none_or(|at| now >= at.saturating_add(DAY))
                })
                .collect()
        };
        if !stale.is_empty() {
            if let Err(error) = read(&state, stale).await {
                tracing::warn!("checking for runtime updates failed: {error:#}");
            }
        }
        tokio::time::sleep(Duration::from_secs(3600)).await;
    }
}

/// Starts putting a family's newest build in its selected build's place,
/// and answers that build by selection name.
pub fn install(state: &SharedState, kind: &str) -> Result<String> {
    let (from, to) = state
        .engines
        .lock()
        .unwrap()
        .updates()
        .into_iter()
        .find(|(from, _)| from.spec.engine == kind)
        .map(|(from, to)| (from.spec.clone(), to.clone()))
        .ok_or_else(|| fail("invalid_request", format!("{kind} has no newer build")))?;
    start(state, from, to, true).map(|(name, _)| name)
}

/// Starts putting the build the engine set ships in the place of each
/// family's selected build that is an older build of its name and source,
/// so the runtimes update with the Server. A fork's build and a build newer
/// than the shipped one stay. The version is recorded once every update
/// started ends, so a start of the same version does it again only where
/// an update could not start or the Server stopped before it ended.
pub fn follow_release(state: &SharedState) {
    let version = env!("CARGO_PKG_VERSION");
    if state.updates.record.lock().unwrap().release.as_deref() == Some(version) {
        return;
    }
    let behind: Vec<(EngineSpec, EngineRow)> = state
        .engines
        .lock()
        .unwrap()
        .behind_release()
        .into_iter()
        .map(|(from, to)| (from.spec.clone(), to.clone()))
        .collect();
    let mut updates = Vec::new();
    let mut all_started = true;
    for (from, to) in behind {
        let kind = from.engine.clone();
        match start(state, from, to, true) {
            Ok((name, update)) => {
                tracing::info!("{kind}: taking {name}, the build Server {version} ships");
                updates.push(update);
            }
            Err(error) => {
                tracing::warn!(
                    "{kind}: taking the build Server {version} ships failed: {}",
                    crate::fail::message(&error)
                );
                all_started = false;
            }
        }
    }
    let st = state.clone();
    tokio::spawn(async move {
        for update in updates {
            let _ = update.await;
        }
        if all_started {
            let mut record = st.updates.record.lock().unwrap();
            record.release = Some(version.to_owned());
            save(&record);
        }
    });
}

/// Starts putting another build in a family's selected build's place, and
/// answers that build by selection name with the task that ends with the
/// update and says how it ended; the build's row carries the progress.
/// With `card`, the family's update keeps the words where the selected
/// build stays.
fn start(
    state: &SharedState,
    from: EngineSpec,
    to: EngineRow,
    card: bool,
) -> Result<(String, tokio::task::JoinHandle<Result<(), Ended>>)> {
    if to.installing.is_some() {
        return Err(fail(
            "no_capacity",
            format!("{} is installing. Wait for it to finish.", to.spec.build),
        ));
    }
    let to_name = selection_name(&to.spec);
    let cancel = state.begin_switch(&from.engine, &to_name, true)?;
    if !to.installed {
        if let Some(row) = state.engines.lock().unwrap().row_mut(&to_name) {
            row.installing = Some(Progress {
                received_bytes: 0,
                total_bytes: to.fetch_bytes,
                phase: None,
            });
        }
    }
    state.updates.failures.lock().unwrap().remove(&from.engine);
    state.events.control(ControlEvent::CatalogChanged);
    let st = state.clone();
    let to = to.spec;
    let update = tokio::spawn(async move {
        let result = replace(&st, &from, &to, &cancel).await;
        st.show_phase(&selection_name(&to), None);
        match &result {
            Ok(()) => {}
            Err(Ended::Cancelled) => tracing::info!("{}: the update was cancelled", from.engine),
            Err(Ended::Failed(words) | Ended::Retry(words)) => {
                tracing::warn!("{}: {words}", from.engine);
                if card {
                    st.updates
                        .failures
                        .lock()
                        .unwrap()
                        .insert(from.engine.clone(), words.clone());
                }
            }
        }
        st.end_switch(&from.engine);
        result
    });
    Ok((to_name, update))
}

/// Records a family the upgrade to a faster build leaves alone: one it
/// moved, found unable to run here or saw cancelled, or one whose build
/// the person chose.
pub fn settle(state: &AppState, kind: &str) {
    let mut record = state.updates.record.lock().unwrap();
    if record.settled.insert(kind.to_owned()) {
        save(&record);
    }
}

/// Wakes the upgrade to look for a family to move: at the end of a model
/// download, a runtime install or a switch of builds, and when the
/// setting is turned on.
pub fn wake_upgrade(state: &AppState) {
    state.updates.wake.notify_one();
}

/// Cancels the upgrade under way, which ends before its switch begins, and
/// lets go of it, so its family is tried again once the setting is on.
pub fn stop_upgrade(state: &AppState) {
    let mut upgrading = state.updates.upgrading.lock().unwrap();
    let Some(kind) = upgrading.clone() else {
        return;
    };
    match state.cancel_switch(&kind) {
        Ok(()) => *upgrading = None,
        Err(error) => tracing::info!(
            "{kind}: the upgrade goes on: {}",
            crate::fail::message(&error)
        ),
    }
}

/// Moves each family, one at a time, from a default to the upgrade row
/// the device takes, with the steps of an update, while the setting is
/// on, every selected build is on disk and nothing downloads, installs or
/// switches: at start, and each time `wake_upgrade` is called. A family
/// it moved, found unable to run here, whose download arrived with
/// another checksum or that it saw cancelled on its card is recorded and
/// left alone after; one whose download failed otherwise, whose survey
/// did not finish or whose upgrade could not start is tried again at the
/// next start, and one the setting stopped once the setting is on again.
pub async fn upgrade(state: SharedState) {
    let mut tried: BTreeSet<String> = BTreeSet::new();
    loop {
        let begun = {
            let mut upgrading = state.updates.upgrading.lock().unwrap();
            next_upgrade(&state, &tried).map(|(from, to)| {
                let kind = from.engine.clone();
                tried.insert(kind.clone());
                let to_name = selection_name(&to.spec);
                match start(&state, from, to, false) {
                    Ok((_, task)) => {
                        tracing::info!("{kind}: moving to {to_name}, the faster build here");
                        *upgrading = Some(kind.clone());
                        Some((kind, task))
                    }
                    Err(error) => {
                        tracing::warn!(
                            "{kind}: moving to {to_name} could not start: {}",
                            crate::fail::message(&error)
                        );
                        None
                    }
                }
            })
        };
        let (kind, task) = match begun {
            Some(Some(begun)) => begun,
            Some(None) => continue,
            None => {
                state.updates.wake.notified().await;
                continue;
            }
        };
        let ended = task.await;
        let stopped = state.updates.upgrading.lock().unwrap().take().is_none();
        match ended {
            Ok(Err(Ended::Cancelled)) if stopped => {
                tried.remove(&kind);
            }
            Ok(Ok(()) | Err(Ended::Failed(_) | Ended::Cancelled)) => settle(&state, &kind),
            Ok(Err(Ended::Retry(_))) | Err(_) => {}
        }
    }
}

/// The next family to move and the build it moves to, where the setting
/// is on and nothing downloads, installs or switches; families `tried`
/// names are passed over.
fn next_upgrade(state: &AppState, tried: &BTreeSet<String>) -> Option<(EngineSpec, EngineRow)> {
    let on = state.settings.read().unwrap().upgrade_runtimes;
    let switching = !state.switches.lock().unwrap().is_empty();
    let downloading = state
        .runtime
        .lock()
        .unwrap()
        .values()
        .any(|runtime| runtime.downloading.is_some());
    if !on || switching || downloading {
        return None;
    }
    let left: BTreeSet<String> = state
        .updates
        .record
        .lock()
        .unwrap()
        .settled
        .union(tried)
        .cloned()
        .collect();
    let engines = state.engines.lock().unwrap();
    if engines.installing()
        || engines.rows.iter().any(|row| row.installing.is_some())
        || engines
            .selected
            .values()
            .any(|name| !engines.row(name).is_some_and(|row| row.installed))
    {
        return None;
    }
    engines
        .upgrade(&left)
        .map(|(from, to)| (from.spec.clone(), to.clone()))
}

/// Removes a newer build this update downloaded, unless the family
/// selects it, the person asked for it or a plan holds it.
fn drop_fetched(state: &AppState, to: &EngineSpec, fetched: bool) {
    let name = selection_name(to);
    if fetched && !state.engines.lock().unwrap().wanted.contains(&name) {
        state.retire(&name);
    }
}

/// Installs the newer build where it is not on disk, checks it, and once
/// the family is idle makes it the selection, then removes the build it
/// replaces unless a plan holds it. A cancel stops it before the switch.
/// Where the build does not take over, the build in use stays and a
/// newer build this update downloaded goes.
async fn replace(
    state: &SharedState,
    from: &EngineSpec,
    to: &EngineSpec,
    cancel: &AtomicBool,
) -> Result<(), Ended> {
    let kind = from.engine.as_str();
    let from_name = selection_name(from);
    let to_name = selection_name(to);
    let fetched = !engines::binary(to).is_file();
    if fetched {
        if let Err(code) = state.install_engine(to.clone(), cancel, false).await {
            let why = state
                .engines
                .lock()
                .unwrap()
                .row_mut(&to_name)
                .and_then(|row| row.install_error.take())
                .map(|error| format!(" ({error})"))
                .unwrap_or_default();
            if cancel.load(Ordering::Relaxed) {
                return Err(Ended::Cancelled);
            }
            let words = format!(
                "{} could not be installed{why}. {}",
                to.build,
                state.in_use_words(kind, Some(&from_name))
            );
            return Err(match code {
                "checksum_mismatch" => Ended::Failed(words),
                _ => Ended::Retry(words),
            });
        }
    }
    if cancel.load(Ordering::Relaxed) {
        drop_fetched(state, to, fetched);
        return Err(Ended::Cancelled);
    }
    state.show_phase(&to_name, Some("Checking the build"));
    if !fetched {
        // The install surveyed a build it fetched; one already on disk is
        // surveyed again, so the check reads it as it is now.
        let survey = engines::survey(to).await;
        if let Some(row) = state.engines.lock().unwrap().row_mut(&to_name) {
            row.status = survey.status;
            row.supported_options = survey.options;
            row.supported_values = survey.values;
            row.checkpoint_spacing = survey.checkpoint_spacing;
        }
    }
    if let Err(why) = verify(state, from, to).await {
        state.show_phase(&to_name, None);
        drop_fetched(state, to, fetched);
        let words = format!("{why} {}", state.in_use_words(kind, Some(&from_name)));
        // A survey that did not finish says nothing about the build.
        let unsurveyed = state
            .engines
            .lock()
            .unwrap()
            .row(&to_name)
            .is_some_and(|row| row.status.state == Compat::ErrorSurveyingHardware);
        return Err(if unsurveyed {
            Ended::Retry(words)
        } else {
            Ended::Failed(words)
        });
    }
    let switched = state.switch_when_idle(to, Some(&from_name), cancel).await;
    if switched.is_err() {
        drop_fetched(state, to, fetched);
        return switched;
    }
    tracing::info!("{kind}: {to_name} is in use in the place of {from_name}");
    state.retire(&from_name);
    Ok(())
}

/// Whether the newer build runs here: its survey found it compatible and
/// its programs publish every option the family's adapters put on their
/// command lines, the settings of the family's present models hold on it,
/// and a server family's newer build reads every present model the
/// selected build reads, with the model's own settings.
async fn verify(state: &AppState, from: &EngineSpec, to: &EngineSpec) -> Result<(), String> {
    let status = state
        .engines
        .lock()
        .unwrap()
        .row(&selection_name(to))
        .map(|row| row.status.clone())
        .ok_or_else(|| format!("{} is no longer listed.", to.build))?;
    if status.state != Compat::Compatible {
        let reason = status
            .reason
            .map(|reason| format!(" ({reason})"))
            .unwrap_or_default();
        return Err(format!("{} cannot run on this device{reason}.", to.build));
    }
    state
        .settings_hold(&from.engine, &selection_name(to))
        .map_err(|error| {
            format!(
                "{} does not take a model's settings ({}).",
                to.build,
                crate::fail::message(&error)
            )
        })?;
    if to.shape != Shape::Server {
        return Ok(());
    }
    let library = state.models();
    for model in library
        .iter()
        .filter(|m| m.engine == from.engine && library::present(m) && !library::is_auxiliary(m))
    {
        let config = state.resolved_config(model, &LoadConfig::default());
        let (Ok(args), Some(weights)) = (
            load::estimate_args(&config, model, &library),
            library::weights_path(model),
        ) else {
            continue;
        };
        let _load = state.loads.lock().await;
        let Err(error) = crate::fit::estimate(&engines::binary(to), &weights, &args).await else {
            continue;
        };
        if crate::fit::estimate(&engines::binary(from), &weights, &args)
            .await
            .is_err()
        {
            continue;
        }
        tracing::warn!(
            model = %model.id,
            build = %selection_name(to),
            "the newer build's fit tool failed on the model: {error:#}"
        );
        return Err(match error.downcast_ref::<Unreadable>() {
            Some(_) => format!("{} cannot read {}.", to.build, state.label(model)),
            None => format!(
                "{} could not plan {} ({}).",
                to.build,
                state.label(model),
                crate::fail::message(&error)
            ),
        });
    }
    Ok(())
}
