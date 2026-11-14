//! Media jobs run on two lanes: images, video, music, separation and
//! upscaling compute on a graphics device, speech, transcription and diarization on
//! the CPU, one job at a time on each
//! lane, the interactive jobs a person waits on before the batch, each
//! class in queue order. Before a job starts, the memory broker gives it a
//! budget beside the loaded models, unloading idle ones or waiting for busy
//! ones; one-at-a-time mode instead closes admission, waits for active text
//! requests and unloads every text model before an image, video or music job.
//! Every job exposes progress and cancellation, the latest preview its
//! engine drew while it runs, and hands each of its outputs over once,
//! from a file it keeps on disk until then. The uploads a job reads go as
//! it ends.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use anyhow::Context;
use serde::Serialize;

use crate::contract::ControlEvent;
use crate::fail::fail;
use crate::state::SharedState;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Image,
    Music,
    Speech,
    Transcription,
    Separation,
    Upscale,
    Diarization,
    Video,
}

impl Kind {
    /// The kind of job a model of this role runs, for a media role.
    pub fn of_role(role: &str) -> Option<Self> {
        match role {
            "image" => Some(Kind::Image),
            "music" => Some(Kind::Music),
            "speech" => Some(Kind::Speech),
            "transcription" => Some(Kind::Transcription),
            "separation" => Some(Kind::Separation),
            "upscale" => Some(Kind::Upscale),
            "diarization" => Some(Kind::Diarization),
            "video" => Some(Kind::Video),
            _ => None,
        }
    }

    /// The kind as the contract names it.
    pub fn name(self) -> &'static str {
        match self {
            Kind::Image => "image",
            Kind::Music => "music",
            Kind::Speech => "speech",
            Kind::Transcription => "transcription",
            Kind::Separation => "separation",
            Kind::Upscale => "upscale",
            Kind::Diarization => "diarization",
            Kind::Video => "video",
        }
    }

    /// Whether a job of the kind computes on a graphics device.
    pub fn on_device(self) -> bool {
        self.lane() == Lane::Device
    }

    fn lane(self) -> Lane {
        match self {
            Kind::Image | Kind::Music | Kind::Separation | Kind::Upscale | Kind::Video => {
                Lane::Device
            }
            Kind::Speech | Kind::Transcription | Kind::Diarization => Lane::Cpu,
        }
    }
}

/// Which jobs go first: the ones a person waits on, then the batch.
#[derive(Clone, Copy, PartialEq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Priority {
    Interactive,
    Batch,
}

/// The worker a job runs on.
#[derive(Clone, Copy, PartialEq)]
pub enum Lane {
    /// The jobs that compute on a graphics device.
    Device = 0,
    /// The jobs that run on the CPU.
    Cpu = 1,
    /// The transcriptions of a resident engine, which holds its own memory
    /// and so need not wait behind a job of the other lanes.
    Engine = 2,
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
    Running(Run),
    Completed {
        outputs: Vec<OutputRow>,
        /// What the job states beside its files, such as a picture's seeds
        /// or a transcript's timed segments.
        #[serde(skip_serializing_if = "Option::is_none")]
        data: Option<serde_json::Value>,
    },
    Cancelled,
    Failed {
        error: String,
        /// The contract's code of the failure, which a route that answers
        /// the job's output answers with.
        #[serde(skip)]
        code: &'static str,
    },
}

impl JobState {
    pub fn ended(&self) -> bool {
        matches!(
            self,
            JobState::Completed { .. } | JobState::Cancelled | JobState::Failed { .. }
        )
    }
}

/// A running job: the share done, 0 to 1, the step its engine names, and
/// how many preview pictures it has drawn so far.
#[derive(Clone, Default, Serialize)]
pub struct Run {
    pub progress: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub phase: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview: Option<u32>,
}

/// One file a completed job made, as its state lists it; `bytes` is its
/// size.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputRow {
    pub name: String,
    pub media_type: &'static str,
    pub bytes: u64,
}

/// One file a job made, kept in the jobs folder until it is taken or the
/// job's record goes, and its size.
pub struct Output {
    pub name: String,
    pub media_type: &'static str,
    pub file: tempfile::TempPath,
    pub bytes: u64,
}

/// The folder of every job's working files and outputs, which a run of
/// the Server starts empty.
fn jobs_folder() -> anyhow::Result<std::path::PathBuf> {
    let folder = crate::paths::jobs_dir();
    std::fs::create_dir_all(&folder)?;
    Ok(folder)
}

/// A job's working folder, in the jobs folder, so that the files it makes
/// move into place as outputs; it goes when it is dropped.
pub fn scratch(prefix: &str) -> anyhow::Result<tempfile::TempDir> {
    Ok(tempfile::Builder::new()
        .prefix(prefix)
        .tempdir_in(jobs_folder()?)?)
}

/// Removes the working files and outputs an earlier run left, as the
/// Server starts.
pub fn clear() {
    let folder = crate::paths::jobs_dir();
    if let Err(e) = std::fs::remove_dir_all(&folder) {
        if e.kind() != std::io::ErrorKind::NotFound {
            tracing::warn!("{}: {e}", folder.display());
        }
    }
}

impl Output {
    /// A file a job made in its working folder, moved into the jobs folder
    /// as an output.
    pub fn kept(
        name: impl Into<String>,
        media_type: &'static str,
        file: &std::path::Path,
    ) -> anyhow::Result<Self> {
        let bytes = std::fs::metadata(file)?.len();
        let path =
            jobs_folder()?.join(format!("output-{}", hex::encode(rand::random::<[u8; 8]>())));
        std::fs::rename(file, &path)?;
        Ok(Self {
            name: name.into(),
            media_type,
            file: tempfile::TempPath::try_from_path(path)?,
            bytes,
        })
    }

    /// Bytes a job made, written into the jobs folder as an output.
    pub fn written(
        name: impl Into<String>,
        media_type: &'static str,
        bytes: &[u8],
    ) -> anyhow::Result<Self> {
        use std::io::Write as _;
        let mut file = tempfile::Builder::new()
            .prefix("output-")
            .tempfile_in(jobs_folder()?)?;
        file.write_all(bytes)?;
        Ok(Self {
            name: name.into(),
            media_type,
            file: file.into_temp_path(),
            bytes: bytes.len() as u64,
        })
    }
}

/// What a job made: its files, and what it states beside them.
pub struct Made {
    pub outputs: Vec<Output>,
    pub data: Option<serde_json::Value>,
}

impl Made {
    pub fn one(output: Output) -> Self {
        Self {
            outputs: vec![output],
            data: None,
        }
    }
}

/// The media type of a transcript.
pub const TEXT: &str = "text/plain; charset=utf-8";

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
    /// What the job takes, as the memory broker planned it once the job
    /// reached the head of its lane.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub memory: Option<crate::contract::MemoryPlan>,
}

pub struct Job {
    /// Submission order, for the dashboard's list.
    submitted: u64,
    /// Who asked for the job, as the channel names it: a granted peer's
    /// endpoint id, or `loopback`. The contract plane shows a job to its
    /// requester alone.
    pub requester: String,
    pub kind: Kind,
    lane: Lane,
    pub model: String,
    /// The prompt of an image, video or music job, the text of a speech job, and
    /// the length of a transcription job's audio.
    pub prompt: String,
    /// The request's size in the units its memory grows with, and the
    /// request in words.
    units: u64,
    about: String,
    /// Taken by the worker when the job starts.
    input: Option<Input>,
    pub state: JobState,
    /// The file of each output the state lists, each taken once.
    pub outputs: Vec<Option<tempfile::TempPath>>,
    /// The latest preview picture while the job runs, with its media type.
    pub preview: Option<(&'static str, Vec<u8>)>,
    cancel: bool,
    memory: Option<crate::contract::MemoryPlan>,
    priority: Priority,
}

impl Job {
    pub fn new(
        requester: &str,
        model: String,
        prompt: String,
        input: Input,
        priority: Priority,
    ) -> Self {
        let (units, about) = input.size(&prompt);
        let kind = match &input {
            Input::Image(_) => Kind::Image,
            Input::Music { .. } => Kind::Music,
            Input::Speech { .. } => Kind::Speech,
            Input::Transcription { .. } => Kind::Transcription,
            Input::AudioCpp(request) => request.kind,
            Input::Upscale(_) => Kind::Upscale,
            Input::Diarization { .. } => Kind::Diarization,
            Input::Video(_) => Kind::Video,
        };
        Self {
            submitted: 0,
            requester: requester.to_owned(),
            kind,
            lane: kind.lane(),
            model,
            prompt,
            units,
            about,
            input: Some(input),
            state: JobState::Queued,
            outputs: Vec::new(),
            preview: None,
            cancel: false,
            memory: None,
            priority,
        }
    }

    pub fn on_engine(mut self) -> Self {
        self.lane = Lane::Engine;
        self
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
        audio: crate::uploads::Asset,
        /// The length of the audio.
        seconds: u64,
        /// The audio one run of the engine hears: all of it, or the most
        /// its parts take together where the engine hears it in parts.
        held: u64,
        config: crate::model_settings::AudioConfig,
        /// For a term, what the model may write for it.
        aliases: Option<std::collections::BTreeMap<String, Vec<String>>>,
        /// Names and terms the audio holds, for the engine to favour.
        words: Option<Vec<String>>,
    },
    /// A music or separation job of the audio.cpp family.
    AudioCpp(crate::audiocpp::Request),
    Upscale(crate::sd::Upscale),
    Diarization {
        audio: crate::uploads::Asset,
        /// The length of the audio.
        seconds: u64,
    },
    Video(crate::video::VideoInput),
}

impl Input {
    /// The request's size in the units its memory grows with, and the
    /// request in the plan's words: an image's pixels, a video's pixels
    /// over all its frames, the seconds of a clip or of audio, the
    /// characters of text to speak. `prompt` is the text a speech job
    /// speaks.
    pub fn size(&self, prompt: &str) -> (u64, String) {
        match self {
            Input::Image(image) => image.size(),
            Input::Music { config, .. } => crate::music::size(config),
            Input::Speech { .. } => text_size(prompt.chars().count() as u64),
            Input::Transcription { seconds, held, .. } => (*held, audio_size(*seconds).1),
            Input::Diarization { seconds, .. } => audio_size(*seconds),
            Input::AudioCpp(request) => request.size(),
            Input::Upscale(upscale) => image_size(upscale.width, upscale.height),
            Input::Video(video) => {
                crate::video::size(video.drawing.width, video.drawing.height, video.frames)
            }
        }
    }
}

pub fn image_size(width: u32, height: u32) -> (u64, String) {
    (
        u64::from(width) * u64::from(height),
        format!("a picture of {width} by {height}"),
    )
}

pub fn text_size(characters: u64) -> (u64, String) {
    (
        characters,
        format!("{} characters of text", crate::memory::grouped(characters)),
    )
}

pub fn audio_size(seconds: u64) -> (u64, String) {
    (
        seconds,
        format!("{} of audio", crate::clock::duration_words(seconds)),
    )
}

/// What a picture or a clip is drawn with.
pub struct Drawing {
    pub negative: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    /// The seed of the first picture, or of the clip.
    pub seed: i64,
    pub cfg_scale: Option<f64>,
    pub sampler: Option<String>,
    pub scheduler: Option<String>,
    /// The noise levels the model's family samples at, which set its steps.
    pub sigmas: Option<&'static str>,
    pub offload_to_cpu: bool,
    pub clip_on_cpu: bool,
    pub vae_on_cpu: bool,
    pub vae_tiling: bool,
    /// The runtime's model arguments, by key.
    pub model_args: std::collections::BTreeMap<String, String>,
}

pub struct ImageInput {
    pub drawing: Drawing,
    /// How many pictures the job draws, one after another, each with the
    /// seed after the one before.
    pub count: u32,
    /// The picture the job starts from, where it starts from one.
    pub init: Option<crate::sd::Init>,
    /// The pictures the prompt refers to, in their order.
    pub references: Vec<crate::sd::Picture>,
    pub image_cfg_scale: Option<f64>,
    pub loras: Vec<crate::sd::Adapter>,
}

impl ImageInput {
    /// The pixels the job's network attends to, and the request in words:
    /// the picture's own, and each reference's, which the engine reads at
    /// most at the picture's size.
    fn size(&self) -> (u64, String) {
        let (pixels, picture) = image_size(self.drawing.width, self.drawing.height);
        let references = self.references.len() as u64;
        let about = match references {
            0 => picture,
            1 => format!("{picture} from a reference picture"),
            n => format!("{picture} from {n} reference pictures"),
        };
        (pixels * (1 + references), about)
    }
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
    wake: [tokio::sync::Notify; 3],
    ended: tokio::sync::Notify,
    stopping: AtomicBool,
    /// Workers still running.
    workers: std::sync::atomic::AtomicUsize,
    finished: tokio::sync::Notify,
    counter: std::sync::atomic::AtomicU64,
    pub uploads: crate::uploads::Uploads,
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
        let lane = job.lane;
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

    /// Every job that has not ended, in submission order: the requester's
    /// own where one is named.
    pub fn active(&self, requester: Option<&str>) -> Vec<RenderRow> {
        let jobs = self.jobs.lock().unwrap();
        let mut rows: Vec<(u64, RenderRow)> = jobs
            .iter()
            .filter(|(_, j)| !j.state.ended())
            .filter(|(_, j)| requester.is_none_or(|requester| j.requester == requester))
            .map(|(id, j)| {
                (
                    j.submitted,
                    RenderRow {
                        job_id: id.clone(),
                        kind: j.kind,
                        model: j.model.clone(),
                        prompt: j.prompt.clone(),
                        state: j.state.clone(),
                        memory: j.memory.clone(),
                    },
                )
            })
            .collect();
        rows.sort_by_key(|(at, _)| *at);
        rows.into_iter().map(|(_, row)| row).collect()
    }

    /// Gives a queued job the uploads its request took, which go when it
    /// ends; a job that has ended already lets them go at once.
    pub fn bind(&self, id: &str, taken: crate::uploads::Taken<'_>) {
        let jobs = self.jobs.lock().unwrap();
        if jobs.get(id).is_some_and(|job| !job.state.ended()) {
            self.uploads.hand(taken, id);
            return;
        }
        drop(jobs);
        self.uploads.hand(taken, id);
        self.uploads.release(id);
    }

    /// None for an unknown job, false for one that had already ended.
    pub fn cancel(&self, id: &str) -> Option<bool> {
        let mut jobs = self.jobs.lock().unwrap();
        let job = jobs.get_mut(id)?;
        if job.state.ended() {
            return Some(false);
        }
        job.cancel = true;
        let running = matches!(job.state, JobState::Running(_));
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

    /// Cancels every job a requester asked for that has not ended.
    pub fn cancel_requester(&self, requester: &str) {
        let ids: Vec<String> = self
            .jobs
            .lock()
            .unwrap()
            .iter()
            .filter(|(_, job)| job.requester == requester && !job.state.ended())
            .map(|(id, _)| id.clone())
            .collect();
        for id in ids {
            self.cancel(&id);
        }
    }

    pub fn progress(&self, state: &SharedState, id: &str, progress: f64) {
        self.running(state, id, |run| run.progress = progress);
    }

    /// Names the step a running job is at.
    pub fn phase(&self, state: &SharedState, id: &str, phase: &str) {
        self.running(state, id, |run| run.phase = Some(phase.to_owned()));
    }

    /// Keeps a running job's newest preview picture and counts it.
    pub fn preview(&self, state: &SharedState, id: &str, media_type: &'static str, bytes: Vec<u8>) {
        if let Some(job) = self.jobs.lock().unwrap().get_mut(id) {
            if job.state.ended() {
                return;
            }
            job.preview = Some((media_type, bytes));
        }
        self.running(state, id, |run| {
            run.preview = Some(run.preview.map_or(1, |count| count + 1))
        });
    }

    /// Changes a job's running state, starting it from nothing where the
    /// job was not running yet, and announces it. An ended job keeps its
    /// state.
    fn running(&self, state: &SharedState, id: &str, change: impl FnOnce(&mut Run)) {
        {
            let mut jobs = self.jobs.lock().unwrap();
            let Some(job) = jobs.get_mut(id) else { return };
            if job.state.ended() {
                return;
            }
            let mut run = match &job.state {
                JobState::Running(run) => run.clone(),
                _ => Run::default(),
            };
            change(&mut run);
            job.state = JobState::Running(run);
        }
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
        let ended = state.ended();
        if let Some(job) = self.jobs.lock().unwrap().get_mut(id) {
            if ended {
                job.preview = None;
            }
            job.state = state;
        }
        if ended {
            self.uploads.release(id);
            self.ended.notify_waiters();
        }
    }

    /// Ends a job as completed with what it made: the state lists the outputs,
    /// the job keeps their files.
    fn complete(&self, id: &str, made: Made) {
        if let Some(job) = self.jobs.lock().unwrap().get_mut(id) {
            let rows = made
                .outputs
                .iter()
                .map(|output| OutputRow {
                    name: output.name.clone(),
                    media_type: output.media_type,
                    bytes: output.bytes,
                })
                .collect();
            job.outputs = made
                .outputs
                .into_iter()
                .map(|output| Some(output.file))
                .collect();
            job.preview = None;
            job.state = JobState::Completed {
                outputs: rows,
                data: made.data,
            };
        }
        self.uploads.release(id);
        self.ended.notify_waiters();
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

/// Waits for a queued job to end and answers its first output, for a route
/// that answers that one file in its own response. A caller that goes away
/// cancels the job.
pub async fn output(state: &SharedState, id: String) -> anyhow::Result<Vec<u8>> {
    let pending = Pending {
        state: state.clone(),
        id,
    };
    loop {
        // Waits from before the read, so an end during the read still wakes it.
        let ended = state.renders.ended.notified();
        tokio::pin!(ended);
        ended.as_mut().enable();
        let taken = {
            let mut jobs = state.renders.jobs.lock().unwrap();
            let job = jobs
                .get_mut(&pending.id)
                .context("the media job disappeared")?;
            match &job.state {
                JobState::Completed { .. } => Some(
                    job.outputs
                        .first_mut()
                        .and_then(Option::take)
                        .context("the media job finished without output")?,
                ),
                JobState::Failed { error, code } => return Err(fail(code, error.clone())),
                JobState::Cancelled => {
                    return Err(fail("cancelled", "the media job was cancelled"))
                }
                _ => None,
            }
        };
        if let Some(file) = taken {
            return Ok(std::fs::read(&file)?);
        }
        ended.await;
    }
}

fn announce(state: &SharedState, id: &str) {
    let job = state
        .renders
        .jobs
        .lock()
        .unwrap()
        .get(id)
        .map(|j| (j.requester.clone(), j.state.clone()));
    if let Some((requester, job_state)) = job {
        state.events.control(ControlEvent::RenderProgress {
            job_id: id.to_string(),
            state: job_state,
            requester,
        });
    }
}

/// Requests streaming through a language runtime or using a resident
/// engine right now.
fn turns_running(state: &SharedState) -> u32 {
    let models = state.models();
    let text: u32 = state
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
        .sum();
    text + state.residents.uses()
}

/// One lane's worker: its jobs one at a time, the interactive first, each
/// class in queue order.
pub async fn worker(state: SharedState, lane: Lane) {
    state.renders.workers.fetch_add(1, Ordering::AcqRel);
    loop {
        if state.renders.stopping.load(Ordering::Acquire) {
            break;
        }
        let next = {
            let jobs = state.renders.jobs.lock().unwrap();
            let mut queue = state.renders.queue.lock().unwrap();
            let of = |priority: Priority| {
                queue.iter().position(|id| {
                    jobs.get(id)
                        .is_some_and(|job| job.lane == lane && job.priority == priority)
                })
            };
            let at = of(Priority::Interactive).or_else(|| of(Priority::Batch));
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
        let _files = match crate::models_folder::hold(&state) {
            Ok(hold) => hold,
            Err(e) => {
                state.renders.set(&id, failed(&e));
                announce(&state, &id);
                continue;
            }
        };
        let admitted = {
            let _plan = state.residency.lock().await;
            let model = state
                .renders
                .jobs
                .lock()
                .unwrap()
                .get(&id)
                .map(|job| job.model.clone());
            match model {
                Some(model) => state
                    .require_installed(&model)
                    .map(|()| state.lease(&model)),
                None => continue,
            }
        };
        let _use = match admitted {
            Ok(lease) => lease,
            Err(error) => {
                state.renders.set(&id, failed(&error));
                announce(&state, &id);
                continue;
            }
        };
        if resident(&state, &id) {
            on_engine(&state, &id).await;
            continue;
        }

        let exclusive = lane == Lane::Device
            && state.settings.read().unwrap().render_mode == crate::settings::RenderMode::Exclusive;
        let admitted = if exclusive {
            match one_at_a_time(&state, &id).await {
                Admitted::Yes => alone(&state, &id).await.map(Some),
                Admitted::Later => continue,
                Admitted::Ended => {
                    *state.renders.gate.lock().unwrap() = (Gate::Open, None);
                    announce(&state, &id);
                    continue;
                }
            }
        } else {
            reserve(&state, &id).await
        };
        let grant = match admitted {
            Ok(Some(grant)) => grant,
            Ok(None) => {
                state.renders.set(&id, JobState::Cancelled);
                announce(&state, &id);
                continue;
            }
            Err(e) => {
                state.renders.set(&id, failed(&e));
                if exclusive {
                    *state.renders.gate.lock().unwrap() = (Gate::Open, None);
                }
                announce(&state, &id);
                continue;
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
        let started = Instant::now();
        let outcome = run(&state, &id, &grant).await;
        let seconds = started.elapsed().as_secs_f64();
        state.release_job(&id);
        let mut held = None;
        let mut ended = crate::fail::Ended::default();
        // What the job made, or the state it ended in without it.
        let ending: Result<Made, JobState> = match outcome {
            _ if state.renders.cancelled(&id) => Err(JobState::Cancelled),
            Ok((made, peak)) => {
                held = Some((peak, true));
                Ok(made)
            }
            Err(e) => Err(match e.downcast_ref::<crate::job::Outgrew>() {
                Some(outgrew) => {
                    held = Some((outgrew.peak, false));
                    JobState::Failed {
                        error: stopped(&state, &id, &grant, outgrew),
                        code: "model_unavailable",
                    }
                }
                None => {
                    ended = crate::fail::ended(&e);
                    failed(&e)
                }
            }),
        };
        if let Err(JobState::Failed { code, .. }) = &ending {
            let model = state
                .renders
                .jobs
                .lock()
                .unwrap()
                .get(&id)
                .map(|job| job.model.clone());
            let model = model.and_then(|model| state.model(&model));
            crate::telemetry::runtime_failed(&state, &grant.build, code, model.as_ref(), ended);
        }
        if !matches!(ending, Err(JobState::Cancelled)) {
            record(&state, &id, &grant, seconds, held);
        }
        match ending {
            Ok(made) => {
                tracing::info!(job_id = id, "Media worker finished");
                state.renders.complete(&id, made);
            }
            Err(final_state) => {
                match &final_state {
                    JobState::Cancelled => tracing::info!(job_id = id, "Media worker cancelled"),
                    JobState::Failed { error, .. } => {
                        tracing::error!(job_id = id, error, "Media worker failed")
                    }
                    _ => unreachable!("the media worker must finish with a terminal state"),
                }
                state.renders.set(&id, final_state);
            }
        }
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
                code: "engine_failed",
            },
        );
        return Admitted::Ended;
    }
    Admitted::Yes
}

/// The job's model and its request, as its plan weighs them.
fn request_of(
    state: &SharedState,
    id: &str,
) -> anyhow::Result<(crate::library::ModelRecord, crate::memory::media::Request)> {
    let (kind, model, units, about, tiled, adapters_mib) = {
        let jobs = state.renders.jobs.lock().unwrap();
        let job = jobs
            .get(id)
            .ok_or_else(|| anyhow::anyhow!("job {id} is gone"))?;
        let tiled = match &job.input {
            Some(Input::Image(image)) if image.drawing.vae_tiling => Some(true),
            Some(Input::Video(video)) if video.drawing.vae_tiling => Some(true),
            Some(Input::Image(_) | Input::Video(_)) => None,
            _ => Some(false),
        };
        let adapters_mib = match &job.input {
            Some(Input::Image(image)) => {
                image.loras.iter().map(|lora| lora.size_bytes).sum::<u64>() / (1024 * 1024)
            }
            _ => 0,
        };
        (
            job.kind,
            job.model.clone(),
            job.units,
            job.about.clone(),
            tiled,
            adapters_mib,
        )
    };
    let record = state
        .model(&model)
        .ok_or_else(|| fail("model_unknown", format!("no model named {model}")))?;
    Ok((
        record,
        crate::memory::media::Request {
            kind,
            units,
            about,
            tiled,
            adapters_mib,
        },
    ))
}

/// Shows the job's plan on its row.
fn show(state: &SharedState, id: &str, memory: crate::contract::MemoryPlan) {
    if let Some(job) = state.renders.jobs.lock().unwrap().get_mut(id) {
        job.memory = Some(memory);
    }
}

/// Asks the memory broker for the job's memory, waiting while busy models
/// hold what it needs. None once the job is cancelled while it waits.
async fn reserve(state: &SharedState, id: &str) -> anyhow::Result<Option<crate::state::Grant>> {
    let (model, request) = request_of(state, id)?;
    loop {
        if state.renders.cancelled(id) {
            return Ok(None);
        }
        let freed = state.memory_freed();
        let (reservation, memory) = state.reserve_job(id, &model, &request).await?;
        show(state, id, memory);
        match reservation {
            crate::state::Reservation::Granted(grant) => return Ok(Some(grant)),
            crate::state::Reservation::Wait(reason) => {
                let changed = !matches!(
                    state.renders.jobs.lock().unwrap().get(id).map(|job| &job.state),
                    Some(JobState::Waiting { reason: shown }) if *shown == reason
                );
                if changed {
                    state
                        .journal
                        .note(format!("{}: {reason}.", state.label(&model)));
                    state.renders.set(id, JobState::Waiting { reason });
                    announce(state, id);
                }
                let _ = tokio::time::timeout(Duration::from_secs(5), freed).await;
            }
        }
    }
}

/// The plan of a job that runs one at a time, with the whole device and
/// no budget: it settles whether an image is drawn in tiles, and what the
/// job's measurement is weighed against.
async fn alone(state: &SharedState, id: &str) -> anyhow::Result<crate::state::Grant> {
    let (model, request) = request_of(state, id)?;
    let (grant, memory) = state.plan_alone(id, &model, &request).await?;
    show(state, id, memory);
    Ok(grant)
}

/// The state of a job that failed, with the code its failure carries.
fn failed(error: &anyhow::Error) -> JobState {
    JobState::Failed {
        error: crate::fail::message(error),
        code: crate::fail::code(error),
    }
}

/// The words of a job whose process touched more system memory, or
/// committed more, than the computer could give it, noted among the
/// memory decisions.
fn stopped(
    state: &SharedState,
    id: &str,
    grant: &crate::state::Grant,
    outgrew: &crate::job::Outgrew,
) -> String {
    let (model, about) = state
        .renders
        .jobs
        .lock()
        .unwrap()
        .get(id)
        .map(|job| (job.model.clone(), job.about.clone()))
        .unwrap_or_default();
    let name = state
        .model(&model)
        .map_or(model, |record| state.label(&record));
    let (peak, ceiling) = (&outgrew.peak, &grant.ceiling);
    let touched = crate::memory::amount(peak.resident_mib.unwrap_or(ceiling.resident_mib));
    let share = crate::memory::amount(ceiling.share_mib);
    let words = match outgrew.pool {
        crate::job::Pool::Share if grant.limited => format!(
            "{name} needs more than {touched} of system memory for {about}, more than the \
             {share} the limits in Model defaults leave it, so the job was stopped. Raise the \
             limits, or choose a smaller model."
        ),
        crate::job::Pool::Share => format!(
            "{name} needs more than {touched} of system memory for {about}, more than the \
             {share} this device can give it beside the other models and jobs, so the job was \
             stopped. Choose a smaller model."
        ),
        crate::job::Pool::System => format!(
            "{name} needs more than {touched} of system memory for {about}, more than the \
             device had free beside the memory kept free for other programs and what \
             other models and jobs may still take, so the job was stopped. Close other \
             programs, or choose a smaller model."
        ),
        crate::job::Pool::Commit => {
            let committed = crate::memory::amount(peak.commit_mib.unwrap_or(ceiling.commit_mib));
            format!(
                "{name} needs Windows to commit more than {committed} for {about}, its graphics \
                 memory included, more than Windows' commit limit, RAM and page file together, \
                 could still give beside the memory kept for other programs and what other \
                 models and jobs may still take, so the job was stopped. Close other programs, \
                 give Windows a larger page file by freeing space on its disk or setting a larger \
                 size, or choose a smaller model."
            )
        }
    };
    state.journal.note(format!("Stopped {name}: {words}"));
    words
}

/// Appends the job's measurement to the record, and learns from what its
/// process held where it ran to its end or was stopped for its memory:
/// `held` is the most it held, and whether it ran to its end.
fn record(
    state: &SharedState,
    id: &str,
    grant: &crate::state::Grant,
    seconds: f64,
    held: Option<(crate::memory::probe::Peak, bool)>,
) {
    use crate::measurements::{Record, Took};
    let Some((kind, model, units)) = state
        .renders
        .jobs
        .lock()
        .unwrap()
        .get(id)
        .map(|job| (job.kind, job.model.clone(), job.units))
    else {
        return;
    };
    let ended = held.is_some_and(|(_, ended)| ended);
    let measured = held.and_then(|(peak, _)| {
        Some(Took {
            graphics_mib: peak.graphics_mib,
            resident_mib: peak.resident_mib?,
            commit_mib: peak.commit_mib,
        })
    });
    if let Some(took) = measured {
        tracing::info!(
            job_id = id,
            "{model}: held {:?} MiB of graphics memory, touched {} MiB of system memory and committed {:?} MiB at most{}; planned {:?}, {} and {:?}",
            took.graphics_mib,
            took.resident_mib,
            took.commit_mib,
            if ended { "" } else { " when it was stopped" },
            grant.planned.graphics_mib,
            grant.planned.resident_mib,
            grant.planned.commit_mib
        );
        state.learn_job(
            crate::memory::media::Key {
                build: grant.build.clone(),
                kind: kind.name().to_owned(),
                model: model.clone(),
                tiled: grant.tiled,
            },
            units,
            took,
            ended,
        );
    }
    crate::measurements::append(&Record::Job {
        at: crate::clock::unix_now(),
        job: kind.name().to_owned(),
        model,
        build: grant.build.clone(),
        units,
        tiled: grant.tiled,
        seconds,
        ok: ended,
        planned: grant.planned,
        measured,
    });
}

/// Whether the job's model runs on a resident engine.
fn resident(state: &SharedState, id: &str) -> bool {
    let model = state
        .renders
        .jobs
        .lock()
        .unwrap()
        .get(id)
        .and_then(|job| state.model(&job.model));
    model.is_some_and(|model| crate::resident::serves(&state.engines.lock().unwrap(), &model))
}

/// Runs a job on its model's resident engine, which holds its memory in
/// the broker already, so the job takes none of its own and is not
/// measured. The job ends when the engine has heard the whole recording,
/// or at its cancel.
async fn on_engine(state: &SharedState, id: &str) {
    state.renders.progress(state, id, 0.0);
    let taken = {
        let mut jobs = state.renders.jobs.lock().unwrap();
        jobs.get_mut(id)
            .and_then(|job| Some((state.model(&job.model)?, job.input.take()?)))
    };
    let work = async {
        match taken {
            Some((
                model,
                Input::Transcription {
                    audio,
                    config,
                    words,
                    aliases,
                    ..
                },
            )) => {
                crate::resident::transcribe(
                    state,
                    &model,
                    &audio,
                    config.language.as_deref(),
                    config.translate == Some(true),
                    words.as_deref(),
                    aliases.as_ref(),
                )
                .await
            }
            Some((model, _)) => Err(fail(
                "engine_absent",
                format!("{} runs only transcriptions", model.engine),
            )),
            None => Err(anyhow::anyhow!("job {id} has already run")),
        }
    };
    let cancel = async {
        while !state.renders.cancelled(id) {
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    };
    let outcome = tokio::select! {
        outcome = work => outcome,
        () = cancel => Err(fail("cancelled", "the media job was cancelled")),
    };
    match outcome {
        _ if state.renders.cancelled(id) => state.renders.set(id, JobState::Cancelled),
        Ok(made) => state.renders.complete(id, made),
        Err(e) => state.renders.set(id, failed(&e)),
    }
    announce(state, id);
}

async fn run(
    state: &SharedState,
    id: &str,
    grant: &crate::state::Grant,
) -> anyhow::Result<(Made, crate::memory::probe::Peak)> {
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
        Input::Image(mut input) => {
            input.drawing.vae_tiling |= grant.tiled;
            image(state, id, &model, prompt, input, grant).await
        }
        Input::Video(mut input) => {
            input.drawing.vae_tiling |= grant.tiled;
            video(state, id, &model, prompt, input, grant).await
        }
        Input::Music { lyrics, config } => {
            crate::music::generate(state, id, &model, prompt, lyrics, config, grant).await
        }
        Input::Speech { config } => {
            crate::audio::speak(state, id, &model, prompt, config, grant.ceiling.clone()).await
        }
        Input::Transcription {
            audio,
            config,
            words,
            aliases,
            ..
        } => {
            crate::audio::transcribe(
                state,
                id,
                &model,
                audio,
                config,
                words,
                aliases,
                grant.ceiling.clone(),
            )
            .await
        }
        Input::AudioCpp(request) => crate::audiocpp::run(state, id, &model, request, grant).await,
        Input::Upscale(upscale) => upscale_job(state, id, &model, upscale, grant).await,
        Input::Diarization { audio, .. } => {
            crate::audio::diarize(state, id, &model, audio, grant.ceiling.clone()).await
        }
    }
}

async fn upscale_job(
    state: &SharedState,
    id: &str,
    model: &str,
    upscale: crate::sd::Upscale,
    grant: &crate::state::Grant,
) -> anyhow::Result<(Made, crate::memory::probe::Peak)> {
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
        .selected_binary(crate::sd::ENGINE)?;
    let ceiling = grant.ceiling.clone();
    let state = state.clone();
    let id = id.to_string();
    tokio::task::spawn_blocking(move || {
        crate::sd::upscale(
            &exe,
            &weights,
            upscale,
            ceiling,
            || state.renders.cancelled(&id),
            |progress| state.renders.progress(&state, &id, progress),
        )
    })
    .await?
}

/// The selected `sd-cli` with the files of a job's model, as the job's plan
/// gives it memory.
fn render_args(
    state: &SharedState,
    model: &str,
    prompt: String,
    grant: &crate::state::Grant,
) -> anyhow::Result<crate::sd::RenderArgs> {
    let record = state
        .model(model)
        .ok_or_else(|| fail("model_unknown", format!("no model named {model}")))?;
    let weights = crate::library::weights_path(&record)
        .filter(|p| p.exists())
        .ok_or_else(|| fail("model_unavailable", format!("{model} is not downloaded")))?;
    let (exe, preview, fit_switch) = {
        let engines = state.engines.lock().unwrap();
        let options = engines.selected_options(crate::sd::ENGINE);
        (
            engines.selected_binary(crate::sd::ENGINE)?,
            crate::sd::previews(&options),
            crate::sd::fit_switch(&engines.selected_values(crate::sd::ENGINE)),
        )
    };
    Ok(crate::sd::RenderArgs {
        exe,
        preview,
        fit_switch,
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
        budget_mib: grant.budget_mib(),
        ceiling: grant.ceiling.clone(),
    })
}

async fn image(
    state: &SharedState,
    id: &str,
    model: &str,
    prompt: String,
    input: ImageInput,
    grant: &crate::state::Grant,
) -> anyhow::Result<(Made, crate::memory::probe::Peak)> {
    let args = render_args(state, model, prompt, grant)?;
    let state = state.clone();
    let id = id.to_string();
    tokio::task::spawn_blocking(move || {
        crate::sd::generate(
            args,
            input,
            || state.renders.cancelled(&id),
            |progress| state.renders.progress(&state, &id, progress),
            |png| state.renders.preview(&state, &id, "image/png", png),
        )
    })
    .await?
}

async fn video(
    state: &SharedState,
    id: &str,
    model: &str,
    prompt: String,
    input: crate::video::VideoInput,
    grant: &crate::state::Grant,
) -> anyhow::Result<(Made, crate::memory::probe::Peak)> {
    let args = render_args(state, model, prompt, grant)?;
    let state = state.clone();
    let id = id.to_string();
    tokio::task::spawn_blocking(move || {
        crate::video::generate(
            args,
            input,
            || state.renders.cancelled(&id),
            |phase| state.renders.phase(&state, &id, phase),
            |progress| state.renders.progress(&state, &id, progress),
            |picture| state.renders.preview(&state, &id, "image/webp", picture),
        )
    })
    .await?
}
