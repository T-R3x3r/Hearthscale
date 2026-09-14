//! Supervisor state: the library, the router that serves it, the residency
//! plan — what should be resident, decided here; whether it fits, decided
//! by the engine's `--fit` — the counts a request holds while it runs, and
//! the one catalogue document every surface reads.

use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Result;

use crate::contract::{
    CatalogCapabilities, CatalogModel, CatalogModelState, ControlEvent, DownloadProgressBytes,
    EngineRunState, EngineState, HealthStatus, ModelCatalog, ModelInstance,
};
use crate::engines::{Compat, EngineSpec, Engines, Progress};
use crate::events::Events;
use crate::download::Fetched;
use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::load::{self, LoadConfig};
use crate::router::{Router, RouterStatus};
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
    /// The load config the resident instance was asked for, with the
    /// context length the engine answered with.
    pub loaded_config: Option<LoadConfig>,
    /// The engine's own `predicted_per_second` from the last completion.
    pub tokens_per_second: Option<f64>,
    /// Bytes received and expected while a pull runs.
    pub downloading: Option<(u64, u64)>,
    /// When the last download frame went out, so progress is pushed at a
    /// pace a surface can draw.
    pub last_frame: Option<Instant>,
    /// Why the last pull or load failed, until the next attempt.
    pub failed: Option<String>,
    /// Raised to stop the running pull at its next chunk, which leaves the
    /// part file for the next pull to carry on from.
    pub cancel: Option<Arc<AtomicBool>>,
}

fn unix_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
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
    pub catalog_version: String,
    /// Tier name → the curated ids that tier offers, as the release's
    /// catalogue names them.
    pub tiers: BTreeMap<String, Vec<String>>,
    /// The ids the release's catalogue names.
    pub curated: Vec<String>,
    pub models: std::sync::RwLock<Vec<ModelRecord>>,
    pub runtime: std::sync::Mutex<HashMap<String, Runtime>>,
    /// The engine set, its survey and the selection the spawns use.
    pub engines: std::sync::Mutex<Engines>,
    pub settings: std::sync::RwLock<Settings>,
    /// The user's per-model load defaults: model id → the settings that
    /// model loads with, over the catalogue's own.
    pub model_defaults: std::sync::RwLock<HashMap<String, LoadConfig>>,
    /// The router child, once the selected text engine could start it.
    pub router: tokio::sync::Mutex<Option<Router>>,
    /// Why the router is not running, while it is not.
    pub router_error: std::sync::Mutex<Option<String>>,
    /// Serialises loads and unloads, so two cold loads never race the
    /// resident count.
    pub residency: tokio::sync::Mutex<()>,
    pub events: Events,
    /// The install's bearer token, which every loopback caller presents.
    pub token: String,
    pub http: reqwest::Client,
    pub endpoint_id: iroh::EndpointId,
    /// Currently connected iroh peers: endpoint id → unix seconds connected.
    pub peers: std::sync::Mutex<HashMap<String, u64>>,
    /// Who has used this engine, keyed by the principal the channel names:
    /// `loopback` for this machine's platform, the endpoint id for a
    /// granted peer.
    pub surfaces: std::sync::Mutex<HashMap<String, Surface>>,
    /// The render queue and the device gate it drives.
    pub renders: crate::render::Renders,
    /// Fired by /local/quit; whoever runs the daemon shuts down on it.
    pub quit: tokio::sync::Notify,
    /// The device keypair; account linking signs with it.
    pub key: iroh::SecretKey,
    /// Approval-page URL while a link flow is in flight.
    pub linking: std::sync::Mutex<Option<String>>,
}

pub type SharedState = Arc<AppState>;

impl AppState {
    pub fn new(
        catalog: &library::Catalog,
        models: Vec<ModelRecord>,
        engines: Engines,
        settings: Settings,
        token: String,
        key: iroh::SecretKey,
    ) -> SharedState {
        Arc::new(AppState {
            catalog_version: catalog.catalog_version.clone(),
            tiers: catalog.tiers.clone(),
            curated: catalog.models.iter().map(|m| m.id.clone()).collect(),
            models: std::sync::RwLock::new(models),
            runtime: std::sync::Mutex::new(HashMap::new()),
            engines: std::sync::Mutex::new(engines),
            settings: std::sync::RwLock::new(settings),
            model_defaults: std::sync::RwLock::new(load::read_defaults()),
            router: tokio::sync::Mutex::new(None),
            router_error: std::sync::Mutex::new(None),
            residency: tokio::sync::Mutex::new(()),
            events: Events::new(),
            token,
            http: reqwest::Client::new(),
            endpoint_id: key.public(),
            peers: std::sync::Mutex::new(HashMap::new()),
            surfaces: std::sync::Mutex::new(HashMap::new()),
            renders: crate::render::Renders::new(),
            quit: tokio::sync::Notify::new(),
            key,
            linking: std::sync::Mutex::new(None),
        })
    }

    pub fn model(&self, id: &str) -> Option<ModelRecord> {
        self.models.read().unwrap().iter().find(|m| m.id == id).cloned()
    }

    pub fn models(&self) -> Vec<ModelRecord> {
        self.models.read().unwrap().clone()
    }

    /// The tier this machine's device memory earns, as the survey
    /// measured it.
    pub fn tier(&self) -> &'static str {
        let engines = self.engines.lock().unwrap();
        crate::engines::tier(crate::engines::usable_device_mib(&engines.devices))
    }

    /// The curated rows of this machine's tier, in the order the tier
    /// names them. A row whose engine kind this machine has no engine for
    /// is not in the tier, so an image model is never offered where
    /// nothing can render one.
    pub fn tier_rows(&self) -> Vec<ModelRecord> {
        let (tier, kinds) = {
            let engines = self.engines.lock().unwrap();
            let kinds: Vec<String> = engines
                .rows
                .iter()
                .filter(|r| r.installed)
                .map(|r| r.spec.engine.clone())
                .collect();
            (
                crate::engines::tier(crate::engines::usable_device_mib(&engines.devices)),
                kinds,
            )
        };
        let Some(ids) = self.tiers.get(tier) else {
            tracing::error!("the catalogue names no {tier} tier");
            return Vec::new();
        };
        let models = self.models.read().unwrap();
        ids.iter()
            .filter_map(|id| models.iter().find(|m| m.id == *id))
            .filter(|m| kinds.contains(&m.engine))
            .cloned()
            .collect()
    }

    /// Downloads an engine row into the data root, with the progress on
    /// the row while it runs, and surveys it once every asset has landed.
    /// The devices are read again when the row is the selected text
    /// engine, so the tier follows. Answers whether the row is on disk at
    /// the end.
    pub async fn install_engine(&self, spec: EngineSpec) -> bool {
        let name = spec.name.clone();
        {
            let mut engines = self.engines.lock().unwrap();
            if let Some(row) = engines.rows.iter_mut().find(|r| r.spec.name == name) {
                row.installing = Some(Progress {
                    received_bytes: 0,
                    total_bytes: spec.assets.iter().map(|a| a.bytes).sum(),
                });
            }
        }
        let result = crate::engines::install(&self.http, &spec, |got| {
            let mut engines = self.engines.lock().unwrap();
            if let Some(row) = engines.rows.iter_mut().find(|r| r.spec.name == name) {
                if let Some(p) = row.installing.as_mut() {
                    p.received_bytes = got;
                }
            }
        })
        .await;
        let (status, devices) = crate::engines::survey(&spec).await;
        let installed = crate::engines::binary(&spec).exists();
        {
            let mut engines = self.engines.lock().unwrap();
            if let Some(row) = engines.rows.iter_mut().find(|r| r.spec.name == name) {
                row.installing = None;
                row.installed = installed;
                row.status = status;
            }
            if installed && engines.selected_row("llama.cpp").is_some_and(|r| r.spec.name == name) {
                engines.devices = devices;
            }
            engines.save();
        }
        match result {
            Ok(()) => tracing::info!("engine {name} installed"),
            Err(e) => tracing::error!("engine {name} install failed: {e:#}"),
        }
        self.events.control(ControlEvent::EngineState {
            engines: self.engine_states().await,
        });
        installed
    }

    pub fn touch(&self, id: &str, f: impl FnOnce(&mut Runtime)) {
        let mut runtime = self.runtime.lock().unwrap();
        f(runtime.entry(id.to_string()).or_default());
    }

    /// The load settings a model gets, in the one order: the engine's own
    /// defaults for every field nobody states, then the catalogue's
    /// `defaults.load`, then the user's per-model default, then what the
    /// request asks for.
    pub fn resolved_config(&self, model: &ModelRecord, request: &LoadConfig) -> LoadConfig {
        let user = self
            .model_defaults
            .read()
            .unwrap()
            .get(&model.id)
            .cloned()
            .unwrap_or_default();
        model.defaults.load.with(&user).with(request)
    }

    /// The preset the library and these settings state. A model the
    /// router holds keeps the settings it was loaded with, so a preset
    /// written for another model does not restate it; `over` carries the
    /// config of the one model a load is about to ask for.
    fn preset_text(&self, over: Option<(&str, &LoadConfig)>) -> Result<String> {
        let runtime = self.runtime.lock().unwrap();
        let rows: Vec<(ModelRecord, LoadConfig)> = self
            .models()
            .into_iter()
            .map(|m| {
                let config = match over {
                    Some((id, config)) if id == m.id => config.clone(),
                    _ => runtime
                        .get(&m.id)
                        .and_then(|r| r.loaded_config.clone())
                        .unwrap_or_else(|| self.resolved_config(&m, &LoadConfig::default())),
                };
                (m, config)
            })
            .collect();
        drop(runtime);
        crate::router::preset_text(&rows)
    }

    /// Requests streaming through a model right now.
    fn active(&self, id: &str) -> u32 {
        self.runtime.lock().unwrap().get(id).map(|r| r.active).unwrap_or(0)
    }

    /// Writes the per-model defaults and puts them in front of the
    /// catalogue's. A model already resident keeps the settings it was
    /// loaded with until its next load, which is the load that asks the
    /// engine for these.
    pub fn set_defaults(&self, id: &str, config: LoadConfig) -> Result<()> {
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        load::validate(&model.defaults.load.with(&config))?;
        {
            let mut defaults = self.model_defaults.write().unwrap();
            match config == LoadConfig::default() {
                true => defaults.remove(id),
                false => defaults.insert(id.to_string(), config),
            };
            load::write_defaults(&defaults)?;
        }
        self.events.control(ControlEvent::CatalogChanged);
        Ok(())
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

    /// Keeps a model resident past the keep-alive, or lets it go again.
    /// The flag is the model's own, so it survives a restart.
    pub fn set_pinned(&self, id: &str, pinned: bool) -> Result<()> {
        let Some(mut model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        if !library::present(&model) {
            return Err(fail(
                "model_unavailable",
                format!("{id} is not downloaded"),
            ));
        }
        model.pinned = pinned;
        self.put(library::write_record(model)?);
        self.events.control(ControlEvent::CatalogChanged);
        Ok(())
    }

    /// Starts the router on the selected text engine, or records why it
    /// cannot. Called at boot and again by every load, so a router whose
    /// process has ended is replaced by the next load rather than served.
    pub async fn router_start(&self) -> Result<()> {
        let mut slot = self.router.lock().await;
        if let Some(router) = slot.as_mut() {
            match router.exited() {
                None => return Ok(()),
                Some(status) => {
                    tracing::warn!("llama-server ended with {status}; starting it again");
                    *slot = None;
                }
            }
        }
        let started: Result<Router> = async {
            let exe = self.engines.lock().unwrap().selected_binary("llama.cpp")?;
            crate::router::write_preset(&self.preset_text(None)?)?;
            let preset = crate::paths::preset_file();
            let (max_loaded, cache_ram) = {
                let s = self.settings.read().unwrap();
                (s.max_loaded, s.cache_ram_mib)
            };
            let router = Router::start(
                &exe,
                &preset,
                max_loaded,
                cache_ram,
                self.http.clone(),
                self.events.control.clone(),
            )
            .await?;
            tracing::info!("router on port {} with {}", router.port, exe.display());
            Ok(router)
        }
        .await;
        match started {
            Ok(router) => {
                *slot = Some(router);
                *self.router_error.lock().unwrap() = None;
            }
            Err(e) => {
                *self.router_error.lock().unwrap() = Some(format!("{e:#}"));
                drop(slot);
                self.events.control(ControlEvent::EngineState {
                    engines: self.engine_states().await,
                });
                return Err(e);
            }
        }
        drop(slot);
        self.events.control(ControlEvent::EngineState {
            engines: self.engine_states().await,
        });
        Ok(())
    }

    /// Puts a preset in front of the router where it says something the
    /// router has not read. The re-read is how the engine takes new load
    /// settings, and it unloads the models whose settings changed, so the
    /// residency plan forgets whatever the router no longer holds.
    async fn preset_apply(&self, text: &str) -> Result<()> {
        if !crate::router::write_preset(text)? {
            return Ok(());
        }
        let mut resident = Vec::new();
        if let Some(router) = self.router.lock().await.as_ref() {
            router.reload().await?;
            resident = router.loaded_ids();
        }
        let mut runtime = self.runtime.lock().unwrap();
        for (id, r) in runtime.iter_mut() {
            if !resident.contains(id) {
                r.loaded_at = None;
                r.loaded_config = None;
            }
        }
        Ok(())
    }

    /// Stops the router; every resident model goes with it.
    pub async fn router_stop(&self) {
        if let Some(mut router) = self.router.lock().await.take() {
            router.kill();
        }
        let mut runtime = self.runtime.lock().unwrap();
        for r in runtime.values_mut() {
            r.loaded_at = None;
            r.loaded_config = None;
        }
    }

    /// Each engine kind the host knows, with the state of its selection.
    pub async fn engine_states(&self) -> Vec<EngineState> {
        let router_up = self.router.lock().await.is_some();
        let router_error = self.router_error.lock().unwrap().clone();
        let engines = self.engines.lock().unwrap();
        engines
            .selected
            .iter()
            .map(|(kind, _)| {
                let row = engines.selected_row(kind);
                let version = row.map(|r| r.spec.build.clone()).unwrap_or_default();
                let (state, reason) = match row {
                    None => (EngineRunState::Stopped, Some(format!("no {kind} engine on this machine"))),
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
                    Some(_) if kind == "llama.cpp" && !router_up => (
                        EngineRunState::Failed,
                        router_error.clone(),
                    ),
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
        }
    }

    /// The library and what is loaded, in one document.
    pub async fn catalog_document(&self) -> ModelCatalog {
        let router = self.router.lock().await;
        let keep_alive = self.settings.read().unwrap().keep_alive_seconds;
        let vision_model = self.settings.read().unwrap().vision_model.clone();
        let engine_kinds: Vec<String> = {
            let engines = self.engines.lock().unwrap();
            engines
                .rows
                .iter()
                .filter(|r| r.installed)
                .map(|r| r.spec.engine.clone())
                .collect()
        };
        let tier_rows = self.tier_rows();
        let tier_bytes = tier_rows
            .iter()
            .flat_map(|m| m.files.iter())
            .map(|f| f.size_bytes)
            .sum();
        let runtime = self.runtime.lock().unwrap();
        let models = self
            .models()
            .into_iter()
            .map(|m| {
                let rt = runtime.get(&m.id);
                let routed = router.as_ref().and_then(|r| r.status(&m.id));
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
                } else if !engine_kinds.contains(&m.engine) {
                    (
                        CatalogModelState::Unavailable,
                        Some(format!("engine_absent: no {} engine on this machine", m.engine)),
                        None,
                        None,
                    )
                } else if !library::present(&m) {
                    // A download that did not finish leaves nothing on
                    // disk, so the row is absent and carries why.
                    (
                        CatalogModelState::Absent,
                        rt.and_then(|r| r.failed.clone()),
                        None,
                        None,
                    )
                } else {
                    match routed {
                        Some(r) if r.status == RouterStatus::Loaded => (
                            CatalogModelState::Resident,
                            None,
                            None,
                            Some(ModelInstance {
                                context_length: r.n_ctx.unwrap_or(0),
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
                                pinned: m.pinned,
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
                CatalogModel {
                    id: m.id.clone(),
                    name: m.name.clone(),
                    role: m.role.clone(),
                    engine: m.engine.clone(),
                    format: m.format.clone(),
                    quantization: m.quantization.clone(),
                    size_bytes: m.files.iter().map(|f| f.size_bytes).sum(),
                    params: m.params,
                    max_context_length: m.max_context_length,
                    planned_context_length: self
                        .resolved_config(&m, &LoadConfig::default())
                        .context_length,
                    capabilities: CatalogCapabilities {
                        vision: m.capabilities.vision,
                        tools: m.capabilities.tools,
                    },
                    location: "device".into(),
                    provider: "hearthd".into(),
                    state,
                    reason,
                    progress,
                    instance,
                    curated: self.curated.contains(&m.id),
                }
            })
            .collect();
        ModelCatalog {
            catalog_version: self.catalog_version.clone(),
            tier: self.tier().into(),
            tier_bytes,
            tier_models: tier_rows.into_iter().map(|m| m.id).collect(),
            vision_model,
            models,
        }
    }

    /// The models resident right now with what the plan knows about each:
    /// `(id, active, last_used, pinned)`.
    fn resident(&self, router: &Router) -> Vec<(String, u32, Option<Instant>, bool)> {
        let ids = router.loaded_ids();
        let runtime = self.runtime.lock().unwrap();
        let models = self.models.read().unwrap();
        ids.into_iter()
            .map(|id| {
                let (active, last_used) = runtime
                    .get(&id)
                    .map(|r| (r.active, r.last_used))
                    .unwrap_or((0, None));
                let pinned = models.iter().any(|m| m.id == id && m.pinned);
                (id, active, last_used, pinned)
            })
            .collect()
    }

    /// Makes a text model resident with the settings the resolution order
    /// gives it, counts one request on it and answers the resolved set,
    /// whose context length is the one the engine allocated; the caller
    /// releases when its stream ends. A model already resident under other
    /// settings is reloaded under these. Evicts the least recently used
    /// idle, unpinned model while the resident count is at the setting; on
    /// a failed load unloads every idle model and tries once more, then
    /// fails by name.
    pub async fn ensure_loaded(&self, id: &str, request: &LoadConfig) -> Result<LoadConfig> {
        let Some(model) = self.model(id) else {
            return Err(fail("model_unknown", format!("no model named {id}")));
        };
        if model.engine != "llama.cpp" {
            return Err(fail("model_unavailable", format!("{id} does not serve chat")));
        }
        if !library::present(&model) {
            return Err(fail("model_unavailable", format!("{id} is not downloaded")));
        }
        if let Some((job, job_state)) = self.renders.holder() {
            let progress = match job_state {
                crate::render::JobState::Running { progress } => {
                    format!(" ({:.0}% done)", progress * 100.0)
                }
                _ => " (waiting for running turns)".to_string(),
            };
            return Err(fail(
                "no_capacity",
                format!("render {job} holds the device{progress}"),
            ));
        }
        let config = self.resolved_config(&model, request);
        load::validate(&config)?;

        let _plan = self.residency.lock().await;
        self.router_start().await?;
        let preset = self.preset_text(Some((id, &config)))?;
        if crate::router::preset_differs(&preset) {
            // A model the router holds keeps in the preset the settings it
            // was loaded with, so the re-read below drops this model and no
            // other; a request streaming through it would die with it.
            let active = self.active(id);
            if active > 0 {
                return Err(fail(
                    "no_capacity",
                    format!(
                        "{id} is answering {active} request(s) under other settings; \
                         it takes these when they end"
                    ),
                ));
            }
            tracing::info!("{id} loads under settings the router has not read");
        }
        self.preset_apply(&preset).await?;
        let router = self.router.lock().await;
        let router = router.as_ref().expect("router started above");

        if router.status(id).map(|m| m.status) != Some(RouterStatus::Loaded) {
            let max_loaded = self.settings.read().unwrap().max_loaded as usize;
            loop {
                let resident = self.resident(router);
                if resident.len() < max_loaded {
                    break;
                }
                let victim = resident
                    .iter()
                    .filter(|(_, active, _, pinned)| *active == 0 && !pinned)
                    .min_by_key(|(_, _, last_used, _)| *last_used)
                    .map(|(id, ..)| id.clone());
                let Some(victim) = victim else {
                    return Err(fail(
                        "no_capacity",
                        "every loaded model is busy or pinned".to_string(),
                    ));
                };
                tracing::info!("unloading {victim} to make room for {id}");
                router.unload(&victim).await?;
                self.touch(&victim, |r| r.loaded_at = None);
            }
            tracing::info!("loading {id}");
            let mut outcome = router.load(id).await?;
            if outcome.status == RouterStatus::Failed {
                tracing::warn!("{id} failed to load; unloading idle models and trying once more");
                for (other, active, _, pinned) in self.resident(router) {
                    if active == 0 && !pinned {
                        router.unload(&other).await?;
                        self.touch(&other, |r| r.loaded_at = None);
                    }
                }
                outcome = router.load(id).await?;
            }
            if outcome.status == RouterStatus::Failed {
                let reason = format!(
                    "{id} failed to load{}",
                    outcome
                        .exit_code
                        .map(|c| format!(" (exit code {c})"))
                        .unwrap_or_default()
                );
                self.touch(id, |r| r.failed = Some(reason.clone()));
                return Err(fail("engine_failed", reason));
            }
            self.touch(id, |r| r.loaded_at = Some(unix_now()));
        }
        self.touch(id, |r| {
            r.active += 1;
            r.last_used = Some(Instant::now());
            r.failed = None;
            r.loaded_config = Some(config.clone());
            if r.loaded_at.is_none() {
                r.loaded_at = Some(unix_now());
            }
        });
        Ok(LoadConfig {
            context_length: router.status(id).and_then(|m| m.n_ctx),
            ..config
        })
    }

    /// Balances the count `ensure_loaded` took.
    pub fn release(&self, id: &str) {
        self.touch(id, |r| {
            r.active = r.active.saturating_sub(1);
            r.last_used = Some(Instant::now());
        });
    }

    /// Unloads a resident model; refused while a request streams through
    /// it unless forced.
    pub async fn unload(&self, id: &str, force: bool) -> Result<()> {
        if self.model(id).is_none() {
            return Err(fail("model_unknown", format!("no model named {id}")));
        }
        let active = self.active(id);
        if active > 0 && !force {
            return Err(fail(
                "no_capacity",
                format!("{id} is answering {active} request(s); it unloads when they end"),
            ));
        }
        let _plan = self.residency.lock().await;
        if let Some(router) = self.router.lock().await.as_ref() {
            router.unload(id).await?;
        }
        self.touch(id, |r| {
            r.loaded_at = None;
            r.loaded_config = None;
        });
        Ok(())
    }

    /// Unloads every resident model; a render takes the whole device.
    pub async fn unload_all(&self) {
        let _plan = self.residency.lock().await;
        let router = self.router.lock().await;
        let Some(router) = router.as_ref() else { return };
        for id in router.loaded_ids() {
            tracing::info!("unloading {id} for a render");
            if let Err(e) = router.unload(&id).await {
                tracing::warn!("could not unload {id}: {e:#}");
            }
            self.touch(&id, |r| {
                r.loaded_at = None;
                r.loaded_config = None;
            });
        }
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
        let known: Vec<String> = self.models.read().unwrap().iter().map(|m| m.id.clone()).collect();
        if library::scan().iter().all(|r| known.contains(&r.id)) {
            return;
        }
        match self.reload_library() {
            Ok(()) => self.events.control(ControlEvent::CatalogChanged),
            Err(e) => tracing::warn!("re-reading the library failed: {e:#}"),
        }
    }

    /// Unloads every idle, unpinned model past the keep-alive.
    pub async fn sweep(&self) {
        self.rescan_library();
        let keep_alive = Duration::from_secs(self.settings.read().unwrap().keep_alive_seconds);
        let resident = match self.router.lock().await.as_ref() {
            Some(router) => self.resident(router),
            None => return,
        };
        let expired: Vec<String> = resident
            .into_iter()
            .filter(|(_, active, last_used, pinned)| {
                *active == 0 && !pinned && last_used.is_some_and(|t| t.elapsed() > keep_alive)
            })
            .map(|(id, ..)| id)
            .collect();
        for id in expired {
            tracing::info!("{id} idle past keep-alive; unloading");
            if let Err(e) = self.unload(&id, false).await {
                tracing::warn!("sweeper could not unload {id}: {e:#}");
            }
        }
    }

    /// Starts a pull and answers at once; progress rides the residency
    /// frame.
    pub fn pull(self: &Arc<Self>, model: ModelRecord) {
        let st = self.clone();
        tokio::spawn(async move { st.pull_row(model).await });
    }

    /// Downloads every file of a model, then writes its record and tells
    /// the router. The record joins the library as the pull starts, so a
    /// model discovered on Hugging Face has a row while it arrives. The
    /// caller awaits the whole file set, which is how a tier fetches its
    /// rows one after another rather than all at once.
    pub async fn pull_row(self: &Arc<Self>, model: ModelRecord) {
        let total: u64 = model.files.iter().map(|f| f.size_bytes).sum();
        let cancel = Arc::new(AtomicBool::new(false));
        self.put(model.clone());
        self.touch(&model.id, |r| {
            r.downloading = Some((0, total));
            r.failed = None;
            r.last_frame = None;
            r.cancel = Some(cancel.clone());
        });
        self.events.control(ControlEvent::ModelResidency {
            model_id: model.id.clone(),
            state: CatalogModelState::Downloading,
            progress: Some(DownloadProgressBytes {
                received_bytes: 0,
                total_bytes: total,
            }),
        });
        let st = self.clone();
        {
            let id = model.id.clone();
            let mut done_before = 0u64;
            let mut ended = Ok(Fetched::Landed);
            for file in &model.files {
                let url = match library::file_url(&model, file) {
                    Ok(url) => url,
                    Err(e) => {
                        ended = Err(e);
                        break;
                    }
                };
                let dest = library::file_path(&id, file);
                let part = library::part_path(file);
                let st2 = st.clone();
                let id2 = id.clone();
                let report = |got: u64| {
                    let received = done_before + got;
                    let mut due = false;
                    st2.touch(&id2, |r| {
                        r.downloading = Some((received, total));
                        due = r
                            .last_frame
                            .is_none_or(|t| t.elapsed() > Duration::from_millis(500));
                        if due {
                            r.last_frame = Some(Instant::now());
                        }
                    });
                    if due {
                        st2.events.control(ControlEvent::ModelResidency {
                            model_id: id2.clone(),
                            state: CatalogModelState::Downloading,
                            progress: Some(DownloadProgressBytes {
                                received_bytes: received,
                                total_bytes: total,
                            }),
                        });
                    }
                };
                ended = crate::download::fetch(
                    &st.http,
                    &url,
                    &dest,
                    &part,
                    &file.sha256,
                    crate::huggingface::stored_token().as_deref(),
                    &cancel,
                    report,
                )
                .await;
                if !matches!(ended, Ok(Fetched::Landed)) {
                    break;
                }
                done_before += file.size_bytes;
            }
            let (state, failure) = match ended {
                Ok(Fetched::Landed) => match library::write_record(model.clone()) {
                    Ok(record) => {
                        st.put(record);
                        (CatalogModelState::Present, None)
                    }
                    Err(e) => (CatalogModelState::Absent, Some(format!("{e:#}"))),
                },
                Ok(Fetched::Cancelled) => (CatalogModelState::Absent, None),
                Err(e) => (CatalogModelState::Absent, Some(format!("{e:#}"))),
            };
            st.touch(&id, |r| {
                r.downloading = None;
                r.cancel = None;
                r.failed = failure.clone();
            });
            // The router reads the new section on the next load, which is
            // where the re-read's cost is already weighed against what is
            // running; a finished download unloads nothing by itself.
            match &failure {
                Some(reason) => tracing::error!("download of {id} failed: {reason}"),
                None if state == CatalogModelState::Present => {
                    tracing::info!("model {id} ready")
                }
                None => tracing::info!("download of {id} cancelled"),
            }
            st.events.control(ControlEvent::ModelResidency {
                model_id: id,
                state,
                progress: None,
            });
            st.events.control(ControlEvent::CatalogChanged);
        }
    }

    /// Stops the running pull. Its part files stay, so the next pull of
    /// the same model carries on from where this one stopped.
    pub fn cancel_pull(&self, id: &str) {
        let flag = self
            .runtime
            .lock()
            .unwrap()
            .get(id)
            .and_then(|r| r.cancel.clone());
        if let Some(flag) = flag {
            flag.store(true, Ordering::Relaxed);
        }
    }

    /// Removes a model's files, its record and its part files, then reads
    /// the library again. A curated model goes back to being an offer the
    /// catalogue names; a discovered one leaves the library.
    pub async fn delete(&self, id: &str) -> Result<()> {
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
        if active > 0 {
            return Err(fail(
                "no_capacity",
                format!("{id} is answering {active} request(s); it can be deleted when they end"),
            ));
        }
        if downloading {
            return Err(fail(
                "no_capacity",
                format!("{id} is downloading; cancel the download first"),
            ));
        }
        let resident = self
            .router
            .lock()
            .await
            .as_ref()
            .and_then(|r| r.status(id))
            .map(|m| m.status)
            == Some(RouterStatus::Loaded);
        if resident {
            self.unload(id, false).await?;
        }
        let dir = library::dir(id);
        if dir.exists() {
            std::fs::remove_dir_all(&dir)?;
        }
        if let Some(publisher) = dir.parent() {
            // The publisher folder goes when it holds no more models.
            let _ = std::fs::remove_dir(publisher);
        }
        for file in &model.files {
            let part = library::part_path(file);
            if part.exists() {
                std::fs::remove_file(part)?;
            }
        }
        self.reload_library()?;
        self.touch(id, |r| {
            r.failed = None;
            r.loaded_at = None;
            r.loaded_config = None;
            r.tokens_per_second = None;
        });
        tracing::info!("deleted {id}");
        self.events.control(ControlEvent::ModelResidency {
            model_id: id.to_string(),
            state: CatalogModelState::Absent,
            progress: None,
        });
        self.events.control(ControlEvent::CatalogChanged);
        Ok(())
    }

    /// Puts a record into the library, replacing the row of the same id.
    fn put(&self, record: ModelRecord) {
        let mut models = self.models.write().unwrap();
        match models.iter_mut().find(|m| m.id == record.id) {
            Some(row) => *row = record,
            None => models.push(record),
        }
    }

    /// The library rows, read again from the release's catalogue and the
    /// records on disk.
    fn reload_library(&self) -> Result<()> {
        let catalog = library::catalog()?;
        *self.models.write().unwrap() = library::load(&catalog);
        Ok(())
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

    /// Ends the running render, then the router.
    pub async fn shutdown(&self) {
        let running = self
            .renders
            .jobs
            .lock()
            .unwrap()
            .iter()
            .find(|(_, j)| matches!(j.state, crate::render::JobState::Running { .. }))
            .map(|(id, _)| id.clone());
        if let Some(id) = running {
            self.renders.cancel(&id);
        }
        self.router_stop().await;
    }
}
