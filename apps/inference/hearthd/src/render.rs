//! Media jobs run in queue order. Parallel mode preserves text residency;
//! exclusive mode closes admission, waits for active text requests and unloads
//! text models before generation. Every job exposes progress and cancellation.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::contract::ControlEvent;
use crate::state::SharedState;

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
    pub model: String,
    pub prompt: String,
    #[serde(flatten)]
    pub state: JobState,
}

pub struct Job {
    /// Submission order, for the dashboard's list.
    pub submitted: u64,
    pub model: String,
    pub prompt: String,
    pub input: Input,
    pub state: JobState,
    pub output: Option<Vec<u8>>,
    pub cancel: bool,
}

#[derive(Clone)]
pub enum Input {
    Image(ImageInput),
    Music {
        lyrics: String,
        config: crate::music::MusicConfig,
    },
}

#[derive(Clone)]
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

#[derive(Clone, Copy, PartialEq)]
pub enum Gate {
    Open,
    Closing,
    Held,
}

pub struct Renders {
    pub jobs: Mutex<HashMap<String, Job>>,
    pub queue: Mutex<VecDeque<String>>,
    pub gate: Mutex<(Gate, Option<String>)>,
    /// The job and process ID of the running media worker, for cancellation.
    pub child: Mutex<Option<(String, u32)>>,
    pub wake: tokio::sync::Notify,
    stopping: AtomicBool,
    stopped: AtomicBool,
    finished: tokio::sync::Notify,
    counter: std::sync::atomic::AtomicU64,
}

impl Renders {
    pub fn new() -> Renders {
        Renders {
            jobs: Mutex::new(HashMap::new()),
            queue: Mutex::new(VecDeque::new()),
            gate: Mutex::new((Gate::Open, None)),
            child: Mutex::new(None),
            wake: tokio::sync::Notify::new(),
            stopping: AtomicBool::new(false),
            stopped: AtomicBool::new(false),
            finished: tokio::sync::Notify::new(),
            counter: std::sync::atomic::AtomicU64::new(0),
        }
    }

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
        drop(jobs);
        if running {
            if let Some((job, pid)) = self.child.lock().unwrap().as_ref() {
                if job == id {
                    crate::supervise::kill(*pid);
                }
            }
        } else {
            self.queue.lock().unwrap().retain(|q| q != id);
            self.set(id, JobState::Cancelled);
        }
        Some(true)
    }

    pub fn progress(&self, state: &SharedState, id: &str, progress: f64) {
        self.set(id, JobState::Running { progress });
        announce(state, id);
    }

    fn set(&self, id: &str, state: JobState) {
        if let Some(job) = self.jobs.lock().unwrap().get_mut(id) {
            job.state = state;
        }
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

/// Requests streaming through the text runtime right now.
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
                .any(|model| model.id == **id && model.engine == "llama.cpp")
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
        if state
            .renders
            .jobs
            .lock()
            .unwrap()
            .get(&id)
            .is_some_and(|j| j.cancel)
        {
            state.renders.set(&id, JobState::Cancelled);
            announce(&state, &id);
            continue;
        }

        let exclusive =
            state.settings.read().unwrap().render_mode == crate::settings::RenderMode::Exclusive;
        if exclusive {
            {
                let _plan = state.residency.lock().await;
                *state.renders.gate.lock().unwrap() = (Gate::Closing, Some(id.clone()));
            }
            let bound = Duration::from_secs(state.settings.read().unwrap().render_gate_seconds);
            let since = Instant::now();
            while turns_running(&state) > 0
                && since.elapsed() < bound
                && !state
                    .renders
                    .jobs
                    .lock()
                    .unwrap()
                    .get(&id)
                    .is_some_and(|j| j.cancel)
            {
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
            if state
                .renders
                .jobs
                .lock()
                .unwrap()
                .get(&id)
                .is_some_and(|j| j.cancel)
            {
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
        state.renders.set(&id, JobState::Running { progress: 0.0 });
        announce(&state, &id);
        if state
            .renders
            .jobs
            .lock()
            .unwrap()
            .get(&id)
            .is_some_and(|j| j.cancel)
        {
            state.renders.set(&id, JobState::Cancelled);
            *state.renders.gate.lock().unwrap() = (Gate::Open, None);
            announce(&state, &id);
            continue;
        }

        tracing::info!(job_id = id, "Media worker started; loading model weights");
        let outcome = run(&state, &id).await;
        *state.renders.child.lock().unwrap() = None;
        let cancelled = state
            .renders
            .jobs
            .lock()
            .unwrap()
            .get(&id)
            .is_some_and(|j| j.cancel);
        let final_state = match outcome {
            _ if cancelled => JobState::Cancelled,
            Ok(output) => {
                if let Some(job) = state.renders.jobs.lock().unwrap().get_mut(&id) {
                    job.output = Some(output);
                }
                JobState::Done
            }
            Err(e) => JobState::Failed {
                error: format!("{e:#}"),
            },
        };
        let outcome = match &final_state {
            JobState::Done => "completed",
            JobState::Cancelled => "cancelled",
            JobState::Failed { .. } => "failed",
            _ => unreachable!("the media worker must finish with a terminal state"),
        };
        tracing::info!(job_id = id, outcome, "Media worker finished");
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
        let jobs = state.renders.jobs.lock().unwrap();
        let job = jobs
            .get(id)
            .ok_or_else(|| anyhow::anyhow!("job {id} is gone"))?;
        (job.model.clone(), job.prompt.clone(), job.input.clone())
    };
    let input = match input {
        Input::Music { lyrics, config } => {
            return crate::music::generate(state, id, &model, prompt, lyrics, config).await
        }
        Input::Image(input) => input,
    };
    let ImageInput {
        negative,
        width,
        height,
        steps,
        seed,
        cfg_scale,
        sampler,
        scheduler,
        offload_to_cpu,
        clip_on_cpu,
        vae_on_cpu,
        vae_tiling,
    } = input;
    let record = state
        .model(&model)
        .ok_or_else(|| crate::fail::fail("model_unknown", format!("no model named {model}")))?;
    let weights = crate::library::weights_path(&record)
        .filter(|p| p.exists())
        .ok_or_else(|| {
            crate::fail::fail("model_unavailable", format!("{model} is not downloaded"))
        })?;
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
        negative,
        width,
        height,
        steps,
        seed,
        cfg_scale,
        sampler,
        scheduler,
        offload_to_cpu,
        clip_on_cpu,
        vae_on_cpu,
        vae_tiling,
    };
    let spawned = state.clone();
    let progressed = state.clone();
    let job_id = id.to_string();
    let spawned_job_id = job_id.clone();
    tokio::task::spawn_blocking(move || {
        crate::sd::generate(
            args,
            |pid| {
                *spawned.renders.child.lock().unwrap() = Some((spawned_job_id.clone(), pid));
                if spawned
                    .renders
                    .jobs
                    .lock()
                    .unwrap()
                    .get(&spawned_job_id)
                    .is_some_and(|job| job.cancel)
                {
                    crate::supervise::kill(pid);
                }
            },
            |progress| {
                progressed
                    .renders
                    .set(&job_id, JobState::Running { progress });
                announce(&progressed, &job_id);
            },
        )
    })
    .await?
}
