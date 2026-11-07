//! The resident families: one engine process per model, started on a free
//! loopback port with a key of its own when a request first needs the
//! model, held in the memory broker beside the loaded models, and stopped
//! once it has been idle past the keep-alive, when the broker needs its
//! memory, when its family's build changes, and as the Server stops.
//! `nemo-speech serve` and the `transcribe.cpp` host are the resident families:
//! each transcribes a whole WAV on `/v1/audio/transcriptions`, and sound as it
//! comes on the realtime WebSocket of `/v1/audio/transcriptions/realtime`.
//!
//! A use of an engine is taken under the residency lock, so an engine the
//! broker weighed as idle stays idle while its decision runs, and only an
//! engine nobody uses stops before the Server does.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use serde::Deserialize;

use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::memory::{Claim, Holder, Need};
use crate::state::{Admission, AppState, SharedState};

/// The longest an engine takes to answer once spawned.
const START: Duration = Duration::from_secs(180);

/// How long an engine start waits for busy models to free the memory it
/// needs.
const MEMORY_WAIT: Duration = Duration::from_secs(120);

/// An engine whose process died or whose connection broke, which an engine that
/// refused what it was sent is not.
#[derive(Debug)]
struct Lost(String);

impl std::fmt::Display for Lost {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Lost {}

pub fn lost(words: impl Into<String>) -> anyhow::Error {
    anyhow::Error::new(Lost(words.into()))
}

/// An engine process, ended with its descendants when dropped.
struct Process(Option<Child>);

impl Process {
    fn alive(&mut self) -> bool {
        self.0
            .as_mut()
            .is_some_and(|child| matches!(child.try_wait(), Ok(None)))
    }

    /// What the process holds now, in MiB: graphics memory, then the
    /// system memory it touches.
    fn held(&self) -> (Option<u64>, Option<u64>) {
        let Some(child) = &self.0 else {
            return (None, None);
        };
        let mut watch = crate::memory::probe::Watch::new(child.id());
        watch.sample(child);
        let held = watch.held();
        (held.graphics_mib, held.resident_mib)
    }

    /// Ends the process where it still runs, and forgets it.
    fn end(&mut self) {
        let Some(mut child) = self.0.take() else {
            return;
        };
        let pid = child.id();
        if matches!(child.try_wait(), Ok(None)) {
            crate::supervise::kill(pid);
            let _ = child.wait();
        }
        crate::supervise::release(pid);
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        self.end();
    }
}

/// One running engine; its process ends with the last reference to it.
pub struct Engine {
    model: String,
    name: String,
    port: u16,
    key: String,
    process: Mutex<Process>,
    users: AtomicUsize,
    last_used: Mutex<Instant>,
    started: Instant,
    /// When it started, in seconds since the Unix epoch.
    started_at: u64,
    /// How long the start took, which a reload costs again.
    start_seconds: f64,
    /// It said whether it favours the words a request names.
    pub hints: Option<bool>,
    /// The longest sound it said it takes at once, in seconds.
    longest: Option<f64>,
    /// It runs on a graphics device.
    pub on_device: bool,
    /// The hardware the person had named when it started.
    hardware: Option<String>,
    weights_mib: u64,
    /// What it holds: at least its plan, and the most its process has been
    /// read to hold. The engine reads its weights at its first request.
    claim: Mutex<Claim>,
    /// The last line the engine printed, for the reason it stopped.
    last_line: Arc<Mutex<String>>,
}

impl Engine {
    fn url(&self, path: &str) -> String {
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

    fn bearer(&self) -> String {
        format!("Bearer {}", self.key)
    }

    fn alive(&self) -> bool {
        self.process.lock().unwrap().alive()
    }

    fn idle(&self) -> bool {
        self.users.load(Ordering::Acquire) == 0
    }

    fn reason(&self) -> String {
        self.last_line.lock().unwrap().clone()
    }

    fn holder(&self) -> Holder {
        let (graphics, resident) = self.process.lock().unwrap().held();
        let claim = {
            let mut claim = self.claim.lock().unwrap();
            if let Some(mib) = graphics {
                for held in claim.devices.values_mut() {
                    *held = (*held).max(mib);
                }
            }
            claim.host_mib = claim.host_mib.max(resident.unwrap_or(0));
            claim.clone()
        };
        Holder {
            id: self.model.clone(),
            name: self.name.clone(),
            claim,
            busy: !self.idle(),
            pinned: false,
            idle_seconds: self.last_used.lock().unwrap().elapsed().as_secs(),
            resident_seconds: self.started.elapsed().as_secs(),
            weights_mib: self.weights_mib,
            reload_cost: self.start_seconds,
            held_mib: resident,
            uncommitted_mib: None,
        }
    }
}

/// A use of a running engine; the engine counts as idle from the moment
/// the last use ends, which wakes the loads that wait for memory.
pub struct Lease {
    engine: Arc<Engine>,
    state: SharedState,
}

impl std::ops::Deref for Lease {
    type Target = Engine;

    fn deref(&self) -> &Engine {
        &self.engine
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        *self.engine.last_used.lock().unwrap() = Instant::now();
        if self.engine.users.fetch_sub(1, Ordering::AcqRel) == 1 {
            self.state.wake_loads();
        }
    }
}

/// A model's place: its engine while one runs, and the lock its start
/// is serialised under.
#[derive(Default)]
struct Slot {
    starting: tokio::sync::Mutex<()>,
    engine: Mutex<Option<Arc<Engine>>>,
}

impl Slot {
    /// The engine with one more use, where its process still runs on the
    /// hardware named now. An engine that stopped by itself is let go, and one
    /// started for other hardware ends once its last use does.
    fn take_use(&self, hardware: Option<&str>) -> Option<Arc<Engine>> {
        let mut slot = self.engine.lock().unwrap();
        let engine = slot.clone()?;
        if !engine.alive() {
            tracing::warn!("{}'s engine had stopped: {}", engine.model, engine.reason());
            *slot = None;
            return None;
        }
        if engine.hardware.as_deref() != hardware {
            *slot = None;
            return None;
        }
        engine.users.fetch_add(1, Ordering::AcqRel);
        Some(engine)
    }
}

#[derive(Default)]
pub struct Residents {
    slots: Mutex<HashMap<String, Arc<Slot>>>,
    /// The models that failed on the graphics device under automatic hardware,
    /// which run on the processor until the Server starts again or their
    /// hardware is chosen.
    on_processor: Mutex<HashSet<String>>,
}

impl Residents {
    fn fell_back(&self, model: &str) -> bool {
        self.on_processor
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains(model)
    }

    /// Moves a model whose engine on the graphics device was lost to the
    /// processor, where its hardware is automatic: answers whether it moved. Its
    /// engine ends once the last request on it lets go, and the next one starts on
    /// the processor. An engine that refused what it was sent stays.
    pub fn fall_back(
        &self,
        state: &AppState,
        model: &ModelRecord,
        on_device: bool,
        why: &anyhow::Error,
    ) -> bool {
        let automatic = state.resolved_settings(model).audio.hardware.is_none();
        let lost = why.chain().any(|cause| cause.is::<Lost>());
        if !on_device || !automatic || !lost {
            return false;
        }
        tracing::warn!(
            "{} failed on the graphics device; it moves to the processor",
            model.id
        );
        self.on_processor
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(model.id.clone());
        if let Some(slot) = self.slot(&model.id) {
            slot.engine.lock().unwrap().take();
        }
        true
    }

    /// Forgets the move of a model whose hardware the person chose.
    pub fn hardware_chosen(&self, model: &str) {
        self.on_processor
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(model);
    }

    fn slots(&self) -> MutexGuard<'_, HashMap<String, Arc<Slot>>> {
        self.slots.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn slot(&self, model: &str) -> Option<Arc<Slot>> {
        self.slots().get(model).cloned()
    }

    fn every_slot(&self) -> Vec<Arc<Slot>> {
        self.slots().values().cloned().collect()
    }

    /// The engines whose process still runs.
    fn running(&self) -> Vec<Arc<Engine>> {
        self.every_slot()
            .iter()
            .filter_map(|slot| slot.engine.lock().unwrap().clone())
            .filter(|engine| engine.alive())
            .collect()
    }

    /// The running engines as the broker weighs them, with the system
    /// memory each process touches now.
    pub fn holders(&self) -> Vec<Holder> {
        self.running()
            .iter()
            .map(|engine| engine.holder())
            .collect()
    }

    /// How many requests use the running engines now.
    pub fn uses(&self) -> u32 {
        self.running()
            .iter()
            .map(|engine| engine.users.load(Ordering::Acquire) as u32)
            .sum()
    }

    /// A model's running engine: when it started, in seconds since the
    /// Unix epoch, and how long it has been idle, none while it is used.
    pub fn instance(&self, model: &str) -> Option<(u64, Option<u64>)> {
        let engine = self
            .slot(model)?
            .engine
            .lock()
            .unwrap()
            .clone()
            .filter(|engine| engine.alive())?;
        let idle = engine
            .idle()
            .then(|| engine.last_used.lock().unwrap().elapsed().as_secs());
        Some((engine.started_at, idle))
    }

    /// Whether a model's engine is in use or starting.
    pub fn busy(&self, model: &str) -> bool {
        self.slot(model).is_some_and(|slot| {
            slot.starting.try_lock().is_err()
                || slot
                    .engine
                    .lock()
                    .unwrap()
                    .as_ref()
                    .is_some_and(|engine| !engine.idle())
        })
    }

    /// Stops the engines nobody uses of the models `pick` names; answers
    /// whether one stopped. Callers hold the residency lock.
    pub fn stop_idle(&self, pick: impl Fn(&str) -> bool) -> bool {
        let slots: Vec<Arc<Slot>> = self
            .slots()
            .iter()
            .filter(|(model, _)| pick(model))
            .map(|(_, slot)| slot.clone())
            .collect();
        let stopped: Vec<Arc<Engine>> = slots
            .iter()
            .filter_map(|slot| {
                let mut engine = slot.engine.lock().unwrap();
                if engine.as_ref().is_some_and(|engine| engine.idle()) {
                    engine.take()
                } else {
                    None
                }
            })
            .collect();
        !stopped.is_empty()
    }

    /// Stops every engine nobody has used past its model's time, and lets go
    /// of every engine that stopped by itself; answers whether one went.
    /// Callers hold the residency lock.
    pub fn sweep(&self, held_for: impl Fn(&str) -> Duration) -> bool {
        let gone: Vec<Arc<Engine>> = self
            .every_slot()
            .iter()
            .filter_map(|slot| {
                let mut engine = slot.engine.lock().unwrap();
                let go = match engine.as_ref() {
                    Some(running) if !running.alive() => {
                        tracing::warn!("{}'s engine stopped: {}", running.model, running.reason());
                        true
                    }
                    Some(running)
                        if running.idle()
                            && running.last_used.lock().unwrap().elapsed()
                                > held_for(&running.model) =>
                    {
                        tracing::info!(
                            "{} idle past keep-alive; stopping its engine",
                            running.model
                        );
                        true
                    }
                    _ => false,
                };
                if go {
                    engine.take()
                } else {
                    None
                }
            })
            .collect();
        !gone.is_empty()
    }

    /// Ends every engine now, used or not.
    pub fn stop_all(&self) {
        for slot in self.every_slot() {
            if let Some(engine) = slot.engine.lock().unwrap().take() {
                engine.process.lock().unwrap().end();
            }
        }
    }

    /// A use of the model's engine, which starts it where none runs. A
    /// render that holds the device refuses it, as it refuses a turn.
    pub async fn hold(&self, state: &SharedState, model: &ModelRecord) -> Result<Lease> {
        let slot = self.slots().entry(model.id.clone()).or_default().clone();
        let _start = slot.starting.lock().await;
        {
            let _plan = state.residency.lock().await;
            state.admit()?;
            state.require_installed(&model.id)?;
            let hardware = state.resolved_settings(model).audio.hardware;
            if let Some(engine) = slot.take_use(hardware.as_deref()) {
                return Ok(Lease {
                    engine,
                    state: state.clone(),
                });
            }
        }
        // The files stay held until the engine is placed, where a move
        // finds it loaded.
        let _files = crate::models_folder::hold(state)?;
        let model = state
            .model(&model.id)
            .context("The model left the library")?;
        let (engine, _reserved) = start(state, &model).await?;
        let engine = Arc::new(engine);
        {
            let _plan = state.residency.lock().await;
            engine.users.fetch_add(1, Ordering::AcqRel);
            *slot.engine.lock().unwrap() = Some(engine.clone());
        }
        state
            .events
            .control(crate::contract::ControlEvent::CatalogChanged);
        Ok(Lease {
            engine,
            state: state.clone(),
        })
    }
}

/// Whether a model runs on its family's resident engine, which serves
/// transcription; a model of the family that runs another kind of job
/// runs one process per job.
pub fn serves(engines: &crate::engines::Engines, model: &ModelRecord) -> bool {
    model.role == "transcription"
        && engines.shape_of(&model.engine) == Some(crate::engines::Shape::Resident)
}

/// What a model's engine needs, in the order the broker is asked: its
/// weights on the graphics device the build computes on, then everything
/// in system memory. The build's own files take system memory either way.
/// Answers the build's name too.
pub fn needs_of(state: &AppState, model: &ModelRecord) -> Result<(Vec<Need>, String)> {
    let (build, build_mib, device) = state
        .engines
        .lock()
        .unwrap()
        .selected_build(&model.engine)?;
    let weights_mib = library::files_mib(model);
    let hardware = state.resolved_settings(model).audio.hardware;
    let device = device.filter(|_| {
        hardware.as_deref() != Some("cpu")
            && (hardware.is_some() || !state.residents.fell_back(&model.id))
    });
    let in_system = Need {
        devices: BTreeMap::new(),
        host_mib: weights_mib + build_mib,
        growth_mib: 0,
        weights_mib,
        commit_mib: None,
    };
    let needs = match device {
        Some(device) => vec![
            Need {
                devices: BTreeMap::from([(device, weights_mib)]),
                host_mib: build_mib,
                growth_mib: 0,
                weights_mib,
                commit_mib: None,
            },
            in_system,
        ],
        None => vec![in_system],
    };
    Ok((needs, build))
}

/// A grant in the broker's ledger, released when dropped.
struct Reserved<'a> {
    state: &'a SharedState,
    ledger: String,
}

impl Drop for Reserved<'_> {
    fn drop(&mut self) {
        self.state.release_job(&self.ledger);
    }
}

/// Takes the engine's memory from the broker, waiting while busy models
/// hold it; answers the grant and the need it was granted on.
async fn reserve<'a, 'n>(
    state: &'a SharedState,
    model: &ModelRecord,
    name: &str,
    needs: &'n [Need],
) -> Result<(Reserved<'a>, &'n Need)> {
    let ledger = format!("resident:{}", model.id);
    let since = Instant::now();
    loop {
        let freed = state.memory_freed();
        match state.reserve_resident(&ledger, name, needs).await? {
            (Admission::Load(_), need) => return Ok((Reserved { state, ledger }, need)),
            (Admission::Wait(reason), _) if since.elapsed() > MEMORY_WAIT => {
                return Err(fail("model_unavailable", reason));
            }
            (Admission::Wait(_), _) => {
                let _ = tokio::time::timeout(Duration::from_secs(5), freed).await;
            }
        }
    }
}

/// Starts a model's engine under the broker's grant and waits until it
/// answers, on the graphics device where the granted need is the one
/// with its weights there. The grant stays in the ledger until the caller
/// has placed the engine.
async fn start<'a>(state: &'a SharedState, model: &ModelRecord) -> Result<(Engine, Reserved<'a>)> {
    let weights = library::asset_path(model, "weights")
        .with_context(|| format!("{} requires a weights asset", model.id))?;
    let binary = state
        .engines
        .lock()
        .unwrap()
        .selected_binary(&model.engine)?;
    let name = state.label(model);
    let (needs, build) = needs_of(state, model)?;
    let (reserved, need) = reserve(state, model, &name, &needs).await?;
    let hardware = state.resolved_settings(model).audio.hardware;
    let mut on_device = !need.devices.is_empty();
    let spawned = match spawn(
        &state.loopback,
        &model.engine,
        &binary,
        &weights,
        on_device,
        hardware.as_deref(),
    )
    .await
    {
        Ok(spawned) => spawned,
        Err(e) if state.residents.fall_back(state, model, on_device, &e) => {
            tracing::warn!("{} did not start on the graphics device: {e:#}", model.id);
            on_device = false;
            spawn(
                &state.loopback,
                &model.engine,
                &binary,
                &weights,
                false,
                None,
            )
            .await?
        }
        Err(e) => return Err(e),
    };
    let (graphics, system) = spawned.process.held();
    tracing::info!(
        "{} started on {build} in {:.1} s, port {}",
        model.id,
        spawned.seconds,
        spawned.port
    );
    let engine = Engine {
        model: model.id.clone(),
        name,
        port: spawned.port,
        key: spawned.key,
        process: Mutex::new(spawned.process),
        users: AtomicUsize::new(0),
        last_used: Mutex::new(Instant::now()),
        started: Instant::now(),
        started_at: crate::clock::unix_now(),
        start_seconds: spawned.seconds,
        hints: spawned.hints,
        longest: spawned.longest,
        on_device,
        hardware,
        weights_mib: need.weights_mib,
        claim: Mutex::new(Claim {
            devices: need
                .devices
                .iter()
                .filter(|_| on_device)
                .map(|(device, planned)| (device.clone(), graphics.unwrap_or(0).max(*planned)))
                .collect(),
            host_mib: system.unwrap_or(0).max(if on_device {
                need.host_mib
            } else {
                need.host_mib + need.weights_mib
            }),
            growth_mib: 0,
            measured: true,
        }),
        last_line: spawned.last_line,
    };
    Ok((engine, reserved))
}

/// An engine process that answers.
struct Spawned {
    process: Process,
    port: u16,
    key: String,
    last_line: Arc<Mutex<String>>,
    /// How long it took to answer.
    seconds: f64,
    /// It said it favours the words a request names.
    hints: Option<bool>,
    /// The longest sound it said it takes at once, in seconds.
    longest: Option<f64>,
}

/// The long options `spawn` always puts on `nemo-speech serve`.
pub const SERVE: crate::engines::Required = crate::engines::Required {
    program: None,
    help: &["serve", "--help"],
    options: &[
        "--host",
        "--port",
        "--no-ui",
        "--no-warmup",
        "--max-upload-mb",
        "--asr-model",
    ],
};

/// Spawns the family's engine for the weights, on the graphics device or
/// on the CPU, and waits for `/ready`. `nemo-speech`'s warmup run is skipped:
/// it costs seconds at each start, and the first words come as soon
/// without it. `hardware` names a device where the person chose one.
async fn spawn(
    http: &reqwest::Client,
    family: &str,
    binary: &Path,
    weights: &Path,
    on_device: bool,
    hardware: Option<&str>,
) -> Result<Spawned> {
    let port = std::net::TcpListener::bind("127.0.0.1:0")?
        .local_addr()?
        .port();
    let key = hex::encode(rand::random::<[u8; 16]>());
    let folder = binary.parent().unwrap_or(Path::new("."));
    let mut command = if family == crate::transcribe_host::DETECTOR {
        let mut host = Command::new(std::env::current_exe()?);
        host.env(crate::transcribe_host::KEY_VARIABLE, &key)
            .env("TRANSCRIBE_BACKENDS", "cpu")
            .arg(crate::transcribe_host::COMMAND)
            .arg("--runtime")
            .arg(folder)
            .arg("--vad")
            .arg(weights)
            .args(["--port", &port.to_string()]);
        host
    } else if family == crate::transcribe_host::ENGINE {
        let mut host = Command::new(std::env::current_exe()?);
        host.env(crate::transcribe_host::KEY_VARIABLE, &key)
            .arg(crate::transcribe_host::COMMAND)
            .arg("--runtime")
            .arg(folder)
            .arg("--model")
            .arg(weights)
            .args(["--port", &port.to_string()]);
        host
    } else {
        let mut nemo = Command::new(binary);
        nemo.env("NEMO_SPEECH_HTTP_API_KEY", &key)
            .args([
                "serve",
                "--host",
                "127.0.0.1",
                "--port",
                &port.to_string(),
                "--no-ui",
                "--no-warmup",
                "--max-upload-mb",
                &UPLOAD_MIB.to_string(),
            ])
            .arg("--asr-model")
            .arg(weights)
            .arg("--asr.endpointing.enable=true");
        nemo
    };
    crate::supervise::group(&mut command);
    command.current_dir(folder);
    if !on_device {
        command.args(["--device", "cpu"]);
    } else if let Some(named) = hardware {
        command.args(["--device", named]);
    }
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .with_context(|| format!("spawning the {family} engine"))?;
    let last_line = Arc::new(Mutex::new(String::new()));
    for stream in [
        Box::new(child.stdout.take().expect("stdout is piped")) as Box<dyn std::io::Read + Send>,
        Box::new(child.stderr.take().expect("stderr is piped")),
    ] {
        let last_line = last_line.clone();
        let family_name = family.to_owned();
        std::thread::spawn(move || {
            crate::diagnostics::relay(&family_name, stream, |line| {
                *last_line.lock().unwrap() = line.trim().to_owned();
            })
        });
    }
    crate::supervise::adopt(&child);
    let mut process = Process(Some(child));
    let began = Instant::now();
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Ready {
        ready: bool,
        hints: Option<bool>,
        longest_ms: Option<u64>,
    }
    while began.elapsed() < START {
        if !process.alive() {
            let line = last_line.lock().unwrap().clone();
            return Err(lost(format!("{family} stopped during startup: {line}")));
        }
        let ready = http
            .get(format!("http://127.0.0.1:{port}/ready"))
            .timeout(Duration::from_secs(2))
            .send()
            .await;
        if let Ok(answer) = ready {
            if let Some(ready) = answer.json::<Ready>().await.ok().filter(|r| r.ready) {
                return Ok(Spawned {
                    process,
                    port,
                    key,
                    last_line,
                    seconds: began.elapsed().as_secs_f64(),
                    hints: ready.hints,
                    longest: ready.longest_ms.map(|ms| ms as f64 / 1000.0),
                });
            }
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    Err(lost(format!(
        "{family} did not answer within {} s",
        START.as_secs()
    )))
}

/// A helper program a stream asks: its process ends with the last reference.
#[derive(Clone)]
pub struct Helper(Arc<HelperProcess>);

struct HelperProcess {
    process: Mutex<Process>,
    port: u16,
    key: String,
}

impl Helper {
    pub fn url(&self, path: &str) -> String {
        format!("http://127.0.0.1:{}{path}", self.0.port)
    }

    pub fn bearer(&self) -> String {
        format!("Bearer {}", self.0.key)
    }

    pub fn alive(&self) -> bool {
        self.0.process.lock().unwrap().alive()
    }
}

/// Starts the voice detector over its file, on the build's library.
pub async fn start_helper(http: &reqwest::Client, binary: &Path, file: &Path) -> Result<Helper> {
    let spawned = spawn(
        http,
        crate::transcribe_host::DETECTOR,
        binary,
        file,
        false,
        None,
    )
    .await?;
    Ok(Helper(Arc::new(HelperProcess {
        process: Mutex::new(spawned.process),
        port: spawned.port,
        key: spawned.key,
    })))
}

/// How strongly the engine favours hint words: the score nemo-speech's
/// guide uses for an RNNT model, whose typical scores are 2 to 3 and which
/// the engine caps at 5.
const BOOST: f64 = 3.0;

/// The engine's `speech_contexts` of hint words: one context of them all.
pub fn speech_contexts(words: &[String]) -> serde_json::Value {
    serde_json::json!([{ "phrases": words, "boost": BOOST }])
}

/// The largest request, in MiB, `serve` is started to take: the engine's
/// own default.
const UPLOAD_MIB: u64 = 512;

/// What a request's form takes beside the sound it carries.
const FORM_BYTES: u64 = 64 * 1024;

/// The transcript of a whole mono 16-bit WAV from the model's engine, which
/// favours the hint words where the request names them. The engine hears
/// a recording whole where one request carries it, its own runner cutting
/// what its model cannot attend to at once, and a longer one in parts the
/// Server cuts at pauses; each part is a segment.
pub async fn transcribe(
    state: &SharedState,
    model: &ModelRecord,
    audio: &crate::uploads::Asset,
    language: Option<&str>,
    translate: bool,
    words: Option<&[String]>,
    aliases: Option<&BTreeMap<String, Vec<String>>>,
) -> Result<crate::render::Made> {
    let mut engine = state.residents.hold(state, model).await?;
    let takes = crate::audio::takes_hints(model);
    let hints = words.filter(|_| takes);
    let spelling = crate::spelling::Spelling::new(words, aliases, !engine.hints.unwrap_or(takes));
    let wav = crate::audio::wav(&audio.path)?;
    let upload = (UPLOAD_MIB * 1024 * 1024 - FORM_BYTES) as f64 / f64::from(wav.rate * 2);
    let longest = engine.longest.map_or(upload, |longest| longest.min(upload));
    let source = audio.path.clone();
    let parts = crate::audio::blocking(move || crate::audio::cut(&source, &wav, longest)).await?;
    let dir = tempfile::Builder::new()
        .prefix("hearthscale-audio-")
        .tempdir()?;
    let mut texts = Vec::with_capacity(parts.len());
    for part in &parts {
        let sound = if part.whole(&wav) {
            audio.path.clone()
        } else {
            let (source, part, file) = (audio.path.clone(), *part, dir.path().join("part.wav"));
            crate::audio::blocking(move || {
                crate::audio::write_part(&source, &wav, &part, &file)?;
                Ok(file)
            })
            .await?
        };
        let text = match heard(state, &engine, &sound, language, translate, hints).await {
            Ok(text) => text,
            Err(e)
                if state
                    .residents
                    .fall_back(state, model, engine.on_device, &e) =>
            {
                tracing::warn!("{} failed on the graphics device: {e:#}", model.id);
                drop(engine);
                engine = state.residents.hold(state, model).await?;
                heard(state, &engine, &sound, language, translate, hints).await?
            }
            Err(e) => return Err(e),
        };
        texts.push(spelling.correct(&text));
    }
    crate::audio::transcript_of(&wav, &parts, texts)
}

/// The words of one WAV file, streamed from disk to the engine.
async fn heard(
    state: &SharedState,
    engine: &Engine,
    sound: &Path,
    language: Option<&str>,
    translate: bool,
    words: Option<&[String]>,
) -> Result<String> {
    let sound = reqwest::multipart::Part::file(sound)
        .await
        .context("reading the recording")?
        .file_name("sound.wav")
        .mime_str("audio/wav")?;
    let mut form = reqwest::multipart::Form::new().part("file", sound);
    if let Some(language) = language.filter(|language| *language != "auto") {
        form = form.text("language", language.to_owned());
    }
    if translate {
        form = form.text("translate", "true");
    }
    if let Some(words) = words {
        form = form.text("speech_contexts", speech_contexts(words).to_string());
    }
    let answer = state
        .loopback
        .post(engine.url("/v1/audio/transcriptions"))
        .header(reqwest::header::AUTHORIZATION, engine.bearer())
        .multipart(form)
        .send()
        .await
        .map_err(|e| lost(format!("the speech engine did not answer: {e}")))?;
    #[derive(Deserialize)]
    struct Text {
        text: String,
    }
    let status = answer.status();
    if !status.is_success() {
        let words = answer.text().await.unwrap_or_default();
        let code = if status == reqwest::StatusCode::CONFLICT {
            crate::transcribe_host::BUSY_CODE
        } else {
            "engine_failed"
        };
        return Err(fail(
            code,
            format!("the speech engine refused the sound: {words}"),
        ));
    }
    let body = answer
        .bytes()
        .await
        .map_err(|e| lost(format!("the speech engine's answer broke off: {e}")))?;
    Ok(serde_json::from_slice::<Text>(&body)?
        .text
        .trim()
        .to_owned())
}
