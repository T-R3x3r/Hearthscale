//! Media jobs run in queue order on two lanes: images and music compute on
//! a graphics device, speech and transcription on the CPU, one job at a
//! time on each lane. Before a job starts, the memory broker gives it a
//! budget beside the loaded models, unloading idle ones or waiting for busy
//! ones; one-at-a-time mode instead closes admission, waits for active text
//! requests and unloads every text model before an image or music job.
//! Every job exposes progress and cancellation, and hands its output over
//! once.

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use anyhow::Context;
use serde::Serialize;

use crate::contract::ControlEvent;
use crate::fail::fail;
use crate::state::SharedState;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Image,
    Music,
    Speech,
    Transcription,
}

impl Kind {
    /// The content type of the job's output.
    pub fn media_type(self) -> &'static str {
        match self {
            Kind::Image => "image/png",
            Kind::Music | Kind::Speech => "audio/wav",
            Kind::Transcription => "text/plain; charset=utf-8",
        }
    }

    /// The kind as the contract names it.
    pub fn name(self) -> &'static str {
        match self {
            Kind::Image => "image",
            Kind::Music => "music",
            Kind::Speech => "speech",
            Kind::Transcription => "transcription",
        }
    }

    fn lane(self) -> Lane {
        match self {
            Kind::Image | Kind::Music => Lane::Device,
            Kind::Speech | Kind::Transcription => Lane::Cpu,
        }
    }
}

/// The worker a job runs on.
#[derive(Clone, Copy, PartialEq)]
pub enum Lane {
    /// Image and music jobs, which compute on a graphics device.
    Device = 0,
    /// Speech and transcription, which run on the CPU.
    Cpu = 1,
}

#[derive(Clone, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum JobState {
    Queued,
    /// At the head of its lane, held back for this reason: busy models
    /// hold the memory it needs, or turns are still running before a job
    /// that runs one at a time.
    Waiting {
        reason: String,
    },
    Running {
        progress: f64,
    },
    Done,
    Cancelled,
    Failed {
        error: String,
    },
}

impl JobState {
    pub fn ended(&self) -> bool {
        matches!(
            self,
            JobState::Done | JobState::Cancelled | JobState::Failed { .. }
        )
    }
}

/// A job as the dashboard lists it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderRow {
    pub job_id: String,
    pub kind: Kind,
    pub model: String,
    pub prompt: String,
    #[serde(flatten)]
    pub state: JobState,
}

pub struct Job {
    /// Submission order, for the dashboard's list.
    submitted: u64,
    pub kind: Kind,
    pub model: String,
    /// The prompt of an image or music job, the text of a speech job, and
    /// the length of a transcription job's audio.
    pub prompt: String,
    /// Taken by the worker when the job starts.
    input: Option<Input>,
    pub state: JobState,
    pub output: Option<Vec<u8>>,
    cancel: bool,
}

impl Job {
    pub fn new(model: String, prompt: String, input: Input) -> Self {
        Self {
            submitted: 0,
            kind: match input {
                Input::Image(_) => Kind::Image,
                Input::Music { .. } => Kind::Music,
                Input::Speech { .. } => Kind::Speech,
                Input::Transcription { .. } => Kind::Transcription,
            },
            model,
            prompt,
            input: Some(input),
            state: JobState::Queued,
            output: None,
            cancel: false,
        }
    }
}

pub enum Input {
    Image(ImageInput),
    Music {
        lyrics: String,
        config: crate::music::MusicConfig,
    },
    Speech {
        config: crate::model_settings::AudioConfig,
    },
    Transcription {
        wav: Vec<u8>,
        config: crate::model_settings::AudioConfig,
    },
}

pub struct ImageInput {
    pub negative: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub seed: i64,
    pub cfg_scale: Option<f64>,
    pub sampler: Option<String>,
    pub scheduler: Option<String>,
    pub offload_to_cpu: bool,
    pub clip_on_cpu: bool,
    pub vae_on_cpu: bool,
    pub vae_tiling: bool,
}

#[derive(Clone, Copy, Default, PartialEq)]
pub enum Gate {
    #[default]
    Open,
    Closing,
    Held,
}

#[derive(Default)]
pub struct Renders {
    pub jobs: Mutex<HashMap<String, Job>>,
    pub queue: Mutex<VecDeque<String>>,
    pub gate: Mutex<(Gate, Option<String>)>,
    /// Woken when a job for a lane arrives, by lane.
    wake: [tokio::sync::Notify; 2],
    stopping: AtomicBool,
    /// Workers still running.
    workers: std::sync::atomic::AtomicUsize,
    finished: tokio::sync::Notify,
    counter: std::sync::atomic::AtomicU64,
}

impl Renders {
    pub fn submit(&self, mut job: Job) -> anyhow::Result<String> {
        let mut jobs = self.jobs.lock().unwrap();
        if self.stopping.load(Ordering::Acquire) {
            return Err(crate::fail::fail(
                "no_capacity",
                "Media workers are shutting down",
            ));
        }
        let id = hex::encode(rand::random::<[u8; 8]>());
        job.submitted = self
            .counter
            .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let lane = job.kind.lane();
        jobs.insert(id.clone(), job);
        self.queue.lock().unwrap().push_back(id.clone());
        self.wake[lane as usize].notify_one();
        Ok(id)
    }

    pub async fn shutdown(&self) {
        let active: Vec<String> = {
            let jobs = self.jobs.lock().unwrap();
            self.stopping.store(true, Ordering::Release);
            jobs.iter()
                .filter(|(_, job)| !job.state.ended())
                .map(|(id, _)| id.clone())
                .collect()
        };
        for id in active {
            self.cancel(&id);
        }
        for wake in &self.wake {
            wake.notify_one();
        }
        let finished = async {
            loop {
                let notified = self.finished.notified();
                if self.workers.load(Ordering::Acquire) == 0 {
                    break;
                }
                notified.await;
            }
        };
        if tokio::time::timeout(Duration::from_secs(10), finished)
            .await
            .is_err()
        {
            tracing::error!("media workers did not exit within ten seconds of shutdown");
        }
    }

    /// The gate as a turn sees it: open, or the job holding or closing it
    /// with its progress.
    pub fn holder(&self) -> Option<(String, JobState)> {
        let (gate, job) = self.gate.lock().unwrap().clone();
        if gate == Gate::Open {
            return None;
        }
        let id = job?;
        let state = self
            .jobs
            .lock()
            .unwrap()
            .get(&id)
            .map(|j| j.state.clone())?;
        Some((id, state))
    }

    /// Every job that has not ended, in submission order.
    pub fn active(&self) -> Vec<RenderRow> {
        let jobs = self.jobs.lock().unwrap();
        let mut rows: Vec<(u64, RenderRow)> = jobs
            .iter()
            .filter(|(_, j)| !j.state.ended())
            .map(|(id, j)| {
                (
                    j.submitted,
                    RenderRow {
                        job_id: id.clone(),
                        kind: j.kind,
                        model: j.model.clone(),
                        prompt: j.prompt.clone(),
                        state: j.state.clone(),
                    },
                )
            })
            .collect();
        rows.sort_by_key(|(at, _)| *at);
        rows.into_iter().map(|(_, row)| row).collect()
    }

    /// None for an unknown job, false for one that had already ended.
    pub fn cancel(&self, id: &str) -> Option<bool> {
        let mut jobs = self.jobs.lock().unwrap();
        let job = jobs.get_mut(id)?;
        if job.state.ended() {
            return Some(false);
        }
        job.cancel = true;
        let running = matches!(job.state, JobState::Running { .. });
        if !running {
            job.input = None;
        }
        drop(jobs);
        if !running {
            self.queue.lock().unwrap().retain(|q| q != id);
            self.set(id, JobState::Cancelled);
        }
        Some(true)
    }

    pub fn progress(&self, state: &SharedState, id: &str, progress: f64) {
        self.set(id, JobState::Running { progress });
        announce(state, id);
    }

    /// Whether the job's cancel has been asked for.
    pub fn cancelled(&self, id: &str) -> bool {
        self.jobs
            .lock()
            .unwrap()
            .get(id)
            .is_some_and(|job| job.cancel)
    }

    fn set(&self, id: &str, state: JobState) {
        if let Some(job) = self.jobs.lock().unwrap().get_mut(id) {
            job.state = state;
        }
    }
}

/// Cancels a job whose caller went away before it ended.
struct Pending {
    state: SharedState,
    id: String,
}

impl Drop for Pending {
    fn drop(&mut self) {
        self.state.renders.cancel(&self.id);
    }
}

/// Waits for a queued job to end and answers its output, for a route that
/// answers the output in its own response. A caller that goes away
/// cancels the job.
pub async fn output(state: &SharedState, id: String) -> anyhow::Result<Vec<u8>> {
    let pending = Pending {
        state: state.clone(),
        id,
    };
    loop {
        {
            let mut jobs = state.renders.jobs.lock().unwrap();
            let job = jobs
                .get_mut(&pending.id)
                .context("the media job disappeared")?;
            match &job.state {
                JobState::Done => {
                    return job
                        .output
                        .take()
                        .context("the media job finished without output")
                }
                JobState::Failed { error } => return Err(fail("engine_failed", error.clone())),
                JobState::Cancelled => {
                    return Err(fail("cancelled", "the media job was cancelled"))
                }
                _ => {}
            }
        }
        tokio::time::sleep(Duration::from_millis(150)).await;
    }
}

fn announce(state: &SharedState, id: &str) {
    let job_state = state
        .renders
        .jobs
        .lock()
        .unwrap()
        .get(id)
        .map(|j| j.state.clone());
    if let Some(job_state) = job_state {
        state.events.control(ControlEvent::RenderProgress {
            job_id: id.to_string(),
            state: job_state,
        });
    }
}

/// Requests streaming through a language runtime right now.
fn turns_running(state: &SharedState) -> u32 {
    let models = state.models();
    state
        .runtime
        .lock()
        .unwrap()
        .iter()
        .filter(|(id, _)| {
            models
                .iter()
                .any(|model| model.id == **id && crate::library::text_role(&model.role))
        })
        .map(|(_, r)| r.active)
        .sum()
}

/// One lane's worker: its jobs one at a time, in queue order.
pub async fn worker(state: SharedState, lane: Lane) {
    state.renders.workers.fetch_add(1, Ordering::AcqRel);
    loop {
        if state.renders.stopping.load(Ordering::Acquire) {
            break;
        }
        let next = {
            let jobs = state.renders.jobs.lock().unwrap();
            let mut queue = state.renders.queue.lock().unwrap();
            let at = queue
                .iter()
                .position(|id| jobs.get(id).is_some_and(|job| job.kind.lane() == lane));
            at.and_then(|at| queue.remove(at))
        };
        let Some(id) = next else {
            state.renders.wake[lane as usize].notified().await;
            continue;
        };
        if state.renders.cancelled(&id) {
            state.renders.set(&id, JobState::Cancelled);
            announce(&state, &id);
            continue;
        }

        let exclusive = lane == Lane::Device
            && state.settings.read().unwrap().render_mode == crate::settings::RenderMode::Exclusive;
        let budget = if exclusive {
            match one_at_a_time(&state, &id).await {
                Admitted::Yes => BTreeMap::new(),
                Admitted::Later => continue,
                Admitted::Ended => {
                    *state.renders.gate.lock().unwrap() = (Gate::Open, None);
                    announce(&state, &id);
                    continue;
                }
            }
        } else {
            match reserve(&state, &id).await {
                Ok(Some(budget)) => budget,
                Ok(None) => {
                    state.renders.set(&id, JobState::Cancelled);
                    announce(&state, &id);
                    continue;
                }
                Err(e) => {
                    state.renders.set(
                        &id,
                        JobState::Failed {
                            error: crate::fail::message(&e),
                        },
                    );
                    announce(&state, &id);
                    continue;
                }
            }
        };
        state.renders.progress(&state, &id, 0.0);
        if state.renders.cancelled(&id) {
            state.release_job(&id);
            state.renders.set(&id, JobState::Cancelled);
            *state.renders.gate.lock().unwrap() = (Gate::Open, None);
            announce(&state, &id);
            continue;
        }

        tracing::info!(job_id = id, "Media worker started; loading model weights");
        let budget_mib = budget.values().next().copied();
        let started = Instant::now();
        let outcome = run(&state, &id, budget).await;
        let seconds = started.elapsed().as_secs_f64();
        state.release_job(&id);
        let final_state = match outcome {
            _ if state.renders.cancelled(&id) => JobState::Cancelled,
            Ok(output) => {
                if let Some(job) = state.renders.jobs.lock().unwrap().get_mut(&id) {
                    job.output = Some(output);
                }
                JobState::Done
            }
            Err(e) => JobState::Failed {
                error: crate::fail::message(&e),
            },
        };
        if !matches!(final_state, JobState::Cancelled) {
            let (kind, model) = {
                let jobs = state.renders.jobs.lock().unwrap();
                let job = jobs.get(&id);
                (
                    job.map_or("", |j| j.kind.name()),
                    job.map(|j| j.model.clone()).unwrap_or_default(),
                )
            };
            crate::measurements::append(&crate::measurements::Record::Job {
                at: crate::clock::unix_now(),
                job: kind.to_owned(),
                model,
                seconds,
                ok: matches!(final_state, JobState::Done),
                budget_mib,
            });
        }
        match &final_state {
            JobState::Done => tracing::info!(job_id = id, "Media worker finished"),
            JobState::Cancelled => tracing::info!(job_id = id, "Media worker cancelled"),
            JobState::Failed { error } => {
                tracing::error!(job_id = id, error, "Media worker failed")
            }
            _ => unreachable!("the media worker must finish with a terminal state"),
        }
        state.renders.set(&id, final_state);
        if exclusive {
            *state.renders.gate.lock().unwrap() = (Gate::Open, None);
        }
        announce(&state, &id);
    }
    if lane == Lane::Device {
        *state.renders.gate.lock().unwrap() = (Gate::Open, None);
    }
    state.renders.workers.fetch_sub(1, Ordering::AcqRel);
    state.renders.finished.notify_one();
}

/// How a one-at-a-time job's wait for the device ended.
enum Admitted {
    /// The job holds the device and every text model has unloaded.
    Yes,
    /// Turns still run past the wait; the job went back to the head of the
    /// queue.
    Later,
    /// The job was cancelled, or releasing the text models failed; its
    /// state says which.
    Ended,
}

/// One-at-a-time mode: closes admission, waits for the running text turns
/// up to the gate's time, then unloads every text model.
async fn one_at_a_time(state: &SharedState, id: &str) -> Admitted {
    {
        let _plan = state.residency.lock().await;
        *state.renders.gate.lock().unwrap() = (Gate::Closing, Some(id.to_owned()));
    }
    let bound = Duration::from_secs(state.settings.read().unwrap().render_gate_seconds);
    let since = Instant::now();
    while turns_running(state) > 0 && since.elapsed() < bound && !state.renders.cancelled(id) {
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    if state.renders.cancelled(id) {
        state.renders.set(id, JobState::Cancelled);
        return Admitted::Ended;
    }
    let running = turns_running(state);
    if running > 0 {
        *state.renders.gate.lock().unwrap() = (Gate::Open, None);
        state.renders.set(
            id,
            JobState::Waiting {
                reason: format!(
                    "Waiting for {running} running turn{} to finish",
                    if running == 1 { "" } else { "s" }
                ),
            },
        );
        announce(state, id);
        state
            .renders
            .queue
            .lock()
            .unwrap()
            .push_front(id.to_owned());
        tokio::time::sleep(Duration::from_secs(5)).await;
        return Admitted::Later;
    }
    *state.renders.gate.lock().unwrap() = (Gate::Held, Some(id.to_owned()));
    if let Err(error) = state.unload_all().await {
        state.renders.set(
            id,
            JobState::Failed {
                error: format!("Releasing text models for generation failed: {error:#}"),
            },
        );
        return Admitted::Ended;
    }
    Admitted::Yes
}

/// Asks the memory broker for the job's budget, waiting while busy models
/// hold what it needs. None once the job is cancelled while it waits.
async fn reserve(state: &SharedState, id: &str) -> anyhow::Result<Option<BTreeMap<String, u64>>> {
    let (need, name) = need(state, id)?;
    loop {
        if state.renders.cancelled(id) {
            return Ok(None);
        }
        let freed = state.memory_freed();
        match state.reserve_job(id, &name, &need).await? {
            crate::state::Reservation::Granted(budget) => return Ok(Some(budget)),
            crate::state::Reservation::Wait(reason) => {
                let changed = !matches!(
                    state.renders.jobs.lock().unwrap().get(id).map(|job| &job.state),
                    Some(JobState::Waiting { reason: shown }) if *shown == reason
                );
                if changed {
                    state.journal.note(format!("{name}: {reason}."));
                    state.renders.set(id, JobState::Waiting { reason });
                    announce(state, id);
                }
                let _ = tokio::time::timeout(Duration::from_secs(5), freed).await;
            }
        }
    }
}

/// Graphics memory stable-diffusion.cpp keeps free beside the weights on
/// its compute device, as its own automatic placement reserves it: 2 GiB
/// of compute buffers for the diffusion model and text encoders, and 512
/// MiB of scratch. Below it the device cannot compute the image.
const IMAGE_COMPUTE_MIB: u64 = 2560;

/// Graphics memory the music worker takes beside its weights: PyTorch's
/// CUDA context and the activations of one component at a time.
const MUSIC_COMPUTE_MIB: u64 = 1536;

/// The least graphics memory the music worker can run with: leaf by leaf,
/// its heaviest component streams through this much.
const MUSIC_FLOOR_MIB: u64 = 2048;

/// What a job needs, as the broker weighs it, and the name its decisions
/// carry. An image or music job computes on the first graphics device the
/// text runtime lists; speech and transcription need system memory only.
fn need(state: &SharedState, id: &str) -> anyhow::Result<(crate::memory::Need, String)> {
    let (kind, model) = {
        let jobs = state.renders.jobs.lock().unwrap();
        let job = jobs
            .get(id)
            .ok_or_else(|| anyhow::anyhow!("job {id} is gone"))?;
        (job.kind, job.model.clone())
    };
    let record = state
        .model(&model)
        .ok_or_else(|| fail("model_unknown", format!("no model named {model}")))?;
    let weights_mib = record.files.iter().map(|file| file.size_bytes).sum::<u64>() / (1024 * 1024);
    let device = state
        .engines
        .lock()
        .unwrap()
        .devices
        .iter()
        .find(|device| !device.id.starts_with("CPU"))
        .map(|device| device.id.clone());
    let on_device = |compute: u64, floor: u64| {
        let (devices, floors) = match &device {
            Some(device) => (
                BTreeMap::from([(device.clone(), weights_mib + compute)]),
                BTreeMap::from([(device.clone(), floor)]),
            ),
            None => (BTreeMap::new(), BTreeMap::new()),
        };
        crate::memory::Need {
            devices,
            host_mib: 512,
            growth_mib: 0,
            weights_mib,
            floor: floors,
        }
    };
    let need = match kind {
        Kind::Image => on_device(IMAGE_COMPUTE_MIB, IMAGE_COMPUTE_MIB),
        Kind::Music => on_device(MUSIC_COMPUTE_MIB, MUSIC_FLOOR_MIB),
        // A CPU runtime holds its weights and about as much again in
        // buffers.
        Kind::Speech | Kind::Transcription => crate::memory::Need {
            devices: BTreeMap::new(),
            host_mib: weights_mib * 2 + 256,
            growth_mib: 0,
            weights_mib,
            floor: BTreeMap::new(),
        },
    };
    Ok((need, record.name))
}

async fn run(
    state: &SharedState,
    id: &str,
    budget: BTreeMap<String, u64>,
) -> anyhow::Result<Vec<u8>> {
    let (model, prompt, input) = {
        let mut jobs = state.renders.jobs.lock().unwrap();
        let job = jobs
            .get_mut(id)
            .ok_or_else(|| anyhow::anyhow!("job {id} is gone"))?;
        let input = job
            .input
            .take()
            .ok_or_else(|| anyhow::anyhow!("job {id} has already run"))?;
        (job.model.clone(), job.prompt.clone(), input)
    };
    // One-at-a-time mode gives a job the whole device, and no budget.
    let budget_mib = budget.values().next().copied();
    match input {
        Input::Image(input) => image(state, id, &model, prompt, input, budget_mib).await,
        Input::Music { lyrics, config } => {
            crate::music::generate(state, id, &model, prompt, lyrics, config, budget_mib).await
        }
        Input::Speech { config } => crate::audio::speak(state, id, &model, prompt, config).await,
        Input::Transcription { wav, config } => {
            crate::audio::transcribe(state, id, &model, wav, config).await
        }
    }
}

async fn image(
    state: &SharedState,
    id: &str,
    model: &str,
    prompt: String,
    input: ImageInput,
    budget_mib: Option<u64>,
) -> anyhow::Result<Vec<u8>> {
    let record = state
        .model(model)
        .ok_or_else(|| fail("model_unknown", format!("no model named {model}")))?;
    let weights = crate::library::weights_path(&record)
        .filter(|p| p.exists())
        .ok_or_else(|| fail("model_unavailable", format!("{model} is not downloaded")))?;
    let exe = state
        .engines
        .lock()
        .unwrap()
        .selected_binary("stable-diffusion.cpp")?;
    let args = crate::sd::RenderArgs {
        exe,
        weights,
        files: record
            .files
            .iter()
            .map(|file| {
                (
                    file.part.clone(),
                    crate::library::file_path(&record.id, file),
                )
            })
            .collect(),
        prompt,
        input,
        budget_mib,
    };
    let state = state.clone();
    let id = id.to_string();
    tokio::task::spawn_blocking(move || {
        crate::sd::generate(
            args,
            || state.renders.cancelled(&id),
            |progress| state.renders.progress(&state, &id, progress),
        )
    })
    .await?
}
