//! Installation plans: one record per plan, named by its digest, kept as
//! a file under the plans directory and moved through its states here
//! and nowhere else. A plan names a model to download and the runtime
//! that will run it, with the runtime's install as part of the plan when
//! this machine lacks it. Resolution reads snapshots and decides; the
//! downloads and installs themselves are the library's and the engine
//! set's existing work, which a plan starts and then watches.

use std::collections::BTreeMap;
use std::time::Duration;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::clock::unix_now;
use crate::contract::ControlEvent;
use crate::engines::{self, Compat, EngineSpec, Engines};
use crate::events::LocalEvent;
use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::paths;
use crate::state::SharedState;

/// How long a prepared plan waits for its approval.
const PREPARED_FOR: Duration = Duration::from_secs(60 * 60);

#[derive(Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Owner {
    /// The user's own library: an install made from Explore.
    Library,
    /// One inference slot of an installed app. `artifact` is the digest
    /// of the app archive the catalogue listed, or none for a folder the
    /// user placed themselves, whose bytes nothing vouched for.
    #[serde(rename_all = "camelCase")]
    App {
        app: String,
        slot: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        artifact: Option<String>,
    },
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cost {
    /// Bytes the plan fetches: the model's files not yet on disk, less
    /// what their part files hold, and the runtime's archives.
    pub fetch_bytes: u64,
    /// Bytes the plan leaves on disk once complete.
    pub store_bytes: u64,
    /// Bytes of the model already on disk that the plan keeps.
    pub reused_bytes: u64,
    /// Free bytes of the models folder's drive when the plan was prepared.
    pub free_bytes: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum PlanState {
    Prepared,
    /// Submitted by another computer; the answer is given in this
    /// Server's own window.
    AwaitingApproval,
    Installing,
    Ready,
    Failed {
        reason: String,
    },
    Cancelled,
    Denied,
    Expired,
}

impl PlanState {
    /// Whether the plan still waits for a decision: prepared, or
    /// submitted by another computer.
    pub fn open(&self) -> bool {
        matches!(self, PlanState::Prepared | PlanState::AwaitingApproval)
    }

    /// Whether the plan holds what it names: its work is under way or
    /// done, so its runtime and model count as used.
    pub fn live(&self) -> bool {
        matches!(self, PlanState::Installing | PlanState::Ready)
    }

    /// Whether the plan still needs the build it names on disk: it waits
    /// for a decision or installs.
    pub fn holds_build(&self) -> bool {
        self.open() || matches!(self, PlanState::Installing)
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub digest: String,
    pub owner: Owner,
    /// The principal the channel named when the plan was prepared.
    pub requester: String,
    /// The endpoint id of the Server the plan installs on.
    pub target: String,
    pub runtime: EngineSpec,
    /// Whether the plan installs the runtime, or only uses it.
    pub install: bool,
    /// Whether the plan makes its build the family's active build once it
    /// is ready, because the owner named that build.
    pub select: bool,
    /// Whether the runtime's survey has passed on this machine; a build
    /// the plan installs is checked once it is on disk.
    pub verified: bool,
    pub model: ModelRecord,
    /// The name the person sees the model under, as the library labelled
    /// it when the plan was prepared.
    pub label: String,
    /// Whose artwork the model wears, for the person who approves the plan.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub identity: Option<crate::contract::ModelIdentity>,
    pub cost: Cost,
    #[serde(flatten)]
    pub state: PlanState,
    pub expires_at: u64,
    pub created_at: u64,
    pub updated_at: u64,
}

/// What names a plan: the owner, the target, the runtime's build and
/// archive digests, and the model's source revision and file digests.
/// Two preparations of the same work on the same Server share a digest.
#[derive(Serialize)]
struct Identity<'a> {
    owner: &'a Owner,
    target: &'a str,
    runtime: &'a str,
    build: &'a str,
    archives: Vec<&'a str>,
    model: String,
}

fn digest(owner: &Owner, target: &str, runtime: &EngineSpec, model: &ModelRecord) -> String {
    let identity = Identity {
        owner,
        target,
        runtime: &runtime.name,
        build: &runtime.build,
        archives: runtime.assets.iter().map(|a| a.sha256.as_str()).collect(),
        model: library::installation_identity(model),
    };
    let bytes = serde_json::to_vec(&identity).expect("a plan identity serialises");
    hex::encode(Sha256::digest(bytes))
}

fn file(digest: &str) -> std::path::PathBuf {
    paths::plans_dir().join(format!("{digest}.json"))
}

fn unknown(digest: &str) -> anyhow::Error {
    fail("plan_unknown", format!("no plan {digest}"))
}

/// Every plan on disk. A record that does not parse is logged and left
/// where it is; it is never read as an empty installation.
pub fn read_all() -> BTreeMap<String, Plan> {
    let mut plans = BTreeMap::new();
    let Ok(entries) = std::fs::read_dir(paths::plans_dir()) else {
        return plans;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().is_none_or(|ext| ext != "json") {
            continue;
        }
        match std::fs::read(&path)
            .map_err(anyhow::Error::from)
            .and_then(|bytes| serde_json::from_slice::<Plan>(&bytes).map_err(Into::into))
        {
            Ok(plan) => {
                plans.insert(plan.digest.clone(), plan);
            }
            Err(error) => tracing::error!("plan {} does not read: {error:#}", path.display()),
        }
    }
    plans
}

/// Points each plan that names a build by the name it was installed under
/// at the row that build is listed as now, and records it.
pub fn follow_renames(renamed: &BTreeMap<String, EngineSpec>) {
    if renamed.is_empty() {
        return;
    }
    for mut plan in read_all().into_values() {
        let Some(spec) = renamed.get(&engines::selection_name(&plan.runtime)) else {
            continue;
        };
        plan.runtime = spec.clone();
        if let Err(error) = crate::atomic::write_json(&file(&plan.digest), &plan) {
            tracing::error!(
                "plan {}: recording its runtime's name failed: {error:#}",
                plan.digest
            );
        }
    }
}

#[derive(Default)]
pub struct Needed {
    pub fetch: u64,
    pub storage: u64,
}

pub fn needed_bytes(model: &ModelRecord) -> Needed {
    needed_models(std::slice::from_ref(model))
}

pub fn needed_models(models: &[ModelRecord]) -> Needed {
    let installed = library::scan();
    let mut needed = Needed::default();
    let mut destinations = std::collections::BTreeSet::new();
    for model in models {
        let mut model = model.clone();
        crate::shared_files::prepare(&mut model);
        for file in model
            .files
            .iter()
            .filter(|f| !library::file_path(&model.id, f).exists())
        {
            if !destinations.insert(library::file_path(&model.id, file)) {
                continue;
            }
            if library::reusable_file(&installed, &model.id, file).is_some() {
                needed.storage += file.size_bytes;
            } else {
                let part = library::part_path(file)
                    .and_then(|path| path.metadata().ok())
                    .map_or(0, |metadata| metadata.len());
                let bytes = file.size_bytes.saturating_sub(part);
                needed.fetch += bytes;
                needed.storage += bytes;
            }
        }
    }
    needed
}

/// A build an owner names for its model: the repository whose release
/// carries it and the release tag.
#[derive(Deserialize)]
pub struct RuntimeRef {
    pub repo: String,
    pub build: String,
}

/// The runtime that runs a model here: whether it must be installed,
/// whether it must become the family's active build, and whether its
/// survey has passed. Unasked, it is the selected build of the model's
/// engine kind, else the build this host takes by default. A named build
/// is the family's row for that repository and tag on the acceleration
/// the family already runs, or the host's default acceleration when it
/// runs none. A build on disk that the survey found unusable refuses
/// rather than being swapped for another, and a kind with no build
/// published for this host refuses with the platform it needs.
fn resolve(
    model: &ModelRecord,
    engines: &Engines,
    requested: Option<&RuntimeRef>,
) -> Result<(EngineSpec, bool, bool, bool)> {
    let (platform, arch) = engines::host();
    let kind = &model.engine;
    let family = || {
        engines
            .rows
            .iter()
            .filter(|r| r.spec.engine == *kind && engines::ensure_host(&r.spec).is_ok())
    };
    let base = engines
        .selected_row(kind)
        .filter(|row| engines::ensure_host(&row.spec).is_ok())
        .or_else(|| engines.default_row(kind))
        .ok_or_else(|| {
            fail(
                "engine_absent",
                format!(
                    "No {kind} build is published for {platform} {arch}, which this model needs"
                ),
            )
        })?;
    let row = match requested {
        None => base,
        Some(wanted) => {
            let acceleration = &base.spec.gpu.framework;
            family()
                .find(|r| {
                    r.spec.repo == wanted.repo
                        && r.spec.build == wanted.build
                        && r.spec.gpu.framework == *acceleration
                })
                .ok_or_else(|| {
                    fail(
                        "engine_absent",
                        format!(
                            "{} publishes no {acceleration} {kind} build {} for {platform} {arch}, which this model needs",
                            wanted.repo, wanted.build
                        ),
                    )
                })?
        }
    };
    let select = requested.is_some()
        && engines
            .selected
            .get(kind)
            .is_none_or(|name| *name != engines::selection_name(&row.spec));
    if !row.installed {
        return Ok((row.spec.clone(), true, select, false));
    }
    if row.status.state != Compat::Compatible {
        return Err(fail(
            "engine_failed",
            format!(
                "{} is installed but not usable on this computer: {}",
                row.spec.name,
                row.status.reason.as_deref().unwrap_or("its survey failed")
            ),
        ));
    }
    Ok((row.spec.clone(), false, select, true))
}

/// Records a plan, under the lock every writer takes, so a transition
/// that read the record sees no other write between its read and its own.
fn write(state: &SharedState, plans: &mut BTreeMap<String, Plan>, plan: Plan) -> Result<Plan> {
    crate::atomic::write_json(&file(&plan.digest), &plan)?;
    plans.insert(plan.digest.clone(), plan.clone());
    state.events.local(LocalEvent::PlanChanged {
        digest: plan.digest.clone(),
    });
    state.events.control(ControlEvent::PlanChanged {
        digest: plan.digest.clone(),
        requester: plan.requester.clone(),
    });
    Ok(plan)
}

/// Moves a plan into a state and records it, answering the record. The
/// move happens only from a state `from` accepts; a worker whose plan was
/// cancelled or decided otherwise while it ran is refused here and writes
/// nothing. A plan that ends other than ready lets go of its build: the
/// build it installs is no longer fetched at start unless another plan
/// that waits or installs names it, and is removed where nothing else
/// holds it; a ready plan's build is adopted first.
fn transition(
    state: &SharedState,
    digest: &str,
    from: impl Fn(&PlanState) -> bool,
    next: PlanState,
) -> Result<Plan> {
    let plan = {
        let mut plans = state.plans.lock().unwrap();
        let mut plan = plans.get(digest).cloned().ok_or_else(|| unknown(digest))?;
        if !from(&plan.state) {
            return Err(fail(
                "invalid_request",
                "This plan moved on while the change was under way",
            ));
        }
        plan.state = next;
        plan.updated_at = unix_now();
        write(state, &mut plans, plan)?
    };
    if !plan.state.holds_build() && !matches!(plan.state, PlanState::Ready) {
        let name = engines::selection_name(&plan.runtime);
        if plan.install && !state.held_by_plan(&name) {
            let mut engines = state.engines.lock().unwrap();
            if engines.wanted.remove(&name) {
                if let Err(error) = engines.save() {
                    tracing::error!(
                        "plan {}: saving the runtimes failed: {error:#}",
                        plan.digest
                    );
                }
            }
        }
        state.retire(&name);
    }
    Ok(plan)
}

fn prepared(state: &PlanState) -> bool {
    matches!(state, PlanState::Prepared)
}

fn installing(state: &PlanState) -> bool {
    matches!(state, PlanState::Installing)
}

/// One plan, and the requester's own when a requester is named.
fn get(state: &SharedState, digest: &str, requester: Option<&str>) -> Result<Plan> {
    refresh_ready(state)?;
    state
        .plans
        .lock()
        .unwrap()
        .get(digest)
        .filter(|plan| requester.is_none_or(|requester| plan.requester == requester))
        .cloned()
        .ok_or_else(|| unknown(digest))
}

/// Every plan, with open plans past their expiry marked expired.
pub fn list(state: &SharedState) -> Vec<Plan> {
    if let Err(error) = refresh_ready(state) {
        tracing::error!("Checking installed plans failed: {error:#}");
    }
    let now = unix_now();
    let expired: Vec<String> = state
        .plans
        .lock()
        .unwrap()
        .values()
        .filter(|p| p.state.open() && p.expires_at <= now)
        .map(|p| p.digest.clone())
        .collect();
    for digest in expired {
        if let Err(error) = transition(state, &digest, PlanState::open, PlanState::Expired) {
            tracing::error!("plan {digest}: recording expiry failed: {error:#}");
        }
    }
    let mut plans: Vec<Plan> = state.plans.lock().unwrap().values().cloned().collect();
    plans.sort_by_key(|plan| std::cmp::Reverse(plan.created_at));
    plans
}

/// The plans one requester made, as the channel named it.
pub fn list_for(state: &SharedState, requester: &str) -> Vec<Plan> {
    list(state)
        .into_iter()
        .filter(|plan| plan.requester == requester)
        .collect()
}

/// One plan, when the requester owns it.
pub fn owned(state: &SharedState, requester: &str, digest: &str) -> Result<Plan> {
    get(state, digest, Some(requester))
}

/// Hands a prepared plan to this Server's own window for its decision. A
/// plan already decided is answered as it stands.
pub fn submit(state: &SharedState, requester: &str, digest: &str) -> Result<Plan> {
    let plan = owned(state, requester, digest)?;
    if !matches!(plan.state, PlanState::Prepared) {
        return Ok(plan);
    }
    if plan.expires_at <= unix_now() {
        transition(state, digest, prepared, PlanState::Expired)?;
        return Err(fail(
            "invalid_request",
            "This plan has expired; prepare it again",
        ));
    }
    transition(state, digest, prepared, PlanState::AwaitingApproval)
}

/// The local decision against a submitted plan. The record keeps the
/// refusal: the same work is not prepared again until the requester
/// discards it.
pub fn deny(state: &SharedState, digest: &str) -> Result<Plan> {
    transition(
        state,
        digest,
        |from| matches!(from, PlanState::AwaitingApproval),
        PlanState::Denied,
    )
}

/// Resolves a model against this machine and records the plan in
/// `prepared`, without writing a byte of it. A plan for the same work
/// that waits for a decision, is under way or is done is answered as it
/// stands; one that was denied refuses until it is discarded. A model
/// already on disk costs nothing and is ready as soon as it is approved.
pub fn prepare(
    state: &SharedState,
    requester: &str,
    owner: Owner,
    mut model: ModelRecord,
    requested: Option<&RuntimeRef>,
) -> Result<Plan> {
    refresh_ready(state)?;
    crate::shared_files::prepare(&mut model);
    library::validate(&model)?;
    let (runtime, install, select, verified) = {
        let engines = state.engines.lock().unwrap();
        resolve(&model, &engines, requested)?
    };
    let target = state.endpoint_id.to_string();
    let digest = digest(&owner, &target, &runtime, &model);
    if let Some(existing) = state.plans.lock().unwrap().get(&digest) {
        if matches!(
            existing.state,
            PlanState::AwaitingApproval | PlanState::Installing | PlanState::Ready
        ) {
            return Ok(existing.clone());
        }
    }
    let model_total: u64 = model.files.iter().map(|f| f.size_bytes).sum();
    let model_needed = needed_bytes(&model).fetch;
    let runtime_bytes = if install {
        engines::fetch_bytes(&runtime)
    } else {
        0
    };
    let label = state.label(&model);
    let identity = Some(crate::model_identity::for_model(&model));
    let now = unix_now();
    let mut plans = state.plans.lock().unwrap();
    write(
        state,
        &mut plans,
        Plan {
            digest,
            owner,
            requester: requester.to_owned(),
            target,
            runtime,
            install,
            select,
            verified,
            cost: Cost {
                fetch_bytes: model_needed + runtime_bytes,
                store_bytes: model_total + runtime_bytes,
                reused_bytes: model_total - model_needed,
                free_bytes: fs4::available_space(paths::models_dir()).unwrap_or(0),
            },
            label,
            identity,
            model,
            state: PlanState::Prepared,
            expires_at: now + PREPARED_FOR.as_secs(),
            created_at: now,
            updated_at: now,
        },
    )
}

/// Commits a prepared plan, or retries a failed one: the host is checked
/// again, a fork the build comes from is recorded, the runtime's install
/// and the model's download start, and the plan is `installing` until
/// both have landed and the runtime's survey has passed. A start that
/// fails fails the plan. An expired plan refuses; preparing again is the
/// way back.
pub async fn approve(state: &SharedState, digest: &str) -> Result<Plan> {
    let plan = get(state, digest, None)?;
    match plan.state {
        PlanState::Prepared | PlanState::AwaitingApproval if plan.expires_at <= unix_now() => {
            transition(state, digest, PlanState::open, PlanState::Expired)?;
            return Err(fail(
                "invalid_request",
                "This plan has expired; prepare it again",
            ));
        }
        PlanState::Prepared | PlanState::AwaitingApproval | PlanState::Failed { .. } => {}
        PlanState::Installing | PlanState::Ready => return Ok(plan),
        PlanState::Cancelled | PlanState::Denied | PlanState::Expired => {
            return Err(fail(
                "invalid_request",
                "This plan is closed; prepare it again",
            ))
        }
    }
    engines::ensure_host(&plan.runtime)?;
    let runtime_bytes = {
        let engines = state.engines.lock().unwrap();
        let name = engines::selection_name(&plan.runtime);
        if plan.install && engines.row(&name).is_some_and(|row| !row.installed) {
            engines::fetch_bytes(&plan.runtime)
        } else {
            0
        }
    };
    crate::state::ensure_space(&plan.model, runtime_bytes)?;
    let plan = transition(
        state,
        digest,
        |from| from.open() || matches!(from, PlanState::Failed { .. }),
        PlanState::Installing,
    )?;
    // The engines lock ends with this statement: the runtime's request
    // takes it again, and the download takes the runtime lock, which the
    // catalogue holds while it reads the engines.
    let forked = state
        .engines
        .lock()
        .unwrap()
        .record_fork(&plan.runtime.engine, &plan.runtime.repo);
    let started = async {
        forked?;
        if plan.install {
            state.request_engine(plan.runtime.clone(), false)?;
        }
        state.pull(plan.model.clone()).await
    }
    .await;
    if let Err(error) = started {
        let reason = format!("{error:#}");
        transition(state, digest, installing, PlanState::Failed { reason })?;
        return Err(error);
    }
    let st = state.clone();
    let digest = digest.to_owned();
    tokio::spawn(async move { watch(st, digest).await });
    Ok(plan)
}

/// Withdraws a plan, the requester's own when one is named. The record
/// is cancelled first, so the watcher that wakes on the stopped download
/// finds nothing to decide. The download stops at its next chunk and
/// keeps its part files, and continues when another live plan names the
/// same model; the plan's build goes as `transition` lets it go.
pub fn cancel(state: &SharedState, digest: &str, requester: Option<&str>) -> Result<Plan> {
    let plan = get(state, digest, requester)?;
    let was_installing = match plan.state {
        PlanState::Prepared | PlanState::AwaitingApproval => false,
        PlanState::Installing => true,
        _ => return Ok(plan),
    };
    let plan = transition(
        state,
        digest,
        |from| from.open() || matches!(from, PlanState::Installing),
        PlanState::Cancelled,
    )?;
    if !was_installing {
        return Ok(plan);
    }
    let model_shared = state.plans.lock().unwrap().values().any(|other| {
        other.digest != plan.digest && other.state.live() && other.model.id == plan.model.id
    });
    if !model_shared && !library::present(&plan.model) {
        state.cancel_pull(&plan.model.id)?;
    }
    Ok(plan)
}

/// Cancels every open or installing plan a requester made, once its
/// grant is gone. A plan already ready is what was installed and stays.
pub fn revoke_requester(state: &SharedState, requester: &str) {
    let digests: Vec<String> = state
        .plans
        .lock()
        .unwrap()
        .values()
        .filter(|p| p.requester == requester)
        .filter(|p| p.state.open() || matches!(p.state, PlanState::Installing))
        .map(|p| p.digest.clone())
        .collect();
    for digest in digests {
        if let Err(error) = cancel(state, &digest, None) {
            tracing::error!("plan {digest}: cancelling on revocation failed: {error:#}");
        }
    }
}

/// Forgets the ready plans of a model whose files have been deleted: each
/// held what it installed, and holds nothing now.
pub fn forget_model(state: &SharedState, id: &str) {
    let digests: Vec<String> = state
        .plans
        .lock()
        .unwrap()
        .values()
        .filter(|plan| plan.model.id == id && matches!(plan.state, PlanState::Ready))
        .map(|plan| plan.digest.clone())
        .collect();
    for digest in digests {
        if let Err(error) = discard(state, &digest, None) {
            tracing::error!("plan {digest}: forgetting the deleted model failed: {error:#}");
        }
    }
}

/// Removes a plan's record, the requester's own when one is named. A
/// requester's plan that installs or is ready stays: it is what keeps the
/// install counted, and another install of the requester's may wait on it.
/// What a plan installed stays in the library; a build only it held is
/// removed.
pub fn discard(state: &SharedState, digest: &str, requester: Option<&str>) -> Result<()> {
    let removed = {
        let mut plans = state.plans.lock().unwrap();
        let Some(plan) = plans
            .get(digest)
            .filter(|plan| requester.is_none_or(|requester| plan.requester == requester))
        else {
            return Err(unknown(digest));
        };
        if requester.is_some() && plan.state.live() {
            return Err(fail(
                "invalid_request",
                "This plan is under way or done, so its requester cannot discard it",
            ));
        }
        plans.remove(digest).expect("checked above")
    };
    match std::fs::remove_file(file(digest)) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.into()),
    }
    if removed.state.holds_build() {
        state.retire(&engines::selection_name(&removed.runtime));
    }
    state.events.local(LocalEvent::PlanChanged {
        digest: digest.to_owned(),
    });
    state.events.control(ControlEvent::PlanChanged {
        digest: digest.to_owned(),
        requester: removed.requester,
    });
    Ok(())
}

/// Picks up every plan that was installing when the daemon last ran. The
/// downloads and installs resume through their own records; the watcher
/// follows them again.
pub fn resume(state: &SharedState) {
    if let Err(error) = refresh_ready(state) {
        tracing::error!("Checking installed plans failed: {error:#}");
    }
    let installing: Vec<String> = state
        .plans
        .lock()
        .unwrap()
        .values()
        .filter(|p| matches!(p.state, PlanState::Installing))
        .map(|p| p.digest.clone())
        .collect();
    for digest in installing {
        let st = state.clone();
        tokio::spawn(async move { watch(st, digest).await });
    }
}

enum Progress {
    Waiting,
    Done,
    Failed(String),
}

pub fn refresh_ready(state: &SharedState) -> Result<()> {
    let downloading: std::collections::BTreeSet<String> = state
        .runtime
        .lock()
        .unwrap()
        .iter()
        .filter(|(_, runtime)| runtime.downloading.is_some())
        .map(|(id, _)| id.clone())
        .collect();
    let mut plans = state.plans.lock().unwrap();
    let displaced: Vec<Plan> = plans
        .values()
        .filter(|plan| {
            matches!(plan.state, PlanState::Ready)
                && (downloading.contains(&plan.model.id) || !library::committed(&plan.model))
        })
        .cloned()
        .collect();
    for mut plan in displaced {
        plan.state = PlanState::Failed {
            reason: "The installed selection changed. Prepare this plan again to reinstall it."
                .to_owned(),
        };
        plan.updated_at = unix_now();
        write(state, &mut plans, plan)?;
    }
    Ok(())
}

/// Where the runtime's install stands: passed its survey, failed with
/// the reason, or still under way.
fn runtime_progress(state: &SharedState, plan: &Plan) -> Progress {
    let engines = state.engines.lock().unwrap();
    let name = engines::selection_name(&plan.runtime);
    let Some(row) = engines.row(&name) else {
        return Progress::Failed(format!("{name} is no longer in the runtime catalogue"));
    };
    if row.installing.is_some() {
        return Progress::Waiting;
    }
    if !row.installed {
        return match &row.install_error {
            Some(error) => Progress::Failed(error.clone()),
            None if engines.wanted.contains(&name) => Progress::Waiting,
            None => Progress::Failed(format!("{name} was removed before it finished installing")),
        };
    }
    if row.status.state != Compat::Compatible {
        return Progress::Failed(format!(
            "{} installed but is not usable on this computer: {}",
            row.spec.name,
            row.status.reason.as_deref().unwrap_or("its survey failed")
        ));
    }
    if plan.model.engine == "diffusers" {
        if let Err(error) = pipeline_supported(&plan.model, row.supported_values.get("pipelines")) {
            return Progress::Failed(error.to_string());
        }
    }
    Progress::Done
}

/// A Diffusers model runs only when the installed runtime exports the
/// pipeline class its own index names.
fn pipeline_supported(model: &ModelRecord, pipelines: Option<&Vec<String>>) -> Result<()> {
    let index =
        library::asset_path(model, "pipeline").context("The model has no pipeline index")?;
    let index: serde_json::Value = serde_json::from_slice(&std::fs::read(index)?)?;
    let class = index["_class_name"]
        .as_str()
        .context("The pipeline index names no pipeline class")?;
    anyhow::ensure!(
        pipelines.is_some_and(|names| names.iter().any(|name| name == class)),
        "The installed runtime has no {class} pipeline"
    );
    Ok(())
}

/// Where the model's download stands.
fn model_progress(state: &SharedState, plan: &Plan) -> Progress {
    let Some(model) = state.model(&plan.model.id) else {
        return Progress::Failed(format!("{} left the library", plan.model.id));
    };
    if library::committed(&plan.model) {
        return Progress::Done;
    }
    let runtime = state.runtime.lock().unwrap();
    if let Some(runtime) = runtime.get(&model.id) {
        if runtime.downloading.is_some() {
            return Progress::Waiting;
        }
        if let Some(reason) = &runtime.failed {
            return Progress::Failed(reason.clone());
        }
    }
    Progress::Failed(if state.download_paused(&model.id) {
        "The download was paused in My models".to_owned()
    } else {
        "This selection is not installed and its download is not running".to_owned()
    })
}

/// Follows a plan's runtime install and model download until both have
/// landed, then records the outcome. A plan cancelled meanwhile is left
/// as it is.
async fn watch(state: SharedState, digest: String) {
    let mut events = state.events.control.subscribe();
    loop {
        let Some(plan) = state.plans.lock().unwrap().get(&digest).cloned() else {
            return;
        };
        if !matches!(plan.state, PlanState::Installing) {
            return;
        }
        let outcome = match (
            model_progress(&state, &plan),
            runtime_progress(&state, &plan),
        ) {
            (Progress::Failed(reason), _) | (_, Progress::Failed(reason)) => {
                Some(PlanState::Failed { reason })
            }
            (Progress::Done, Progress::Done) => Some(PlanState::Ready),
            _ => None,
        };
        if let Some(next) = outcome {
            let ready = matches!(next, PlanState::Ready);
            match transition(&state, &digest, installing, next) {
                Ok(_) if ready => {
                    if state
                        .adopt_runtime(&plan.runtime, plan.select)
                        .await
                        .is_ok()
                    {
                        state.retire(&engines::selection_name(&plan.runtime));
                    }
                }
                Ok(_) => {}
                Err(error) => {
                    tracing::info!("plan {digest}: outcome not recorded: {error:#}");
                }
            }
            return;
        }
        match events.recv().await {
            Ok(_) | Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {}
            Err(tokio::sync::broadcast::error::RecvError::Closed) => return,
        }
    }
}
