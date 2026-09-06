//! Supervisor state: one slot per manifest model, download progress, and
//! the residency arithmetic that decides what stays hot.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Instant;

use anyhow::{bail, Result};
use tokio::sync::Mutex;

use crate::contract::{DownloadProgress, ModelLoadState, ModelStatus};
use crate::engine::EngineProcess;
use crate::manifest::Manifest;
use crate::probe::Probe;

/// VRAM held back from the model budget for the display and other users.
const VRAM_RESERVE: u64 = 1024 * 1024 * 1024;

pub enum Slot {
    Cold,
    Downloading,
    Loading,
    Resident {
        proc: EngineProcess,
        last_used: Instant,
        active: u32,
    },
}

impl Slot {
    fn load_state(&self) -> ModelLoadState {
        match self {
            Slot::Cold | Slot::Downloading => ModelLoadState::Cold,
            Slot::Loading => ModelLoadState::Loading,
            Slot::Resident { .. } => ModelLoadState::Resident,
        }
    }
}

pub struct AppState {
    pub manifest: Manifest,
    /// Models declared by installed plugins, rescanned on demand. Slots for
    /// them appear on rescan; the curated manifest never changes at runtime.
    pub plugin_models: std::sync::RwLock<Vec<crate::manifest::ManifestModel>>,
    /// Cloud providers declared by installed plugins; their models proxy
    /// upstream and never touch slots or VRAM.
    pub providers: std::sync::RwLock<Vec<crate::manifest::ProviderDecl>>,
    pub probe: Probe,
    /// The engine set, its survey and the selection the spawns use.
    pub engines: std::sync::Mutex<crate::engines::Engines>,
    pub http: reqwest::Client,
    pub slots: Mutex<HashMap<String, Slot>>,
    pub downloads: std::sync::Mutex<HashMap<String, (u64, u64)>>,
    pub endpoint_id: iroh::EndpointId,
    /// Currently connected iroh peers: endpoint id → unix seconds connected.
    pub peers: std::sync::Mutex<HashMap<String, u64>>,
    /// One image render at a time; the transient sd process owns the GPU.
    pub image_lock: Mutex<()>,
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
        manifest: Manifest,
        probe: Probe,
        engines: crate::engines::Engines,
        key: iroh::SecretKey,
    ) -> SharedState {
        let (plugin_models, providers) =
            crate::manifest::plugin_extensions(&crate::paths::plugins_dir());
        let slots = manifest
            .models
            .iter()
            .chain(plugin_models.iter())
            .map(|m| (m.id.clone(), Slot::Cold))
            .collect();
        Arc::new(AppState {
            manifest,
            plugin_models: std::sync::RwLock::new(plugin_models),
            providers: std::sync::RwLock::new(providers),
            probe,
            engines: std::sync::Mutex::new(engines),
            http: reqwest::Client::new(),
            slots: Mutex::new(slots),
            downloads: std::sync::Mutex::new(HashMap::new()),
            endpoint_id: key.public(),
            peers: std::sync::Mutex::new(HashMap::new()),
            image_lock: Mutex::new(()),
            quit: tokio::sync::Notify::new(),
            key,
            linking: std::sync::Mutex::new(None),
        })
    }

    /// A model by id, curated or plugin-declared.
    pub fn find_model(&self, id: &str) -> Option<crate::manifest::ManifestModel> {
        self.manifest.model(id).cloned().or_else(|| {
            self.plugin_models
                .read()
                .unwrap()
                .iter()
                .find(|m| m.id == id)
                .cloned()
        })
    }

    /// Re-reads plugin manifests from disk; new models get cold slots.
    /// Models of removed plugins keep their slot until restart — harmless,
    /// since every listing iterates the model lists, not the slot map.
    pub async fn rescan_plugins(&self) {
        let (models, providers) =
            crate::manifest::plugin_extensions(&crate::paths::plugins_dir());
        let mut slots = self.slots.lock().await;
        for model in &models {
            slots.entry(model.id.clone()).or_insert(Slot::Cold);
        }
        *self.plugin_models.write().unwrap() = models;
        *self.providers.write().unwrap() = providers;
    }

    pub async fn statuses(&self) -> Vec<ModelStatus> {
        let slots = self.slots.lock().await;
        let plugin_models = self.plugin_models.read().unwrap().clone();
        self.manifest
            .models
            .iter()
            .chain(plugin_models.iter())
            .map(|m| ModelStatus {
                id: m.id.clone(),
                state: slots.get(&m.id).map(Slot::load_state).unwrap_or(ModelLoadState::Cold),
            })
            .collect()
    }

    pub fn download_progress(&self) -> Vec<DownloadProgress> {
        self.downloads
            .lock()
            .unwrap()
            .iter()
            .map(|(id, (got, total))| DownloadProgress {
                model_id: id.clone(),
                received_bytes: *got,
                total_bytes: *total,
            })
            .collect()
    }

    /// Ensure the model is resident and return its engine port. Loads on
    /// demand; evicts idle models, least recently used first, when the
    /// VRAM budget would overflow.
    pub async fn ensure_resident(self: &Arc<Self>, id: &str) -> Result<u16> {
        let Some(model) = self.find_model(id) else {
            bail!("unknown model: {id}");
        };
        if model.engine != crate::manifest::Engine::Llama {
            bail!("model {id} does not serve chat");
        }

        loop {
            {
                let mut slots = self.slots.lock().await;
                match slots.entry(id.to_string()).or_insert(Slot::Cold) {
                    Slot::Resident {
                        proc,
                        last_used,
                        active,
                    } => {
                        *last_used = Instant::now();
                        *active += 1;
                        return Ok(proc.port);
                    }
                    Slot::Downloading => bail!("model {id} is still downloading"),
                    Slot::Loading => {}
                    Slot::Cold => {
                        if !crate::paths::models_dir().join(&model.file).exists() {
                            bail!("model {id} is not downloaded");
                        }
                        let exe = self.engines.lock().unwrap().selected_binary("llama.cpp")?;
                        self.evict_to_fit(&mut slots, &model)?;
                        slots.insert(id.to_string(), Slot::Loading);
                        drop(slots);

                        tracing::info!("loading {id} with {}", exe.display());
                        let spawned = EngineProcess::spawn(&exe, &model, &self.http).await;
                        let mut slots = self.slots.lock().await;
                        match spawned {
                            Ok(proc) => {
                                tracing::info!("{id} resident on port {}", proc.port);
                                slots.insert(
                                    id.to_string(),
                                    Slot::Resident {
                                        proc,
                                        last_used: Instant::now(),
                                        active: 0,
                                    },
                                );
                            }
                            Err(e) => {
                                slots.insert(id.to_string(), Slot::Cold);
                                return Err(e);
                            }
                        }
                        continue;
                    }
                }
            }
            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
        }
    }

    /// Evict idle resident models, least recently used first, until
    /// `model.vram_bytes` fits inside the budget beside what remains.
    fn evict_to_fit(
        &self,
        slots: &mut HashMap<String, Slot>,
        model: &crate::manifest::ManifestModel,
    ) -> Result<()> {
        let vram_of =
            |id: &str| self.find_model(id).map(|m| m.vram_bytes).unwrap_or(0);
        let budget = self.probe.vram_bytes.saturating_sub(VRAM_RESERVE);
        let mut resident_vram: u64 = slots
            .iter()
            .filter(|(_, s)| matches!(s, Slot::Resident { .. }))
            .map(|(mid, _)| vram_of(mid))
            .sum();

        while resident_vram + model.vram_bytes > budget {
            let victim = slots
                .iter()
                .filter_map(|(mid, s)| match s {
                    Slot::Resident {
                        last_used,
                        active: 0,
                        ..
                    } => Some((mid.clone(), *last_used)),
                    _ => None,
                })
                .min_by_key(|(_, t)| *t)
                .map(|(mid, _)| mid);
            let Some(victim) = victim else {
                bail!("no VRAM for {}: all resident models are busy", model.id);
            };
            tracing::info!("evicting {victim} to make room for {}", model.id);
            slots.insert(victim.clone(), Slot::Cold);
            resident_vram -= vram_of(&victim);
        }
        Ok(())
    }

    /// Make room for a transient GPU consumer (the image engine); its VRAM
    /// is claimed only for the duration of the external process.
    pub async fn free_vram_for(&self, model: &crate::manifest::ManifestModel) -> Result<()> {
        let mut slots = self.slots.lock().await;
        self.evict_to_fit(&mut slots, model)
    }

    /// Balances the `active` count taken by `ensure_resident`.
    pub async fn release(&self, id: &str) {
        let mut slots = self.slots.lock().await;
        if let Some(Slot::Resident { active, .. }) = slots.get_mut(id) {
            *active = active.saturating_sub(1);
        }
    }

    pub async fn evict(&self, id: &str) -> Result<()> {
        let mut slots = self.slots.lock().await;
        match slots.get_mut(id) {
            Some(slot @ Slot::Resident { .. }) => {
                *slot = Slot::Cold;
                Ok(())
            }
            Some(_) => bail!("model {id} is not resident"),
            None => bail!("unknown model: {id}"),
        }
    }

    pub async fn shutdown(&self) {
        let mut slots = self.slots.lock().await;
        for slot in slots.values_mut() {
            *slot = Slot::Cold;
        }
    }
}
