//! The resident families: one engine process per model, started on a free
//! loopback port with a key of its own when a request first needs the
//! model, held in the memory broker beside the loaded models, and stopped
//! once it has been idle past the keep-alive, when the broker needs its
//! memory, and as the Server stops. `nemo-speech serve` is the one resident
//! family: it transcribes a whole WAV on `/v1/audio/transcriptions`, and
//! sound as it comes on the realtime WebSocket of
//! `/v1/audio/transcriptions/realtime`.

use std::collections::{BTreeMap, HashMap};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use anyhow::{bail, Context, Result};
use serde::Deserialize;

use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::memory::{Claim, Holder, Need};
use crate::state::{Admission, SharedState};

/// The longest an engine takes to answer once spawned: a first start
/// builds the graphics backend's shader cache.
const START: Duration = Duration::from_secs(180);

/// How long an engine start waits for busy models to free the memory it
/// needs.
const MEMORY_WAIT: Duration = Duration::from_secs(120);

/// One running engine.
pub struct Engine {
    model: String,
    name: String,
    port: u16,
    key: String,
    /// The model's encoder keeps a cache across stretches of sound, so the
    /// engine transcribes sound as it comes.
    pub streams: bool,
    child: Mutex<Child>,
    users: AtomicUsize,
    last_used: Mutex<Instant>,
    started: Instant,
    /// When it started, in seconds since the Unix epoch.
    started_at: u64,
    /// How long the start took, which a reload costs again.
    start_seconds: f64,
    weights_mib: u64,
    claim: Mutex<Claim>,
    /// The last line the engine printed, for the reason it stopped.
    last_line: Arc<Mutex<String>>,
}

impl Engine {
    pub fn url(&self, path: &str) -> String {
        format!("http://127.0.0.1:{}{path}", self.port)
    }

    /// The address of the realtime socket, with the key the engine asks
    /// for there.
    pub fn realtime(&self) -> String {
        format!(
            "ws://127.0.0.1:{}/v1/audio/transcriptions/realtime?api_key={}",
            self.port, self.key
        )
    }

    pub fn bearer(&self) -> String {
        format!("Bearer {}", self.key)
    }

    fn alive(&self) -> bool {
        matches!(self.child.lock().unwrap().try_wait(), Ok(None))
    }

    fn stop(&self) {
        let mut child = self.child.lock().unwrap();
        let pid = child.id();
        crate::supervise::kill(pid);
        let _ = child.wait();
        crate::supervise::release(pid);
    }

    fn holder(&self, held: &HashMap<u16, u64>) -> Holder {
        Holder {
            id: self.model.clone(),
            name: self.name.clone(),
            claim: self.claim.lock().unwrap().clone(),
            busy: self.users.load(Ordering::Acquire) > 0,
            pinned: false,
            idle_seconds: self.last_used.lock().unwrap().elapsed().as_secs(),
            resident_seconds: self.started.elapsed().as_secs(),
            weights_mib: self.weights_mib,
            reload_cost: self.start_seconds,
            held_mib: held.get(&self.port).copied(),
        }
    }
}

/// A use of a running engine; the engine counts as idle from the moment
/// the last use ends.
pub struct Lease(Arc<Engine>);

impl std::ops::Deref for Lease {
    type Target = Engine;

    fn deref(&self) -> &Engine {
        &self.0
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        *self.0.last_used.lock().unwrap() = Instant::now();
        self.0.users.fetch_sub(1, Ordering::AcqRel);
    }
}

/// A model's place: its engine while one runs, and the lock its start
/// is serialised under.
#[derive(Default)]
struct Slot {
    starting: tokio::sync::Mutex<()>,
    engine: Mutex<Option<Arc<Engine>>>,
}

#[derive(Default)]
pub struct Residents {
    slots: Mutex<HashMap<String, Arc<Slot>>>,
}

impl Residents {
    fn slots(&self) -> MutexGuard<'_, HashMap<String, Arc<Slot>>> {
        self.slots.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn running(&self) -> Vec<Arc<Engine>> {
        self.slots()
            .values()
            .filter_map(|slot| slot.engine.lock().unwrap().clone())
            .collect()
    }

    /// The loopback ports the running engines listen on.
    pub fn ports(&self) -> Vec<u16> {
        self.running().iter().map(|engine| engine.port).collect()
    }

    /// The running engines as the broker weighs them, with the system
    /// memory each process holds by its port.
    pub fn holders(&self, held: &HashMap<u16, u64>) -> Vec<Holder> {
        self.running()
            .iter()
            .map(|engine| engine.holder(held))
            .collect()
    }

    /// A model's running engine: when it started, in seconds since the
    /// Unix epoch, and how long it has been idle, none while it is used.
    pub fn instance(&self, model: &str) -> Option<(u64, Option<u64>)> {
        let slot = self.slots().get(model).cloned()?;
        let engine = slot.engine.lock().unwrap().clone()?;
        let idle = (engine.users.load(Ordering::Acquire) == 0)
            .then(|| engine.last_used.lock().unwrap().elapsed().as_secs());
        Some((engine.started_at, idle))
    }

    /// Stops a model's engine; answers whether one ran.
    pub fn stop(&self, model: &str) -> bool {
        let Some(slot) = self.slots().get(model).cloned() else {
            return false;
        };
        let Some(engine) = slot.engine.lock().unwrap().take() else {
            return false;
        };
        engine.stop();
        true
    }

    /// Stops every engine nobody has used past the keep-alive; answers
    /// whether one stopped.
    pub fn sweep(&self, keep_alive: Duration) -> bool {
        let mut stopped = false;
        for engine in self.running() {
            let idle = engine.users.load(Ordering::Acquire) == 0
                && engine.last_used.lock().unwrap().elapsed() > keep_alive;
            if idle {
                tracing::info!("{} idle past keep-alive; stopping its engine", engine.model);
                stopped |= self.stop(&engine.model);
            }
        }
        stopped
    }

    pub fn stop_all(&self) {
        let models: Vec<String> = self.slots().keys().cloned().collect();
        for model in models {
            self.stop(&model);
        }
    }

    /// A use of the model's engine, which starts it where none runs.
    pub async fn hold(&self, state: &SharedState, model: &ModelRecord) -> Result<Lease> {
        let slot = self.slots().entry(model.id.clone()).or_default().clone();
        let _start = slot.starting.lock().await;
        let running = slot.engine.lock().unwrap().clone();
        if let Some(engine) = running {
            if engine.alive() {
                engine.users.fetch_add(1, Ordering::AcqRel);
                return Ok(Lease(engine));
            }
            let reason = engine.last_line.lock().unwrap().clone();
            tracing::warn!("{}'s engine had stopped: {reason}", model.id);
            slot.engine.lock().unwrap().take();
            crate::supervise::release(engine.child.lock().unwrap().id());
        }
        let engine = Arc::new(start(state, model).await?);
        engine.users.fetch_add(1, Ordering::AcqRel);
        *slot.engine.lock().unwrap() = Some(engine.clone());
        state
            .events
            .control(crate::contract::ControlEvent::CatalogChanged);
        Ok(Lease(engine))
    }
}

/// What a model's engine needs: its weights on the graphics device the
/// build computes on, else in system memory, and the build's own files in
/// system memory.
fn need_of(state: &SharedState, model: &ModelRecord) -> Result<(Need, String)> {
    let engines = state.engines.lock().unwrap();
    let row = engines.selected_row(&model.engine).ok_or_else(|| {
        fail(
            "engine_absent",
            format!("No {} build is selected", model.engine),
        )
    })?;
    let device = (row.spec.gpu.framework != "CPU")
        .then(|| {
            engines
                .devices
                .iter()
                .find(|device| !device.id.starts_with("CPU"))
                .map(|device| device.id.clone())
        })
        .flatten();
    let weights_mib = library::files_mib(model);
    let build_mib = row.installed_mib();
    let need = match &device {
        Some(device) => Need {
            devices: BTreeMap::from([(device.clone(), weights_mib)]),
            host_mib: build_mib,
            growth_mib: 0,
            weights_mib,
        },
        None => Need {
            devices: BTreeMap::new(),
            host_mib: weights_mib + build_mib,
            growth_mib: 0,
            weights_mib,
        },
    };
    Ok((need, row.spec.name.clone()))
}

/// Takes the engine's memory from the broker, waiting while busy models
/// hold it; answers what it may take on each device.
async fn reserve(
    state: &SharedState,
    id: &str,
    name: &str,
    need: &Need,
) -> Result<BTreeMap<String, u64>> {
    let since = Instant::now();
    loop {
        let freed = state.memory_freed();
        match state.reserve_resident(id, name, need).await? {
            Admission::Load(budget) => return Ok(budget),
            Admission::Wait(reason) if since.elapsed() > MEMORY_WAIT => {
                return Err(fail("model_unavailable", reason));
            }
            Admission::Wait(_) => {
                let _ = tokio::time::timeout(Duration::from_secs(5), freed).await;
            }
        }
    }
}

/// Starts a model's engine under the broker's grant and waits until it
/// answers.
async fn start(state: &SharedState, model: &ModelRecord) -> Result<Engine> {
    let weights = library::asset_path(model, "weights")
        .with_context(|| format!("{} requires a weights asset", model.id))?;
    let binary = state
        .engines
        .lock()
        .unwrap()
        .selected_binary(&model.engine)?;
    let streams = {
        let weights = weights.clone();
        tokio::task::spawn_blocking(move || crate::gguf::inspect(&weights))
            .await??
            .streams
    };
    let name = state.label(model);
    let (need, build) = need_of(state, model)?;
    let ledger = format!("resident:{}", model.id);
    let budget = reserve(state, &ledger, &name, &need).await?;
    let started = spawn(&binary, &weights, &need, &budget).await;
    state.release_job(&ledger);
    let (child, port, key, last_line, start_seconds) = started?;
    let mut watch = crate::memory::probe::Watch::new(child.id());
    watch.sample(&child);
    let graphics = watch.peak(&child).graphics_mib;
    let devices = need
        .devices
        .iter()
        .map(|(device, planned)| (device.clone(), graphics.unwrap_or(*planned)))
        .collect();
    let host = watch.system_mib().unwrap_or(need.host_mib);
    tracing::info!(
        "{} started on {build} in {start_seconds:.1} s, port {port}",
        model.id
    );
    Ok(Engine {
        model: model.id.clone(),
        name,
        port,
        key,
        streams,
        child: Mutex::new(child),
        users: AtomicUsize::new(0),
        last_used: Mutex::new(Instant::now()),
        started: Instant::now(),
        started_at: crate::clock::unix_now(),
        start_seconds,
        weights_mib: need.weights_mib,
        claim: Mutex::new(Claim {
            devices,
            host_mib: host,
            growth_mib: 0,
            measured: true,
        }),
        last_line,
    })
}

type Spawned = (Child, u16, String, Arc<Mutex<String>>, f64);

/// Spawns `nemo-speech serve` for the weights and waits for `/ready`. The
/// engine keeps a whole model on one device, so a grant of less graphics
/// memory than the weights need runs it on the CPU.
async fn spawn(
    binary: &Path,
    weights: &Path,
    need: &Need,
    budget: &BTreeMap<String, u64>,
) -> Result<Spawned> {
    let port = std::net::TcpListener::bind("127.0.0.1:0")?
        .local_addr()?
        .port();
    let key = hex::encode(rand::random::<[u8; 16]>());
    let mut command = Command::new(binary);
    crate::supervise::group(&mut command);
    command
        .current_dir(binary.parent().unwrap_or(Path::new(".")))
        .env("NEMO_SPEECH_HTTP_API_KEY", &key)
        .args([
            "serve",
            "--host",
            "127.0.0.1",
            "--port",
            &port.to_string(),
            "--no-ui",
        ])
        .arg("--asr-model")
        .arg(weights)
        .arg("--asr.endpointing.enable=true");
    let on_device = !need.devices.is_empty()
        && need
            .devices
            .iter()
            .all(|(device, mib)| budget.get(device).copied().unwrap_or(0) >= *mib);
    if !on_device {
        command.args(["--device", "cpu"]);
    }
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .context("spawning nemo-speech serve")?;
    let last_line = Arc::new(Mutex::new(String::new()));
    for stream in [
        Box::new(child.stdout.take().expect("stdout is piped")) as Box<dyn std::io::Read + Send>,
        Box::new(child.stderr.take().expect("stderr is piped")),
    ] {
        let last_line = last_line.clone();
        std::thread::spawn(move || {
            crate::diagnostics::relay("nemo-speech", stream, |line| {
                *last_line.lock().unwrap() = line.trim().to_owned();
            })
        });
    }
    crate::supervise::adopt(&child);
    let began = Instant::now();
    let http = reqwest::Client::new();
    #[derive(Deserialize)]
    struct Ready {
        ready: bool,
    }
    while began.elapsed() < START {
        if let Some(status) = child.try_wait()? {
            crate::supervise::release(child.id());
            let line = last_line.lock().unwrap().clone();
            bail!("nemo-speech exited during startup ({status}): {line}");
        }
        let ready = http
            .get(format!("http://127.0.0.1:{port}/ready"))
            .timeout(Duration::from_secs(2))
            .send()
            .await;
        if let Ok(answer) = ready {
            if answer.json::<Ready>().await.is_ok_and(|r| r.ready) {
                return Ok((child, port, key, last_line, began.elapsed().as_secs_f64()));
            }
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    let pid = child.id();
    crate::supervise::kill(pid);
    let _ = child.wait();
    crate::supervise::release(pid);
    bail!("nemo-speech did not answer within {} s", START.as_secs())
}

/// The words of a whole mono 16-bit WAV, from the model's engine.
pub async fn transcribe(
    state: &SharedState,
    model: &ModelRecord,
    wav: Vec<u8>,
    language: Option<&str>,
) -> Result<String> {
    let engine = state.residents.hold(state, model).await?;
    let mut form = reqwest::multipart::Form::new().part(
        "file",
        reqwest::multipart::Part::bytes(wav)
            .file_name("sound.wav")
            .mime_str("audio/wav")?,
    );
    if let Some(language) = language.filter(|language| *language != "auto") {
        form = form.text("language", language.to_owned());
    }
    let answer = state
        .http
        .post(engine.url("/v1/audio/transcriptions"))
        .header(reqwest::header::AUTHORIZATION, engine.bearer())
        .multipart(form)
        .send()
        .await
        .context("the speech engine did not answer")?;
    #[derive(Deserialize)]
    struct Text {
        text: String,
    }
    if !answer.status().is_success() {
        let words = answer.text().await.unwrap_or_default();
        return Err(fail(
            "engine_failed",
            format!("the speech engine refused the sound: {words}"),
        ));
    }
    Ok(answer.json::<Text>().await?.text.trim().to_owned())
}
