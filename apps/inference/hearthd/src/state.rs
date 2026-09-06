//! Supervisor state: the library, the router that serves it, the residency
//! plan — what should be resident, decided here; whether it fits, decided
//! by the engine's `--fit` — the counts a request holds while it runs, and
//! the one catalogue document every surface reads.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Result;

use crate::contract::{
    CatalogCapabilities, CatalogModel, CatalogModelState, ControlEvent, DownloadProgressBytes,
    EngineRunState, EngineState, HealthStatus, ModelCatalog, ModelInstance,
};
use crate::engines::{Compat, Engines};
use crate::events::Events;
use crate::fail::fail;
use crate::library::{self, ModelRecord};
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
    /// The engine's own `predicted_per_second` from the last completion.
    pub tokens_per_second: Option<f64>,
    /// Bytes received and expected while a pull runs.
    pub downloading: Option<(u64, u64)>,
    /// When the last download frame went out, so progress is pushed at a
    /// pace a surface can draw.
    pub last_frame: Option<Instant>,
    /// Why the last pull or load failed, until the next attempt.
    pub failed: Option<String>,
}

fn unix_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub struct AppState {
    pub catalog_version: String,
    pub tier: String,
    /// The ids the release's catalogue names.
    pub curated: Vec<String>,
    pub models: std::sync::RwLock<Vec<ModelRecord>>,
    pub runtime: std::sync::Mutex<HashMap<String, Runtime>>,
    /// The engine set, its survey and the selection the spawns use.
    pub engines: std::sync::Mutex<Engines>,
    pub settings: std::sync::RwLock<Settings>,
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
            tier: catalog.tier.clone(),
            curated: catalog.models.iter().map(|m| m.id.clone()).collect(),
            models: std::sync::RwLock::new(models),
            runtime: std::sync::Mutex::new(HashMap::new()),
            engines: std::sync::Mutex::new(engines),
            settings: std::sync::RwLock::new(settings),
            router: tokio::sync::Mutex::new(None),
            router_error: std::sync::Mutex::new(None),
            residency: tokio::sync::Mutex::new(()),
            events: Events::new(),
            token,
            http: reqwest::Client::new(),
            endpoint_id: key.public(),
            peers: std::sync::Mutex::new(HashMap::new()),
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

    pub fn touch(&self, id: &str, f: impl FnOnce(&mut Runtime)) {
        let mut runtime = self.runtime.lock().unwrap();
        f(runtime.entry(id.to_string()).or_default());
    }

    /// Starts the router on the selected text engine, or records why it
    /// cannot. Called at boot and again by the first load after a
    /// selection or an install changed what can run.
    pub async fn router_start(&self) -> Result<()> {
        let mut slot = self.router.lock().await;
        if slot.is_some() {
            return Ok(());
        }
        let started: Result<Router> = async {
            let exe = self.engines.lock().unwrap().selected_binary("llama.cpp")?;
            let preset = crate::router::write_preset(&self.models())?;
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

    /// Rewrites the preset from the library and tells the router to read it.
    pub async fn router_reload(&self) -> Result<()> {
        crate::router::write_preset(&self.models())?;
        if let Some(router) = self.router.lock().await.as_ref() {
            router.reload().await?;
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
                    match rt.and_then(|r| r.failed.clone()) {
                        Some(reason) => (CatalogModelState::Failed, Some(reason), None, None),
                        None => (CatalogModelState::Absent, None, None, None),
                    }
                } else {
                    match routed {
                        Some(r) if r.status == RouterStatus::Loaded => (
                            CatalogModelState::Resident,
                            None,
                            None,
                            Some(ModelInstance {
                                context_length: r.n_ctx.unwrap_or(0),
                                flash_attention: m.defaults.load.flash_attention.unwrap_or(false),
                                loaded_at: rt.and_then(|r| r.loaded_at).unwrap_or(0),
                                keep_alive_seconds: keep_alive,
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
                    planned_context_length: m.defaults.load.context_length,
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
            tier: self.tier.clone(),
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

    /// Makes a text model resident and counts one request on it; the
    /// caller releases when its stream ends. Evicts the least recently
    /// used idle, unpinned model while the resident count is at the
    /// setting; on a failed load unloads every idle model and tries once
    /// more, then fails by name.
    pub async fn ensure_loaded(&self, id: &str) -> Result<()> {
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
        let _plan = self.residency.lock().await;
        self.router_start().await?;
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
            if r.loaded_at.is_none() {
                r.loaded_at = Some(unix_now());
            }
        });
        Ok(())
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
        let active = self
            .runtime
            .lock()
            .unwrap()
            .get(id)
            .map(|r| r.active)
            .unwrap_or(0);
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
        self.touch(id, |r| r.loaded_at = None);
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
            self.touch(&id, |r| r.loaded_at = None);
        }
    }

    /// Unloads every idle, unpinned model past the keep-alive.
    pub async fn sweep(&self) {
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

    /// Downloads every file of a model, then writes its record and tells
    /// the router. Answers once the task is spawned; progress rides the
    /// residency frame.
    pub fn pull(self: &Arc<Self>, model: ModelRecord) {
        let total: u64 = model.files.iter().map(|f| f.size_bytes).sum();
        self.touch(&model.id, |r| {
            r.downloading = Some((0, total));
            r.failed = None;
            r.last_frame = None;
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
        tokio::spawn(async move {
            let id = model.id.clone();
            let mut done_before = 0u64;
            let mut result = Ok(());
            for file in &model.files {
                let url = match library::file_url(&model, file) {
                    Ok(url) => url,
                    Err(e) => {
                        result = Err(e);
                        break;
                    }
                };
                let dest = library::file_path(&id, file);
                let part = library::part_path(file);
                let st2 = st.clone();
                let id2 = id.clone();
                result = crate::download::fetch(&st.http, &url, &dest, &part, &file.sha256, |got| {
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
                })
                .await;
                if result.is_err() {
                    break;
                }
                done_before += file.size_bytes;
            }
            let outcome = match result {
                Ok(()) => library::write_record(model.clone()).map(|record| {
                    let mut models = st.models.write().unwrap();
                    match models.iter_mut().find(|m| m.id == id) {
                        Some(row) => *row = record,
                        None => models.push(record),
                    }
                }),
                Err(e) => Err(e),
            };
            let failure = outcome.as_ref().err().map(|e| {
                let text = format!("{e:#}");
                if text.contains("checksum mismatch") {
                    format!("checksum_mismatch: {text}")
                } else {
                    text
                }
            });
            st.touch(&id, |r| {
                r.downloading = None;
                r.failed = failure.clone();
            });
            match outcome {
                Ok(()) => {
                    tracing::info!("model {id} ready");
                    if let Err(e) = st.router_reload().await {
                        tracing::warn!("router reload after pull failed: {e:#}");
                    }
                    st.events.control(ControlEvent::ModelResidency {
                        model_id: id,
                        state: CatalogModelState::Present,
                        progress: None,
                    });
                    st.events.control(ControlEvent::CatalogChanged);
                }
                Err(e) => {
                    tracing::error!("download of {id} failed: {e:#}");
                    st.events.control(ControlEvent::ModelResidency {
                        model_id: id,
                        state: CatalogModelState::Failed,
                        progress: None,
                    });
                }
            }
        });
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
