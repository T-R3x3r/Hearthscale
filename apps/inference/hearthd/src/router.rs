//! One `llama-server` in router mode per server family — stock
//! llama.cpp, and each fork that is a package of its own: started without
//! a model on an ephemeral loopback port, told which models exist by the
//! preset this module writes from the library, and driven through
//! `/models`, `/models/load`, `/models/unload` and `/models/sse`. With
//! autoload off, a request naming a model that is not loaded is refused
//! by the router, so every load goes through the residency plan.

use std::collections::HashMap;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{bail, Context, Result};
use futures_util::StreamExt;
use serde::Deserialize;
use serde_json::json;

use crate::contract::{CatalogModelState, ControlEvent};
use crate::library::{self, ModelRecord};
use crate::load::LoadConfig;
use crate::paths;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum RouterStatus {
    Unloaded,
    Loading,
    Loaded,
    Failed,
}

#[derive(Clone)]
pub struct RouterModel {
    pub status: RouterStatus,
    /// 0..1 while loading, from the router's progress events.
    pub progress: f64,
    pub exit_code: Option<i64>,
    /// The context the child allocated, while loaded.
    pub n_ctx: Option<u32>,
}

/// The catalogue state a router status stands for.
pub fn catalog_state(status: RouterStatus) -> CatalogModelState {
    match status {
        RouterStatus::Loaded => CatalogModelState::Resident,
        RouterStatus::Loading => CatalogModelState::Loading,
        RouterStatus::Failed => CatalogModelState::Failed,
        RouterStatus::Unloaded => CatalogModelState::Present,
    }
}

pub struct Router {
    child: Child,
    pub port: u16,
    api_key: String,
    http: reqwest::Client,
    /// The router's own status per model id, kept current by the event
    /// stream and by every listing.
    pub models: Arc<Mutex<HashMap<String, RouterModel>>>,
    /// Woken on every status change, so a load can wait without polling.
    pub changed: Arc<tokio::sync::Notify>,
    /// Where residency frames go on every status change.
    events: tokio::sync::broadcast::Sender<ControlEvent>,
}

/// A family's preset: the host's fitting and cache settings in the `[*]`
/// section every model inherits, then one section per present model of
/// the family, carrying the file paths and the load config resolved for
/// it. A model's section wins over `[*]`; an argument on the router's own
/// command line would win over every section, so none of these go there.
/// `library` is every row, where a section's draft model is looked up.
pub fn preset_text(
    kind: &str,
    models: &[(ModelRecord, LoadConfig, crate::model_settings::PromptConfig)],
    library: &[ModelRecord],
    settings: &crate::settings::Settings,
) -> Result<String> {
    let mut ini = String::from("[*]\nfit = on\n");
    ini.push_str(&crate::load::preset_line(
        "fit-target",
        &settings.fit_target_mib.to_string(),
    )?);
    ini.push_str(&crate::load::preset_line(
        "fit-ctx",
        &settings.fit_min_context.to_string(),
    )?);
    ini.push_str(&crate::load::preset_line(
        "cache-ram",
        &settings.cache_ram_mib.to_string(),
    )?);
    ini.push('\n');
    for (m, config, prompt) in models {
        if m.engine != kind || library::is_draft(m) || !library::present(m) {
            continue;
        }
        let Some(weights) = library::weights_path(m) else {
            continue;
        };
        if m.id.contains(['[', ']', '\r', '\n', '\0']) {
            return Err(crate::fail::fail(
                "invalid_config",
                "Model ID cannot be represented in a runtime preset",
            ));
        }
        ini.push_str(&format!("[{}]\n", m.id));
        ini.push_str(&crate::load::preset_line(
            "model",
            &weights.to_string_lossy(),
        )?);
        if let Some(projector) = library::projector_path(m) {
            ini.push_str(&crate::load::preset_line(
                "mmproj",
                &projector.to_string_lossy(),
            )?);
        }
        ini.push_str(&crate::load::preset_lines(config, m, library)?);
        ini.push_str(&prompt.preset_lines(&m.id)?);
        ini.push('\n');
    }
    Ok(ini)
}

/// Whether the preset on disk — the one the router read — says something
/// other than this.
pub fn preset_differs(kind: &str, text: &str) -> bool {
    std::fs::read_to_string(paths::preset_file(kind))
        .map(|old| old != text)
        .unwrap_or(true)
}

/// Writes the preset where it says something new, and answers whether it
/// did. The file mirrors what the router last read, so an unchanged
/// preset costs the router no re-read.
pub fn write_preset(kind: &str, text: &str) -> Result<bool> {
    if !preset_differs(kind, text) {
        return Ok(false);
    }
    std::fs::write(paths::preset_file(kind), text)?;
    Ok(true)
}

impl Router {
    /// Spawns the router and waits until it lists its models. Only the
    /// router's own arguments go on its command line; what a model child
    /// runs with comes from the preset.
    pub async fn start(
        kind: &str,
        exe: &Path,
        preset: &Path,
        max_loaded: u32,
        http: reqwest::Client,
        events: tokio::sync::broadcast::Sender<ControlEvent>,
    ) -> Result<Router> {
        let port = std::net::TcpListener::bind("127.0.0.1:0")?
            .local_addr()?
            .port();
        let api_key = hex::encode(rand::random::<[u8; 16]>());
        let mut command = Command::new(exe);
        crate::supervise::group(&mut command);
        let mut child = command
            .current_dir(exe.parent().unwrap_or(Path::new(".")))
            .args([
                "--models-preset",
                preset.to_str().context("preset path")?,
                "--models-max",
                &max_loaded.to_string(),
                "--no-models-autoload",
                "--host",
                "127.0.0.1",
                "--port",
                &port.to_string(),
                "--api-key",
                &api_key,
                "--no-webui",
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .context("spawning llama-server in router mode")?;
        // The router's own lines go to stderr; the lines of every model
        // child it runs are relayed on its stdout.
        for stream in [
            child
                .stdout
                .take()
                .map(|s| Box::new(s) as Box<dyn std::io::Read + Send>),
            child
                .stderr
                .take()
                .map(|s| Box::new(s) as Box<dyn std::io::Read + Send>),
        ]
        .into_iter()
        .flatten()
        {
            let label = kind.to_owned();
            std::thread::spawn(move || crate::diagnostics::relay(&label, stream, |_| {}));
        }
        crate::supervise::adopt(&child);
        let mut router = Router {
            child,
            port,
            api_key,
            http,
            models: Arc::new(Mutex::new(HashMap::new())),
            changed: Arc::new(tokio::sync::Notify::new()),
            events,
        };
        for _ in 0..150 {
            if let Some(status) = router.child.try_wait()? {
                bail!("llama-server exited during startup: {status}");
            }
            if router.refresh().await.is_ok() {
                router.spawn_listener();
                return Ok(router);
            }
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        router.kill();
        bail!("llama-server did not answer within 30 s");
    }

    pub fn url(&self, path: &str) -> String {
        format!("http://127.0.0.1:{}{path}", self.port)
    }

    pub fn bearer(&self) -> String {
        format!("Bearer {}", self.api_key)
    }

    /// Re-reads the preset and lists the models, refreshing the status
    /// map. The router unloads the models whose section changed, and
    /// leaves the rest running.
    pub async fn reload(&self) -> Result<()> {
        self.list(true).await
    }

    async fn refresh(&self) -> Result<()> {
        self.list(false).await
    }

    async fn list(&self, reload: bool) -> Result<()> {
        #[derive(Deserialize)]
        struct Status {
            value: String,
            #[serde(default)]
            exit_code: Option<i64>,
        }
        #[derive(Deserialize)]
        struct Meta {
            #[serde(default)]
            n_ctx: Option<u32>,
        }
        #[derive(Deserialize)]
        struct Row {
            id: String,
            status: Status,
            #[serde(default)]
            meta: Option<Meta>,
        }
        #[derive(Deserialize)]
        struct List {
            data: Vec<Row>,
        }
        let url = if reload {
            self.url("/models?reload=1")
        } else {
            self.url("/models")
        };
        let list: List = self
            .http
            .get(url)
            .header("authorization", self.bearer())
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let mut changed = Vec::new();
        {
            let mut models = self.models.lock().unwrap();
            let mut seen = HashMap::new();
            for row in list.data {
                let status = status_of(&row.status.value, row.status.exit_code);
                let previous = models.get(&row.id);
                if previous.map(|p| p.status) != Some(status) {
                    changed.push((row.id.clone(), status));
                }
                seen.insert(
                    row.id,
                    RouterModel {
                        status,
                        progress: match status {
                            RouterStatus::Loading => previous.map(|p| p.progress).unwrap_or(0.0),
                            RouterStatus::Loaded => 1.0,
                            _ => 0.0,
                        },
                        exit_code: row.status.exit_code,
                        n_ctx: row.meta.and_then(|m| m.n_ctx),
                    },
                );
            }
            *models = seen;
        }
        for (id, status) in changed {
            let _ = self.events.send(ControlEvent::ModelResidency {
                model_id: id,
                state: catalog_state(status),
                progress: None,
            });
        }
        self.changed.notify_waiters();
        Ok(())
    }

    pub fn status(&self, id: &str) -> Option<RouterModel> {
        self.models.lock().unwrap().get(id).cloned()
    }

    pub fn loaded_ids(&self) -> Vec<String> {
        self.models
            .lock()
            .unwrap()
            .iter()
            .filter(|(_, m)| m.status == RouterStatus::Loaded)
            .map(|(id, _)| id.clone())
            .collect()
    }

    /// Asks the router to load a model and waits for the outcome.
    pub async fn load(&self, id: &str) -> Result<RouterModel> {
        let res = self
            .http
            .post(self.url("/models/load"))
            .header("authorization", self.bearer())
            .json(&json!({ "model": id }))
            .send()
            .await?;
        if !res.status().is_success() {
            let text = res.text().await.unwrap_or_default();
            if !text.contains("already running") {
                bail!("router refused to load {id}: {text}");
            }
        }
        let deadline = tokio::time::Instant::now() + Duration::from_secs(600);
        loop {
            self.refresh().await?;
            if let Some(model) = self.status(id) {
                match model.status {
                    RouterStatus::Loaded | RouterStatus::Failed => return Ok(model),
                    _ => {}
                }
            }
            if tokio::time::Instant::now() > deadline {
                bail!("{id} did not finish loading within 10 minutes");
            }
            let _ = tokio::time::timeout(Duration::from_secs(2), self.changed.notified()).await;
        }
    }

    /// Whether a loaded model's slots decode speculatively: the engine
    /// drops a draft whose vocabulary does not fit and serves without it.
    pub async fn speculative(&self, id: &str) -> Result<bool> {
        #[derive(Deserialize)]
        struct Slot {
            #[serde(default)]
            speculative: bool,
        }
        let slots: Vec<Slot> = self
            .http
            .get(self.url("/slots"))
            .query(&[("model", id)])
            .header("authorization", self.bearer())
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        Ok(slots.iter().any(|slot| slot.speculative))
    }

    pub async fn unload(&self, id: &str) -> Result<()> {
        let res = self
            .http
            .post(self.url("/models/unload"))
            .header("authorization", self.bearer())
            .json(&json!({ "model": id }))
            .send()
            .await?;
        if !res.status().is_success() {
            let text = res.text().await.unwrap_or_default();
            if !text.contains("not running") {
                bail!("router refused to unload {id}: {text}");
            }
        }
        for _ in 0..300 {
            self.refresh().await?;
            match self.status(id).map(|m| m.status) {
                Some(RouterStatus::Loaded) | Some(RouterStatus::Loading) => {}
                _ => return Ok(()),
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        bail!("{id} did not unload within 30 s")
    }

    /// Follows `/models/sse`, keeping the status map and its progress
    /// current between listings.
    fn spawn_listener(&self) {
        let url = self.url("/models/sse");
        let bearer = self.bearer();
        let http = self.http.clone();
        let models = self.models.clone();
        let changed = self.changed.clone();
        let events = self.events.clone();
        tokio::spawn(async move {
            let Ok(res) = http.get(&url).header("authorization", bearer).send().await else {
                return;
            };
            let mut stream = res.bytes_stream();
            let mut buffer = String::new();
            while let Some(Ok(chunk)) = stream.next().await {
                buffer.push_str(&String::from_utf8_lossy(&chunk));
                while let Some(cut) = buffer.find("\n\n") {
                    let event = buffer[..cut].to_string();
                    buffer.drain(..cut + 2);
                    for line in event.lines() {
                        let Some(data) = line.strip_prefix("data: ") else {
                            continue;
                        };
                        let Ok(v) = serde_json::from_str::<serde_json::Value>(data) else {
                            continue;
                        };
                        let Some(id) = v.get("model").and_then(|m| m.as_str()) else {
                            continue;
                        };
                        let payload = &v["data"];
                        let Some(status) = payload.get("status").and_then(|s| s.as_str()) else {
                            continue;
                        };
                        let progress = payload
                            .pointer("/progress/value")
                            .and_then(|p| p.as_f64())
                            .unwrap_or(0.0);
                        let mut map = models.lock().unwrap();
                        let entry = map.entry(id.to_string()).or_insert(RouterModel {
                            status: RouterStatus::Unloaded,
                            progress: 0.0,
                            exit_code: None,
                            n_ctx: None,
                        });
                        let before = entry.status;
                        entry.exit_code = payload.get("exit_code").and_then(|c| c.as_i64());
                        entry.status = status_of(status, entry.exit_code);
                        entry.progress = match entry.status {
                            RouterStatus::Loaded => 1.0,
                            RouterStatus::Loading => progress,
                            _ => 0.0,
                        };
                        if entry.status != RouterStatus::Loaded {
                            entry.n_ctx = None;
                        }
                        let after = entry.status;
                        drop(map);
                        if before != after {
                            let _ = events.send(ControlEvent::ModelResidency {
                                model_id: id.to_string(),
                                state: catalog_state(after),
                                progress: None,
                            });
                        }
                        changed.notify_waiters();
                    }
                }
            }
        });
    }

    /// The child's exit status once it has ended, or none while it runs.
    pub fn exited(&mut self) -> Option<std::process::ExitStatus> {
        self.child.try_wait().ok().flatten()
    }

    pub fn kill(&mut self) {
        crate::supervise::kill(self.child.id());
        let _ = self.child.wait();
        crate::supervise::release(self.child.id());
    }
}

impl Drop for Router {
    fn drop(&mut self) {
        self.kill();
    }
}

/// The router reports a child that died as unloaded with the exit code
/// it ended with; a failed load is that pair, not a status of its own.
fn status_of(value: &str, exit_code: Option<i64>) -> RouterStatus {
    match value {
        "loaded" | "sleeping" => RouterStatus::Loaded,
        "loading" => RouterStatus::Loading,
        _ if exit_code.is_some_and(|code| code != 0) => RouterStatus::Failed,
        _ => RouterStatus::Unloaded,
    }
}
