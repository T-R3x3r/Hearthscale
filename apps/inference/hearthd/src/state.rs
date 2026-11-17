//! Supervisor state: the library, the router that serves it, the residency
//! plan — what should be resident, decided here; whether it fits, decided
//! by the engine's `--fit` — the counts a request holds while it runs, and
//! the one catalogue document every surface reads.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Weak};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};

use crate::clock::unix_now;
use crate::contract::{
    CatalogCapabilities, CatalogModel, CatalogModelState, ControlEvent, DownloadProgressBytes,
    EngineRunState, EngineState, HealthStatus, MemoryPlan, ModelCatalog, ModelInstance,
};
use crate::download::Fetched;
use crate::engines::{Compat, EngineSpec, Engines, Progress, Shape};
use crate::events::Events;
use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::load::{self, LoadConfig};
use crate::memory::{Claim, Decision, Holder};
use crate::model_settings::{self, ModelSettings, ModelSettingsDocument, PromptConfig};
use crate::router::{Router, RouterStatus, Section};
use crate::settings::Settings;

/// What the daemon tracks about a model beyond its record and the
/// router's own status.
#[derive(Default)]
pub struct Runtime {
    /// Requests streaming through the model right now.
    pub active: u32,
    pub last_used: Option<Instant>,
    /// Unix seconds the model became resident, while it is.
    pub loaded_at: Option<u64>,
    /// The load config the resolution order asked for; a load that asks
    /// for the same finds the resident instance as it is.
    pub requested_config: Option<LoadConfig>,
    /// The load config the resident instance runs with, the settings the
    /// Server derived from its memory estimate included, which is what its
    /// preset section restates while it stays resident.
    pub loaded_config: Option<LoadConfig>,
    pub loaded_prompt: Option<PromptConfig>,
    /// The RAM the resident instance may keep prompt caches in, in MiB.
    pub cache_ram_mib: Option<u32>,
    /// What `--fit` left free on each device when the instance loaded, in
    /// the build's order and its view of free memory.
    pub fit_target: Option<Vec<u64>>,
    /// What the instance holds, planned while it loads and measured once
    /// it has.
    pub claim: Option<Claim>,
    /// The graphics memory the instance's process held on the device
    /// once it had loaded, in MiB; what it loses of it later, the driver
    /// has moved off the device.
    pub resident_at_load: Option<u64>,
    /// The context the engine allocated for one slot of the resident
    /// instance, the most one request holds.
    pub context_length: Option<u32>,
    /// How the Server's other models and jobs held the resident instance
    /// back as it loaded, where they did.
    pub held_back: Option<HeldBack>,
    /// Kept resident past the keep-alive and the resident count, until it
    /// leaves memory.
    pub pinned: bool,
    /// The engine's own `predicted_per_second` from the last completion.
    pub tokens_per_second: Option<f64>,
    /// Bytes received and expected while a pull runs.
    pub downloading: Option<(u64, u64)>,
    /// When the last download frame went out, so progress is pushed at a
    /// pace a surface can draw.
    pub last_frame: Option<Instant>,
    /// Why the last pull or load failed, until the next attempt.
    pub failed: Option<String>,
    /// What the model's requests have asked of the loads that held them
    /// since the Server started.
    pub asked: Asked,
    /// Raised to stop the running pull at its next chunk, which leaves the
    /// part file for the next pull to carry on from.
    pub cancel: Option<Arc<AtomicBool>>,
}

/// The context a model's requests ask of its loads, a slot's: `least`, the
/// most one request must hold, which every load takes or fails; and `wish`,
/// a prompt longer than the loaded context with room for its answer, which
/// a load takes where memory holds it now.
#[derive(Clone, Copy, Default)]
pub struct Asked {
    pub least: Option<u32>,
    pub wish: Option<u32>,
}

impl Asked {
    /// The larger of each of these and `more`.
    fn with(self, more: Asked) -> Asked {
        Asked {
            least: self.least.max(more.least),
            wish: self.wish.max(more.wish),
        }
    }
}

/// The longest context of one slot that memory holds of a model whose
/// request asked more, beside the refusal of its load.
#[derive(Debug)]
pub struct Holds(pub u32);

impl std::fmt::Display for Holds {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "memory holds {} tokens of context", self.0)
    }
}

/// A load config and the settings with what a model's requests asked: the
/// context the config sets, over all its slots, rises to the wish, from
/// which a load short of memory takes less; and the shortest context the
/// Server sizes a load to by itself, a slot's, rises to the least.
fn floored(
    config: &LoadConfig,
    settings: &crate::settings::Settings,
    asked: Asked,
) -> (LoadConfig, crate::settings::Settings) {
    let target = asked.least.max(asked.wish);
    (
        LoadConfig {
            context_length: config.context_length.map(|set| {
                target.map_or(set, |target| set.max(target.saturating_mul(config.slots())))
            }),
            ..config.clone()
        },
        crate::settings::Settings {
            fit_min_context: asked.least.map_or(settings.fit_min_context, |least| {
                settings.fit_min_context.max(least)
            }),
            ..settings.clone()
        },
    )
}

/// A load's budget with nothing left on a device where it holds no more
/// than the runtime's own memory and compute buffers there, which leave no
/// room for a layer.
fn with_layers(
    budget: &BTreeMap<String, u64>,
    contexts: &BTreeMap<String, u64>,
    estimate: &crate::fit::Estimate,
) -> BTreeMap<String, u64> {
    budget
        .iter()
        .map(|(device, mib)| {
            let fixed = contexts.get(device).copied().unwrap_or(0) + estimate.compute_mib(device);
            (device.clone(), if *mib > fixed { *mib } else { 0 })
        })
        .collect()
}

/// How the Server's other models and jobs held a load back: the context
/// its plan gave it, whether it left part of its layers in system memory
/// for want of room on the graphics devices, and when a plan last weighed
/// whether it loads larger, none once memory has come free since.
#[derive(Clone, Copy)]
pub struct HeldBack {
    context: u32,
    spilled: bool,
    weighed: Option<Instant>,
}

impl HeldBack {
    /// Whether a request weighs a larger load again: memory has come free
    /// since a plan last weighed it, or a model used just before then may
    /// since have become one the broker unloads.
    fn due(&self) -> bool {
        self.weighed
            .is_none_or(|at| at.elapsed().as_secs() >= crate::memory::RECENT_SECONDS)
    }

    /// Whether a plan, `held_back` or not, loads larger than this: with
    /// every layer on the graphics devices where some were left in system
    /// memory, or, held back by none of the Server's other models and jobs,
    /// with a longer context.
    fn outgrown_by(&self, planned: &crate::memory::plan::Planned, held_back: bool) -> bool {
        matches!(
            planned.decision,
            Decision::Load { shrunk, .. }
                if (self.spilled && shrunk.is_none())
                    || (!held_back && planned.context > self.context)
        )
    }
}

/// The plan of one load, with the memory facts it was weighed against: the
/// first plan's `limited` and `held_back`, and what a runtime's process
/// takes of its own on each device and in system memory beside the buffers
/// the fit tool counts.
pub struct LoadPlan {
    pub planned: crate::memory::plan::Planned,
    pub limited: bool,
    pub held_back: Option<HeldBack>,
    pub snapshot: crate::memory::probe::Snapshot,
    pub shape: crate::fit::Load,
    pub contexts: BTreeMap<String, u64>,
    pub base_mib: u64,
}

/// A plan of a load from an estimate, with the shape of the load and what
/// the runtime takes of its own on each device and in system memory; and,
/// where the plan weighed it, whether the Server's other models and jobs
/// hold it back.
struct Weighed {
    planned: crate::memory::plan::Planned,
    held_back: bool,
    shape: crate::fit::Load,
    contexts: BTreeMap<String, u64>,
    base_mib: u64,
}

impl Runtime {
    fn unloaded(&mut self) {
        self.loaded_at = None;
        self.requested_config = None;
        self.loaded_config = None;
        self.loaded_prompt = None;
        self.cache_ram_mib = None;
        self.fit_target = None;
        self.claim = None;
        self.resident_at_load = None;
        self.context_length = None;
        self.held_back = None;
        self.pinned = false;
    }
}

/// One consumer of this engine, as `GET /local/surfaces` reports it: when
/// it first asked for a generation, and the model each request named with
/// the unix second it last named it.
pub struct Surface {
    pub kind: &'static str,
    pub since: u64,
    pub models: HashMap<String, u64>,
}

pub struct AppState {
    /// What Hearthscale's api recommends for this computer.
    pub recommended: crate::recommend::Recommender,
    pub models: std::sync::RwLock<Vec<ModelRecord>>,
    pub runtime: std::sync::Mutex<HashMap<String, Runtime>>,
    download_intents: std::sync::Mutex<HashMap<String, crate::download_intents::Intent>>,
    asset_downloads: std::sync::Mutex<HashMap<String, Weak<tokio::sync::Mutex<()>>>>,
    /// The engine set, its survey and the selection the spawns use.
    pub engines: std::sync::Mutex<Engines>,
    /// The families' newer builds and what the person was told of them.
    pub updates: crate::updates::Updates,
    /// Each family's switch to another build under way, by family.
    pub switches: std::sync::Mutex<BTreeMap<String, Switch>>,
    pub settings: std::sync::RwLock<Settings>,
    /// Per-model overrides above the catalogue's settings.
    pub model_settings: std::sync::RwLock<HashMap<String, ModelSettings>>,
    /// One router child per server family, once its selected build could
    /// start it, by family.
    pub routers: tokio::sync::Mutex<HashMap<String, Arc<Router>>>,
    /// Why a family's router is not running, while it is not, by family.
    pub router_errors: std::sync::Mutex<HashMap<String, String>>,
    /// Serialises the residency decisions — what loads, what unloads, and
    /// the count a request takes on a resident model. A load runs outside
    /// it, so a request for a resident model never waits for one.
    pub residency: tokio::sync::Mutex<()>,
    /// The order of chat requests on each model.
    pub turns: crate::turns::Turns,
    /// Serialises the loads themselves: each runtime fits a load to the
    /// device memory the load before it left, and a second request for a
    /// model waits for the load under way and finds the model resident.
    pub(crate) loads: tokio::sync::Mutex<()>,
    /// What each family's builds made of each model they read.
    pub reads: crate::reads::Reads,
    /// Woken when a model's last request ends or a model unloads: a load
    /// that waits for memory busy models hold tries again.
    freed: tokio::sync::Notify,
    /// The memory decisions the Memory view lists.
    pub journal: crate::memory::Journal,
    /// Whether each present model's load or job starts now, by model id,
    /// as the catalogue stated it last.
    ready: std::sync::Mutex<BTreeMap<String, bool>>,
    /// Serialises the Share usage data switch with sending the daily
    /// reports.
    pub reports: tokio::sync::Mutex<()>,
    /// The Server's id and the Share usage data switch.
    pub telemetry: crate::telemetry::Telemetry,
    /// The graphics memory a llama.cpp process has taken of its own on each
    /// device, beside its buffers, at most, as the loads of the
    /// measurement record measured it.
    contexts: std::sync::Mutex<std::collections::BTreeMap<String, u64>>,
    /// The system memory a llama.cpp process takes of its own beside its
    /// buffers, by build and model, as the last measured load showed it.
    bases: std::sync::Mutex<BTreeMap<(String, String), u64>>,
    /// What each running media job and each starting engine holds, by its
    /// ledger id, beside the loaded models.
    jobs: std::sync::Mutex<HashMap<String, Held>>,
    /// What the processes of earlier media jobs held, from the measurement
    /// record and every job since.
    media: std::sync::Mutex<crate::memory::media::History>,
    /// Each model's last load, as seconds taken and the weights it read in
    /// MiB, from the measurement record and every load since.
    reloads: std::sync::Mutex<HashMap<String, (f64, u64)>>,
    pub events: Events,
    /// The install's bearer token, which every loopback caller presents.
    pub token: String,
    /// The client of the services on the internet, through the system's
    /// proxy where one is set.
    pub http: reqwest::Client,
    /// The client of the engines this Server runs on loopback, which no
    /// proxy is asked to carry.
    pub loopback: reqwest::Client,
    pub endpoint_id: iroh::EndpointId,
    pub started_at: u64,
    /// Currently connected iroh peers, by endpoint id, with the
    /// connections each holds so a revoked grant can end them at once.
    pub peers: std::sync::Mutex<HashMap<String, PeerLink>>,
    /// Who has used this engine, keyed by the principal the channel names:
    /// `loopback` for this machine's platform, the endpoint id for a
    /// granted peer.
    pub surfaces: std::sync::Mutex<HashMap<String, Surface>>,
    /// The media job queue and the device gate it drives.
    pub renders: crate::render::Renders,
    pub streams: crate::streams::Streams,
    pub silence: crate::silence::Silence,
    /// The engines of the resident families, one per model.
    pub residents: crate::resident::Residents,
    /// Every installation plan, by digest; `plans` is its only writer.
    pub plans: std::sync::Mutex<BTreeMap<String, crate::plans::Plan>>,
    stopping: AtomicBool,
    quit: tokio::sync::Notify,
    quit_asked: AtomicBool,
    /// What starts once the daemon has shut down on a quit.
    pub restart: std::sync::Mutex<Option<Restart>>,
    pub server_update: crate::server_update::Updates,
    /// Served with its setup page: nobody sits at the Server, and
    /// Hearthscale manages it.
    pub headless: bool,
    /// Where the models live, and a move of them to another folder.
    pub folder: crate::models_folder::Folder,
    /// The device keypair; account linking signs with it.
    pub key: iroh::SecretKey,
    pub account: crate::link::Account,
    pub asks: crate::iroh_srv::Asks,
}

pub type SharedState = Arc<AppState>;

/// A family's switch to another build under way: the build it puts in
/// place, by selection name, whether an update started it, the flag a
/// cancel sets, and whether the switch itself has begun, which no cancel
/// stops.
pub struct Switch {
    pub to: String,
    pub update: bool,
    pub cancel: Arc<AtomicBool>,
    pub switching: bool,
}

/// How a switch to another build that did not take place ended.
pub enum Restart {
    Again,
    Program(std::path::PathBuf),
}

pub enum Ended {
    Cancelled,
    /// In words that end with what the family runs on.
    Failed(String),
    /// The build could not be downloaded or its survey did not finish, in
    /// words that end with what the family runs on; a later try may
    /// succeed.
    Retry(String),
}

pub struct PeerLink {
    /// Unix seconds the peer connected.
    pub since: u64,
    pub conns: Vec<iroh::endpoint::Connection>,
}

/// How long a load waits for busy models to free memory before it gives
/// up, as long as a load itself may take.
const WAIT_LIMIT: Duration = Duration::from_secs(600);

/// The longest a router's watch waits between two checks of the router's
/// process and of its models'; a status change of a model wakes it sooner.
const ROUTER_WATCH: Duration = Duration::from_millis(250);

/// Graphics memory a model's process has lost from the device since it
/// loaded, past which the driver has moved part of the model off it, in
/// MiB; less is the driver's own movement of small buffers.
pub const SPILL_MIB: u64 = 256;

/// What the broker answers a media job.
pub enum Reservation {
    Granted(Grant),
    /// Busy models hold the memory, for this reason.
    Wait(String),
}

/// The broker's decision on a need once it is taken: what the need may
/// take on each device, or why it waits for busy holders.
pub enum Admission {
    Load(BTreeMap<String, u64>),
    Wait(String),
}

fn uses_lora(config: &LoadConfig, adapter: &str) -> bool {
    config
        .loras
        .iter()
        .flatten()
        .any(|lora| lora.adapter == adapter)
}

/// A grant the broker holds for a running media job or a starting engine.
struct Held {
    holder: Holder,
    /// What its plan has it commit, its graphics memory included.
    commit_mib: u64,
    /// What a job's process holds now, as its readings see it; none for an
    /// engine, whose process has not started.
    shows: Option<Arc<std::sync::Mutex<crate::memory::probe::Peak>>>,
}

impl Held {
    /// The holder as the broker weighs it: what its plan has it touch and
    /// commit, less what its process shows it holds, it may still take.
    /// A job on a system that names no process's memory shows nothing.
    fn weighed(&self) -> Holder {
        let shown = self
            .shows
            .as_ref()
            .map_or_else(Default::default, |shows| *shows.lock().unwrap());
        let mut holder = self.holder.clone();
        if self.shows.is_none() || crate::memory::probe::READS_PROCESSES {
            holder.held_mib = Some(shown.resident_mib.unwrap_or(0));
        }
        holder.uncommitted_mib = Some(
            self.commit_mib
                .saturating_sub(shown.commit_mib.unwrap_or(0)),
        );
        holder
    }
}

/// A media job's go-ahead.
pub struct Grant {
    /// What the job's runtime may take on each device, in MiB: the plan's
    /// part, or all a new load could have now where that is more. Empty
    /// for a job that runs one at a time with the whole device.
    pub budget: BTreeMap<String, u64>,
    /// The memory the job's process runs within: its plan, the share of
    /// system memory models may take, and the memory the Server keeps free.
    pub ceiling: crate::job::Ceiling,
    /// The limits the person set in Model defaults hold the share of
    /// system memory below what the computer could give the job.
    pub limited: bool,
    /// The image is drawn in tiles.
    pub tiled: bool,
    /// The runtime build that runs the job, which its measurement is
    /// learned for.
    pub build: String,
    pub planned: crate::measurements::Took,
}

impl Grant {
    /// The graphics memory the job's runtime may take, in MiB; none for a
    /// job that runs one at a time with the whole device.
    pub fn budget_mib(&self) -> Option<u64> {
        self.budget.values().next().copied()
    }
}

/// What a load held once it finished: its claim, and the runtime's own
/// memory beside its buffers, in system memory and on each device.
struct Measured {
    claim: Claim,
    base_mib: Option<u64>,
    contexts: Option<BTreeMap<String, u64>>,
}

/// How one try at a load ended.
enum Attempt {
    Loaded(Box<(LoadConfig, Lease)>),
    /// Busy models hold the memory, for this reason.
    Wait(String),
}

/// Each library model's last successful load in the measurement record,
/// as seconds and the weights it read in MiB.
fn last_loads(models: &[ModelRecord]) -> HashMap<String, (f64, u64)> {
    let mut loads = HashMap::new();
    for record in crate::measurements::since(0) {
        if let crate::measurements::Record::Load {
            model,
            seconds,
            ok: true,
            ..
        } = record
        {
            let Some(found) = models.iter().find(|m| m.id == model) else {
                continue;
            };
            loads.insert(model, (seconds, library::weights_mib(found)));
        }
    }
    loads
}

fn shape(model: &ModelRecord, config: &LoadConfig, library: &[ModelRecord]) -> crate::fit::Load {
    let adapters_bytes: u64 = config
        .loras
        .iter()
        .flatten()
        .filter_map(|applied| library.iter().find(|m| m.id == applied.adapter))
        .flat_map(|adapter| &adapter.files)
        .map(|file| file.size_bytes)
        .sum();
    crate::fit::Load {
        weights_mib: library::weights_mib(model),
        projector_mib: library::projector_mib(model),
        projector_on_device: config.offload_projector != Some(false),
        adapters_mib: adapters_bytes / (1024 * 1024),
        batch_set: config.eval_batch_size.is_some() || config.micro_batch_size.is_some(),
        beside: matches!(model.role.as_str(), "embedding" | "rerank"),
    }
}

/// The most graphics memory the runtime took of its own on each device at
/// any measured load.
fn learned_contexts() -> BTreeMap<String, u64> {
    let mut contexts = BTreeMap::new();
    for record in crate::measurements::since(0) {
        if let crate::measurements::Record::Load {
            contexts: Some(measured),
            ..
        } = record
        {
            for (device, mib) in measured {
                let known = contexts.entry(device).or_insert(0);
                *known = (*known).max(mib);
            }
        }
    }
    contexts
}

/// The runtime's own system memory each build and model showed at its last
/// measured load.
fn last_bases() -> BTreeMap<(String, String), u64> {
    let mut bases = BTreeMap::new();
    for record in crate::measurements::since(0) {
        if let crate::measurements::Record::Load {
            model,
            build,
            base_mib: Some(base),
            ..
        } = record
        {
            bases.insert((build, model), base);
        }
    }
    bases
}

/// One request counted on a model; dropping it balances the count, when
/// the stream ends or the caller disconnects.
pub struct Lease {
    state: SharedState,
    model: String,
}

impl Drop for Lease {
    fn drop(&mut self) {
        self.state.release(&self.model);
    }
}

/// Refuses a pull there is no room for: every file not yet on disk, less
/// the bytes its part file already holds, must fit in the models folder,
/// and the runtime archives fetched beside it in the data root, on one
/// drive together where both are on one. A local import copies every
/// file, so all of them must fit.
pub fn ensure_space(model: &ModelRecord, runtime_bytes: u64) -> Result<()> {
    let model_bytes = if model.source.kind == "local" {
        model.files.iter().map(|file| file.size_bytes).sum()
    } else {
        crate::plans::needed_bytes(model).storage
    };
    let (models, data) = (crate::paths::models_dir(), crate::paths::data_dir());
    let needs = if crate::models_folder::same_volume(&models, &data) {
        vec![(models, model_bytes + runtime_bytes)]
    } else {
        vec![(models, model_bytes), (data, runtime_bytes)]
    };
    for (folder, needed) in needs {
        match fs4::available_space(&folder) {
            Ok(free) if free < needed => {
                return Err(fail(
                    "disk_full",
                    format!(
                        "{} needs {needed} bytes in {}; {free} free",
                        model.id,
                        folder.display()
                    ),
                ))
            }
            _ => {}
        }
    }
    Ok(())
}

/// The library rows with every pending download's row in place of, or
/// beside, the record on disk.
fn with_intents(
    mut models: Vec<ModelRecord>,
    intents: &HashMap<String, crate::download_intents::Intent>,
) -> Vec<ModelRecord> {
    for intent in intents.values() {
        match models.iter_mut().find(|model| model.id == intent.model.id) {
            Some(model) => *model = intent.model.clone(),
            None => models.push(intent.model.clone()),
        }
    }
    models
}

impl AppState {
    /// Whoever runs the daemon shuts it down once this is asked.
    pub fn ask_quit(&self) {
        self.quit_asked.store(true, Ordering::Release);
        self.quit.notify_waiters();
    }

    pub async fn quitting(&self) {
        let notified = self.quit.notified();
        tokio::pin!(notified);
        notified.as_mut().enable();
        if !self.quit_asked.load(Ordering::Acquire) {
            notified.await;
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn new(
        recommended: crate::recommend::Recommender,
        models: Vec<ModelRecord>,
        engines: Engines,
        settings: Settings,
        token: String,
        key: iroh::SecretKey,
        package: crate::server_update::Package,
        headless: bool,
    ) -> Result<SharedState> {
        let download_intents = crate::download_intents::read()?;
        let models = with_intents(models, &download_intents);
        let runtime: HashMap<String, Runtime> = download_intents
            .values()
            .map(|intent| {
                (
                    intent.model.id.clone(),
                    Runtime {
                        failed: intent.error.clone(),
                        ..Default::default()
                    },
                )
            })
            .collect();
        let model_settings = model_settings::read()?;
        for model in &models {
            if let Some(overrides) = model_settings.get(&model.id) {
                model.defaults.with(overrides).validate()?;
            }
        }
        let reloads = last_loads(&models);
        let events = Events::default();
        let telemetry = crate::telemetry::Telemetry::open(events.local.clone())?;
        Ok(Arc::new(AppState {
            recommended,
            models: std::sync::RwLock::new(models),
            runtime: std::sync::Mutex::new(runtime),
            download_intents: std::sync::Mutex::new(download_intents),
            asset_downloads: std::sync::Mutex::new(HashMap::new()),
            engines: std::sync::Mutex::new(engines),
            updates: crate::updates::Updates::load(),
            switches: std::sync::Mutex::new(BTreeMap::new()),
            settings: std::sync::RwLock::new(settings),
            model_settings: std::sync::RwLock::new(model_settings),
            routers: tokio::sync::Mutex::new(HashMap::new()),
            router_errors: std::sync::Mutex::new(HashMap::new()),
            residency: tokio::sync::Mutex::new(()),
            turns: crate::turns::Turns::default(),
            loads: tokio::sync::Mutex::new(()),
            reads: crate::reads::Reads::default(),
            freed: tokio::sync::Notify::new(),
            journal: crate::memory::Journal::default(),
            ready: std::sync::Mutex::new(BTreeMap::new()),
            reports: tokio::sync::Mutex::new(()),
            telemetry,
            contexts: std::sync::Mutex::new(learned_contexts()),
            bases: std::sync::Mutex::new(last_bases()),
            jobs: std::sync::Mutex::new(HashMap::new()),
            media: std::sync::Mutex::new(crate::memory::media::History::read()),
            reloads: std::sync::Mutex::new(reloads),
            events,
            token,
            http: reqwest::Client::new(),
            loopback: reqwest::Client::builder().no_proxy().build()?,
            endpoint_id: key.public(),
            started_at: crate::clock::unix_millis(),
            peers: std::sync::Mutex::new(HashMap::new()),
            surfaces: std::sync::Mutex::new(HashMap::new()),
            renders: crate::render::Renders::default(),
            streams: crate::streams::Streams::default(),
            silence: crate::silence::Silence::default(),
            residents: crate::resident::Residents::default(),
            plans: std::sync::Mutex::new(crate::plans::read_all()),
            stopping: AtomicBool::new(false),
            quit: tokio::sync::Notify::new(),
            quit_asked: AtomicBool::new(false),
            restart: std::sync::Mutex::new(None),
            server_update: crate::server_update::Updates::new(package),
            headless,
            folder: crate::models_folder::Folder::default(),
            key,
            account: crate::link::Account::load(),
            asks: crate::iroh_srv::Asks::default(),
        }))
    }

    pub fn model(&self, id: &str) -> Option<ModelRecord> {
        self.models
            .read()
            .unwrap()
            .iter()
            .find(|m| m.id == id)
            .cloned()
    }

    /// The context the runtime allocated for a resident model.
    pub fn loaded_context(&self, id: &str) -> Option<u32> {
        self.runtime
            .lock()
            .unwrap()
            .get(id)
            .and_then(|r| r.context_length)
    }

    /// What a model's requests have asked of the loads that held them since
    /// the Server started.
    pub fn asked(&self, id: &str) -> Asked {
        self.runtime
            .lock()
            .unwrap()
            .get(id)
            .map(|r| r.asked)
            .unwrap_or_default()
    }

    pub fn models(&self) -> Vec<ModelRecord> {
        self.models.read().unwrap().clone()
    }

    /// The name a model goes by wherever the person sees it.
    pub fn label(&self, model: &ModelRecord) -> String {
        library::label(model, &self.models.read().unwrap(), &self.recommended.ids())
    }

    /// The model the Server recommends on this computer for each role: the
    /// one the api's answer ticks for each role its first install names, and
    /// the best it offers for each kind the first install does not name. A
    /// model whose engine kind this computer has no engine for is not among
    /// them.
    pub fn recommendation(&self) -> BTreeMap<String, ModelRecord> {
        let kinds: Vec<String> = self
            .engines
            .lock()
            .unwrap()
            .rows
            .iter()
            .filter(|r| r.installed)
            .map(|r| r.spec.engine.clone())
            .collect();
        let models = self.models.read().unwrap();
        let first = self.recommended.first_install();
        let named: Vec<String> = first.iter().map(|offer| offer.role.clone()).collect();
        let best = self
            .recommended
            .best()
            .into_iter()
            .filter(|(kind, _)| !named.contains(kind));
        first
            .into_iter()
            .filter(|offer| offer.ticked)
            .map(|offer| (offer.role, offer.id))
            .chain(best)
            .filter_map(|(role, id)| {
                let model = models.iter().find(|m| m.id == id)?;
                kinds.contains(&model.engine).then(|| (role, model.clone()))
            })
            .collect()
    }

    /// Downloads an engine row into the data root, with the progress on
    /// the row while it runs, and surveys it once every asset has landed;
    /// a set `cancel` stops the download. With `next_default`, a family's
    /// selected default row that two surveys find cannot run here gives
    /// its place to the family's next default in the same update that
    /// stores the survey, and is removed as a build no family selects is.
    /// The devices are read again when the row is the selected text
    /// engine, so the recommendation follows. Answers whether the row is
    /// on disk at the end, and where it is not, the code of the failure.
    pub async fn install_engine(
        self: &Arc<Self>,
        spec: EngineSpec,
        cancel: &AtomicBool,
        next_default: bool,
    ) -> Result<(), &'static str> {
        let name = crate::engines::selection_name(&spec);
        {
            let mut engines = self.engines.lock().unwrap();
            if let Some(row) = engines
                .rows
                .iter_mut()
                .find(|r| crate::engines::selection_name(&r.spec) == name)
            {
                row.install_error = None;
                row.installing = Some(Progress {
                    received_bytes: 0,
                    total_bytes: crate::engines::fetch_bytes(&spec),
                    phase: None,
                });
            }
        }
        let result = crate::engines::install(&self.http, &spec, cancel, |got, phase| {
            let mut engines = self.engines.lock().unwrap();
            if let Some(row) = engines
                .rows
                .iter_mut()
                .find(|r| crate::engines::selection_name(&r.spec) == name)
            {
                if let Some(p) = row.installing.as_mut() {
                    p.received_bytes = got;
                    p.phase = phase.map(str::to_owned);
                }
            }
        })
        .await;
        let mut survey = crate::engines::survey(&spec).await;
        if next_default && crate::engines::cannot_run_here(survey.status.state) {
            survey = crate::engines::survey(&spec).await;
        }
        let installed = crate::engines::binary(&spec).exists();
        let installed_bytes = if installed {
            crate::engines::installed_bytes(&spec)
        } else {
            0
        };
        let replaced = {
            let mut engines = self.engines.lock().unwrap();
            if let Some(row) = engines
                .rows
                .iter_mut()
                .find(|r| crate::engines::selection_name(&r.spec) == name)
            {
                row.installing = None;
                row.installed = installed;
                row.installed_bytes = installed_bytes;
                row.status = survey.status.clone();
                row.supported_options = survey.options;
                row.supported_values = survey.values;
                row.checkpoint_spacing = survey.checkpoint_spacing;
                row.install_error = result.as_ref().err().map(|e| format!("{e:#}"));
            }
            let replaced = next_default.then(|| engines.next_default(&name)).flatten();
            if let Some(next) = &replaced {
                tracing::warn!(
                    "{name} cannot run here ({:?}); {} takes {next}",
                    survey.status,
                    spec.engine
                );
            }
            if installed
                && engines
                    .selected_row("llama.cpp")
                    .is_some_and(|r| crate::engines::selection_name(&r.spec) == name)
            {
                engines.devices = survey.devices;
            }
            if let Err(e) = engines.save() {
                tracing::error!("Saving runtime installation failed: {e:#}");
            }
            replaced.is_some()
        };
        match &result {
            Ok(()) => tracing::info!("engine {name} installed"),
            Err(e) => tracing::error!("engine {name} install failed: {e:#}"),
        }
        if replaced {
            self.retire(&name);
        }
        self.events.control(ControlEvent::EngineState {
            engines: self.engine_states().await,
        });
        crate::updates::wake_upgrade(self);
        if crate::engines::binary(&spec).exists() {
            Ok(())
        } else {
            Err(result
                .err()
                .map_or("engine_failed", |e| crate::fail::code(&e)))
        }
    }

    pub fn touch(&self, id: &str, f: impl FnOnce(&mut Runtime)) {
        let mut runtime = self.runtime.lock().unwrap();
        f(runtime.entry(id.to_string()).or_default());
    }

    /// The load settings a model gets, in the one order: the engine's own
    /// defaults for every field nobody states, then the catalogue's
    /// `defaults.load`, then the user's per-model default, then what the
    /// request asks for.
    pub fn resolved_settings(&self, model: &ModelRecord) -> ModelSettings {
        let user = self
            .model_settings
            .read()
            .unwrap()
            .get(&model.id)
            .cloned()
            .unwrap_or_default();
        model.defaults.with(&user)
    }

    /// What the chat template a model runs under its prompt settings does
    /// with a request's thinking, the levels the model thinks at, and the
    /// one a request that names none runs at, as that template, its
    /// selected runtime and those settings make them.
    pub fn reasoning_of(
        &self,
        model: &ModelRecord,
        prompt: &PromptConfig,
    ) -> (
        crate::thinking::Thinking,
        Vec<&'static str>,
        Option<&'static str>,
    ) {
        let budgets = crate::load::supports(
            &self.engines.lock().unwrap().selected_options(&model.engine),
            "reasoning-budget",
        );
        let thinking = crate::thinking::Thinking::running(&model.capabilities.thinking, prompt);
        let levels = crate::thinking::levels(model.capabilities.thinks(), &thinking, budgets);
        let level = crate::thinking::default_level(&levels, &thinking, prompt);
        (thinking, levels, level)
    }

    pub fn resolved_config(&self, model: &ModelRecord, request: &LoadConfig) -> LoadConfig {
        self.resolved_settings(model).load.with(request)
    }

    /// The preset the library and these settings state. A model the
    /// router holds keeps the settings it was loaded with, so a preset
    /// written for another model does not restate it; `over` carries the
    /// section of the one model a load is about to ask for. The chat
    /// templates it writes sit in the models' folders, so it holds them.
    fn preset_text(&self, kind: &str, over: Option<&Section>) -> Result<String> {
        let _files = crate::models_folder::hold(self)?;
        let runtime = self.runtime.lock().unwrap();
        let library = self.models();
        let sections: Vec<Section> = library
            .iter()
            .cloned()
            .map(|m| match over {
                Some(section) if section.model.id == m.id => Section {
                    model: m,
                    config: section.config.clone(),
                    prompt: section.prompt.clone(),
                    cache_ram_mib: section.cache_ram_mib,
                    fit_target: section.fit_target.clone(),
                },
                _ => {
                    let resident = runtime.get(&m.id);
                    Section {
                        config: resident
                            .and_then(|r| r.loaded_config.clone())
                            .unwrap_or_else(|| self.resolved_config(&m, &LoadConfig::default())),
                        prompt: resident
                            .and_then(|r| r.loaded_prompt.clone())
                            .unwrap_or_else(|| self.resolved_settings(&m).prompt),
                        cache_ram_mib: resident.and_then(|r| r.cache_ram_mib),
                        fit_target: resident.and_then(|r| r.fit_target.clone()),
                        model: m,
                    }
                }
            })
            .collect();
        drop(runtime);
        let settings = self.settings.read().unwrap().clone();
        crate::router::preset_text(kind, &sections, &library, &settings)
    }

    /// Requests streaming through a model right now.
    fn active(&self, id: &str) -> u32 {
        self.runtime
            .lock()
            .unwrap()
            .get(id)
            .map(|r| r.active)
            .unwrap_or(0)
    }

    /// Writes the per-model defaults and puts them in front of the
    /// catalogue's. A model already resident keeps the settings it was
    /// loaded with until its next load, which is the load that asks the
    /// engine for these.
    pub fn settings_document(&self, id: &str) -> Result<ModelSettingsDocument> {
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        let overrides = self
            .model_settings
            .read()
            .unwrap()
            .get(id)
            .cloned()
            .unwrap_or_default();
        let (supported_options, runtime_choices) = {
            let engines = self.engines.lock().unwrap();
            (
                engines.selected_options(&model.engine),
                engines.selected_values(&model.engine),
            )
        };
        let mut unavailable_settings = HashMap::new();
        let mut unavailable_values = HashMap::new();
        let mut supported_values = BTreeMap::new();
        // A setting the selected runtime publishes no option for is
        // unavailable whatever its value; a more specific reason below
        // replaces this one.
        const RUNTIME_LACKS: &str = "Choose a runtime build that supports this setting.";
        if library::text_role(&model.role) {
            for field in load::unsupported(&supported_options) {
                unavailable_settings.insert(format!("load.{field}"), RUNTIME_LACKS.to_owned());
            }
            for text in model_settings::TEXT_OPTIONS {
                if !text
                    .options
                    .iter()
                    .all(|option| load::supports(&supported_options, option))
                {
                    unavailable_settings.insert(text.field.to_owned(), RUNTIME_LACKS.to_owned());
                }
            }
            if matches!(model.role.as_str(), "embedding" | "rerank") {
                for field in load::generative_only() {
                    unavailable_settings.insert(
                        format!("load.{field}"),
                        "This setting requires a generative language model.".to_owned(),
                    );
                }
            }
        }
        if model.engine == "stable-diffusion.cpp" {
            for image in model_settings::IMAGE_OPTIONS {
                if !load::supports(&supported_options, image.option) {
                    unavailable_settings.insert(image.field.to_owned(), RUNTIME_LACKS.to_owned());
                }
            }
        }
        // A setting chosen from a list takes the choices the runtime
        // publishes for its option.
        let listed: &[(&str, &str)] =
            if matches!(model.role.as_str(), "chat" | "utility" | "vision") {
                &[("load.speculativeType", "--spec-type")]
            } else if model.engine == "stable-diffusion.cpp" {
                &[
                    ("image.sampler", "--sampling-method"),
                    ("image.scheduler", "--scheduler"),
                    ("image.modelArgs", model_settings::MODEL_ARGS),
                ]
            } else {
                &[]
            };
        for (field, option) in listed {
            match runtime_choices.get(*option) {
                Some(choices) => {
                    supported_values.insert((*field).to_owned(), choices.clone());
                }
                None => {
                    unavailable_settings.insert((*field).to_owned(), "The selected runtime did not publish choices for this setting. Use its default or select another runtime.".to_owned());
                }
            }
        }
        if model.role == "speech" && !model.files.iter().any(|file| file.part == "kokoro") {
            unavailable_settings.insert(
                "audio.language".to_owned(),
                "This voice has one fixed language.".to_owned(),
            );
        }
        if crate::audio::english_only(&model) {
            for field in ["audio.language", "audio.translate"] {
                unavailable_settings
                    .insert(field.to_owned(), model_settings::ENGLISH_ONLY.to_owned());
            }
        }
        if model.engine == crate::audiocpp::ENGINE {
            for (field, why) in crate::audiocpp::unread_settings(&model) {
                unavailable_settings.insert(field.to_owned(), why.to_owned());
            }
        }
        let resident = crate::resident::serves(&self.engines.lock().unwrap(), &model);
        if !resident {
            for field in ["audio.hardware", "audio.unloadSeconds"] {
                unavailable_settings
                    .insert(field.to_owned(), model_settings::RESIDENT_ONLY.to_owned());
            }
        }
        if model.engine == "nemo-speech" {
            unavailable_settings.insert(
                "audio.translate".to_owned(),
                model_settings::NO_TRANSLATION.to_owned(),
            );
        }
        if resident {
            unavailable_settings.insert(
                "audio.threads".to_owned(),
                model_settings::OWN_THREADS.to_owned(),
            );
        }
        if library::projector_path(&model).is_some() {
            unavailable_values.insert(
                "load.contextShift".to_owned(),
                HashMap::from([("true".to_owned(), load::NO_SHIFT_WITH_PROJECTOR.to_owned())]),
            );
        }
        Ok(ModelSettingsDocument {
            hardware: Vec::new(),
            files: model
                .files
                .iter()
                .map(|file| crate::model_settings::ModelFileInfo {
                    filename: file.path.clone(),
                    size_bytes: file.size_bytes,
                    part: file.part.clone(),
                })
                .collect(),
            effective: model.defaults.with(&overrides),
            catalog: model.defaults,
            overrides,
            loaded: self.runtime.lock().unwrap().get(id).and_then(|r| {
                r.loaded_config.clone().map(|config| LoadConfig {
                    context_length: r
                        .context_length
                        .map(|slot| slot.saturating_mul(config.slots())),
                    ..config
                })
            }),
            supported_values,
            unavailable_settings,
            unavailable_values,
        })
    }

    pub fn set_model_settings(
        &self,
        id: &str,
        settings: ModelSettings,
    ) -> Result<ModelSettingsDocument> {
        let model = self
            .model(id)
            .ok_or_else(|| fail("model_unknown", format!("no model named {id}")))?;
        let effective = model.defaults.with(&settings);
        if settings != ModelSettings::default() {
            let engines = self.engines.lock().unwrap();
            effective.validate_for(
                &model,
                &self.models(),
                &engines.selected_options(&model.engine),
                &engines.selected_values(&model.engine),
                crate::resident::serves(&engines, &model),
            )?;
        }
        let mut stored = self.model_settings.write().unwrap();
        let mut next = stored.clone();
        let chosen = stored.get(id).and_then(|old| old.audio.hardware.as_ref())
            != settings.audio.hardware.as_ref();
        if settings == ModelSettings::default() {
            next.remove(id);
        } else {
            next.insert(id.to_string(), settings);
        }
        model_settings::write(&next)?;
        *stored = next;
        drop(stored);
        if chosen {
            self.residents.hardware_chosen(id);
            self.residents.stop_idle(|model| model == id);
        }
        self.events.control(ControlEvent::CatalogChanged);
        self.settings_document(id)
    }

    /// The ids of every library model a family serves.
    fn family_ids(&self, kind: &str) -> HashSet<String> {
        self.models()
            .into_iter()
            .filter(|m| m.engine == kind)
            .map(|m| m.id)
            .collect()
    }

    pub fn ensure_runtime_idle(&self, kind: &str) -> Result<()> {
        let model_ids = self.family_ids(kind);
        let active: u32 = self
            .runtime
            .lock()
            .unwrap()
            .iter()
            .filter(|(id, _)| model_ids.contains(*id))
            .map(|(_, r)| r.active)
            .sum();
        let rendering = self
            .renders
            .active(None)
            .iter()
            .any(|job| model_ids.contains(&job.model));
        let engines_busy = model_ids.iter().any(|id| self.residents.busy(id));
        if active > 0 || rendering || engines_busy {
            return Err(fail("no_capacity", format!("{kind} is in use. Wait for its requests to finish before changing its runtime.")));
        }
        Ok(())
    }

    /// Ends every live connection of a peer, so a grant revoked while it is
    /// connected takes effect now and not at its next dial. Its open plans
    /// and its render jobs are cancelled with it; what is ready stays.
    pub fn drop_peer(self: &Arc<Self>, endpoint_id: &str) {
        if let Some(link) = self.peers.lock().unwrap().remove(endpoint_id) {
            for conn in link.conns {
                conn.close(1u32.into(), b"revoked");
            }
        }
        crate::plans::revoke_requester(self, endpoint_id);
        self.renders.cancel_requester(endpoint_id);
    }

    /// Records that a surface asked this engine for a model. The principal
    /// is the channel's: `loopback` for the platform on this machine, the
    /// granted endpoint id for a peer.
    pub fn note_surface(&self, principal: &str, kind: &'static str, model: &str) {
        let now = unix_now();
        let mut surfaces = self.surfaces.lock().unwrap();
        let surface = surfaces.entry(principal.to_string()).or_insert(Surface {
            kind,
            since: now,
            models: HashMap::new(),
        });
        surface.models.insert(model.to_string(), now);
    }

    /// Keeps what a search read of the speech models on the library, whose own
    /// files say nothing of what was measured: a model's card has it, and what a
    /// file states goes on standing over its card. Another repository's file of
    /// the same weights holds the scores a model's own card may lack; its speed
    /// is its runtime's, so only the errors are taken.
    pub fn learn_speech(&self, found: &[crate::huggingface::Found]) {
        let mut learned = Vec::new();
        for record in self.models.write().unwrap().iter_mut() {
            if record.role != "transcription" {
                continue;
            }
            let repo = record.source.repo.as_str();
            let held = record.capabilities.speech.clone().unwrap_or_default();
            let mut next = held.clone();
            if let Some(card) = found
                .iter()
                .find(|row| row.repo.eq_ignore_ascii_case(repo))
                .and_then(|row| row.speech.as_ref())
            {
                if next.languages.is_empty() {
                    next.languages.clone_from(&card.languages);
                }
                next.errors.clone_from(&card.errors);
                next.seconds = card.seconds;
                next.processor_seconds = card.processor_seconds;
                next.translates = held.translates.or(card.translates);
                next.detects = held.detects.or(card.detects);
            }
            if next.errors.is_empty() {
                let twin = found.iter().find_map(|row| {
                    let errors = &row.speech.as_ref()?.errors;
                    (row.base_model.as_deref()?.eq_ignore_ascii_case(repo) && !errors.is_empty())
                        .then_some(errors)
                });
                if let Some(errors) = twin {
                    next.errors.clone_from(errors);
                }
            }
            if next != held {
                record.capabilities.speech = Some(next);
                learned.push(record.clone());
            }
        }
        if learned.is_empty() {
            return;
        }
        for record in &learned {
            if let Err(error) = library::rewrite_capabilities(record) {
                tracing::warn!(model = %record.id, "Keeping the model's card: {error:#}");
            }
        }
        self.events.control(ControlEvent::CatalogChanged);
    }

    /// Keeps a resident model past the keep-alive and the resident count,
    /// or lets it go again. The pin is residency state: it ends when the
    /// model leaves memory, however it leaves.
    pub fn set_pinned(&self, id: &str, pinned: bool) -> Result<()> {
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        if library::is_draft(&model) {
            return Err(fail("invalid_request", "Auxiliary draft weights follow their target model's residency and cannot be pinned independently"));
        }
        if library::is_adapter(&model) {
            return Err(fail(
                "invalid_request",
                "A LoRA adapter follows its base model's residency and cannot be pinned on its own",
            ));
        }
        let mut runtime = self.runtime.lock().unwrap();
        let Some(r) = runtime.get_mut(id).filter(|r| r.loaded_at.is_some()) else {
            return Err(fail(
                "model_unavailable",
                format!("{id} is not loaded; load it before keeping it loaded"),
            ));
        };
        r.pinned = pinned;
        drop(runtime);
        self.events.control(ControlEvent::CatalogChanged);
        Ok(())
    }

    /// Starts a server family's router on its selected build, or records
    /// why it cannot. Called at boot and again by every load, so a router
    /// whose process has ended is replaced by the next load rather than
    /// served.
    pub async fn router_start(self: &Arc<Self>, kind: &str) -> Result<()> {
        let mut routers = self.routers.lock().await;
        if self.stopping.load(Ordering::Acquire) {
            return Err(fail("no_capacity", "The inference server is shutting down"));
        }
        if let Some(router) = routers.get(kind) {
            match router.exited() {
                None => return Ok(()),
                Some(status) => self.router_ended(&mut routers, kind, status),
            }
        }
        let started: Result<Router> = async {
            let exe = self.engines.lock().unwrap().selected_binary(kind)?;
            crate::router::write_preset(kind, &self.preset_text(kind, None)?)?;
            let preset = crate::paths::preset_file(kind);
            let max_loaded = self.settings.read().unwrap().max_loaded;
            let router = Router::start(
                kind,
                &exe,
                &preset,
                max_loaded,
                self.loopback.clone(),
                self.events.control.clone(),
            )
            .await?;
            // The build's folder names the build; the path above it is
            // the data folder, the same for every build.
            let build = exe
                .parent()
                .and_then(std::path::Path::file_name)
                .expect("an engine binary sits in its build's folder");
            tracing::info!(
                "{kind} router on port {} with {}",
                router.port,
                build.to_string_lossy()
            );
            Ok(router)
        }
        .await;
        match started {
            Ok(router) => {
                let router = Arc::new(router);
                tokio::spawn(
                    self.clone()
                        .watch_router(kind.to_owned(), Arc::downgrade(&router)),
                );
                routers.insert(kind.to_owned(), router);
                self.router_errors.lock().unwrap().remove(kind);
            }
            Err(e) => {
                let build = self.engines.lock().unwrap().selected.get(kind).cloned();
                crate::telemetry::runtime_failed(
                    self,
                    &build.unwrap_or_default(),
                    crate::fail::code(&e),
                    None,
                    crate::fail::ended(&e),
                );
                self.router_errors
                    .lock()
                    .unwrap()
                    .insert(kind.to_owned(), crate::fail::message(&e));
                drop(routers);
                self.events.control(ControlEvent::EngineState {
                    engines: self.engine_states().await,
                });
                return Err(e);
            }
        }
        drop(routers);
        self.events.control(ControlEvent::EngineState {
            engines: self.engine_states().await,
        });
        Ok(())
    }

    /// Puts a preset in front of a family's router where it says something
    /// the router has not read. The re-read is how the engine takes new
    /// load settings, and it unloads the models whose settings changed, so
    /// the residency plan forgets whatever the router no longer holds.
    async fn preset_apply(&self, kind: &str, text: &str) -> Result<()> {
        if !crate::router::write_preset(kind, text)? {
            return Ok(());
        }
        let mut resident = Vec::new();
        if let Some(router) = self.routers.lock().await.get(kind) {
            router.reload().await?;
            resident = router.loaded_ids();
        }
        let family = self.family_ids(kind);
        let mut runtime = self.runtime.lock().unwrap();
        for (id, r) in runtime.iter_mut() {
            if family.contains(id) && !resident.contains(id) {
                r.unloaded();
            }
        }
        Ok(())
    }

    /// Follows a family's router until its process ends, and the process of
    /// each model it holds. A router that ends while the family still runs
    /// on it ended on its own.
    async fn watch_router(self: Arc<Self>, kind: String, router: Weak<Router>) {
        let Some(changed) = router.upgrade().map(|router| router.changed.clone()) else {
            return;
        };
        let (router, status) = loop {
            let _ = tokio::time::timeout(ROUTER_WATCH, changed.notified()).await;
            let Some(router) = router.upgrade() else {
                return;
            };
            if let Some(status) = router.exited() {
                break (router, status);
            }
            self.models_ended(&kind, &router).await;
        };
        let _plan = self.residency.lock().await;
        let mut routers = self.routers.lock().await;
        if !routers
            .get(&kind)
            .is_some_and(|serving| Arc::ptr_eq(serving, &router))
        {
            return;
        }
        self.router_ended(&mut routers, &kind, status);
        drop(routers);
        self.events.control(ControlEvent::EngineState {
            engines: self.engine_states().await,
        });
    }

    /// Forgets a family's router whose process ended on its own. Every
    /// model it held left memory with the process, and its pin with it;
    /// the next load starts the router again.
    fn router_ended(
        &self,
        routers: &mut HashMap<String, Arc<Router>>,
        kind: &str,
        status: std::process::ExitStatus,
    ) {
        tracing::warn!("{kind} router ended with {status}");
        let build = self.engines.lock().unwrap().selected.get(kind).cloned();
        let router = routers.remove(kind);
        let last = router.as_ref().map(|router| router.last_line());
        crate::telemetry::runtime_failed(
            self,
            &build.unwrap_or_default(),
            "engine_failed",
            None,
            crate::fail::Ended::of(status, last.as_deref().unwrap_or_default()),
        );
        if let Some(router) = router {
            router.ended();
        }
        self.router_errors.lock().unwrap().insert(
            kind.to_owned(),
            format!("ended with {status}; the next model load starts it again"),
        );
        self.family_unloaded(kind);
        self.wake_loads();
    }

    /// Records out of memory each model whose own process ended on its own
    /// while its router runs on: the router reports it failed while the
    /// Server holds it resident. Its pin ends with it.
    async fn models_ended(&self, kind: &str, router: &Router) {
        let ended = || -> Vec<String> {
            let runtime = self.runtime.lock().unwrap();
            router
                .failed_ids()
                .into_iter()
                .filter(|id| runtime.get(id).is_some_and(|r| r.loaded_at.is_some()))
                .collect()
        };
        if ended().is_empty() {
            return;
        }
        let _plan = self.residency.lock().await;
        let build = self.engines.lock().unwrap().selected.get(kind).cloned();
        for id in ended() {
            tracing::warn!("{id} ended on its own");
            crate::telemetry::runtime_failed(
                self,
                build.as_deref().unwrap_or_default(),
                "engine_failed",
                self.model(&id).as_ref(),
                router.end_of(&id),
            );
            self.touch(&id, Runtime::unloaded);
            self.events.control(ControlEvent::ModelResidency {
                model_id: id,
                state: CatalogModelState::Present,
                progress: None,
                load: None,
                waiting: None,
            });
        }
        self.wake_loads();
    }

    /// Stops a family's router, with every model it holds, and the engines
    /// of the family's models that nobody uses.
    pub async fn stop_family(&self, kind: &str) {
        if let Some(router) = self.routers.lock().await.remove(kind) {
            router.kill();
        }
        let family = self.family_ids(kind);
        if self.residents.stop_idle(|model| family.contains(model)) {
            self.events.control(ControlEvent::CatalogChanged);
        }
        self.family_unloaded(kind);
    }

    /// Records every model of a family out of memory.
    fn family_unloaded(&self, kind: &str) {
        let family = self.family_ids(kind);
        let mut runtime = self.runtime.lock().unwrap();
        for (id, r) in runtime.iter_mut() {
            if family.contains(id) {
                r.unloaded();
            }
        }
    }

    /// Starts the router of every server family whose selected build is on
    /// disk; a family that cannot start is logged and left to the next
    /// load.
    pub async fn router_start_all(self: &Arc<Self>) {
        let kinds: Vec<String> = {
            let engines = self.engines.lock().unwrap();
            engines
                .server_kinds()
                .into_iter()
                .filter(|kind| engines.selected_row(kind).is_some_and(|row| row.installed))
                .collect()
        };
        for kind in kinds {
            if let Err(e) = self.router_start(&kind).await {
                tracing::warn!("{kind} not started: {e:#}");
            }
        }
    }

    /// Stops every router.
    pub async fn router_stop_all(&self) {
        let kinds: Vec<String> = self.routers.lock().await.keys().cloned().collect();
        for kind in kinds {
            self.stop_family(&kind).await;
        }
    }

    /// Whether a model's own process, or its family's router, has ended or
    /// ends within the time, by the router's listing read now and its status
    /// stream after: the stream reports a child that ended a moment after
    /// the answer the child left unfinished.
    pub async fn model_ended(&self, kind: &str, model: &str, within: Duration) -> bool {
        let Some(router) = self.routers.lock().await.get(kind).cloned() else {
            return true;
        };
        if router.refresh().await.is_err() {
            return true;
        }
        let deadline = tokio::time::Instant::now() + within;
        loop {
            let changed = router.changed.notified();
            let loaded = router
                .status(model)
                .is_some_and(|m| m.status == RouterStatus::Loaded);
            if router.exited().is_some() || !loaded {
                return true;
            }
            if tokio::time::timeout_at(deadline, changed).await.is_err() {
                return false;
            }
        }
    }

    /// The address and bearer of the router that serves a family, for a
    /// request proxied to it.
    pub async fn router_target(&self, kind: &str, path: &str) -> Result<(String, String)> {
        let routers = self.routers.lock().await;
        let router = routers.get(kind).ok_or_else(|| {
            fail(
                "engine_absent",
                format!("the {kind} runtime is not running"),
            )
        })?;
        Ok((router.url(path), router.bearer()))
    }

    /// Every model resident on any router.
    pub async fn resident_ids(&self) -> Vec<String> {
        self.routers
            .lock()
            .await
            .values()
            .flat_map(|router| router.loaded_ids())
            .collect()
    }

    /// Each engine kind the host knows, with the state of its selection.
    pub async fn engine_states(&self) -> Vec<EngineState> {
        let routers_up: Vec<String> = self.routers.lock().await.keys().cloned().collect();
        let router_errors = self.router_errors.lock().unwrap().clone();
        let engines = self.engines.lock().unwrap();
        engines
            .selected
            .keys()
            .map(|kind| {
                let row = engines.selected_row(kind);
                let version = row.map(|r| r.spec.build.clone()).unwrap_or_default();
                let (state, reason) = match row {
                    None => (
                        EngineRunState::Stopped,
                        Some(format!("no {kind} engine on this machine")),
                    ),
                    Some(row) if row.status.state != Compat::Compatible => (
                        EngineRunState::Failed,
                        Some(format!(
                            "{}: {:?}{}",
                            row.spec.name,
                            row.status.state,
                            row.status
                                .reason
                                .as_deref()
                                .map(|r| format!(" ({r})"))
                                .unwrap_or_default()
                        )),
                    ),
                    Some(row) if row.spec.shape == Shape::Server && !routers_up.contains(kind) => {
                        (EngineRunState::Failed, router_errors.get(kind).cloned())
                    }
                    Some(_) => (EngineRunState::Running, None),
                };
                EngineState {
                    name: kind.clone(),
                    version,
                    state,
                    reason,
                }
            })
            .collect()
    }

    pub async fn health(&self) -> HealthStatus {
        let engines = self.engine_states().await;
        let degraded = engines.iter().any(|e| e.state != EngineRunState::Running);
        HealthStatus {
            ok: !degraded,
            detail: Some(format!("hearthd {}", env!("CARGO_PKG_VERSION"))),
            version: env!("CARGO_PKG_VERSION"),
            engines,
            degraded: degraded.then_some(true),
            runtime_updates: crate::updates::listing(self)
                .into_iter()
                .filter(|(_, update)| update.unseen)
                .map(|(kind, _)| kind)
                .collect(),
        }
    }

    /// The library and what is loaded, in one document.
    pub async fn catalog_document(&self) -> ModelCatalog {
        let library_models = self.models();
        let mut fits: HashMap<String, Vec<String>> = tokio::task::block_in_place(|| {
            library_models
                .iter()
                .filter(|m| library::is_adapter(m) && library::present(m))
                .map(|m| (m.id.clone(), crate::loras::fitting(m, &library_models)))
                .collect()
        });
        let holders = self.memory_holders().await;
        let routers = self.routers.lock().await;
        let planned: HashSet<String> = self
            .plans
            .lock()
            .unwrap()
            .values()
            .filter(|plan| plan.state.live())
            .map(|plan| plan.model.id.clone())
            .collect();
        let settings = self.settings.read().unwrap().clone();
        let (keep_alive, vision_model, fit_min_context) = (
            settings.keep_alive_seconds,
            settings.vision_model.clone(),
            settings.fit_min_context,
        );
        let (engine_kinds, families, devices, runtimes_installing, published) = {
            let engines = self.engines.lock().unwrap();
            let kinds: Vec<String> = engines
                .rows
                .iter()
                .filter(|r| r.installed)
                .map(|r| r.spec.engine.clone())
                .collect();
            let published: HashMap<String, crate::adapters::Published> = engines
                .rows
                .iter()
                .map(|r| {
                    let engine = r.spec.engine.clone();
                    let published = crate::adapters::Published::of(&engines, &engine);
                    (engine, published)
                })
                .collect();
            let families: HashMap<String, Option<crate::reads::Builds>> = engines
                .server_kinds()
                .into_iter()
                .map(|kind| {
                    let builds = crate::reads::builds(&engines, &kind);
                    (kind, builds)
                })
                .collect();
            (
                kinds,
                families,
                engines.devices.clone(),
                engines.installing(),
                published,
            )
        };
        let snapshot = crate::memory::probe::snapshot(&devices);
        let limits = crate::memory::limits(&settings);
        // The answer is read before the library, which takes an answer's
        // rows before the answer is kept.
        let recommendations = self.recommended.document();
        let recommendation = self.recommendation();
        let curated = self.recommended.ids();
        let runtime = self.runtime.lock().unwrap();
        let models = self
            .models()
            .into_iter()
            .map(|m| {
                let rt = runtime.get(&m.id);
                let routed = routers.get(&m.engine).and_then(|r| r.status(&m.id));
                let load = routed.as_ref().and_then(|r| r.load);
                let (state, reason, progress, instance) = if let Some((got, total)) =
                    rt.and_then(|r| r.downloading)
                {
                    (
                        CatalogModelState::Downloading,
                        None,
                        Some(DownloadProgressBytes {
                            received_bytes: got,
                            total_bytes: total,
                        }),
                        None,
                    )
                } else if !library::present(&m) && crate::elsewhere::linked(&m) {
                    (
                        CatalogModelState::Unavailable,
                        Some(crate::elsewhere::gone(&m)),
                        None,
                        None,
                    )
                } else if !library::present(&m) {
                    (
                        CatalogModelState::Absent,
                        rt.and_then(|r| r.failed.clone()),
                        None,
                        None,
                    )
                } else if !engine_kinds.contains(&m.engine) {
                    (
                        CatalogModelState::Unavailable,
                        Some(format!(
                            "Needs a {} build: install one on the Server's Runtime page.",
                            m.engine
                        )),
                        None,
                        None,
                    )
                } else if let Some(words) = families
                    .get(&m.engine)
                    .and_then(Option::as_ref)
                    .and_then(|builds| self.reads.refusal(&m.id, builds))
                {
                    (CatalogModelState::Unavailable, Some(words), None, None)
                } else if let Some((loaded_at, idle_seconds)) = self.residents.instance(&m.id) {
                    (
                        CatalogModelState::Resident,
                        None,
                        None,
                        Some(ModelInstance {
                            context_length: None,
                            gpu_offload: None,
                            flash_attention: None,
                            loaded_at,
                            keep_alive_seconds: keep_alive,
                            idle_seconds,
                            pinned: false,
                            tokens_per_second: None,
                        }),
                    )
                } else {
                    match routed {
                        Some(r) if r.status == RouterStatus::Loaded => (
                            CatalogModelState::Resident,
                            None,
                            None,
                            Some(ModelInstance {
                                context_length: r.n_ctx,
                                gpu_offload: rt
                                    .and_then(|r| r.loaded_config.as_ref())
                                    .and_then(|c| c.gpu_offload),
                                flash_attention: rt
                                    .and_then(|r| r.loaded_config.as_ref())
                                    .and_then(|c| c.flash_attention),
                                loaded_at: rt.and_then(|r| r.loaded_at).unwrap_or(0),
                                keep_alive_seconds: keep_alive,
                                idle_seconds: rt.and_then(|r| match r.active {
                                    0 => r.last_used.map(|t| t.elapsed().as_secs()),
                                    _ => None,
                                }),
                                pinned: rt.is_some_and(|r| r.pinned),
                                tokens_per_second: rt.and_then(|r| r.tokens_per_second),
                            }),
                        ),
                        Some(r) if r.status == RouterStatus::Loading => {
                            (CatalogModelState::Loading, None, None, None)
                        }
                        _ => match rt.and_then(|r| r.failed.clone()) {
                            Some(reason) => (CatalogModelState::Failed, Some(reason), None, None),
                            None => (CatalogModelState::Present, None, None, None),
                        },
                    }
                };
                let resolved = self.resolved_settings(&m);
                let config = resolved.load;
                let memory = matches!(
                    state,
                    CatalogModelState::Present | CatalogModelState::Failed
                )
                .then(|| {
                    if crate::render::Kind::of_role(&m.role).is_some() {
                        return self.media_memory(&m, &snapshot, &holders, &settings);
                    }
                    let builds = families.get(&m.engine)?.as_ref()?;
                    let args = load::estimate_args(&config, &m, &library_models).ok()?;
                    let estimate = self.reads.surveyed(&m.id, builds, &args)?;
                    let asked = rt.map(|r| r.asked).unwrap_or_default();
                    self.memory_plan(
                        &m, &config, asked, &estimate, &snapshot, &holders, &settings,
                    )
                })
                .flatten();
                let streams = config.slots();
                // Explicit context is a total pool; the auto-fit minimum is per sequence.
                let planned_context_length = config
                    .context_length
                    .map(|context| {
                        let context = context / streams;
                        m.max_context_length
                            .map_or(context, |maximum| context.min(maximum))
                    })
                    .or_else(|| {
                        m.max_context_length.map(|maximum| {
                            if config.fit == Some(false) {
                                maximum / streams
                            } else {
                                maximum.min(fit_min_context)
                            }
                        })
                    })
                    .filter(|context| *context > 0)
                    .map(|context| {
                        rt.and_then(|r| r.asked.least.max(r.asked.wish))
                            .map_or(context, |asked| context.max(asked))
                    });
                let (_, reasoning_levels, reasoning_level) =
                    self.reasoning_of(&m, &resolved.prompt);
                // The window one request gets: a slot's while resident, as
                // the runtime states it, else the pool the memory plan loads
                // over its slots, else the per-slot window the settings plan.
                let context_tokens = instance
                    .as_ref()
                    .and_then(|i| i.context_length)
                    .or_else(|| {
                        memory
                            .as_ref()
                            .filter(|plan| plan.ready)
                            .and_then(|plan| plan.context_tokens)
                            .map(|context| context / streams)
                    })
                    .filter(|context| *context > 0)
                    .or(planned_context_length);
                CatalogModel {
                    id: m.id.clone(),
                    name: m.name.clone(),
                    label: library::label(&m, &library_models, &curated),
                    identity: crate::model_identity::for_model(&m),
                    role: m.role.clone(),
                    engine: m.engine.clone(),
                    format: m.format.clone(),
                    quantization: m.quantization.clone(),
                    size_bytes: m.files.iter().map(|f| f.size_bytes).sum(),
                    projector_bytes: m
                        .files
                        .iter()
                        .filter(|f| f.part == "projector")
                        .map(|f| f.size_bytes)
                        .sum(),
                    params: m.params,
                    max_context_length: m.max_context_length,
                    context_tokens,
                    capabilities: CatalogCapabilities {
                        tasks: {
                            let mut tasks = m.capabilities.tasks.clone();
                            if let Some(task) = crate::model_tasks::supported(&m.role) {
                                if !tasks.iter().any(|value| value == task) {
                                    tasks.push(task.to_owned());
                                }
                            }
                            tasks
                        },
                        vision: m.capabilities.vision,
                        tools: m.capabilities.tools,
                        reasoning: m.capabilities.thinks(),
                        reasoning_levels: reasoning_levels
                            .iter()
                            .map(|l| (*l).to_owned())
                            .collect(),
                        reasoning_level: reasoning_level.map(str::to_owned),
                        speech: m.capabilities.speech.clone(),
                    },
                    location: "device".into(),
                    provider: "hearthd".into(),
                    load: load.filter(|_| state == CatalogModelState::Loading),
                    state,
                    reason,
                    progress,
                    instance,
                    curated: curated.contains(&m.id),
                    unused: m.source.kind == "huggingface"
                        && crate::huggingface::downloaded(&m.id)
                        && !planned.contains(&m.id),
                    cramped: (families.contains_key(&m.engine)
                        && !library::is_auxiliary(&m)
                        && library::present(&m))
                    .then(|| {
                        crate::memory::cramped_words(
                            &snapshot,
                            &limits,
                            library::weights_mib(&m) + library::projector_mib(&m),
                            &library::label(&m, &library_models, &curated),
                        )
                    })
                    .flatten(),
                    memory,
                    jobs: crate::adapters::jobs(
                        &m,
                        &self.resolved_settings(&m),
                        published.get(&m.engine).unwrap_or(&Default::default()),
                    ),
                    fits: fits.remove(&m.id).unwrap_or_default(),
                    triggers: m.triggers.clone(),
                    license: m.license.clone(),
                    newer_bytes: m.newer_bytes,
                    embedding: m.embedding.clone(),
                }
            })
            .collect();
        ModelCatalog {
            recommended: recommendation
                .into_iter()
                .map(|(role, m)| (role, m.id))
                .collect(),
            graphics: crate::recommend::graphics_mib(&snapshot) > 0,
            runtimes_installing,
            vision_model,
            models,
            recommendations,
        }
    }

    /// The models resident on one router with what the plan knows about
    /// each: `(id, active, last_used, pinned)`.
    fn resident(&self, router: &Router) -> Vec<(String, u32, Option<Instant>, bool)> {
        let ids = router.loaded_ids();
        let runtime = self.runtime.lock().unwrap();
        ids.into_iter()
            .map(|id| {
                runtime
                    .get(&id)
                    .map(|r| (id.clone(), r.active, r.last_used, r.pinned))
                    .unwrap_or((id, 0, None, false))
            })
            .collect()
    }

    /// Makes a text model resident with the settings the resolution order
    /// gives it under `request` and answers the resolved set, whose context
    /// length is the one the engine allocated, with the lease that counts
    /// one request on it. The count starts when the load is decided, so a
    /// load under way is a running turn to every eviction, sweep, runtime
    /// change and render. A model already resident under other settings is
    /// reloaded under these; with no `request`, a resident instance whose
    /// context the request holds serves under the settings it was loaded
    /// with. One the Server's other models and jobs held back as it loaded
    /// is reloaded under its own settings, its pin kept, where it loads
    /// larger now that its last request has ended. A reload unloads the
    /// resident instance only once the plan that counts its memory as free
    /// loads. The memory broker decides each load: it loads, unloads idle
    /// models first unless the model embeds or ranks, gives it less of the
    /// graphics card, refuses it, or has it wait for busy models, and the
    /// wait shows on the model's residency frames until memory comes free.
    /// A load that names a draft the engine did not take is undone and
    /// refused rather than served without speculation. What a request
    /// `asked` joins what the model's earlier requests asked once a load
    /// holds it; a refused load whose request asked more context than
    /// memory holds carries [`Holds`].
    pub async fn ensure_loaded(
        self: &Arc<Self>,
        id: &str,
        request: Option<&LoadConfig>,
        asked: Asked,
    ) -> Result<(LoadConfig, Lease)> {
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        if library::is_draft(&model) {
            return Err(fail("invalid_request", "Auxiliary draft weights are selected through a target model's speculative decoding settings"));
        }
        if library::is_adapter(&model) {
            return Err(fail(
                "invalid_request",
                "A LoRA adapter loads on its base model, chosen in the base model's settings",
            ));
        }
        let label = self.label(&model);
        if self.engines.lock().unwrap().shape_of(&model.engine) != Some(Shape::Server) {
            return Err(fail(
                "model_unavailable",
                format!("{label} does not use a language runtime"),
            ));
        }
        if !library::present(&model) {
            let downloading = self
                .runtime
                .lock()
                .unwrap()
                .get(id)
                .is_some_and(|r| r.downloading.is_some());
            return Err(fail(
                "model_unavailable",
                if downloading {
                    format!("{label} is still downloading")
                } else {
                    format!("{label} is not downloaded")
                },
            ));
        }
        let since = Instant::now();
        let mut noted = None;
        loop {
            let freed = self.freed.notified();
            match self.try_load(&model, request, asked).await? {
                Attempt::Loaded(loaded) => {
                    self.touch(id, |r| r.asked = r.asked.with(asked));
                    return Ok(*loaded);
                }
                Attempt::Wait(reason) => {
                    if since.elapsed() > WAIT_LIMIT {
                        let build = self
                            .engines
                            .lock()
                            .unwrap()
                            .selected
                            .get(&model.engine)
                            .cloned();
                        crate::telemetry::load_finished(
                            self,
                            &model,
                            &build.unwrap_or_default(),
                            since.elapsed().as_secs_f64(),
                            Err("no_capacity"),
                        );
                        self.events.control(ControlEvent::ModelResidency {
                            model_id: id.to_owned(),
                            state: CatalogModelState::Present,
                            progress: None,
                            load: None,
                            waiting: None,
                        });
                        return Err(fail("no_capacity", format!("{label}: {reason}")));
                    }
                    if noted.as_ref() != Some(&reason) {
                        self.journal.note(format!("{label}: {reason}."));
                        noted = Some(reason.clone());
                    }
                    self.events.control(ControlEvent::ModelResidency {
                        model_id: id.to_owned(),
                        state: CatalogModelState::Loading,
                        progress: None,
                        load: None,
                        waiting: Some(reason),
                    });
                    let _ = tokio::time::timeout(Duration::from_secs(5), freed).await;
                }
            }
        }
    }

    /// One try at a load under the load and residency locks, with what the
    /// model's requests asked and `more`, what this request asks: the model
    /// is served as it is, or loaded as the broker decides, or the broker
    /// has it wait.
    async fn try_load(
        self: &Arc<Self>,
        model: &ModelRecord,
        request: Option<&LoadConfig>,
        more: Asked,
    ) -> Result<Attempt> {
        let _load = self.loads.lock().await;
        let _files = crate::models_folder::hold(self)?;
        let plan = self.residency.lock().await;
        self.require_installed(&model.id)?;
        let current = self
            .model(&model.id)
            .context("The model left the library")?;
        let model = &current;
        let id = model.id.as_str();
        let label = self.label(model);
        let kind = model.engine.clone();
        self.admit()?;
        let settings = self.resolved_settings(model);
        let mut config = request.map_or_else(
            || settings.load.clone(),
            |request| settings.load.with(request),
        );
        let mut prompt = settings.prompt;
        let asked = self.asked(id).with(more);
        if let Some((least, most)) = asked
            .least
            .zip(model.max_context_length)
            .filter(|(least, most)| least > most)
        {
            return Err(fail(
                "model_unavailable",
                format!(
                    "{label} reads at most {} tokens at once, and the request needs {}.",
                    crate::memory::grouped(most.into()),
                    crate::memory::grouped(least.into())
                ),
            ));
        }
        self.router_start(&kind).await?;
        let router = self
            .routers
            .lock()
            .await
            .get(&kind)
            .cloned()
            .expect("router started above");
        // The resident instance a load replaces, by whether it is pinned;
        // and, where it loads again only to load larger, how it was held
        // back and the settings it runs with.
        let mut replaced = None;
        let mut regain = None;
        if router.status(id).map(|m| m.status) == Some(RouterStatus::Loaded) {
            let (kept, pinned) = {
                let runtime = self.runtime.lock().unwrap();
                let resident = runtime.get(id);
                let kept = resident
                    .filter(|r| {
                        asked
                            .least
                            .is_none_or(|least| r.context_length.is_some_and(|n| n >= least))
                            && (request.is_none()
                                || (r.requested_config.as_ref() == Some(&config)
                                    && r.loaded_prompt.as_ref() == Some(&prompt)))
                    })
                    .and_then(|r| {
                        Some((
                            r.requested_config.clone()?,
                            r.loaded_config.clone()?,
                            r.loaded_prompt.clone()?,
                            r.held_back,
                        ))
                    });
                (kept, resident.is_some_and(|r| r.pinned))
            };
            match kept {
                Some((requested, loaded, own, held_back)) => {
                    let due = held_back.filter(HeldBack::due);
                    // The survey's estimate rules a larger load out at no
                    // cost; one the survey has not read under these
                    // settings is weighed by the exact plan below.
                    let weighs = match due {
                        Some(held_back) => {
                            self.regains(model, &requested, asked, held_back).await != Some(false)
                        }
                        None => false,
                    };
                    if !weighs {
                        if due.is_some() {
                            self.weighed(id);
                        }
                        let lease = self.lease(id);
                        return Ok(Attempt::Loaded(Box::new((
                            self.resident_under(id, &router, loaded, own),
                            lease,
                        ))));
                    }
                    config = requested;
                    prompt = own;
                    regain = due.map(|held_back| (held_back, loaded));
                }
                None => {
                    // A request streaming through the resident instance
                    // would die with it.
                    if self.active(id) > 0 {
                        return Ok(Attempt::Wait(format!(
                            "Waiting for {label} to finish under its other settings"
                        )));
                    }
                    tracing::info!("{id} loads again under other settings");
                }
            }
            replaced = Some(pinned);
        }
        for dependency in config
            .draft_model
            .iter()
            .chain(config.loras.iter().flatten().map(|lora| &lora.adapter))
        {
            self.require_installed(dependency)?;
        }
        {
            let engines = self.engines.lock().unwrap();
            load::validate_supported(
                &config,
                model,
                &self.models(),
                &engines.selected_options(&kind),
                &engines.selected_values(&kind),
            )?;
        }
        let began = Instant::now();
        let (server, build, spacing) = {
            let engines = self.engines.lock().unwrap();
            (
                engines.selected_binary(&kind)?,
                engines.selected.get(&kind).cloned().unwrap_or_default(),
                engines.checkpoint_spacing(&kind),
            )
        };
        let spacing = spacing.ok_or_else(|| {
            fail(
                "engine_failed",
                format!(
                    "The selected {kind} build publishes no spacing of its context checkpoints"
                ),
            )
        })?;
        let holders = self.memory_holders().await;
        let load_plan = self
            .plan_load(
                model,
                &config,
                asked,
                &holders,
                replaced.map(|_| id),
                &build,
                spacing,
                None,
            )
            .await;
        if let Some((regained, loaded)) = regain {
            let larger = load_plan
                .as_ref()
                .is_ok_and(|plan| regained.outgrown_by(&plan.planned, plan.held_back.is_some()));
            if !larger {
                self.weighed(id);
                let lease = self.lease(id);
                return Ok(Attempt::Loaded(Box::new((
                    self.resident_under(id, &router, loaded, prompt),
                    lease,
                ))));
            }
            self.journal.note(format!(
                "Loading {label} again with the memory other models held when it loaded."
            ));
        }
        let LoadPlan {
            planned,
            limited,
            held_back,
            snapshot,
            shape,
            contexts,
            base_mib,
        } = load_plan?;
        let context = |device: &str| contexts.get(device).copied().unwrap_or(0);
        let refused = match planned.decision {
            Decision::Load {
                budget,
                evict,
                shrunk,
                room_mib,
            } => Ok((budget, evict, shrunk, room_mib)),
            Decision::Wait { reason } => return Ok(Attempt::Wait(reason)),
            Decision::Crowded(crowded) => Err(crowded.words(
                &label,
                &asked
                    .least
                    .map_or_else(String::new, crate::memory::context_words),
            )),
            Decision::Refuse { reason } => Err(reason),
        };
        let (budget, evict, shrunk, room_mib) = match refused {
            Ok(load) => load,
            Err(reason) => {
                self.journal.note(format!("Refused {label}: {reason}"));
                let seconds = began.elapsed().as_secs_f64();
                crate::telemetry::load_finished(
                    self,
                    model,
                    &build,
                    seconds,
                    Err("model_unavailable"),
                );
                let refusal = fail("model_unavailable", reason);
                // The context that memory holds, with what the request asked
                // as a wish instead.
                let holds = match more.least {
                    Some(_) => self
                        .plan_load(
                            model,
                            &config,
                            Asked {
                                least: None,
                                wish: asked.least,
                            },
                            &holders,
                            replaced.map(|_| id),
                            &build,
                            spacing,
                            None,
                        )
                        .await
                        .ok()
                        .filter(|plan| {
                            matches!(
                                plan.planned.decision,
                                Decision::Load { .. } | Decision::Wait { .. }
                            )
                        }),
                    None => None,
                };
                return Err(match holds {
                    Some(plan) => refusal.context(Holds(plan.planned.context / config.slots())),
                    None => refusal,
                });
            }
        };
        // The runtime opens every device on its list, and on each takes its
        // own memory and the compute buffers of the products it moves there,
        // so a device that holds no layer is left off the list.
        let budget = with_layers(&budget, &contexts, &planned.estimate);
        let devices = if budget.values().all(|mib| *mib > 0) {
            config.devices.clone()
        } else {
            let used: Vec<String> = budget
                .iter()
                .filter(|(_, mib)| **mib > 0)
                .map(|(device, _)| device.clone())
                .collect();
            Some(if used.is_empty() {
                vec![load::NO_DEVICE.to_owned()]
            } else {
                used
            })
        };
        if replaced.is_some() {
            let resident: Vec<&Holder> = holders.iter().filter(|holder| holder.id == id).collect();
            let before = crate::memory::probe::snapshot(&self.engines.lock().unwrap().devices);
            router.unload(id).await?;
            self.touch(id, Runtime::unloaded);
            self.settle(&before, &resident).await;
        }
        let need = &planned.need;
        let mut listed = planned.estimate.listed.clone();
        if !evict.is_empty() {
            let evicted: Vec<&Holder> = holders.iter().filter(|h| evict.contains(&h.id)).collect();
            self.evict(&evicted, &label).await?;
            self.settle(&snapshot, &evicted).await;
            listed = crate::engines::list_devices(&server).await?;
        }
        listed.retain(|device| budget.get(&device.id) != Some(&0));
        if let Some(cause) = shrunk {
            let given: u64 = budget.values().sum();
            let whole: u64 = need.devices.values().sum();
            self.journal.note(format!(
                "Loaded {label} with {} of its {} on the graphics card: {cause}.",
                crate::memory::amount(given),
                crate::memory::amount(whole)
            ));
        }
        if let Some(set) = config.context_length {
            let short = if limited {
                "the limits in Model defaults allow no more"
            } else {
                "the device has too little memory free for more"
            };
            let wanted = asked
                .least
                .max(asked.wish)
                .map_or(0, |wanted| wanted.saturating_mul(config.slots()));
            let loaded = planned.context;
            let words = |tokens: u32| crate::memory::grouped(tokens.into());
            if loaded < set {
                self.journal.note(format!(
                    "Loaded {label} with {} of the {} tokens of context it is set to: {short}.",
                    words(loaded),
                    words(set)
                ));
            } else if loaded > set && loaded < wanted {
                self.journal.note(format!(
                    "Loaded {label} with {} tokens of context, more than the {} it is set to and less than the {} its requests ask for: {short}.",
                    words(loaded),
                    words(set),
                    words(wanted)
                ));
            } else if loaded > set {
                self.journal.note(format!(
                    "Loaded {label} with {} tokens of context, more than the {} it is set to: its requests need {}.",
                    words(loaded),
                    words(set),
                    words(wanted)
                ));
            }
        }
        let buffers: std::collections::BTreeMap<String, u64> = budget
            .iter()
            .map(|(device, mib)| (device.clone(), mib.saturating_sub(context(device))))
            .collect();
        let fitted = crate::fit::plan(
            &planned.estimate,
            &shape,
            &buffers,
            &listed,
            room_mib,
            !matches!(model.role.as_str(), "embedding" | "rerank"),
            self.settings.read().unwrap().cache_ram_mib,
        );
        tracing::info!(
            "{id}: context {}, budget {budget:?} MiB, about {} MiB in system memory, batch {}, prompt cache {} MiB, checkpoints {} MiB",
            planned.context,
            fitted.host_mib + base_mib,
            fitted.batch.map_or_else(
                || "as the engine sets it".to_owned(),
                |batch| batch.to_string()
            ),
            fitted.cache_ram_mib,
            need.growth_mib
        );
        let loaded = fitted.apply(LoadConfig {
            context_length: Some(planned.context),
            context_checkpoints: planned.checkpoints.or(config.context_checkpoints),
            devices,
            ..config.clone()
        });
        let section = Section {
            model: model.clone(),
            config: loaded.clone(),
            prompt: prompt.clone(),
            cache_ram_mib: Some(fitted.cache_ram_mib),
            fit_target: Some(fitted.fit_target.clone()),
        };
        self.preset_apply(&kind, &self.preset_text(&kind, Some(&section))?)
            .await?;
        let lease = self.lease(id);
        let claim = Claim {
            devices: budget
                .iter()
                .map(|(device, mib)| (device.clone(), (*mib).min(need.devices[device])))
                .collect(),
            host_mib: fitted.host_mib + base_mib,
            growth_mib: need.growth_mib + u64::from(fitted.cache_ram_mib),
            measured: false,
        };
        self.touch(id, |r| {
            r.unloaded();
            r.requested_config = Some(config.clone());
            r.loaded_config = Some(loaded.clone());
            r.loaded_prompt = Some(prompt.clone());
            r.cache_ram_mib = Some(fitted.cache_ram_mib);
            r.fit_target = Some(fitted.fit_target.clone());
            r.claim = Some(claim.clone());
            r.held_back = held_back;
            r.pinned = replaced == Some(true);
        });
        drop(plan);
        let before = self.devices_now();
        tracing::info!("loading {id}");
        let started = Instant::now();
        let outcome = match router.load(id).await {
            Ok(outcome) => outcome,
            Err(e) => {
                let seconds = started.elapsed().as_secs_f64();
                let code = crate::fail::code(&e);
                crate::telemetry::load_finished(self, model, &build, seconds, Err(code));
                return Err(e);
            }
        };
        let seconds = started.elapsed().as_secs_f64();
        let record = |ok: bool, context: Option<u32>, measured: Option<Measured>| {
            let (measured, base_mib, contexts) = measured.map_or((None, None, None), |m| {
                (Some(m.claim), m.base_mib, m.contexts)
            });
            crate::measurements::append(&crate::measurements::Record::Load {
                at: unix_now(),
                model: id.to_owned(),
                build: build.clone(),
                context,
                seconds,
                ok,
                planned: claim.clone(),
                measured,
                base_mib,
                contexts,
            })
        };
        let _plan = self.residency.lock().await;
        if outcome.status == RouterStatus::Failed {
            record(false, None, None);
            crate::telemetry::load_finished(self, model, &build, seconds, Err("model_unavailable"));
            let reason = router.failure(id, outcome.exit_code);
            self.touch(id, |r| {
                r.unloaded();
                r.failed = Some(reason.clone());
            });
            self.wake_loads();
            return Err(fail("model_unavailable", reason));
        }
        if let Some(draft) = &config.draft_model {
            if !router.speculative(id).await? {
                router.unload(id).await?;
                let reason = format!(
                    "The runtime did not accept {draft} as a draft for {id}: \
                     their vocabularies are not compatible"
                );
                self.touch(id, |r| {
                    r.unloaded();
                    r.failed = Some(reason.clone());
                });
                self.wake_loads();
                crate::telemetry::load_finished(
                    self,
                    model,
                    &build,
                    seconds,
                    Err("invalid_config"),
                );
                return Err(fail("invalid_config", reason));
            }
        }
        let projector_mib = if shape.projector_on_device {
            shape.projector_mib
        } else {
            0
        };
        let measured = self.measure(id, &router, &build, &claim, projector_mib, &before);
        let context = router.status(id).and_then(|m| m.n_ctx);
        crate::telemetry::load_finished(
            self,
            model,
            &build,
            seconds,
            Ok(crate::telemetry::Loaded {
                context,
                layers: router.layers(id),
                measured: measured.as_ref().map(|m| m.claim.clone()),
            }),
        );
        record(true, context, measured);
        self.reloads
            .lock()
            .unwrap()
            .insert(id.to_owned(), (seconds, shape.weights_mib));
        Ok(Attempt::Loaded(Box::new((
            self.resident_under(id, &router, loaded, prompt),
            lease,
        ))))
    }

    /// Every resident text model, every running resident engine and every
    /// running media job, as the broker weighs them.
    pub async fn memory_holders(&self) -> Vec<Holder> {
        let routers = self.routers.lock().await;
        let loaded: Vec<String> = routers
            .values()
            .flat_map(|router| router.loaded_ids())
            .collect();
        let ports: HashMap<String, u16> =
            routers.values().flat_map(|router| router.ports()).collect();
        drop(routers);
        let listening: Vec<u16> = ports.values().copied().collect();
        let held = crate::memory::probe::held_by_listener(&listening);
        let residents = self.residents.holders();
        let jobs: Vec<Holder> = self
            .jobs
            .lock()
            .unwrap()
            .values()
            .map(Held::weighed)
            .collect();
        let reloads = self.reloads.lock().unwrap().clone();
        // The disk's read speed as loads have shown it, in MiB a second:
        // the median of each measured load's weights over its seconds.
        let mut speeds: Vec<f64> = reloads
            .values()
            .filter(|(seconds, _)| *seconds > 0.0)
            .map(|(seconds, weights)| *weights as f64 / seconds)
            .collect();
        speeds.sort_by(f64::total_cmp);
        let read_speed = speeds.get(speeds.len() / 2).copied();
        let runtime = self.runtime.lock().unwrap();
        loaded
            .into_iter()
            .filter_map(|id| {
                let model = self.model(&id)?;
                let r = runtime.get(&id);
                let weights_mib = library::weights_mib(&model);
                Some(Holder {
                    name: self.label(&model),
                    claim: r.and_then(|r| r.claim.clone()).unwrap_or_default(),
                    busy: r.is_some_and(|r| r.active > 0),
                    pinned: r.is_some_and(|r| r.pinned),
                    idle_seconds: r
                        .and_then(|r| r.last_used)
                        .map_or(0, |t| t.elapsed().as_secs()),
                    resident_seconds: r
                        .and_then(|r| r.loaded_at)
                        .map_or(0, |at| unix_now().saturating_sub(at)),
                    weights_mib,
                    reload_cost: match (reloads.get(&id), read_speed) {
                        (Some((seconds, _)), _) => *seconds,
                        (None, Some(speed)) => weights_mib as f64 / speed,
                        (None, None) => weights_mib as f64,
                    },
                    held_mib: ports.get(&id).and_then(|port| held.get(port)).copied(),
                    uncommitted_mib: None,
                    beside: matches!(model.role.as_str(), "embedding" | "rerank"),
                    id,
                })
            })
            .chain(residents)
            .chain(jobs)
            .collect()
    }

    /// A media job's plan against the memory as it stands, with the build
    /// that runs it. `subject` names the model in the plan's words.
    fn job_plan(
        &self,
        model: &ModelRecord,
        request: &crate::memory::media::Request,
        snapshot: &crate::memory::probe::Snapshot,
        holders: &[Holder],
        settings: &crate::settings::Settings,
        subject: &str,
    ) -> Result<(String, crate::memory::media::Planned, MemoryPlan)> {
        let (build, build_mib, device, reads_disk) = {
            let engines = self.engines.lock().unwrap();
            let (build, build_mib, device) = engines.selected_build(&model.engine)?;
            let reads_disk = model.engine == crate::sd::ENGINE
                && crate::sd::fit_switch(&engines.selected_values(&model.engine));
            (build, build_mib, device, reads_disk)
        };
        let limits = crate::memory::limits(settings);
        let history = self.media.lock().unwrap();
        let models = self.models();
        let weights_of = |id: &str| {
            models
                .iter()
                .find(|other| other.id == id)
                .map(library::files_mib)
        };
        let inputs = crate::memory::media::Inputs {
            snapshot,
            limits: &limits,
            holders,
            history: &history,
            build: &build,
            build_mib,
            model: &model.id,
            weights_mib: library::files_mib(model) + request.adapters_mib,
            main_mib: library::main_mib(model) + request.adapters_mib,
            weights_of: &weights_of,
            device: device.as_deref(),
            whole: model.engine == crate::audiocpp::ENGINE,
            reads_disk,
        };
        let planned = crate::memory::media::plan(request, &inputs, subject);
        let memory = crate::memory::media::memory(subject, request, &planned, snapshot, &limits);
        Ok((build, planned, memory))
    }

    /// Asks the broker for a media job's memory under the load lock, as a
    /// model's load does, and answers the plan the broker weighed. A
    /// granted job holds its claim in the ledger, as a busy holder, until
    /// `release_job`; the budget it answers is what the job may take on
    /// each device.
    pub async fn reserve_job(
        &self,
        job: &str,
        model: &ModelRecord,
        request: &crate::memory::media::Request,
    ) -> Result<(Reservation, MemoryPlan)> {
        let _load = self.loads.lock().await;
        let _plan = self.residency.lock().await;
        let listed = self.engines.lock().unwrap().devices.clone();
        let snapshot = crate::memory::probe::snapshot(&listed);
        let settings = self.settings.read().unwrap().clone();
        let holders = self.memory_holders().await;
        let name = &self.label(model);
        let (build, planned, memory) =
            self.job_plan(model, request, &snapshot, &holders, &settings, name)?;
        let planned_took = planned.took();
        let need = &planned.need;
        let budget = match self
            .take_decision(
                planned.decision,
                &holders,
                &snapshot,
                need,
                name,
                &format!("for {}", request.about),
            )
            .await?
        {
            Admission::Load(budget) => budget,
            Admission::Wait(reason) => return Ok((Reservation::Wait(reason), memory)),
        };
        if planned.tiled && request.tiled.is_none() {
            self.journal.note(format!(
                "Started {name} drawing {} in tiles: the whole picture does not get the \
                 graphics memory it needs now.",
                request.about
            ));
        }
        // The runtime places the job's parts on the device by its own rule,
        // and puts a part it does not see room for on the CPU: it may use
        // all a new load could have of the device now, while the ledger
        // holds the plan.
        let (devices, ceiling, unlimited) = {
            let listed = self.engines.lock().unwrap().devices.clone();
            let snapshot = crate::memory::probe::snapshot(&listed);
            let limits = crate::memory::limits(&settings);
            let holders = self.memory_holders().await;
            let ceiling = |limits: &crate::memory::Limits| {
                crate::memory::job_ceiling(&snapshot, limits, &holders, need, &budget)
            };
            (
                crate::memory::headroom(&snapshot, &limits, &holders).devices,
                ceiling(&limits),
                ceiling(&crate::memory::unlimited(&limits)).share_mib,
            )
        };
        let claim = granted(need, &budget);
        let given: BTreeMap<String, u64> = budget
            .iter()
            .map(|(device, mib)| {
                let room = devices.get(device).copied().unwrap_or(0);
                (device.clone(), (*mib).max(room))
            })
            .collect();
        self.hold_grant(job, name, need, claim, Some(ceiling.shows.clone()));
        let grant = Grant {
            budget: given,
            limited: unlimited > ceiling.share_mib,
            ceiling,
            tiled: planned.tiled,
            build,
            planned: planned_took,
        };
        Ok((Reservation::Granted(grant), memory))
    }

    /// Takes the broker's decision on a need: refuses in words, waits, or
    /// unloads the idle holders it names and answers what the need may
    /// take on each device. `what` names the request in the words of a
    /// refusal, where they name it.
    async fn take_decision(
        &self,
        decision: Decision,
        holders: &[Holder],
        snapshot: &crate::memory::probe::Snapshot,
        need: &crate::memory::Need,
        name: &str,
        what: &str,
    ) -> Result<Admission> {
        let (budget, evict, shrunk) = match decision {
            Decision::Load {
                budget,
                evict,
                shrunk,
                ..
            } => (budget, evict, shrunk),
            Decision::Wait { reason } => return Ok(Admission::Wait(reason)),
            Decision::Crowded(crowded) => {
                let reason = crowded.words(name, what);
                self.journal.note(format!("Refused {name}: {reason}"));
                return Err(fail("model_unavailable", reason));
            }
            Decision::Refuse { reason } => {
                self.journal.note(format!("Refused {name}: {reason}"));
                return Err(fail("model_unavailable", reason));
            }
        };
        if !evict.is_empty() {
            let evicted: Vec<&Holder> = holders.iter().filter(|h| evict.contains(&h.id)).collect();
            self.evict(&evicted, name).await?;
            self.settle(snapshot, &evicted).await;
        }
        if let Some(cause) = shrunk {
            self.journal.note(format!(
                "Started {name} with {} of its {} on the graphics card: {cause}.",
                crate::memory::amount(budget.values().sum()),
                crate::memory::amount(need.devices.values().sum())
            ));
        }
        Ok(Admission::Load(budget))
    }

    /// Holds a granted need in the ledger under `id`, as a busy holder,
    /// until `release_job`. `shows` is what a job's process holds now, as
    /// its readings see it.
    fn hold_grant(
        &self,
        id: &str,
        name: &str,
        need: &crate::memory::Need,
        claim: Claim,
        shows: Option<Arc<std::sync::Mutex<crate::memory::probe::Peak>>>,
    ) {
        let holds = claim.host_mib + claim.devices.values().sum::<u64>();
        let commit_mib = need.commit_mib.map_or(holds, |commit| commit.max(holds));
        let holder = Holder {
            id: id.to_owned(),
            name: name.to_owned(),
            claim,
            busy: true,
            pinned: false,
            idle_seconds: 0,
            resident_seconds: 0,
            weights_mib: need.weights_mib,
            reload_cost: need.weights_mib as f64,
            held_mib: None,
            uncommitted_mib: None,
            beside: false,
        };
        self.jobs.lock().unwrap().insert(
            id.to_owned(),
            Held {
                holder,
                commit_mib,
                shows,
            },
        );
    }

    /// Asks the broker for a resident engine's memory under the load lock,
    /// as a model's load does; answers the decision and the need it was
    /// taken on. A granted engine holds its claim in the ledger under `id`,
    /// as a busy holder, until `release_job` once it has started.
    pub async fn reserve_resident<'a>(
        &self,
        id: &str,
        name: &str,
        needs: &'a [crate::memory::Need],
    ) -> Result<(Admission, &'a crate::memory::Need)> {
        let _load = self.loads.lock().await;
        let _plan = self.residency.lock().await;
        let listed = self.engines.lock().unwrap().devices.clone();
        let snapshot = crate::memory::probe::snapshot(&listed);
        let settings = self.settings.read().unwrap().clone();
        let limits = crate::memory::limits(&settings);
        let holders = self.memory_holders().await;
        let (need, decision) = resident_decision(&snapshot, &limits, &holders, needs, name);
        let admission = self
            .take_decision(decision, &holders, &snapshot, need, name, "")
            .await?;
        if let Admission::Load(budget) = &admission {
            self.hold_grant(id, name, need, granted(need, budget), None);
        }
        Ok((admission, need))
    }

    /// The plan of a media job that runs one at a time: every text model
    /// has unloaded and the job takes the whole device, so the plan only
    /// settles how an image is drawn, what the job's measurement is
    /// weighed against, and what the ledger holds for it under `job` while
    /// it runs beside the other lane's jobs.
    pub async fn plan_alone(
        &self,
        job: &str,
        model: &ModelRecord,
        request: &crate::memory::media::Request,
    ) -> Result<(Grant, MemoryPlan)> {
        let listed = self.engines.lock().unwrap().devices.clone();
        let snapshot = crate::memory::probe::snapshot(&listed);
        let settings = self.settings.read().unwrap().clone();
        let holders = self.memory_holders().await;
        let label = self.label(model);
        let (build, planned, memory) =
            self.job_plan(model, request, &snapshot, &holders, &settings, &label)?;
        if matches!(
            planned.decision,
            Decision::Crowded(_) | Decision::Refuse { .. }
        ) {
            self.journal
                .note(format!("Refused {label}: {}", memory.words));
            return Err(fail("model_unavailable", memory.words));
        }
        let limits = crate::memory::limits(&settings);
        // The job has the whole device: what its plan puts there stays there.
        let ceiling = |limits: &crate::memory::Limits| {
            let devices = &planned.need.devices;
            crate::memory::job_ceiling(&snapshot, limits, &holders, &planned.need, devices)
        };
        let unlimited = ceiling(&crate::memory::unlimited(&limits)).share_mib;
        let ceiling = ceiling(&limits);
        let need = &planned.need;
        let claim = granted(need, &need.devices);
        self.hold_grant(job, &label, need, claim, Some(ceiling.shows.clone()));
        let grant = Grant {
            budget: BTreeMap::new(),
            limited: unlimited > ceiling.share_mib,
            ceiling,
            tiled: planned.tiled,
            build,
            planned: planned.took(),
        };
        Ok((grant, memory))
    }

    /// Adds what a job's process held to what later plans weigh: all it
    /// needed where it ran to its end, less than it needed where it was
    /// stopped for its memory.
    pub fn learn_job(
        &self,
        key: crate::memory::media::Key,
        units: u64,
        took: crate::measurements::Took,
        ended: bool,
    ) {
        self.media.lock().unwrap().learn(key, units, took, ended);
    }

    /// The plan of a job of a present media model, for the request the
    /// catalogue states it for: a picture of the size its settings ask, a
    /// clip of the length they ask, a video of the size and frames they
    /// ask, a picture to enlarge of the side
    /// `sd::PLANNED_SIDE`, else the longest text, audio or clip a request
    /// may carry. A model on a resident engine is planned as its
    /// engine, which takes the same memory for audio of any length. In
    /// one-at-a-time mode a job of the graphics device's lane is planned
    /// as it starts, every text model and idle engine gone. None where its
    /// family has no build selected.
    fn media_memory(
        &self,
        model: &ModelRecord,
        snapshot: &crate::memory::probe::Snapshot,
        holders: &[Holder],
        settings: &crate::settings::Settings,
    ) -> Option<MemoryPlan> {
        // The words stand beside the model's own name wherever they show.
        const SUBJECT: &str = "It";
        let kind = crate::render::Kind::of_role(&model.role)?;
        if crate::resident::serves(&self.engines.lock().unwrap(), model) {
            let (needs, _) = crate::resident::needs_of(self, model).ok()?;
            let limits = crate::memory::limits(settings);
            let (need, decision) = resident_decision(snapshot, &limits, holders, &needs, SUBJECT);
            let request = crate::memory::media::Request {
                kind,
                units: 0,
                about: "audio of any length".to_owned(),
                tiled: Some(false),
                adapters_mib: 0,
            };
            let planned = crate::memory::media::Planned {
                tiled: false,
                need: need.clone(),
                decision,
            };
            return Some(crate::memory::media::memory(
                SUBJECT, &request, &planned, snapshot, &limits,
            ));
        }
        let resolved = self.resolved_settings(model);
        let ((units, about), tiled) = match kind {
            crate::render::Kind::Image => {
                let (width, height) = resolved.image.size()?;
                (
                    crate::render::image_size(width, height),
                    resolved.image.vae_tiling.filter(|tiled| *tiled),
                )
            }
            crate::render::Kind::Video => {
                let (width, height) = resolved.image.size()?;
                (
                    crate::video::size(width, height, resolved.video.frames?),
                    resolved.image.vae_tiling.filter(|tiled| *tiled),
                )
            }
            crate::render::Kind::Music => (crate::music::size(&resolved.music), Some(false)),
            crate::render::Kind::Speech => (
                crate::render::text_size(crate::audio::LONGEST_TEXT_BYTES as u64),
                Some(false),
            ),
            crate::render::Kind::Transcription | crate::render::Kind::Diarization => (
                crate::render::audio_size(crate::audio::PLANNED_SECONDS),
                Some(false),
            ),
            crate::render::Kind::Separation => (
                crate::render::audio_size(crate::audiocpp::PLANNED_SONG_SECONDS),
                Some(false),
            ),
            crate::render::Kind::Upscale => (
                crate::render::image_size(crate::sd::PLANNED_SIDE, crate::sd::PLANNED_SIDE),
                Some(false),
            ),
        };
        let request = crate::memory::media::Request {
            kind,
            units,
            about,
            tiled,
            adapters_mib: 0,
        };
        let alone: Vec<Holder>;
        let holders =
            if kind.on_device() && settings.render_mode == crate::settings::RenderMode::Exclusive {
                alone = holders
                    .iter()
                    .filter(|holder| {
                        holder.busy
                            && self
                                .model(&holder.id)
                                .is_none_or(|model| !library::text_role(&model.role))
                    })
                    .cloned()
                    .collect();
                &alone
            } else {
                holders
            };
        self.job_plan(model, &request, snapshot, holders, settings, SUBJECT)
            .ok()
            .map(|(_, _, memory)| memory)
    }

    /// Takes a finished media job's claim off the ledger; a load that waits
    /// for it tries again.
    pub fn release_job(&self, job: &str) {
        if self.jobs.lock().unwrap().remove(job).is_some() {
            self.wake_loads();
        }
    }

    /// Resolves when a model's last request ends, a model unloads or a media
    /// job ends.
    pub fn memory_freed(&self) -> tokio::sync::futures::Notified<'_> {
        self.freed.notified()
    }

    /// Wakes every load that waits for memory, and has each instance the
    /// Server's other models and jobs held back as it loaded weigh a larger
    /// load at its next request.
    pub fn wake_loads(&self) {
        for r in self.runtime.lock().unwrap().values_mut() {
            if let Some(held_back) = r.held_back.as_mut() {
                held_back.weighed = None;
            }
        }
        self.freed.notify_waiters();
    }

    /// Unloads idle models the broker chose to make room, and notes why.
    async fn evict(&self, evicted: &[&Holder], for_name: &str) -> Result<()> {
        let routers = self.routers.lock().await;
        for holder in evicted {
            let Some(model) = self.model(&holder.id) else {
                continue;
            };
            if self.residents.stop_idle(|model| model == holder.id) {
                self.events.control(ControlEvent::CatalogChanged);
            } else {
                if let Some(router) = routers.get(&model.engine) {
                    router.unload(&holder.id).await?;
                }
                self.touch(&holder.id, Runtime::unloaded);
            }
            self.journal.note(format!(
                "Unloaded {} to make room for {for_name}. It was idle for {}.",
                holder.name,
                crate::clock::duration_words(holder.idle_seconds)
            ));
        }
        self.wake_loads();
        Ok(())
    }

    /// Waits until the system shows most of what the evicted models held as
    /// free again against `before`, read before they unloaded, for at most
    /// five seconds: a device driver hands memory back a moment after a
    /// process ends.
    async fn settle(&self, before: &crate::memory::probe::Snapshot, evicted: &[&Holder]) {
        let released: BTreeMap<String, u64> =
            evicted.iter().fold(Default::default(), |mut sum, holder| {
                for (device, mib) in &holder.claim.devices {
                    *sum.entry(device.clone()).or_insert(0) += mib;
                }
                sum
            });
        let listed = self.engines.lock().unwrap().devices.clone();
        let deadline = Instant::now() + Duration::from_secs(5);
        while Instant::now() < deadline {
            let now = crate::memory::probe::snapshot(&listed);
            let back = released.iter().all(|(device, mib)| {
                let then = before.device(device).map_or(0, |d| d.free_mib);
                let after = now.device(device).map_or(0, |d| d.free_mib);
                after.saturating_sub(then) * 4 >= mib * 3
            });
            if back {
                return;
            }
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    }

    /// Free graphics memory by device now, in MiB.
    fn devices_now(&self) -> std::collections::BTreeMap<String, u64> {
        let listed = self.engines.lock().unwrap().devices.clone();
        crate::memory::probe::snapshot(&listed)
            .devices
            .into_iter()
            .map(|device| (device.id, device.free_mib))
            .collect()
    }

    /// Replaces a loaded model's planned claim with what it holds, and
    /// answers it with the system memory the runtime holds of its own
    /// beside its buffers, which later plans of this build and model weigh.
    /// On each device: the buffers its engine reports, and whatever more
    /// the process holds there, which is the runtime's own context and a
    /// projector's weights, up to what those take at most. In system
    /// memory: what the system reports the process holds, else its buffers.
    /// None where the engine reported no buffer.
    fn measure(
        &self,
        id: &str,
        router: &Router,
        build: &str,
        planned: &Claim,
        projector_mib: u64,
        before: &std::collections::BTreeMap<String, u64>,
    ) -> Option<Measured> {
        const CONTEXT_MAX_MIB: u64 = 1024;
        let after = self.devices_now();
        let mut claim = Claim {
            growth_mib: planned.growth_mib,
            measured: true,
            ..Claim::default()
        };
        let mut buffers_mib = 0;
        for (kind, mib) in router.buffers(id) {
            if before.contains_key(&kind) {
                *claim.devices.entry(kind).or_insert(0) += mib;
            } else {
                buffers_mib += mib;
            }
        }
        if claim.devices.is_empty() && buffers_mib == 0 {
            return None;
        }
        let port = router
            .ports()
            .into_iter()
            .find(|(model, _)| model == id)
            .map(|(_, port)| port);
        let resident = port.and_then(|port| {
            crate::memory::probe::resident_by_listener(&[port])
                .get(&port)
                .copied()
        });
        // On one device the system states what the process itself holds
        // there; otherwise what each device lost while it loaded, which
        // other programs move as well.
        let single = claim.devices.len() == 1;
        let mut contexts = BTreeMap::new();
        for (device, held) in claim.devices.iter_mut() {
            let free = before[device];
            let lost = match resident.filter(|_| single) {
                Some(resident) => resident,
                None => free.saturating_sub(after.get(device).copied().unwrap_or(free)),
            };
            let extra = lost.saturating_sub(*held);
            *held += extra.min(CONTEXT_MAX_MIB + projector_mib);
            // A projector's weights have no buffer line; only a load without
            // one shows the runtime's own context alone.
            if projector_mib == 0 {
                let context = extra.min(CONTEXT_MAX_MIB);
                contexts.insert(device.clone(), context);
                let mut learned = self.contexts.lock().unwrap();
                let known = learned.entry(device.clone()).or_insert(0);
                *known = (*known).max(context);
            }
        }
        let held = port.and_then(|port| {
            crate::memory::probe::held_by_listener(&[port])
                .get(&port)
                .copied()
        });
        claim.host_mib = held.unwrap_or(buffers_mib);
        let base = held.map(|held| held.saturating_sub(buffers_mib));
        if let Some(base) = base {
            self.bases
                .lock()
                .unwrap()
                .insert((build.to_owned(), id.to_owned()), base);
        }
        tracing::info!(
            "{id}: holds {:?} MiB of graphics memory and {} MiB of system memory, {} MiB of it the runtime's own; planned {:?} and {}",
            claim.devices,
            claim.host_mib,
            base.map_or_else(|| "unknown".to_owned(), |base| base.to_string()),
            planned.devices,
            planned.host_mib
        );
        self.touch(id, |r| {
            r.claim = Some(claim.clone());
            r.resident_at_load = resident;
        });
        Some(Measured {
            claim,
            base_mib: base,
            contexts: (!contexts.is_empty()).then_some(contexts),
        })
    }

    /// The plan of a model's load under a config and what its requests
    /// `asked`, as a load plans it, from an estimate of it, against the
    /// memory as it stands, in the catalogue's terms: the figures and the
    /// words the dashboard and the picker show. None where the model's
    /// family has no usable build selected.
    #[allow(clippy::too_many_arguments)]
    pub fn memory_plan(
        &self,
        model: &ModelRecord,
        config: &LoadConfig,
        asked: Asked,
        estimate: &crate::fit::Estimate,
        snapshot: &crate::memory::probe::Snapshot,
        holders: &[Holder],
        settings: &crate::settings::Settings,
    ) -> Option<MemoryPlan> {
        use crate::memory::plan::Takes;
        // The words stand beside the model's own name wherever they show.
        const SUBJECT: &str = "It";
        let weigh = |asked| {
            let (floor, floor_settings) = floored(config, settings, asked);
            self.planned(
                model,
                &floor,
                estimate,
                snapshot,
                holders,
                &floor_settings,
                SUBJECT,
                false,
            )
        };
        let mut weighed = weigh(asked)?;
        if asked.wish.is_some() && !matches!(weighed.planned.decision, Decision::Load { .. }) {
            weighed = weigh(Asked {
                wish: None,
                ..asked
            })?;
        }
        let Weighed {
            planned,
            shape,
            contexts,
            base_mib,
            ..
        } = weighed;
        let limits = crate::memory::limits(settings);
        let need = &planned.need;
        let (graphics_mib, system_mib) = crate::memory::alone(snapshot, &limits, need);
        let whole = Takes {
            graphics_mib,
            system_mib,
            growth_mib: need.growth_mib,
        };
        let (takes, ready) = match &planned.decision {
            Decision::Load {
                budget, room_mib, ..
            } => {
                let budget = with_layers(budget, &contexts, &planned.estimate);
                let buffers: BTreeMap<String, u64> = budget
                    .iter()
                    .map(|(device, mib)| {
                        let own = contexts.get(device).copied().unwrap_or(0);
                        (device.clone(), mib.saturating_sub(own))
                    })
                    .collect();
                let fitted = crate::fit::plan(
                    &planned.estimate,
                    &shape,
                    &buffers,
                    &planned.estimate.listed,
                    *room_mib,
                    !matches!(model.role.as_str(), "embedding" | "rerank"),
                    settings.cache_ram_mib,
                );
                let takes = Takes {
                    graphics_mib: budget.values().sum(),
                    system_mib: fitted.host_mib + base_mib,
                    growth_mib: need.growth_mib + u64::from(fitted.cache_ram_mib),
                };
                (takes, true)
            }
            Decision::Wait { .. } => (whole, true),
            Decision::Crowded(crowded) => (
                Takes {
                    graphics_mib: crowded.graphics_mib,
                    system_mib: crowded.system_mib,
                    growth_mib: need.growth_mib,
                },
                false,
            ),
            Decision::Refuse { .. } => (whole, false),
        };
        Some(MemoryPlan {
            words: crate::memory::plan::words(SUBJECT, &planned, &takes, config.context_length),
            graphics_mib: takes.graphics_mib,
            system_mib: takes.system_mib,
            growth_mib: takes.growth_mib,
            takes: crate::memory::amount(takes.graphics_mib + takes.system_mib),
            context_tokens: Some(planned.context),
            ready,
        })
    }

    /// The plan of a model's load under a config, from an estimate of it,
    /// beside `holders` in `snapshot`; where `weigh` asks, whether the
    /// Server's other models and jobs hold it back; the shape of the load;
    /// and what the runtime takes of its own on each device and in system
    /// memory. `name` names the model in the plan's words. None where the
    /// model's family has no usable build selected.
    #[allow(clippy::too_many_arguments)]
    fn planned(
        &self,
        model: &ModelRecord,
        config: &LoadConfig,
        estimate: &crate::fit::Estimate,
        snapshot: &crate::memory::probe::Snapshot,
        holders: &[Holder],
        settings: &crate::settings::Settings,
        name: &str,
        weigh: bool,
    ) -> Option<Weighed> {
        let (build, spacing) = {
            let engines = self.engines.lock().unwrap();
            (
                engines.selected.get(&model.engine).cloned()?,
                engines.checkpoint_spacing(&model.engine)?,
            )
        };
        let shape = shape(model, config, &self.models.read().unwrap());
        let contexts = self.contexts.lock().unwrap().clone();
        let base_mib = self.base(&build, &model.id);
        let limits = crate::memory::limits(settings);
        let inputs = crate::memory::plan::Inputs {
            snapshot,
            limits: &limits,
            holders,
            contexts: &contexts,
            base_mib,
            checkpoints: config.context_checkpoints,
            spacing,
            least_context: settings.fit_min_context.saturating_mul(config.slots()),
            most_context: model
                .max_context_length
                .map(|most| most.saturating_mul(config.slots())),
            slots: config.slots(),
            asked: load::asked_context(config, model),
        };
        let planned = crate::memory::plan::plan(estimate, &shape, &inputs, name);
        let held_back =
            weigh && crate::memory::plan::held_back(estimate, &shape, &inputs, &planned, name);
        Some(Weighed {
            planned,
            held_back,
            shape,
            contexts,
            base_mib,
        })
    }

    /// Whether a resident instance the Server's other models and jobs held
    /// back as it loaded loads larger now that its last request has ended:
    /// with every layer on the graphics devices where it left some in system
    /// memory, or, held back by none of them now, with a longer context. The
    /// plan reads the survey's estimate, as the catalogue does, against the
    /// memory as it stands once the instance has let go of its own; the
    /// load reads the exact one. None where the survey has not read the
    /// model under `config`.
    async fn regains(
        &self,
        model: &ModelRecord,
        config: &LoadConfig,
        asked: Asked,
        held_back: HeldBack,
    ) -> Option<bool> {
        if self.active(&model.id) > 0 {
            return Some(false);
        }
        let estimate = {
            let builds = crate::reads::builds(&self.engines.lock().unwrap(), &model.engine);
            let args = load::estimate_args(config, model, &self.models()).ok();
            builds
                .zip(args)
                .and_then(|(builds, args)| self.reads.surveyed(&model.id, &builds, &args))
        }?;
        let holders = self.memory_holders().await;
        let (snapshot, holders) = crate::memory::without(
            &crate::memory::probe::snapshot(&estimate.listed),
            &holders,
            |holder| holder.id == model.id,
        );
        let settings = self.settings.read().unwrap().clone();
        let (config, settings) = floored(config, &settings, asked);
        let label = self.label(model);
        Some(
            self.planned(
                model, &config, &estimate, &snapshot, &holders, &settings, &label, true,
            )
            .is_some_and(|weighed| held_back.outgrown_by(&weighed.planned, weighed.held_back)),
        )
    }

    /// Records that a plan has just weighed whether a held-back instance
    /// loads larger.
    fn weighed(&self, id: &str) {
        self.touch(id, |r| {
            if let Some(held_back) = r.held_back.as_mut() {
                held_back.weighed = Some(Instant::now());
            }
        });
    }

    /// The plan of a load of `model` under `config` and what its requests
    /// `asked`, at the wish where the broker loads it now, else at the
    /// least, beside `holders`, the one `gone` names counted as let go, from
    /// the selected build's fit tool, read again at the planned context
    /// where the plan weighed another length, so the load follows exact
    /// sizes. The tool reads the library's file, or `weights` where given:
    /// the build's server and the file.
    #[allow(clippy::too_many_arguments)]
    pub(crate) async fn plan_load(
        &self,
        model: &ModelRecord,
        config: &LoadConfig,
        asked: Asked,
        holders: &[Holder],
        gone: Option<&str>,
        build: &str,
        spacing: u32,
        weights: Option<(&std::path::Path, &std::path::Path)>,
    ) -> Result<LoadPlan> {
        let label = self.label(model);
        let library_models = self.models();
        let estimate = |args: Vec<String>| async move {
            match weights {
                Some((server, file)) => crate::fit::estimate(server, file, &args).await,
                None => crate::reads::estimate(self, model, &args).await,
            }
        };
        let mut estimated = estimate(load::estimate_args(config, model, &library_models)?).await?;
        let shape = shape(model, config, &library_models);
        let contexts = self.contexts.lock().unwrap().clone();
        let base_mib = self.base(build, &model.id);
        let settings_now = self.settings.read().unwrap().clone();
        let (snapshot, holders) = crate::memory::without(
            &crate::memory::probe::snapshot(&estimated.listed),
            holders,
            |holder| gone == Some(holder.id.as_str()),
        );
        let limits = crate::memory::limits(&settings_now);
        let (floor, floor_settings) = floored(config, &settings_now, asked);
        let inputs = |asked| crate::memory::plan::Inputs {
            snapshot: &snapshot,
            limits: &limits,
            holders: &holders,
            contexts: &contexts,
            base_mib,
            checkpoints: config.context_checkpoints,
            spacing,
            least_context: floor_settings
                .fit_min_context
                .saturating_mul(config.slots()),
            most_context: model
                .max_context_length
                .map(|most| most.saturating_mul(config.slots())),
            slots: config.slots(),
            asked,
        };
        let mut first = inputs(load::asked_context(&floor, model));
        let mut planned = crate::memory::plan::plan(&estimated, &shape, &first, &label);
        if asked.wish.is_some() && !matches!(planned.decision, Decision::Load { .. }) {
            let (floor, _) = floored(
                config,
                &settings_now,
                Asked {
                    wish: None,
                    ..asked
                },
            );
            first = inputs(load::asked_context(&floor, model));
            planned = crate::memory::plan::plan(&estimated, &shape, &first, &label);
        }
        let limited = planned.limited;
        let held_back = crate::memory::plan::held_back(
            &estimated, &shape, &first, &planned, &label,
        )
        .then_some(HeldBack {
            context: planned.context,
            spilled: matches!(
                planned.decision,
                Decision::Load {
                    shrunk: Some(_),
                    ..
                }
            ),
            weighed: Some(Instant::now()),
        });
        // The runtime pads a context to whole cells for each slot, so an
        // estimate asked for the planned context holds it, whatever length
        // the estimate states.
        let mut estimated_at = load::asked_context(config, model);
        for _ in 0..3 {
            if estimated_at == Some(planned.context) || planned.context == estimated.context_tokens
            {
                break;
            }
            let at = LoadConfig {
                context_length: Some(planned.context),
                ..config.clone()
            };
            estimated = estimate(load::estimate_args(&at, model, &library_models)?).await?;
            estimated_at = at.context_length;
            planned = crate::memory::plan::plan(
                &estimated,
                &shape,
                &inputs(Some(planned.context)),
                &label,
            );
        }
        Ok(LoadPlan {
            planned,
            limited,
            held_back,
            snapshot,
            shape,
            contexts,
            base_mib,
        })
    }

    /// The system memory the runtime of a build takes of its own beside its
    /// buffers when it serves a model, as the last measured load of that
    /// model showed it, else the most any model of the build showed, else,
    /// before the build's first measured load, the bytes the build's files
    /// hold on disk.
    fn base(&self, build: &str, model: &str) -> u64 {
        let bases = self.bases.lock().unwrap();
        bases
            .get(&(build.to_owned(), model.to_owned()))
            .copied()
            .or_else(|| {
                bases
                    .iter()
                    .filter(|((of, _), _)| of == build)
                    .map(|(_, mib)| *mib)
                    .max()
            })
            .unwrap_or_else(|| {
                self.engines
                    .lock()
                    .unwrap()
                    .row(build)
                    .map_or(0, crate::engines::EngineRow::installed_mib)
            })
    }

    /// Records a model its router holds as resident under a config, and
    /// answers the config with the context the engine allocated over its
    /// slots.
    fn resident_under(
        &self,
        id: &str,
        router: &Router,
        config: LoadConfig,
        prompt: PromptConfig,
    ) -> LoadConfig {
        let slot = router.status(id).and_then(|m| m.n_ctx);
        let slots = config.slots();
        self.touch(id, |r| {
            r.failed = None;
            r.loaded_config = Some(config.clone());
            r.loaded_prompt = Some(prompt);
            r.context_length = slot;
            if r.loaded_at.is_none() {
                r.loaded_at = Some(unix_now());
            }
        });
        LoadConfig {
            context_length: slot.map(|slot| slot.saturating_mul(slots)),
            ..config
        }
    }

    /// Refuses a turn while a render holds the device or waits for the
    /// running turns to end before it takes it.
    pub fn admit(&self) -> Result<()> {
        if let Some((job, job_state)) = self.renders.holder() {
            let progress = match job_state {
                crate::render::JobState::Running(run) => {
                    format!(" ({:.0}% done)", run.progress * 100.0)
                }
                _ => " (waiting for running turns)".to_string(),
            };
            return Err(fail(
                "no_capacity",
                format!("render {job} holds the device{progress}"),
            ));
        }
        Ok(())
    }

    /// Counts one generation request on a text model and answers the lease
    /// that counts it. A model the plan holds resident is counted at once,
    /// under a residency lock no load keeps, and serves under the settings
    /// it was loaded with; changed settings wait for its next load. A model
    /// not resident is loaded first, unless just-in-time loading is off. One
    /// the Server's other models and jobs held back as it loaded goes
    /// through the load once memory may have come free, which loads it again
    /// where it loads larger now. A resident instance that holds the least a
    /// request asked serves it, short of the wish or not. What the request
    /// asked joins what the model's requests asked once an instance holds
    /// it.
    pub async fn serve(self: &Arc<Self>, id: &str, asked: Asked) -> Result<Lease> {
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        if let Some(tokens) = asked.least {
            self.recommended.hear(self, tokens);
        }
        let jit = self.settings.read().unwrap().jit;
        {
            let _plan = self.residency.lock().await;
            self.admit()?;
            self.require_installed(id)?;
            let as_is = self.runtime.lock().unwrap().get(id).is_some_and(|r| {
                r.asked
                    .with(asked)
                    .least
                    .is_none_or(|least| r.context_length.is_some_and(|n| n >= least))
                    && !(jit && r.held_back.is_some_and(|held_back| held_back.due()))
            });
            if as_is && self.holds(&model).await {
                self.touch(id, |r| r.asked = r.asked.with(asked));
                return Ok(self.lease(id));
            }
        }
        if !jit {
            return Err(fail(
                "model_unavailable",
                format!(
                    "{} is not loaded, and this host does not load on demand",
                    self.label(&model)
                ),
            ));
        }
        let (_, lease) = self.ensure_loaded(id, None, asked).await?;
        Ok(lease)
    }

    /// Counts one request on a text model the plan holds resident and
    /// answers the lease that counts it; a model that is not resident is
    /// refused, not loaded.
    pub async fn lease_resident(self: &Arc<Self>, id: &str) -> Result<Lease> {
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        let _plan = self.residency.lock().await;
        if !self.holds(&model).await {
            return Err(fail(
                "model_unavailable",
                format!("{} is not loaded", self.label(&model)),
            ));
        }
        Ok(self.lease(id))
    }

    /// Whether the plan holds a text model resident on a router whose
    /// process still runs. The router reports a load done before the plan
    /// has checked it and recorded it resident.
    async fn holds(&self, model: &ModelRecord) -> bool {
        let recorded = self
            .runtime
            .lock()
            .unwrap()
            .get(&model.id)
            .is_some_and(|r| r.loaded_at.is_some());
        recorded
            && self
                .routers
                .lock()
                .await
                .get(&model.engine)
                .is_some_and(|router| {
                    router.exited().is_none()
                        && router.status(&model.id).map(|m| m.status) == Some(RouterStatus::Loaded)
                })
    }

    pub fn loaded_loras(&self, id: &str) -> Vec<crate::loras::Applied> {
        self.runtime
            .lock()
            .unwrap()
            .get(id)
            .and_then(|r| r.loaded_config.as_ref())
            .and_then(|config| config.loras.clone())
            .unwrap_or_default()
    }

    pub fn require_installed(&self, id: &str) -> Result<()> {
        let downloading = self
            .runtime
            .lock()
            .unwrap()
            .get(id)
            .is_some_and(|runtime| runtime.downloading.is_some());
        if downloading
            || self
                .model(id)
                .is_none_or(|model| !library::committed(&model))
        {
            return Err(fail(
                "model_unavailable",
                format!("{id} has no completed installation of this selection"),
            ));
        }
        Ok(())
    }

    /// Counts one request on a model and answers the lease that balances
    /// it.
    pub fn lease(self: &Arc<Self>, id: &str) -> Lease {
        self.touch(id, |r| {
            r.active += 1;
            r.last_used = Some(Instant::now());
        });
        Lease {
            state: self.clone(),
            model: id.to_owned(),
        }
    }

    /// Balances the count a lease took; a model's last request ending may
    /// let a waiting load make room.
    fn release(&self, id: &str) {
        let mut idle = false;
        self.touch(id, |r| {
            r.active = r.active.saturating_sub(1);
            r.last_used = Some(Instant::now());
            idle = r.active == 0;
        });
        if !idle {
            return;
        }
        // An idle embedding or ranking model gives way to the others, so
        // an instance it held back weighs a larger load at its next
        // request.
        if self
            .model(id)
            .is_some_and(|model| matches!(model.role.as_str(), "embedding" | "rerank"))
        {
            self.wake_loads();
        } else {
            self.freed.notify_waiters();
        }
    }

    /// Explicitly unloads a model, pinned or not; refused while a request
    /// streams through it or it loads.
    pub async fn unload(&self, id: &str) -> Result<()> {
        let _plan = self.residency.lock().await;
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        let label = self.label(&model);
        let active = self.active(id);
        if active > 0 {
            return Err(fail("no_capacity", busy(&label, active, "Unload it")));
        }
        if self.residents.busy(id) {
            return Err(fail(
                "no_capacity",
                format!("{label} is transcribing. Unload it once it has finished."),
            ));
        }
        if self.residents.stop_idle(|model| model == id) {
            self.events.control(ControlEvent::CatalogChanged);
            self.wake_loads();
            return Ok(());
        }
        if let Some(router) = self.routers.lock().await.get(&model.engine) {
            if router.status(id).map(|m| m.status) == Some(RouterStatus::Loading) {
                return Err(fail(
                    "no_capacity",
                    format!("{label} is loading. Unload it once it has loaded."),
                ));
            }
            router.unload(id).await?;
        }
        self.touch(id, |r| {
            r.unloaded();
        });
        self.wake_loads();
        Ok(())
    }

    /// Unloads every resident model and stops every idle resident engine;
    /// a render takes the whole device.
    pub async fn unload_all(&self) -> Result<()> {
        let _plan = self.residency.lock().await;
        if self.residents.stop_idle(|_| true) {
            self.events.control(ControlEvent::CatalogChanged);
        }
        let routers = self.routers.lock().await;
        for router in routers.values() {
            for id in router.loaded_ids() {
                tracing::info!("unloading {id} for a render");
                router.unload(&id).await?;
                self.touch(&id, |r| {
                    r.unloaded();
                });
            }
        }
        self.wake_loads();
        Ok(())
    }

    /// A `model.json` that arrived under the models directory is a library
    /// change, so a model dropped there by hand appears with no UI at all.
    /// A pull in flight holds a row whose record is not written yet, and
    /// the re-read waits for it rather than dropping that row.
    fn rescan_library(&self) {
        if self
            .runtime
            .lock()
            .unwrap()
            .values()
            .any(|r| r.downloading.is_some())
        {
            return;
        }
        let known: Vec<String> = self
            .models
            .read()
            .unwrap()
            .iter()
            .map(|m| m.id.clone())
            .collect();
        if library::scan().iter().all(|r| known.contains(&r.id)) {
            return;
        }
        self.reload_library();
        self.events.control(ControlEvent::CatalogChanged);
    }

    /// Unloads every idle, unpinned model past the keep-alive, drops every
    /// idle transcription stream, and removes every upload past its expiry.
    pub async fn sweep(&self) {
        self.rescan_library();
        self.streams.sweep();
        self.silence.sweep();
        self.renders.uploads.sweep();
        let _plan = self.residency.lock().await;
        let keep_alive = Duration::from_secs(self.settings.read().unwrap().keep_alive_seconds);
        let held_for = |id: &str| {
            self.model(id)
                .and_then(|model| self.resolved_settings(&model).audio.unload_seconds)
                .map_or(keep_alive, Duration::from_secs)
        };
        if self.residents.sweep(held_for) {
            self.events.control(ControlEvent::CatalogChanged);
        }
        let spills = self.spills().await;
        let routers = self.routers.lock().await;
        for router in routers.values() {
            let expired: Vec<String> = self
                .resident(router)
                .into_iter()
                .filter(|(_, active, last_used, pinned)| {
                    *active == 0 && !pinned && last_used.is_some_and(|t| t.elapsed() > keep_alive)
                })
                .map(|(id, ..)| id)
                .collect();
            for id in expired {
                tracing::info!("{id} idle past keep-alive; unloading");
                match router.unload(&id).await {
                    Ok(()) => self.touch(&id, Runtime::unloaded),
                    Err(e) => tracing::warn!("sweeper could not unload {id}: {e:#}"),
                }
            }
            // An idle model some of whose graphics memory went to system
            // memory reloads with what is free, rather than run slowly.
            let spilled: Vec<String> = self
                .resident(router)
                .into_iter()
                .filter(|(id, active, _, pinned)| {
                    *active == 0 && !pinned && spills.get(id).is_some_and(|mib| *mib > SPILL_MIB)
                })
                .map(|(id, ..)| id)
                .collect();
            for id in spilled {
                let name = self
                    .model(&id)
                    .map_or_else(|| id.clone(), |m| self.label(&m));
                match router.unload(&id).await {
                    Ok(()) => {
                        self.touch(&id, Runtime::unloaded);
                        self.journal.note(format!(
                            "Unloaded {name}: other programs took graphics memory, and the \
                             system moved part of {name} off the graphics card, where it runs \
                             slowly. It loads again with what is free when it is next used."
                        ));
                    }
                    Err(e) => tracing::warn!("sweeper could not unload {id}: {e:#}"),
                }
            }
        }
        drop(routers);
        drop(_plan);
        self.wake_loads();
        self.restate_readiness().await;
    }

    /// Says the catalogue changed where whether a model's load or job
    /// starts now has changed since the catalogue last stated it: what
    /// other programs hold moves without the Server's doing.
    async fn restate_readiness(&self) {
        let ready: BTreeMap<String, bool> = self
            .catalog_document()
            .await
            .models
            .into_iter()
            .filter_map(|row| Some((row.id, row.memory?.ready)))
            .collect();
        let mut last = self.ready.lock().unwrap();
        if *last != ready {
            *last = ready;
            self.events.control(ControlEvent::CatalogChanged);
        }
    }

    /// How much of the graphics memory each resident model's process held
    /// on the device once loaded the driver has moved off it since, in MiB,
    /// by model id. A system whose driver fails an allocation instead
    /// reports none.
    pub async fn spills(&self) -> BTreeMap<String, u64> {
        let routers: Vec<Arc<Router>> = self.routers.lock().await.values().cloned().collect();
        let ports: Vec<(String, u16)> = routers.iter().flat_map(|r| r.ports()).collect();
        let resident = crate::memory::probe::resident_by_listener(
            &ports.iter().map(|(_, port)| *port).collect::<Vec<_>>(),
        );
        let runtime = self.runtime.lock().unwrap();
        ports
            .into_iter()
            .filter_map(|(id, port)| {
                let at_load = runtime.get(&id)?.resident_at_load?;
                let now = resident.get(&port).copied()?;
                Some((id, at_load.saturating_sub(now)))
            })
            .collect()
    }

    /// Makes an installed build its family's build, and starts the
    /// family's router on it where the family is a server, so a runtime a
    /// plan or the Runtime page installed serves without another step.
    /// Unasked, a family with a selection keeps it; asked, the build takes
    /// over once the family is idle, unless it is cancelled first, and the
    /// build it replaces is removed. A build that does not take over leaves
    /// its family on the build it had and says why on its row. A newer
    /// build of the adopted one raises its notice.
    pub async fn adopt_runtime(
        self: &Arc<Self>,
        spec: &EngineSpec,
        select: bool,
    ) -> Result<(), Ended> {
        let kind = spec.engine.as_str();
        let name = crate::engines::selection_name(spec);
        {
            let engines = self.engines.lock().unwrap();
            let previous = engines.selected.get(kind);
            if previous == Some(&name) || (!select && previous.is_some()) {
                return Ok(());
            }
        }
        let cancel = match self.begin_switch(kind, &name, false) {
            Ok(cancel) => cancel,
            Err(error) => {
                let words = crate::fail::message(&error);
                self.say_on_row(&name, &words);
                return Err(Ended::Failed(words));
            }
        };
        let result = self.take_over(spec, &cancel).await;
        self.end_switch(kind);
        result
    }

    /// Starts making an installed build its family's build, as
    /// `adopt_runtime` asked; refused, in words, while the family switches
    /// already.
    pub fn use_build(self: &Arc<Self>, spec: EngineSpec) -> Result<()> {
        let name = crate::engines::selection_name(&spec);
        let cancel = self.begin_switch(&spec.engine, &name, false)?;
        if let Some(row) = self.engines.lock().unwrap().row_mut(&name) {
            row.install_error = None;
        }
        let st = self.clone();
        tokio::spawn(async move {
            let result = st.take_over(&spec, &cancel).await;
            st.end_switch(&spec.engine);
            if matches!(result, Err(Ended::Cancelled)) {
                st.forget_request(&name);
            }
        });
        Ok(())
    }

    /// Switches a family to a build once it is idle, under a switch
    /// `begin_switch` recorded: the build it replaces is removed, and words
    /// where the build does not take over stay on its row.
    async fn take_over(
        self: &Arc<Self>,
        spec: &EngineSpec,
        cancel: &AtomicBool,
    ) -> Result<(), Ended> {
        let kind = spec.engine.as_str();
        let name = crate::engines::selection_name(spec);
        let previous = self.engines.lock().unwrap().selected.get(kind).cloned();
        if previous.as_ref() == Some(&name) {
            return Ok(());
        }
        let result = self
            .switch_when_idle(spec, previous.as_deref(), cancel)
            .await;
        match &result {
            Ok(()) => {
                tracing::info!("{kind} uses {name}");
                if let Some(previous) = &previous {
                    self.retire(previous);
                }
                crate::updates::notice(self);
            }
            Err(Ended::Failed(words) | Ended::Retry(words)) => {
                tracing::warn!("{kind}: {words}");
                self.say_on_row(&name, words);
            }
            Err(Ended::Cancelled) => tracing::info!("{kind}: the switch to {name} was cancelled"),
        }
        result
    }

    /// Leaves words on a build's row, where its card and the command line
    /// read them.
    fn say_on_row(&self, name: &str, words: &str) {
        if let Some(row) = self.engines.lock().unwrap().row_mut(name) {
            row.install_error = Some(words.to_owned());
        }
        self.events.control(ControlEvent::CatalogChanged);
    }

    /// Forgets a request for a build the person cancelled: it is no longer
    /// fetched at start, and goes where nothing else holds it.
    fn forget_request(&self, name: &str) {
        {
            let mut engines = self.engines.lock().unwrap();
            if engines.wanted.remove(name) {
                if let Err(error) = engines.save() {
                    tracing::error!("saving the runtimes failed: {error:#}");
                }
            }
            if let Some(row) = engines.row_mut(name) {
                row.install_error = None;
            }
        }
        self.retire(name);
    }

    /// Records a family's switch to another build under way and answers
    /// the flag that cancels it; refused, in words, while another runs.
    pub fn begin_switch(&self, kind: &str, to: &str, update: bool) -> Result<Arc<AtomicBool>> {
        let cancel = {
            let mut switches = self.switches.lock().unwrap();
            if let Some(under_way) = switches.get(kind) {
                return Err(fail(
                    "no_capacity",
                    format!(
                        "{kind} is already switching to {}. Wait for it, or cancel it.",
                        under_way.to
                    ),
                ));
            }
            let cancel = Arc::new(AtomicBool::new(false));
            switches.insert(
                kind.to_owned(),
                Switch {
                    to: to.to_owned(),
                    update,
                    cancel: cancel.clone(),
                    switching: false,
                },
            );
            cancel
        };
        self.events.control(ControlEvent::CatalogChanged);
        Ok(cancel)
    }

    pub fn end_switch(&self, kind: &str) {
        self.switches.lock().unwrap().remove(kind);
        self.events.control(ControlEvent::CatalogChanged);
        crate::updates::wake_upgrade(self);
    }

    /// Stops a family's switch under way, before the switch itself begins.
    pub fn cancel_switch(&self, kind: &str) -> Result<()> {
        let switches = self.switches.lock().unwrap();
        let under_way = switches.get(kind).ok_or_else(|| {
            fail(
                "invalid_request",
                format!("{kind} has no install or update under way"),
            )
        })?;
        if under_way.switching {
            return Err(fail(
                "no_capacity",
                format!(
                    "{kind} is switching to {} now, which can no longer be cancelled.",
                    under_way.to
                ),
            ));
        }
        under_way.cancel.store(true, Ordering::Relaxed);
        Ok(())
    }

    /// Marks a family's switch begun, unless it was cancelled; answers
    /// whether it may begin.
    fn begin_switching(&self, kind: &str) -> bool {
        match self.switches.lock().unwrap().get_mut(kind) {
            Some(under_way) if !under_way.cancel.load(Ordering::Relaxed) => {
                under_way.switching = true;
                true
            }
            _ => false,
        }
    }

    /// Waits until a family is idle, then makes a build its selection in
    /// the place of `from`, the selection when the work began. A cancel
    /// before the switch stops it; a selection someone made meanwhile is
    /// the build's success where it is the build, and its failure where it
    /// is another. Where the switch fails after the selection moved, the
    /// family goes back to `from`. The failure's words end with what the
    /// family runs on.
    pub async fn switch_when_idle(
        self: &Arc<Self>,
        spec: &EngineSpec,
        from: Option<&str>,
        cancel: &AtomicBool,
    ) -> Result<(), Ended> {
        let kind = spec.engine.as_str();
        let name = crate::engines::selection_name(spec);
        self.show_phase(
            &name,
            Some(&format!("Waiting for {kind} to finish its work")),
        );
        let result = loop {
            if cancel.load(Ordering::Relaxed) {
                break Err(Ended::Cancelled);
            }
            {
                let _plan = self.residency.lock().await;
                if self.ensure_runtime_idle(kind).is_ok() {
                    let selected = self.engines.lock().unwrap().selected.get(kind).cloned();
                    if selected.as_ref() == Some(&name) {
                        break Ok(());
                    }
                    if selected.as_deref() != from {
                        break Err(Ended::Failed(format!(
                            "{kind} changed builds while {} waited, so it is not in use. {}",
                            spec.build,
                            self.in_use_words(kind, from)
                        )));
                    }
                    if !self.begin_switching(kind) {
                        break Err(Ended::Cancelled);
                    }
                    self.show_phase(&name, Some("Switching"));
                    let Err(error) = self.switch_build(kind, &name).await else {
                        break Ok(());
                    };
                    let started = format!(
                        "{} could not be put to use ({}).",
                        spec.build,
                        crate::fail::message(&error)
                    );
                    let moved = self.engines.lock().unwrap().selected.get(kind) == Some(&name);
                    let back = match from.filter(|_| moved) {
                        Some(from) => self.switch_build(kind, from).await.err(),
                        None => None,
                    };
                    let selected_from = self
                        .engines
                        .lock()
                        .unwrap()
                        .selected
                        .get(kind)
                        .map(String::as_str)
                        == from;
                    break Err(Ended::Failed(match back {
                        None => format!("{started} {}", self.in_use_words(kind, from)),
                        Some(back) if selected_from => format!(
                            "{started} The build it had is selected again but did not start ({}).",
                            crate::fail::message(&back)
                        ),
                        Some(back) => format!(
                            "{started} Going back to the build it had failed ({}). {}",
                            crate::fail::message(&back),
                            self.in_use_words(kind, from)
                        ),
                    }));
                }
            }
            tokio::time::sleep(Duration::from_secs(2)).await;
        };
        self.show_phase(&name, None);
        result
    }

    /// What a family runs on now, in words: the build it had stays, or
    /// the build it uses, or none.
    pub fn in_use_words(&self, kind: &str, from: Option<&str>) -> String {
        let build = |name: &str| {
            name.rsplit_once('@')
                .map_or(name, |(_, build)| build)
                .to_owned()
        };
        match self.engines.lock().unwrap().selected.get(kind) {
            Some(now) if Some(now.as_str()) == from => format!("{} stays in use.", build(now)),
            Some(now) => format!("{kind} uses {}.", build(now)),
            None => format!("{kind} has no build in use."),
        }
    }

    /// Shows a step of the work on a build on its row, or clears it.
    pub fn show_phase(&self, name: &str, words: Option<&str>) {
        if let Some(row) = self.engines.lock().unwrap().row_mut(name) {
            row.installing = words.map(|words| Progress {
                received_bytes: 0,
                total_bytes: 0,
                phase: Some(words.to_owned()),
            });
        }
        self.events.control(ControlEvent::CatalogChanged);
    }

    /// Whether a plan that waits for a decision or installs names a build.
    pub fn held_by_plan(&self, name: &str) -> bool {
        self.plans.lock().unwrap().values().any(|plan| {
            plan.state.holds_build() && crate::engines::selection_name(&plan.runtime) == name
        })
    }

    /// Removes an installed build that no family selects and no plan that
    /// waits for a decision or installs names, so a family keeps one build
    /// on disk beside the builds such plans need. Answers whether it went.
    pub fn retire(&self, name: &str) -> bool {
        if self.held_by_plan(name) {
            tracing::info!("{name} stays installed: an installation plan names it");
            return false;
        }
        let removed = {
            let mut engines = self.engines.lock().unwrap();
            let Some(kind) = engines
                .row(name)
                .filter(|row| row.installed)
                .map(|row| row.spec.engine.clone())
            else {
                return false;
            };
            if engines
                .selected
                .get(&kind)
                .is_some_and(|selected| selected == name)
            {
                return false;
            }
            engines.remove(&kind, name)
        };
        match removed {
            Ok(()) => {
                tracing::info!(
                    "{name} removed: no family uses it and no installation plan names it"
                );
                self.events.control(ControlEvent::CatalogChanged);
                true
            }
            Err(error) => {
                tracing::warn!("removing {name} failed: {error:#}");
                false
            }
        }
    }

    /// Removes every installed build that no family selects and no plan
    /// that waits for a decision or installs names. Runs before any family
    /// starts, so no process uses one.
    pub fn retire_unselected(&self) {
        let names: Vec<String> = {
            let engines = self.engines.lock().unwrap();
            engines
                .rows
                .iter()
                .map(|row| crate::engines::selection_name(&row.spec))
                .filter(|name| {
                    engines.row(name).is_some_and(|row| row.installed)
                        && !engines.selected.values().any(|selected| selected == name)
                })
                .collect()
        };
        for name in names {
            self.retire(&name);
        }
    }

    /// Whether the settings of every present model of a family hold on one
    /// of its builds, by what that build's survey read of its options.
    pub fn settings_hold(&self, kind: &str, name: &str) -> Result<()> {
        let (supported, values) = self
            .engines
            .lock()
            .unwrap()
            .row(name)
            .map(|row| (row.supported_options.clone(), row.supported_values.clone()))
            .unwrap_or_default();
        let library = self.models();
        for model in library
            .iter()
            .filter(|m| m.engine == kind && library::present(m))
        {
            let resident = crate::resident::serves(&self.engines.lock().unwrap(), model);
            self.resolved_settings(model)
                .validate_for(model, &library, &supported, &values, resident)?;
        }
        Ok(())
    }

    /// Makes an installed build its family's selection. A server family's
    /// router starts again on it, which unloads every model it held, and a
    /// resident family's idle engines stop; the next request loads its
    /// model on the new build. The selection moves only once the build's
    /// settings hold and, for a server family, its devices are read, so a
    /// failure before that leaves the family as it was. Callers hold the
    /// residency lock and have found the family idle.
    pub async fn switch_build(self: &Arc<Self>, kind: &str, name: &str) -> Result<()> {
        self.settings_hold(kind, name)?;
        let spec = self
            .engines
            .lock()
            .unwrap()
            .selectable(kind, name)
            .map_err(|e| fail("invalid_request", format!("{e:#}")))?
            .clone();
        // What the plans weigh is the devices the selected build sees.
        let devices = match spec.shape {
            Shape::Server => {
                Some(crate::engines::list_devices(&crate::engines::binary(&spec)).await?)
            }
            Shape::Resident | Shape::Job => None,
        };
        self.engines
            .lock()
            .unwrap()
            .select(kind, name)
            .map_err(|e| fail("invalid_request", format!("{e:#}")))?;
        match devices {
            Some(devices) => {
                self.engines.lock().unwrap().devices = devices;
                self.stop_family(kind).await;
                self.router_start(kind).await?;
            }
            None => {
                self.stop_family(kind).await;
                self.events.control(ControlEvent::EngineState {
                    engines: self.engine_states().await,
                });
                self.events.control(ControlEvent::CatalogChanged);
            }
        }
        Ok(())
    }

    /// Whether a model's download was stopped by hand and waits for a
    /// resume, as opposed to running or never started.
    pub fn download_paused(&self, id: &str) -> bool {
        self.download_intents
            .lock()
            .unwrap()
            .get(id)
            .is_some_and(|intent| !intent.resume)
    }

    /// Marks a runtime row wanted and starts its download unless it is on
    /// disk or under way. A wanted row is fetched again at the next start
    /// if this one is cut off. Once on disk, the row becomes its family's
    /// build where `select` asks, under a switch a cancel stops from the
    /// download on, or where the family has none; unasked, a row that
    /// nothing holds then is removed again.
    pub fn request_engine(self: &Arc<Self>, spec: EngineSpec, select: bool) -> Result<()> {
        crate::engines::ensure_host(&spec)?;
        let name = crate::engines::selection_name(&spec);
        {
            let engines = self.engines.lock().unwrap();
            let row = engines
                .row(&name)
                .ok_or_else(|| fail("engine_absent", format!("no engine named {name}")))?;
            if row.installing.is_some() || row.installed {
                return Ok(());
            }
        }
        let switch = match select {
            true => Some(self.begin_switch(&spec.engine, &name, false)?),
            false => None,
        };
        {
            let mut engines = self.engines.lock().unwrap();
            engines.wanted.insert(name.clone());
            if let Err(error) = engines.save() {
                engines.wanted.remove(&name);
                drop(engines);
                if select {
                    self.end_switch(&spec.engine);
                }
                return Err(error);
            }
            if let Some(row) = engines.row_mut(&name) {
                row.install_error = None;
                row.installing = Some(Progress {
                    received_bytes: 0,
                    total_bytes: crate::engines::fetch_bytes(&row.spec),
                    phase: None,
                });
            }
        }
        let st = self.clone();
        tokio::spawn(async move {
            match switch {
                Some(cancel) => {
                    let cancelled = if st
                        .install_engine(spec.clone(), &cancel, false)
                        .await
                        .is_ok()
                    {
                        matches!(st.take_over(&spec, &cancel).await, Err(Ended::Cancelled))
                    } else {
                        cancel.load(Ordering::Relaxed)
                    };
                    st.end_switch(&spec.engine);
                    if cancelled {
                        st.forget_request(&name);
                    }
                }
                None => {
                    if st
                        .install_engine(spec.clone(), &AtomicBool::new(false), false)
                        .await
                        .is_ok()
                        && st.adopt_runtime(&spec, false).await.is_ok()
                    {
                        st.retire(&name);
                    }
                }
            }
        });
        Ok(())
    }

    /// Gives a model's runtime family a build where it has none selected:
    /// this computer's default build becomes the family's active build,
    /// installed first where it is not on disk. A family that publishes no
    /// build for this computer refuses.
    pub fn runtime_for(self: &Arc<Self>, model: &ModelRecord) -> Result<()> {
        let default = {
            let engines = self.engines.lock().unwrap();
            if engines.selected.contains_key(&model.engine) {
                return Ok(());
            }
            engines
                .default_row(&model.engine)
                .map(|row| (row.spec.clone(), row.installed))
        };
        let Some((spec, installed)) = default else {
            let (platform, arch) = crate::engines::host();
            return Err(fail(
                "engine_absent",
                format!(
                    "No {} build is published for {platform} {arch}, which {} needs",
                    model.engine,
                    self.label(model)
                ),
            ));
        };
        if !installed {
            return self.request_engine(spec, true);
        }
        let st = self.clone();
        tokio::spawn(async move { st.adopt_runtime(&spec, false).await });
        Ok(())
    }

    /// Starts a pull and answers at once; progress rides the residency
    /// frame.
    pub async fn pull(self: &Arc<Self>, model: ModelRecord) -> Result<()> {
        let local = self
            .download_intents
            .lock()
            .unwrap()
            .get(&model.id)
            .and_then(|intent| intent.local.clone());
        self.start_pull(model, local).await
    }

    pub async fn import(
        self: &Arc<Self>,
        model: ModelRecord,
        sources: crate::local_import::Sources,
    ) -> Result<()> {
        self.start_pull(model, Some(sources)).await
    }

    async fn start_pull(
        self: &Arc<Self>,
        mut model: ModelRecord,
        local: Option<crate::local_import::Sources>,
    ) -> Result<()> {
        if local.is_none() {
            crate::shared_files::prepare(&mut model);
        }
        let Some((cancel, hold)) = self.begin_pull(&model, local.as_ref()).await? else {
            return Ok(());
        };
        let st = self.clone();
        tokio::spawn(async move {
            st.pull_reserved(model, cancel, local).await;
            drop(hold);
            st.collect_idle_shared().await;
        });
        Ok(())
    }

    pub fn pending_download_ids(&self) -> Vec<String> {
        self.download_intents
            .lock()
            .unwrap()
            .keys()
            .cloned()
            .collect()
    }

    pub async fn resume_downloads(self: &Arc<Self>) -> Result<()> {
        let models: Vec<ModelRecord> = self
            .download_intents
            .lock()
            .unwrap()
            .values()
            .filter(|intent| intent.resume)
            .map(|intent| intent.model.clone())
            .collect();
        for model in models {
            tracing::info!("{}: resuming interrupted download", model.id);
            self.pull(model).await?;
        }
        Ok(())
    }

    async fn begin_pull(
        &self,
        model: &ModelRecord,
        local: Option<&crate::local_import::Sources>,
    ) -> Result<Option<(Arc<AtomicBool>, crate::models_folder::Hold)>> {
        if let Some(local) = local {
            local.validate(model)?;
        } else {
            library::validate(model)?;
        }
        let total: u64 = model.files.iter().map(|f| f.size_bytes).sum();
        let cancel = Arc::new(AtomicBool::new(false));
        let hold = crate::models_folder::hold(self)?;
        let _plan = self.residency.lock().await;
        {
            let mut runtime = self.runtime.lock().unwrap();
            if self.stopping.load(Ordering::Acquire) {
                return Err(fail("no_capacity", "The inference server is shutting down"));
            }
            if runtime
                .get(&model.id)
                .is_some_and(|entry| entry.downloading.is_some())
            {
                let same = self
                    .download_intents
                    .lock()
                    .unwrap()
                    .get(&model.id)
                    .is_some_and(|intent| {
                        library::installation_identity(&intent.model)
                            == library::installation_identity(model)
                    });
                anyhow::ensure!(same, "Another selection of this model is downloading. Wait for it to finish or cancel it first.");
                return Ok(None);
            }
            if local.is_none() && library::committed(model) {
                return Ok(None);
            }
            if local.is_none() {
                if model.source.kind == "local" {
                    return Err(fail("model_unavailable", "The source for this local import is unavailable. Choose the original file again"));
                }
                if crate::elsewhere::linked(model) {
                    return Err(fail("model_unavailable", crate::elsewhere::gone(model)));
                }
            }
            if self.residents.busy(&model.id)
                || self.residents.instance(&model.id).is_some()
                || runtime.iter().any(|(id, entry)| {
                    (id == &model.id && (entry.active > 0 || entry.loaded_config.is_some()))
                        || entry.loaded_config.as_ref().is_some_and(|config| {
                            config.draft_model.as_deref() == Some(&model.id)
                                || uses_lora(config, &model.id)
                        })
                })
            {
                return Err(fail("no_capacity", "These weights are loaded or in use. Unload the models using them before replacing this installation."));
            }
            ensure_space(model, 0)?;
            self.update_download_intent(
                &model.id,
                Some(crate::download_intents::Intent {
                    model: model.clone(),
                    resume: true,
                    error: None,
                    local: local.cloned(),
                }),
            )?;
            let r = runtime.entry(model.id.clone()).or_default();
            r.downloading = Some((0, total));
            r.failed = None;
            r.last_frame = None;
            r.cancel = Some(cancel.clone());
            self.put(model.clone());
        }
        self.events.control(ControlEvent::ModelResidency {
            model_id: model.id.clone(),
            state: CatalogModelState::Downloading,
            progress: Some(DownloadProgressBytes {
                received_bytes: 0,
                total_bytes: total,
            }),
            load: None,
            waiting: None,
        });
        Ok(Some((cancel, hold)))
    }

    fn update_download_intent(
        &self,
        id: &str,
        intent: Option<crate::download_intents::Intent>,
    ) -> Result<()> {
        let _storage = crate::shared_files::lock();
        let mut stored = self.download_intents.lock().unwrap();
        let mut next = stored.clone();
        match intent {
            Some(intent) => {
                next.insert(id.to_owned(), intent);
            }
            None => {
                next.remove(id);
            }
        }
        crate::download_intents::write(&next)?;
        *stored = next;
        Ok(())
    }

    fn asset_download(&self, sha256: &str) -> Arc<tokio::sync::Mutex<()>> {
        let mut assets = self.asset_downloads.lock().unwrap();
        assets.retain(|_, lock| lock.strong_count() > 0);
        let key = sha256.to_ascii_lowercase();
        if let Some(lock) = assets.get(&key).and_then(Weak::upgrade) {
            return lock;
        }
        let lock = Arc::new(tokio::sync::Mutex::new(()));
        assets.insert(key, Arc::downgrade(&lock));
        lock
    }

    async fn pull_reserved(
        self: &Arc<Self>,
        mut model: ModelRecord,
        cancel: Arc<AtomicBool>,
        local: Option<crate::local_import::Sources>,
    ) {
        let requested = model.clone();
        let total: u64 = model.files.iter().map(|f| f.size_bytes).sum();
        let id = model.id.clone();
        let began = Instant::now();
        let downloaded = local.is_none();
        let mut ended = if let Some(local) = local {
            let outcome = tokio::task::block_in_place(|| {
                crate::local_import::copy(model.clone(), &local, &cancel, |received| {
                    self.pull_progress(&id, received, total);
                })
            });
            match outcome {
                Ok(Some(imported)) => {
                    model = imported;
                    Ok(Fetched::Landed)
                }
                Ok(None) => Ok(Fetched::Cancelled),
                Err(error) => Err(error),
            }
        } else {
            self.fetch_files(&model, &cancel, total).await
        };
        if cancel.load(Ordering::Acquire) {
            ended = Ok(Fetched::Cancelled);
        }
        if matches!(ended, Ok(Fetched::Landed)) && model.source.kind == "github-release" {
            let packed = model.clone();
            let cancel = cancel.clone();
            match tokio::task::spawn_blocking(move || crate::model_packs::unpack(packed, &cancel))
                .await
            {
                Ok(Ok(Some(unpacked))) => model = unpacked,
                Ok(Ok(None)) => ended = Ok(Fetched::Cancelled),
                Ok(Err(e)) => ended = Err(e),
                Err(e) => ended = Err(e.into()),
            }
        }
        if cancel.load(Ordering::Acquire) {
            ended = Ok(Fetched::Cancelled);
        }
        let finished = model.clone();
        let (state, failure, error_kind) = match ended {
            Ok(Fetched::Landed) => match library::install_record(&requested, model) {
                Ok(record) => {
                    self.put(record);
                    if let Err(error) = self.update_download_intent(&id, None) {
                        tracing::error!(
                            "Removing completed download intent for {id} failed: {error:#}"
                        );
                        self.download_intents.lock().unwrap().remove(&id);
                    }
                    (CatalogModelState::Present, None, None)
                }
                Err(e) => (
                    CatalogModelState::Absent,
                    Some(format!("{e:#}")),
                    Some(crate::fail::code(&e)),
                ),
            },
            Ok(Fetched::Cancelled) => (CatalogModelState::Absent, None, None),
            Err(e) => (
                CatalogModelState::Absent,
                Some(format!("{e:#}")),
                Some(crate::fail::code(&e)),
            ),
        };
        if let Some(reason) = &failure {
            let intent = self.download_intents.lock().unwrap().get(&id).cloned();
            if let Some(mut intent) = intent {
                intent.resume = false;
                intent.error = Some(reason.clone());
                if let Err(error) = self.update_download_intent(&id, Some(intent)) {
                    tracing::error!("Saving failed download intent for {id} failed: {error:#}");
                }
            }
        }
        self.touch(&id, |r| {
            r.downloading = None;
            r.cancel = None;
            r.failed = failure.clone();
        });
        if let Err(error) = crate::plans::refresh_ready(self) {
            tracing::error!("Checking installed plans failed: {error:#}");
        }
        // The router reads the new section on the next load, which is
        // where the re-read's cost is already weighed against what is
        // running; a finished download unloads nothing by itself.
        let outcome = match &failure {
            Some(reason) => {
                tracing::error!("download of {id} failed: {reason}");
                crate::telemetry::DownloadOutcome::Failed
            }
            None if state == CatalogModelState::Present => {
                tracing::info!("model {id} ready");
                crate::telemetry::DownloadOutcome::Completed
            }
            None => {
                tracing::info!("download of {id} cancelled");
                crate::telemetry::DownloadOutcome::Cancelled
            }
        };
        if downloaded {
            let seconds = began.elapsed().as_secs_f64();
            crate::telemetry::download_finished(self, &finished, seconds, outcome, error_kind);
        }
        self.events.control(ControlEvent::ModelResidency {
            model_id: id,
            state,
            progress: None,
            load: None,
            waiting: None,
        });
        self.events.control(ControlEvent::CatalogChanged);
        crate::updates::wake_upgrade(self);
    }

    /// Fetches every file of a model in turn: a file another present model
    /// already holds under the same checksum is copied from it, the rest
    /// come from the source. Two pulls of one file take turns on its hash.
    async fn fetch_files(
        &self,
        model: &ModelRecord,
        cancel: &Arc<AtomicBool>,
        total: u64,
    ) -> Result<Fetched> {
        let id = &model.id;
        let mut done_before = 0u64;
        for file in &model.files {
            let dest = library::file_path(id, file);
            let part = library::part_path(file).expect("download assets were validated");
            let sha256 = file
                .sha256
                .as_deref()
                .expect("download assets were validated");
            let asset = self.asset_download(sha256);
            let _asset = tokio::select! {
                biased;
                _ = crate::download::cancelled(cancel) => return Ok(Fetched::Cancelled),
                lock = asset.lock() => lock,
            };
            let report = |got: u64| self.pull_progress(id, done_before + got, total);
            let installed = library::scan();
            let fetched = match tokio::task::block_in_place(|| {
                crate::download::existing(&dest, sha256, cancel)
            })? {
                Some(fetched) => fetched,
                None => match library::reusable_file(&installed, id, file) {
                    Some(source) => tokio::task::block_in_place(|| {
                        crate::download::reuse(&source, &dest, sha256, cancel, report)
                    })?,
                    None => {
                        let url = library::file_url(model, file)?;
                        let bearer = (file.source.as_ref().unwrap_or(&model.source).kind
                            == "huggingface")
                            .then(crate::huggingface::stored_token)
                            .flatten();
                        crate::download::fetch(
                            &self.http,
                            &url,
                            &dest,
                            &part,
                            sha256,
                            bearer.as_deref(),
                            cancel,
                            report,
                        )
                        .await?
                    }
                },
            };
            if fetched == Fetched::Cancelled {
                return Ok(Fetched::Cancelled);
            }
            tokio::task::block_in_place(|| crate::shared_files::share_owners(&installed, file))?;
            if file.shared {
                self.reload_library();
            }
            if part.try_exists()? {
                std::fs::remove_file(&part)?;
            }
            report(file.size_bytes);
            done_before += file.size_bytes;
        }
        Ok(Fetched::Landed)
    }

    fn pull_progress(&self, id: &str, received: u64, total: u64) {
        let mut due = false;
        self.touch(id, |runtime| {
            runtime.downloading = Some((received, total));
            due = runtime
                .last_frame
                .is_none_or(|time| time.elapsed() > Duration::from_millis(500));
            if due {
                runtime.last_frame = Some(Instant::now());
            }
        });
        if due {
            self.events.control(ControlEvent::ModelResidency {
                model_id: id.to_owned(),
                state: CatalogModelState::Downloading,
                progress: Some(DownloadProgressBytes {
                    received_bytes: received,
                    total_bytes: total,
                }),
                load: None,
                waiting: None,
            });
        }
    }

    /// Stops the running pull. Its part files stay, so the next pull of
    /// the same model carries on from where this one stopped.
    pub fn cancel_pull(&self, id: &str) -> Result<()> {
        let runtime = self.runtime.lock().unwrap();
        let flag = runtime.get(id).and_then(|r| r.cancel.clone());
        let intent = self.download_intents.lock().unwrap().get(id).cloned();
        if let Some(mut intent) = intent {
            intent.resume = false;
            intent.error = None;
            self.update_download_intent(id, Some(intent))?;
        }
        if let Some(flag) = flag {
            flag.store(true, Ordering::Release);
        }
        Ok(())
    }

    /// Removes a model's files, its record and its part files, then reads
    /// the library again. A curated model goes back to being an offer the
    /// catalogue names; a discovered one leaves the library.
    pub async fn delete(self: &Arc<Self>, id: &str) -> Result<()> {
        let _files = crate::models_folder::hold(self)?;
        let _plan = self.residency.lock().await;
        let loaded_parent = self
            .runtime
            .lock()
            .unwrap()
            .iter()
            .find_map(|(parent, runtime)| {
                runtime
                    .loaded_config
                    .as_ref()
                    .is_some_and(|config| {
                        config.draft_model.as_deref() == Some(id) || uses_lora(config, id)
                    })
                    .then(|| parent.clone())
            });
        if let Some(parent) = loaded_parent {
            let name = self
                .model(&parent)
                .map(|model| self.label(&model))
                .unwrap_or(parent);
            return Err(fail(
                "no_capacity",
                format!("{name} is loaded with these weights. Unload it before deleting them."),
            ));
        }
        if let Some(parent) = self
            .models()
            .iter()
            .find(|model| self.resolved_settings(model).load.draft_model.as_deref() == Some(id))
        {
            return Err(fail("no_capacity", format!("{} uses this model for speculative decoding. Clear its draft model setting first.", self.label(parent))));
        }
        if let Some(parent) = self
            .models()
            .iter()
            .find(|model| uses_lora(&self.resolved_settings(model).load, id))
        {
            return Err(fail(
                "no_capacity",
                format!(
                    "{} loads with this LoRA adapter. Clear its adapter setting first.",
                    self.label(parent)
                ),
            ));
        }
        if self.renders.active(None).iter().any(|job| job.model == id) {
            return Err(fail(
                "no_capacity",
                "Cancel this model's media jobs before deleting it",
            ));
        }
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        let (active, downloading) = {
            let runtime = self.runtime.lock().unwrap();
            let entry = runtime.get(id);
            (
                entry.map(|r| r.active).unwrap_or(0),
                entry.is_some_and(|r| r.downloading.is_some()),
            )
        };
        let label = self.label(&model);
        if active > 0 {
            return Err(fail("no_capacity", busy(&label, active, "Delete it")));
        }
        if self.residents.busy(id) {
            return Err(fail(
                "no_capacity",
                format!("{label} is transcribing. Delete it once it has finished."),
            ));
        }
        if downloading {
            return Err(fail(
                "no_capacity",
                format!("{label} is downloading. Cancel the download first."),
            ));
        }
        if let Some(router) = self.routers.lock().await.get(&model.engine) {
            if router.status(id).map(|m| m.status) == Some(RouterStatus::Loaded) {
                router.unload(id).await?;
            }
        }
        self.residents.stop_idle(|model| model == id);
        let mut hashes: Vec<_> = model
            .files
            .iter()
            .filter_map(|file| file.sha256.as_ref().map(|sha| sha.to_ascii_lowercase()))
            .collect();
        hashes.sort();
        hashes.dedup();
        let mut assets = Vec::new();
        for hash in hashes {
            assets.push(self.asset_download(&hash).lock_owned().await);
        }
        let runtime = self.runtime.lock().unwrap();
        if runtime
            .get(id)
            .is_some_and(|entry| entry.downloading.is_some() || entry.active > 0)
        {
            return Err(fail(
                "no_capacity",
                "This model is in use. Finish its work before deleting it.",
            ));
        }
        let dir = library::dir(id);
        {
            let _storage = crate::shared_files::lock();
            if dir.exists() {
                std::fs::remove_dir_all(&dir)?;
            }
            if let Some(publisher) = dir.parent() {
                // The publisher folder goes when it holds no more models.
                let _ = std::fs::remove_dir(publisher);
            }
        }
        for file in &model.files {
            if model.source.kind == "local" {
                continue;
            }
            let Some(sha256) = file.sha256.as_deref() else {
                continue;
            };
            let shared = self
                .download_intents
                .lock()
                .unwrap()
                .iter()
                .any(|(other, intent)| {
                    other != id
                        && intent.model.files.iter().any(|asset| {
                            asset
                                .sha256
                                .as_deref()
                                .is_some_and(|sha| sha.eq_ignore_ascii_case(sha256))
                        })
                });
            if shared {
                continue;
            }
            let Some(part) = library::part_path(file) else {
                continue;
            };
            if part.exists() {
                std::fs::remove_file(part)?;
            }
        }
        self.update_download_intent(id, None)?;
        drop(runtime);
        crate::plans::forget_model(self, id);
        self.reload_library();
        self.touch(id, |r| {
            r.failed = None;
            r.unloaded();
            r.tokens_per_second = None;
        });
        tracing::info!("deleted {id}");
        self.events.control(ControlEvent::ModelResidency {
            model_id: id.to_string(),
            state: CatalogModelState::Absent,
            progress: None,
            load: None,
            waiting: None,
        });
        self.events.control(ControlEvent::CatalogChanged);
        Ok(())
    }

    /// Adds a model another app keeps to the library, run where it lies;
    /// answers its row. A file the library runs already is refused.
    pub fn link(&self, path: &std::path::Path) -> Result<ModelRecord> {
        let _files = crate::models_folder::hold(self)?;
        let found = crate::elsewhere::at(path, &self.models())?.ok_or_else(|| {
            anyhow::anyhow!("No app on this device keeps a language model at that path")
        })?;
        if let Some(id) = &found.linked {
            anyhow::bail!("The library runs this file already, as {id}");
        }
        let record = library::write_record(crate::elsewhere::record(&found)?)?;
        self.put(record.clone());
        self.events.control(ControlEvent::CatalogChanged);
        Ok(record)
    }

    /// Puts a record into the library, replacing the row of the same id.
    fn put(&self, mut record: ModelRecord) {
        library::with_family(&mut record);
        let mut models = self.models.write().unwrap();
        match models.iter_mut().find(|m| m.id == record.id) {
            Some(row) => *row = record,
            None => models.push(record),
        }
    }

    /// The library rows, read again from the offers and the records on disk.
    pub(crate) fn reload_library(&self) {
        self.load_library(&self.recommended.rows());
    }

    /// The library rows, read again from these offers and the records on
    /// disk.
    pub(crate) fn load_library(&self, offers: &[ModelRecord]) {
        let models = with_intents(
            library::load(offers),
            &self.download_intents.lock().unwrap(),
        );
        *self.models.write().unwrap() = models;
    }

    pub(crate) async fn collect_idle_shared(&self) {
        if let Some(_idle) = crate::models_folder::idle(self).await {
            self.collect_shared();
        }
    }

    pub(crate) fn collect_shared(&self) {
        let _storage = crate::shared_files::lock();
        let intents: Vec<_> = self
            .download_intents
            .lock()
            .unwrap()
            .values()
            .map(|intent| intent.model.clone())
            .collect();
        if let Err(error) = crate::shared_files::collect(&intents) {
            tracing::warn!("Shared model file cleanup postponed: {error:#}");
        }
    }

    /// One row of the catalogue document, which is what a pull answers
    /// with so its caller reads the state the document carries.
    pub async fn row(&self, id: &str) -> Option<CatalogModel> {
        self.catalog_document()
            .await
            .models
            .into_iter()
            .find(|m| m.id == id)
    }

    /// Ends the running render, the resident engines, then the router.
    pub async fn shutdown(&self) {
        self.stopping.store(true, Ordering::Release);
        for runtime in self.runtime.lock().unwrap().values() {
            if let Some(cancel) = &runtime.cancel {
                cancel.store(true, Ordering::Release);
            }
        }
        self.renders.shutdown().await;
        self.residents.stop_all();
        self.router_stop_all().await;
    }
}

/// The refusal of an action on a model that answers requests, and when to
/// take the action instead.
fn busy(label: &str, active: u32, action: &str) -> String {
    let (requests, end) = if active == 1 {
        ("request", "it ends")
    } else {
        ("requests", "they end")
    };
    format!("{label} is answering {active} {requests}. {action} once {end}.")
}

/// What a granted need holds: the budget on each device, and in system
/// memory the need's own and what its devices leave to it.
fn granted(need: &crate::memory::Need, budget: &BTreeMap<String, u64>) -> Claim {
    Claim {
        devices: budget.clone(),
        host_mib: need.host_mib + need.spill_mib(budget),
        growth_mib: 0,
        measured: false,
    }
}

/// The broker's decision on a resident engine, which keeps a whole model
/// on one device: on the first of its needs that loads now in full, else
/// on its last.
fn resident_decision<'a>(
    snapshot: &crate::memory::probe::Snapshot,
    limits: &crate::memory::Limits,
    holders: &[Holder],
    needs: &'a [crate::memory::Need],
    name: &str,
) -> (&'a crate::memory::Need, Decision) {
    let (last, first) = needs.split_last().expect("an engine has a need");
    for need in first {
        let decision = crate::memory::decide(snapshot, limits, holders, need, name);
        if let Decision::Load { budget, .. } = &decision {
            let full = need
                .devices
                .iter()
                .all(|(device, mib)| budget.get(device).copied().unwrap_or(0) >= *mib);
            if full {
                return (need, decision);
            }
        }
    }
    (
        last,
        crate::memory::decide(snapshot, limits, holders, last, name),
    )
}
