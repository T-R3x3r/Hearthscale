//! Media jobs run in queue order: images, music, speech and transcription.
//! An image or a music job holds the device the text models share:
//! parallel mode preserves text residency; exclusive mode closes admission,
//! waits for active text requests and unloads text models before
//! generation. Speech and transcription run on the CPU and leave admission
//! open. Every job exposes progress and cancellation, and hands its output
//! over once.

use std::collections::{HashMap, VecDeque};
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

    fn holds_device(self) -> bool {
        matches!(self, Kind::Image | Kind::Music)
    }
}

#[derive(Clone, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum JobState {
    Queued,
    /// At the head, stepped back because turns were still running.
    Waiting {
        running: u32,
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
    pub wake: tokio::sync::Notify,
    stopping: AtomicBool,
    stopped: AtomicBool,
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
        jobs.insert(id.clone(), job);
        self.queue.lock().unwrap().push_back(id.clone());
        self.wake.notify_one();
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
        self.wake.notify_one();
        let finished = async {
            loop {
                let notified = self.finished.notified();
                if self.stopped.load(Ordering::Acquire) {
                    break;
                }
                notified.await;
            }
        };
        if tokio::time::timeout(Duration::from_secs(10), finished)
            .await
            .is_err()
        {
            tracing::error!("media worker did not exit within ten seconds of shutdown");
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

/// The worker: one job at a time, in queue order.
pub async fn worker(state: SharedState) {
    loop {
        if state.renders.stopping.load(Ordering::Acquire) {
            break;
        }
        let next = state.renders.queue.lock().unwrap().pop_front();
        let Some(id) = next else {
            state.renders.wake.notified().await;
            continue;
        };
        if state.renders.cancelled(&id) {
            state.renders.set(&id, JobState::Cancelled);
            announce(&state, &id);
            continue;
        }

        let holds_device = state
            .renders
            .jobs
            .lock()
            .unwrap()
            .get(&id)
            .is_some_and(|job| job.kind.holds_device());
        let exclusive = holds_device
            && state.settings.read().unwrap().render_mode == crate::settings::RenderMode::Exclusive;
        if exclusive {
            {
                let _plan = state.residency.lock().await;
                *state.renders.gate.lock().unwrap() = (Gate::Closing, Some(id.clone()));
            }
            let bound = Duration::from_secs(state.settings.read().unwrap().render_gate_seconds);
            let since = Instant::now();
            while turns_running(&state) > 0
                && since.elapsed() < bound
                && !state.renders.cancelled(&id)
            {
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
            if state.renders.cancelled(&id) {
                state.renders.set(&id, JobState::Cancelled);
                *state.renders.gate.lock().unwrap() = (Gate::Open, None);
                announce(&state, &id);
                continue;
            }
            let running = turns_running(&state);
            if running > 0 {
                *state.renders.gate.lock().unwrap() = (Gate::Open, None);
                state.renders.set(&id, JobState::Waiting { running });
                announce(&state, &id);
                state.renders.queue.lock().unwrap().push_front(id.clone());
                tokio::time::sleep(Duration::from_secs(5)).await;
                continue;
            }

            *state.renders.gate.lock().unwrap() = (Gate::Held, Some(id.clone()));
            if let Err(error) = state.unload_all().await {
                state.renders.set(
                    &id,
                    JobState::Failed {
                        error: format!("Releasing text models for generation failed: {error:#}"),
                    },
                );
                *state.renders.gate.lock().unwrap() = (Gate::Open, None);
                announce(&state, &id);
                continue;
            }
        }
        state.renders.progress(&state, &id, 0.0);
        if state.renders.cancelled(&id) {
            state.renders.set(&id, JobState::Cancelled);
            *state.renders.gate.lock().unwrap() = (Gate::Open, None);
            announce(&state, &id);
            continue;
        }

        tracing::info!(job_id = id, "Media worker started; loading model weights");
        let outcome = run(&state, &id).await;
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
        match &final_state {
            JobState::Done => tracing::info!(job_id = id, "Media worker finished"),
            JobState::Cancelled => tracing::info!(job_id = id, "Media worker cancelled"),
            JobState::Failed { error } => {
                tracing::error!(job_id = id, error, "Media worker failed")
            }
            _ => unreachable!("the media worker must finish with a terminal state"),
        }
        state.renders.set(&id, final_state);
        *state.renders.gate.lock().unwrap() = (Gate::Open, None);
        announce(&state, &id);
    }
    *state.renders.gate.lock().unwrap() = (Gate::Open, None);
    state.renders.stopped.store(true, Ordering::Release);
    state.renders.finished.notify_one();
}

async fn run(state: &SharedState, id: &str) -> anyhow::Result<Vec<u8>> {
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
    match input {
        Input::Image(input) => image(state, id, &model, prompt, input).await,
        Input::Music { lyrics, config } => {
            crate::music::generate(state, id, &model, prompt, lyrics, config).await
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
