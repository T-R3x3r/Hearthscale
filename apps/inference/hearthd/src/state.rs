//! Supervisor state: the library, the router that serves it, the residency
//! plan — what should be resident, decided here; whether it fits, decided
//! by the engine's `--fit` — and the counts a request holds while it runs.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Result;

use crate::contract::{DownloadProgress, ModelLoadState, ModelStatus};
use crate::engines::Engines;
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
    /// Bytes received and expected while a pull runs.
    pub downloading: Option<(u64, u64)>,
    /// Why the last pull or load failed, until the next attempt.
    pub failed: Option<String>,
}

pub struct AppState {
    pub catalog_version: String,
    pub tier: String,
    pub models: std::sync::RwLock<Vec<ModelRecord>>,
    pub runtime: std::sync::Mutex<HashMap<String, Runtime>>,
    /// The engine set, its survey and the selection the spawns use.
    pub engines: std::sync::Mutex<Engines>,
    pub settings: std::sync::RwLock<Settings>,
    /// The router child, once the selected text engine could start it.
    pub router: tokio::sync::Mutex<Option<Router>>,
    /// Serialises loads and unloads, so two cold loads never race the
    /// resident count.
    pub residency: tokio::sync::Mutex<()>,
    pub http: reqwest::Client,
    pub endpoint_id: iroh::EndpointId,
    /// Currently connected iroh peers: endpoint id → unix seconds connected.
    pub peers: std::sync::Mutex<HashMap<String, u64>>,
    /// One image render at a time; the transient sd process owns the GPU.
    pub image_lock: tokio::sync::Mutex<()>,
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
        key: iroh::SecretKey,
    ) -> SharedState {
        Arc::new(AppState {
            catalog_version: catalog.catalog_version.clone(),
            tier: catalog.tier.clone(),
            models: std::sync::RwLock::new(models),
            runtime: std::sync::Mutex::new(HashMap::new()),
            engines: std::sync::Mutex::new(engines),
            settings: std::sync::RwLock::new(settings),
            router: tokio::sync::Mutex::new(None),
            residency: tokio::sync::Mutex::new(()),
            http: reqwest::Client::new(),
            endpoint_id: key.public(),
            peers: std::sync::Mutex::new(HashMap::new()),
            image_lock: tokio::sync::Mutex::new(()),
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

    fn touch(&self, id: &str, f: impl FnOnce(&mut Runtime)) {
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
        let exe = self.engines.lock().unwrap().selected_binary("llama.cpp")?;
        let preset = crate::router::write_preset(&self.models())?;
        let (max_loaded, cache_ram) = {
            let s = self.settings.read().unwrap();
            (s.max_loaded, s.cache_ram_mib)
        };
        let router = Router::start(&exe, &preset, max_loaded, cache_ram, self.http.clone()).await?;
        tracing::info!("router on port {} with {}", router.port, exe.display());
        *slot = Some(router);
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
    }

    pub async fn load_state(&self, id: &str) -> ModelLoadState {
        if self
            .runtime
            .lock()
            .unwrap()
            .get(id)
            .is_some_and(|r| r.downloading.is_some())
        {
            return ModelLoadState::Cold;
        }
        let router = self.router.lock().await;
        match router.as_ref().and_then(|r| r.status(id)).map(|m| m.status) {
            Some(RouterStatus::Loaded) => ModelLoadState::Resident,
            Some(RouterStatus::Loading) => ModelLoadState::Loading,
            _ => ModelLoadState::Cold,
        }
    }

    pub async fn statuses(&self) -> Vec<ModelStatus> {
        let mut out = Vec::new();
        for m in self.models() {
            out.push(ModelStatus {
                id: m.id.clone(),
                state: self.load_state(&m.id).await,
            });
        }
        out
    }

    pub fn download_progress(&self) -> Vec<DownloadProgress> {
        self.runtime
            .lock()
            .unwrap()
            .iter()
            .filter_map(|(id, r)| {
                r.downloading.map(|(got, total)| DownloadProgress {
                    model_id: id.clone(),
                    received_bytes: got,
                    total_bytes: total,
                })
            })
            .collect()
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
            }
            tracing::info!("loading {id}");
            let mut outcome = router.load(id).await?;
            if outcome.status == RouterStatus::Failed {
                tracing::warn!("{id} failed to load; unloading idle models and trying once more");
                for (other, active, _, pinned) in self.resident(router) {
                    if active == 0 && !pinned {
                        router.unload(&other).await?;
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
        }
        self.touch(id, |r| {
            r.active += 1;
            r.last_used = Some(Instant::now());
            r.failed = None;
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
        Ok(())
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
    /// the router. Answers once the task is spawned.
    pub fn pull(self: &Arc<Self>, model: ModelRecord) {
        let total: u64 = model.files.iter().map(|f| f.size_bytes).sum();
        self.touch(&model.id, |r| {
            r.downloading = Some((0, total));
            r.failed = None;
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
                    st2.touch(&id2, |r| r.downloading = Some((done_before + got, total)));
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
            st.touch(&id, |r| {
                r.downloading = None;
                r.failed = outcome.as_ref().err().map(|e| format!("{e:#}"));
            });
            match outcome {
                Ok(()) => {
                    tracing::info!("model {id} ready");
                    if let Err(e) = st.router_reload().await {
                        tracing::warn!("router reload after pull failed: {e:#}");
                    }
                }
                Err(e) => tracing::error!("download of {id} failed: {e:#}"),
            }
        });
    }

    pub async fn shutdown(&self) {
        self.router_stop().await;
    }
}
