//! One `llama-server` in router mode per server family: started without
//! a model on an ephemeral loopback port, told which models exist by the
//! preset this module writes from the library, and driven through
//! `/models`, `/models/load`, `/models/unload` and `/models/sse`. With
//! autoload off, a request naming a model that is not loaded is refused
//! by the router, so every load goes through the residency plan.

use std::collections::{BTreeMap, HashMap};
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
    /// How much of the load under way is done, 0 to 1, once the router's
    /// progress events have said.
    pub load: Option<f64>,
    pub exit_code: Option<i64>,
    /// The context the child allocated for one slot, as the router lists
    /// it, while loaded.
    pub n_ctx: Option<u32>,
}

/// The smallest move of a load's fraction that goes out as a frame.
const LOAD_STEP: f64 = 0.01;

/// What each model's child has printed, from the router's relay: the
/// router names the port of every child it spawns in a line of its own,
/// and relays each line a child prints behind that port.
#[derive(Default)]
struct Output {
    /// The last line with any text the router itself printed, without its
    /// time and level columns.
    last: String,
    /// The model each child's port serves.
    ports: HashMap<u16, String>,
    /// What the child of each model has printed since it was spawned.
    printed: HashMap<String, Printed>,
}

#[derive(Default)]
struct Printed {
    /// The last line with any text, without its time and level columns.
    last: String,
    /// A line named a tensor type the build cannot read.
    unknown_type: bool,
    /// The buffers the child allocated, in MiB, by buffer type: a device's
    /// own name for memory on it, any other name for system memory.
    buffers: BTreeMap<String, u64>,
    /// The model's layers the child placed on graphics devices, and all of
    /// its layers.
    layers: Option<(u32, u32)>,
}

/// A `<stage>: offloaded <on>/<all> layers to GPU` line's two counts.
fn offloaded(text: &str) -> Option<(u32, u32)> {
    let (_, tail) = text.split_once("offloaded ")?;
    let (on, all) = tail.strip_suffix(" layers to GPU")?.split_once('/')?;
    Some((on.parse().ok()?, all.parse().ok()?))
}

/// A `<stage>: <buffer type> <kind> buffer size = <n> MiB` line's type and
/// size, rounded up.
fn buffer(text: &str) -> Option<(String, u64)> {
    let (head, tail) = text.split_once(" buffer size = ")?;
    let mib: f64 = tail.split_whitespace().next()?.parse().ok()?;
    let mut words = head.split_whitespace().rev();
    words.next()?;
    Some((words.next()?.to_owned(), mib.ceil() as u64))
}

impl Output {
    fn router_line(&mut self, line: &str) {
        let text = line.trim();
        if !text.is_empty() {
            self.last = words(text).to_owned();
        }
        let Some((_, spawned)) = line.split_once("spawning server instance with name=") else {
            return;
        };
        let Some((id, port)) = spawned.trim().rsplit_once(" on port ") else {
            return;
        };
        let Ok(port) = port.parse() else {
            return;
        };
        self.ports.retain(|_, served| served != id);
        self.ports.insert(port, id.to_owned());
        self.printed.insert(id.to_owned(), Printed::default());
    }

    fn child_line(&mut self, line: &str) {
        let Some((port, text)) = line.strip_prefix('[').and_then(|l| l.split_once(']')) else {
            return;
        };
        let Some(id) = port
            .parse()
            .ok()
            .and_then(|port: u16| self.ports.get(&port))
        else {
            return;
        };
        let text = text.trim();
        if text.is_empty() {
            return;
        }
        let printed = self.printed.entry(id.clone()).or_default();
        printed.unknown_type |= text.contains("invalid ggml type");
        if let Some((kind, mib)) = buffer(text) {
            *printed.buffers.entry(kind).or_insert(0) += mib;
        }
        if let Some(layers) = offloaded(text) {
            printed.layers = Some(layers);
        }
        printed.last = words(text).to_owned();
    }
}

/// Relays one of the router's streams to the Server log on a thread of its
/// own, reading each line into the record of what the children printed.
fn relay(
    kind: &str,
    stream: impl std::io::Read + Send + 'static,
    output: &Arc<Mutex<Output>>,
    read: fn(&mut Output, &str),
) {
    let label = kind.to_owned();
    let output = output.clone();
    std::thread::spawn(move || {
        crate::diagnostics::relay(&label, stream, |line| {
            read(&mut output.lock().unwrap(), line)
        })
    });
}

/// A child's log line without the time and level columns it opens with.
fn words(text: &str) -> &str {
    let mut columns = text.splitn(3, ' ');
    match (columns.next(), columns.next(), columns.next()) {
        (Some(time), Some(level), Some(rest))
            if level.len() == 1 && time.bytes().all(|b| b.is_ascii_digit() || b == b'.') =>
        {
            rest.trim()
        }
        _ => text,
    }
}

/// How much of a load is done, from one of the router's progress events:
/// a load runs in stages, the weights and then a projector, and the event
/// states how far the current stage is.
fn load_fraction(progress: &serde_json::Value) -> Option<f64> {
    let value = progress.get("value")?.as_f64()?.clamp(0.0, 1.0);
    let stages = progress.get("stages")?.as_array()?;
    let current = progress.get("current")?.as_str()?;
    let index = stages
        .iter()
        .position(|stage| stage.as_str() == Some(current))?;
    Some((index as f64 + value) / stages.len() as f64)
}

/// The failure of a request the runtime did not answer: its process, or
/// the model's, ended before the answer. The transport's own words stay
/// beneath the person's.
pub fn stopped(error: impl Into<anyhow::Error>) -> anyhow::Error {
    error.into().context(crate::fail::Fail {
        code: "engine_failed",
        message: "The runtime stopped before it answered. Send the request again.".into(),
        ended: None,
    })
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
    /// The family the router serves.
    kind: String,
    child: Mutex<Child>,
    pub port: u16,
    api_key: String,
    http: reqwest::Client,
    /// The router's own status per model id, kept current by the event
    /// stream and by every listing, and emptied once its process ends.
    pub models: Arc<Mutex<HashMap<String, RouterModel>>>,
    /// Woken on every status change, so a load can wait without polling.
    pub changed: Arc<tokio::sync::Notify>,
    /// Where residency frames go on every status change, and as a load's
    /// fraction moves.
    events: tokio::sync::broadcast::Sender<ControlEvent>,
    output: Arc<Mutex<Output>>,
}

/// One model's section of a preset: its load config and prompt config,
/// and, once a load has planned it, the RAM its prompt caches may take and
/// the memory `--fit` leaves free on each device.
pub struct Section {
    pub model: ModelRecord,
    pub config: LoadConfig,
    pub prompt: crate::model_settings::PromptConfig,
    pub cache_ram_mib: Option<u32>,
    pub fit_target: Option<Vec<u64>>,
}

/// A family's preset: the host's fitting settings in the `[*]` section
/// every model inherits, then one section per present model of the
/// family, carrying the file paths and the load config resolved for it.
/// A model's section wins over `[*]`; an argument on the router's own
/// command line would win over every section, so none of these go there.
/// `library` is every row, where a section's draft model is looked up.
///
/// Weights load into memory the engine owns (`load-mode = none`) rather
/// than a mapped file: the system can drop mapped pages that a model
/// split between a device and system memory reads on every prompt, and
/// would then read them from the disk again. The engine states the size
/// of each buffer it allocates only at verbosity 4, and the Server reads
/// those lines to learn what a loaded model holds.
pub fn preset_text(
    kind: &str,
    models: &[Section],
    library: &[ModelRecord],
    settings: &crate::settings::Settings,
) -> Result<String> {
    let mut ini = String::from("[*]\nfit = on\nload-mode = none\nlog-verbosity = 4\n");
    ini.push_str(&crate::load::preset_line(
        "fit-ctx",
        &settings.fit_min_context.to_string(),
    )?);
    ini.push('\n');
    for Section {
        model: m,
        config,
        prompt,
        cache_ram_mib,
        fit_target,
    } in models
    {
        if m.engine != kind || library::is_auxiliary(m) || !library::present(m) {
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
        if let Some(cache_ram_mib) = cache_ram_mib {
            ini.push_str(&crate::load::preset_line(
                "cache-ram",
                &cache_ram_mib.to_string(),
            )?);
        }
        if let Some(fit_target) = fit_target.as_ref().filter(|values| !values.is_empty()) {
            let values: Vec<String> = fit_target.iter().map(u64::to_string).collect();
            ini.push_str(&crate::load::preset_line("fit-target", &values.join(","))?);
        }
        ini.push('\n');
    }
    Ok(ini)
}

/// Whether the preset on disk — the one the router read — says something
/// other than this.
fn preset_differs(kind: &str, text: &str) -> bool {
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

/// The options `Router::start` puts on the router's command line and the
/// ones its preset and each load's plan always set.
pub const REQUIRED: crate::engines::Required = crate::engines::Required {
    program: None,
    help: &["--help"],
    options: &[
        "--models-preset",
        "--models-max",
        "--no-models-autoload",
        "--api-key",
        "--no-webui",
        "--fit",
        "--fit-target",
        "--device",
        "--cache-ram",
        "--ctx-checkpoints",
        "--load-mode",
        "--log-verbosity",
    ],
};

impl Router {
    /// Spawns the router and waits until it lists its models. Only the
    /// router's own arguments go on its command line; what a model child
    /// runs with comes from the preset.
    /// `max_loaded` is the person's limit on resident models; with none,
    /// memory decides and the router counts nothing.
    pub async fn start(
        kind: &str,
        exe: &Path,
        preset: &Path,
        max_loaded: Option<u32>,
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
                &max_loaded.unwrap_or(0).to_string(),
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
        let output = Arc::new(Mutex::new(Output::default()));
        let stdout = child.stdout.take().expect("stdout is piped");
        relay(kind, stdout, &output, Output::child_line);
        let stderr = child.stderr.take().expect("stderr is piped");
        relay(kind, stderr, &output, Output::router_line);
        crate::supervise::adopt(&child);
        let router = Router {
            kind: kind.to_owned(),
            child: Mutex::new(child),
            port,
            api_key,
            http,
            models: Arc::new(Mutex::new(HashMap::new())),
            changed: Arc::new(tokio::sync::Notify::new()),
            events,
            output,
        };
        for _ in 0..150 {
            if let Some(status) = router.child.lock().unwrap().try_wait()? {
                return Err(crate::fail::Fail {
                    code: "engine_failed",
                    message: format!("llama-server exited during startup: {status}"),
                    ended: Some(crate::fail::Ended::of(status, &router.last_line())),
                }
                .into());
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

    /// Lists the models again, refreshing the status map.
    pub async fn refresh(&self) -> Result<()> {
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
            .await
            .map_err(stopped)?
            .error_for_status()?
            .json()
            .await?;
        let mut changed = Vec::new();
        let mut contexts_moved = false;
        {
            let mut models = self.models.lock().unwrap();
            let mut seen = HashMap::new();
            for row in list.data {
                let status = status_of(&row.status.value, row.status.exit_code);
                let n_ctx = row.meta.and_then(|m| m.n_ctx);
                let previous = models.get(&row.id);
                if previous.map(|p| p.status) != Some(status) {
                    changed.push((row.id.clone(), status));
                }
                contexts_moved |= previous.and_then(|p| p.n_ctx) != n_ctx;
                seen.insert(
                    row.id,
                    RouterModel {
                        status,
                        load: match status {
                            RouterStatus::Loading => previous.and_then(|p| p.load),
                            _ => None,
                        },
                        exit_code: row.status.exit_code,
                        n_ctx,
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
                load: None,
                waiting: None,
            });
        }
        // The router's event stream marks a model loaded before the listing
        // states the context it allocated, and a catalogue row states that
        // context, so its clients read the catalogue again.
        if contexts_moved {
            let _ = self.events.send(ControlEvent::CatalogChanged);
        }
        self.changed.notify_waiters();
        Ok(())
    }

    pub fn status(&self, id: &str) -> Option<RouterModel> {
        self.models.lock().unwrap().get(id).cloned()
    }

    pub fn loaded_ids(&self) -> Vec<String> {
        self.ids(RouterStatus::Loaded)
    }

    /// The models whose own process ended with a failure, as the router
    /// reports them.
    pub fn failed_ids(&self) -> Vec<String> {
        self.ids(RouterStatus::Failed)
    }

    /// The last line with any text the router itself printed.
    pub fn last_line(&self) -> String {
        self.output.lock().unwrap().last.clone()
    }

    /// How a model's own process ended, as the router reports its exit and
    /// as the process last printed.
    pub fn end_of(&self, id: &str) -> crate::fail::Ended {
        let exit_code = self
            .models
            .lock()
            .unwrap()
            .get(id)
            .and_then(|model| model.exit_code);
        let place = self
            .output
            .lock()
            .unwrap()
            .printed
            .get(id)
            .and_then(|printed| crate::diagnostics::place(&printed.last));
        crate::fail::Ended {
            exit_code: exit_code.map(crate::fail::exit_code),
            signal: None,
            place,
        }
    }

    fn ids(&self, status: RouterStatus) -> Vec<String> {
        self.models
            .lock()
            .unwrap()
            .iter()
            .filter(|(_, m)| m.status == status)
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
            .await
            .map_err(stopped)?;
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

    /// Why a model's load failed, in words for the person: a file holding a
    /// tensor type the build cannot read asks for another build; any other
    /// cause is the last line the model's child printed, or the code it
    /// exited with where it printed nothing.
    pub fn failure(&self, id: &str, exit_code: Option<i64>) -> String {
        let output = self.output.lock().unwrap();
        match output.printed.get(id) {
            Some(printed) if printed.unknown_type => format!(
                "This model needs a {} build that supports its format. \
                 Select a build that does on the Runtime page.",
                self.kind
            ),
            Some(printed) if !printed.last.is_empty() => {
                format!("{id} failed to load: {}", printed.last)
            }
            _ => format!(
                "{id} failed to load{}",
                exit_code
                    .map(|c| format!(" (exit code {c})"))
                    .unwrap_or_default()
            ),
        }
    }

    /// The layers a model's child placed on graphics devices and all of its
    /// layers, as the child printed them.
    pub fn layers(&self, id: &str) -> Option<(u32, u32)> {
        self.output
            .lock()
            .unwrap()
            .printed
            .get(id)
            .and_then(|printed| printed.layers)
    }

    /// The buffers a model's child has allocated since it was spawned, in
    /// MiB by buffer type.
    pub fn buffers(&self, id: &str) -> BTreeMap<String, u64> {
        self.output
            .lock()
            .unwrap()
            .printed
            .get(id)
            .map(|printed| printed.buffers.clone())
            .unwrap_or_default()
    }

    /// The loopback port each loaded model's child serves on.
    pub fn ports(&self) -> Vec<(String, u16)> {
        let loaded = self.loaded_ids();
        self.output
            .lock()
            .unwrap()
            .ports
            .iter()
            .filter(|(_, id)| loaded.contains(id))
            .map(|(port, id)| (id.clone(), *port))
            .collect()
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
            .await
            .map_err(stopped)?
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
            .await
            .map_err(stopped)?;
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

    /// Follows `/models/sse`, keeping the status map and each load's
    /// fraction current between listings. A frame goes out on every status
    /// change, and while a model loads each time its fraction has moved by
    /// `LOAD_STEP` from the one last sent.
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
            let mut sent: HashMap<String, f64> = HashMap::new();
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
                        let mut map = models.lock().unwrap();
                        let entry = map.entry(id.to_string()).or_insert(RouterModel {
                            status: RouterStatus::Unloaded,
                            load: None,
                            exit_code: None,
                            n_ctx: None,
                        });
                        let before = entry.status;
                        entry.exit_code = payload.get("exit_code").and_then(|c| c.as_i64());
                        entry.status = status_of(status, entry.exit_code);
                        entry.load = match entry.status {
                            RouterStatus::Loading => payload
                                .get("progress")
                                .and_then(load_fraction)
                                .or(entry.load),
                            _ => None,
                        };
                        if entry.status != RouterStatus::Loaded {
                            entry.n_ctx = None;
                        }
                        let after = entry.status;
                        let load = entry.load;
                        drop(map);
                        let moved = load.is_some_and(|now| {
                            sent.get(id)
                                .is_none_or(|then| (now - then).abs() >= LOAD_STEP)
                        });
                        if before != after || moved {
                            match load {
                                Some(fraction) => sent.insert(id.to_string(), fraction),
                                None => sent.remove(id),
                            };
                            let _ = events.send(ControlEvent::ModelResidency {
                                model_id: id.to_string(),
                                state: catalog_state(after),
                                progress: None,
                                load,
                                waiting: None,
                            });
                        }
                        changed.notify_waiters();
                    }
                }
            }
        });
    }

    /// The child's exit status once it has ended, or none while it runs.
    pub fn exited(&self) -> Option<std::process::ExitStatus> {
        self.child.lock().unwrap().try_wait().ok().flatten()
    }

    /// Empties the status map of a router whose process has ended: every
    /// model it held or was loading left memory with the process, and a
    /// frame says so for each.
    pub fn ended(&self) {
        let held: Vec<String> = self
            .models
            .lock()
            .unwrap()
            .drain()
            .filter(|(_, model)| {
                matches!(model.status, RouterStatus::Loaded | RouterStatus::Loading)
            })
            .map(|(id, _)| id)
            .collect();
        for id in held {
            let _ = self.events.send(ControlEvent::ModelResidency {
                model_id: id,
                state: catalog_state(RouterStatus::Unloaded),
                progress: None,
                load: None,
                waiting: None,
            });
        }
        self.changed.notify_waiters();
    }

    pub fn kill(&self) {
        let mut child = self.child.lock().unwrap();
        crate::supervise::kill(child.id());
        let _ = child.wait();
        crate::supervise::release(child.id());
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
