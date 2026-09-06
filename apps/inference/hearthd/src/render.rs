//! Renders are queued background jobs, one at a time. A job reaching the
//! head of the queue closes the device gate — no new turn is admitted —
//! and waits for the turns already running, bounded by the render gate
//! setting; at the bound it steps back to the queue as `waiting` and the
//! gate reopens, so it never pre-empts and cannot starve. Once it holds
//! the device every resident model is unloaded, `sd-cli` runs with its
//! progress on the event stream, and the gate reopens when it ends; the
//! next turn reloads its model.

use std::collections::{HashMap, VecDeque};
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
    Waiting { running: u32 },
    Running { progress: f64 },
    Done,
    Cancelled,
    Failed { error: String },
}

impl JobState {
    pub fn ended(&self) -> bool {
        matches!(self, JobState::Done | JobState::Cancelled | JobState::Failed { .. })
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
    pub negative: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub seed: i64,
    pub state: JobState,
    pub png: Option<Vec<u8>>,
    pub cancel: bool,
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
    /// The pid of the running `sd-cli`, for a cancel.
    pub child: Mutex<Option<u32>>,
    pub wake: tokio::sync::Notify,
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
            counter: std::sync::atomic::AtomicU64::new(0),
        }
    }

    pub fn submit(&self, mut job: Job) -> String {
        let id = hex::encode(rand::random::<[u8; 8]>());
        job.submitted = self.counter.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        self.jobs.lock().unwrap().insert(id.clone(), job);
        self.queue.lock().unwrap().push_back(id.clone());
        self.wake.notify_one();
        id
    }

    /// The gate as a turn sees it: open, or the job holding or closing it
    /// with its progress.
    pub fn holder(&self) -> Option<(String, JobState)> {
        let (gate, job) = self.gate.lock().unwrap().clone();
        if gate == Gate::Open {
            return None;
        }
        let id = job?;
        let state = self.jobs.lock().unwrap().get(&id).map(|j| j.state.clone())?;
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
            if let Some(pid) = *self.child.lock().unwrap() {
                kill(pid);
            }
        } else {
            self.queue.lock().unwrap().retain(|q| q != id);
            self.set(id, JobState::Cancelled);
        }
        Some(true)
    }

    fn set(&self, id: &str, state: JobState) {
        if let Some(job) = self.jobs.lock().unwrap().get_mut(id) {
            job.state = state;
        }
    }
}

fn kill(pid: u32) {
    #[cfg(windows)]
    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/PID", &pid.to_string()])
        .output();
    #[cfg(not(windows))]
    let _ = std::process::Command::new("kill")
        .args(["-9", &pid.to_string()])
        .output();
}

fn announce(state: &SharedState, id: &str) {
    let job_state = state.renders.jobs.lock().unwrap().get(id).map(|j| j.state.clone());
    if let Some(job_state) = job_state {
        state.events.control(ControlEvent::RenderProgress {
            job_id: id.to_string(),
            state: job_state,
        });
    }
}

/// Requests streaming through any model right now.
fn turns_running(state: &SharedState) -> u32 {
    state.runtime.lock().unwrap().values().map(|r| r.active).sum()
}

/// The worker: one job at a time, in queue order.
pub async fn worker(state: SharedState) {
    loop {
        let next = state.renders.queue.lock().unwrap().pop_front();
        let Some(id) = next else {
            state.renders.wake.notified().await;
            continue;
        };
        if state.renders.jobs.lock().unwrap().get(&id).is_some_and(|j| j.cancel) {
            state.renders.set(&id, JobState::Cancelled);
            announce(&state, &id);
            continue;
        }

        // Closing: no new turn is admitted while the running ones finish.
        *state.renders.gate.lock().unwrap() = (Gate::Closing, Some(id.clone()));
        let bound = Duration::from_secs(state.settings.read().unwrap().render_gate_seconds);
        let since = Instant::now();
        while turns_running(&state) > 0 && since.elapsed() < bound {
            tokio::time::sleep(Duration::from_millis(250)).await;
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
        state.renders.set(&id, JobState::Running { progress: 0.0 });
        announce(&state, &id);
        state.unload_all().await;

        let outcome = run(&state, &id).await;
        *state.renders.child.lock().unwrap() = None;
        let cancelled = state.renders.jobs.lock().unwrap().get(&id).is_some_and(|j| j.cancel);
        let final_state = match outcome {
            _ if cancelled => JobState::Cancelled,
            Ok(png) => {
                if let Some(job) = state.renders.jobs.lock().unwrap().get_mut(&id) {
                    job.png = Some(png);
                }
                JobState::Done
            }
            Err(e) => JobState::Failed {
                error: format!("{e:#}"),
            },
        };
        state.renders.set(&id, final_state);
        *state.renders.gate.lock().unwrap() = (Gate::Open, None);
        announce(&state, &id);
    }
}

async fn run(state: &SharedState, id: &str) -> anyhow::Result<Vec<u8>> {
    let (model, prompt, negative, width, height, steps, seed) = {
        let jobs = state.renders.jobs.lock().unwrap();
        let job = jobs.get(id).ok_or_else(|| anyhow::anyhow!("job {id} is gone"))?;
        (
            job.model.clone(),
            job.prompt.clone(),
            job.negative.clone(),
            job.width,
            job.height,
            job.steps,
            job.seed,
        )
    };
    let record = state
        .model(&model)
        .ok_or_else(|| crate::fail::fail("model_unknown", format!("no model named {model}")))?;
    let weights = crate::library::weights_path(&record)
        .filter(|p| p.exists())
        .ok_or_else(|| crate::fail::fail("model_unavailable", format!("{model} is not downloaded")))?;
    let exe = state.engines.lock().unwrap().selected_binary("stable-diffusion.cpp")?;
    let args = crate::sd::RenderArgs {
        exe,
        weights,
        prompt,
        negative,
        width,
        height,
        steps,
        seed,
    };
    let spawned = state.clone();
    let progressed = state.clone();
    let job_id = id.to_string();
    tokio::task::spawn_blocking(move || {
        crate::sd::generate(
            args,
            |pid| *spawned.renders.child.lock().unwrap() = Some(pid),
            |progress| {
                progressed.renders.set(&job_id, JobState::Running { progress });
                announce(&progressed, &job_id);
            },
        )
    })
    .await?
}
