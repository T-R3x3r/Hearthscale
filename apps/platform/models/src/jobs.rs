//! Jobs: one request of a non-chat kind on a card, from submission to a
//! result of assets. A picture, music, speech and a transcription run as
//! Server render jobs, followed until they end, with the share done on the
//! way, and cancelled on the host when the caller cancels; an embedding
//! runs over its synchronous route, a job that completes in one step.
//! Every move of a job is a `job.progress` frame; the result assets belong
//! to the session the job ran for, or else to the app, and also to the app
//! that submitted the job when the session is another app's. A render job
//! made in a conversation is interactive on the Server, and one an app
//! makes on its own is batch. A render job a Server runs is named in
//! `renders.json` while it is followed, so the next start cancels one the
//! daemon stopped following.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use base64::Engine as _;
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::models::{Job, JobKind, JobProgress, JobStatus, ModelCard, ModelEvent};
use contract::schema::JsNumber;
use indexmap::IndexMap;
use ports::{Log, LogLevel};
use serde_json::{Map, Value, json};
use store::assets::AssetStore;
use store::clock::now_iso;
use store::sessions::SessionStore;
use tokio::sync::Notify;
use tokio_util::sync::CancellationToken;
use toolkit::files::atomic_write;
use toolkit::ids::random_hex;

use crate::openai::{Call, Endpoint, body_json, refusal_of, send, truthy};
use crate::registry::{Emit, Registry};

/// How often a render job is asked where it stands.
const RENDER_POLL: Duration = Duration::from_secs(1);

/// How many ended jobs stay readable.
const KEPT_JOBS: usize = 200;

/// What one job produced: its bytes, their media type and the name the
/// asset keeps.
struct Output {
    bytes: Vec<u8>,
    media_type: &'static str,
    name: &'static str,
}

/// The kinds a Server runs as render jobs.
#[derive(Clone, Copy)]
enum Render {
    Image,
    Music,
    Speech,
    Transcription,
}

impl Render {
    fn of(kind: JobKind) -> Option<Render> {
        match kind {
            JobKind::Embedding => None,
            JobKind::Image => Some(Render::Image),
            JobKind::Music => Some(Render::Music),
            JobKind::Speech => Some(Render::Speech),
            JobKind::Transcription => Some(Render::Transcription),
        }
    }

    /// What the render answers, and the name its asset keeps.
    fn output(self) -> (&'static str, &'static str) {
        match self {
            Render::Image => ("image/png", "image.png"),
            Render::Music => ("audio/wav", "music.wav"),
            Render::Speech => ("audio/wav", "speech.wav"),
            Render::Transcription => ("text/plain", "transcript.txt"),
        }
    }
}

struct Held {
    job: Job,
    cancel: CancellationToken,
    /// Wakes every caller that waits for the job to end.
    ended: Arc<Notify>,
}

pub struct Jobs {
    held: Mutex<IndexMap<String, Held>>,
    registry: Arc<Registry>,
    assets: Arc<AssetStore>,
    store: Arc<SessionStore>,
    emit: Emit,
    /// The Server render jobs followed now, as `[provider, job]` pairs.
    renders: Mutex<PathBuf>,
    log: Arc<dyn Log>,
}

/// Copies a field that is present, as JSON keeps it.
fn carry(out: &mut Map<String, Value>, key: &str, value: Option<&Value>) {
    if let Some(value) = value {
        out.insert(key.to_string(), value.clone());
    }
}

/// Copies a field that holds a value JavaScript treats as true.
fn carry_set(out: &mut Map<String, Value>, key: &str, value: Option<&Value>) {
    if truthy(value) {
        carry(out, key, value);
    }
}

/// A JSON value with each whole number written without a fraction, as
/// JavaScript writes it.
fn js_whole(value: Value) -> Value {
    match value {
        Value::Number(n) if n.is_f64() => {
            let f = n.as_f64().unwrap_or(0.0);
            if f.fract() == 0.0 && f.abs() < 9_007_199_254_740_992.0 {
                json!(f as i64)
            } else {
                Value::Number(n)
            }
        }
        Value::Array(items) => Value::Array(items.into_iter().map(js_whole).collect()),
        other => other,
    }
}

impl Jobs {
    pub fn new(
        registry: Arc<Registry>,
        assets: Arc<AssetStore>,
        store: Arc<SessionStore>,
        emit: Emit,
        renders: PathBuf,
        log: Arc<dyn Log>,
    ) -> Jobs {
        Jobs {
            held: Mutex::new(IndexMap::new()),
            registry,
            assets,
            store,
            emit,
            renders: Mutex::new(renders),
            log,
        }
    }

    /// Changes the list of followed render jobs; a list that does not
    /// read is a fault in the log, and starts empty.
    fn followed(&self, change: impl FnOnce(&mut Vec<(String, String)>)) {
        let file = self.renders.lock().unwrap_or_else(|e| e.into_inner());
        let mut pairs: Vec<(String, String)> = match std::fs::read(&*file) {
            Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|e| {
                self.log.write(
                    "models",
                    LogLevel::Warn,
                    &format!("{}: {e}", file.display()),
                );
                Vec::new()
            }),
            Err(_) => Vec::new(),
        };
        change(&mut pairs);
        let written = if pairs.is_empty() {
            match std::fs::remove_file(&*file) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
                _ => Ok(()),
            }
        } else {
            serde_json::to_vec(&pairs)
                .map_err(std::io::Error::other)
                .and_then(|bytes| atomic_write(&file, &bytes))
        };
        if let Err(e) = written {
            self.log.write(
                "models",
                LogLevel::Error,
                &format!("{}: {e}", file.display()),
            );
        }
    }

    /// Cancels the render jobs the daemon followed when it last stopped;
    /// one whose Server has no endpoint or does not answer now stays named
    /// for the next start, and one of a Server with no record goes.
    pub async fn cancel_unfollowed(&self) {
        let mut left = Vec::new();
        self.followed(|pairs| left = std::mem::take(pairs));
        let mut unanswered = Vec::new();
        for (provider, job) in left {
            let Some(endpoint) = self.registry.endpoint_of(&provider) else {
                if self.registry.knows(&provider) {
                    unanswered.push((provider, job));
                }
                continue;
            };
            let path = format!("/control/renders/{job}/cancel");
            match send(&endpoint, Call::post(&path, None)).await {
                Ok(_) => self.log.write(
                    "models",
                    LogLevel::Info,
                    &format!("{provider}: cancelled render job {job}, which nobody followed"),
                ),
                Err(e) => {
                    self.log.write(
                        "models",
                        LogLevel::Warn,
                        &format!(
                            "{provider}: render job {job} was not cancelled: {}",
                            e.message
                        ),
                    );
                    unanswered.push((provider, job));
                }
            }
        }
        self.followed(|pairs| pairs.extend(unanswered));
    }

    fn lock(&self) -> MutexGuard<'_, IndexMap<String, Held>> {
        self.held.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn get(&self, id: &str) -> Option<Job> {
        self.lock().get(id).map(|held| held.job.clone())
    }

    /// Submits one job on a card, for the tool call `call` when a tool
    /// submits it, and answers it queued; the work runs on.
    pub fn submit(
        self: &Arc<Self>,
        kind: JobKind,
        input: Value,
        card: ModelCard,
        app: &str,
        session: Option<&str>,
        call: Option<&str>,
    ) -> Job {
        let id = random_hex(8);
        let job = Job {
            id: id.clone(),
            kind,
            app: app.to_string(),
            session: session.map(String::from),
            call_id: call.map(String::from),
            card: card.id.clone(),
            status: JobStatus::Queued,
            submitted_at: now_iso(),
            waiting: None,
            progress: None,
            result: None,
            error: None,
            finished_at: None,
        };
        {
            let mut held = self.lock();
            held.insert(
                id.clone(),
                Held {
                    job: job.clone(),
                    cancel: CancellationToken::new(),
                    ended: Arc::new(Notify::new()),
                },
            );
            let ended: Vec<String> = held
                .iter()
                .filter(|(_, h)| !matches!(h.job.status, JobStatus::Queued | JobStatus::Running))
                .map(|(id, _)| id.clone())
                .collect();
            for gone in ended.iter().take(ended.len().saturating_sub(KEPT_JOBS)) {
                held.shift_remove(gone);
            }
        }
        self.moved(&id);
        let jobs = self.clone();
        tokio::spawn(async move { jobs.run(&id, input, card).await });
        job
    }

    pub fn cancel(&self, id: &str) -> Option<Job> {
        let held = self.lock();
        let held = held.get(id)?;
        if matches!(held.job.status, JobStatus::Queued | JobStatus::Running) {
            held.cancel.cancel();
        }
        Some(held.job.clone())
    }

    /// The job once it has ended; none for a job this daemon does not
    /// hold.
    pub async fn wait(&self, id: &str) -> Option<Job> {
        loop {
            let ended = self.lock().get(id)?.ended.clone();
            let notified = ended.notified();
            tokio::pin!(notified);
            notified.as_mut().enable();
            let job = self.get(id)?;
            if !matches!(job.status, JobStatus::Queued | JobStatus::Running) {
                return Some(job);
            }
            notified.await;
        }
    }

    /// Runs a step on a held job and frames the move when it answers true.
    fn update(&self, id: &str, step: impl FnOnce(&mut Job) -> bool) {
        let moved = self
            .lock()
            .get_mut(id)
            .is_some_and(|held| step(&mut held.job));
        if moved {
            self.moved(id);
        }
    }

    fn moved(&self, id: &str) {
        let Some(job) = self.get(id) else {
            return;
        };
        (self.emit)(ModelEvent::JobProgress { job: Box::new(job) });
    }

    fn end(&self, id: &str, status: JobStatus, result: Option<Vec<String>>, error: Option<String>) {
        self.update(id, |job| {
            job.status = status;
            job.result = result;
            job.error = error;
            job.finished_at = Some(now_iso());
            job.progress = None;
            true
        });
        if let Some(held) = self.lock().get(id) {
            held.ended.notify_waiters();
        }
    }

    async fn run(&self, id: &str, input: Value, card: ModelCard) {
        let Some((job, cancel)) = self
            .lock()
            .get(id)
            .map(|held| (held.job.clone(), held.cancel.clone()))
        else {
            return;
        };
        let outcome = self.produce(&job, &input, &card, &cancel).await;
        match outcome {
            _ if cancel.is_cancelled() => self.end(id, JobStatus::Cancelled, None, None),
            Ok(asset) => self.end(id, JobStatus::Completed, Some(vec![asset]), None),
            Err(words) => self.end(id, JobStatus::Failed, None, Some(words)),
        }
    }

    /// Runs the job and publishes its output; answers the asset's id.
    async fn produce(
        &self,
        job: &Job,
        input: &Value,
        card: &ModelCard,
        cancel: &CancellationToken,
    ) -> Result<String, String> {
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this computer", card.provider))?;
        let model = card.id.get(card.provider.len() + 1..).unwrap_or("");
        self.update(&job.id, |job| {
            job.status = JobStatus::Running;
            true
        });
        let output = match Render::of(job.kind) {
            None => embed(&endpoint, model, input, cancel).await?,
            Some(kind) => {
                let interactive = job.session.is_some();
                let request = self.request(kind, model, input, interactive)?;
                let (media_type, name) = kind.output();
                Output {
                    bytes: self.render(&job.id, &endpoint, &request, cancel).await?,
                    media_type,
                    name,
                }
            }
        };
        let owner = match &job.session {
            Some(session) => AssetOwner {
                kind: AssetOwnerKind::Session,
                id: session.clone(),
            },
            None => AssetOwner {
                kind: AssetOwnerKind::App,
                id: job.app.clone(),
            },
        };
        let also_app = job.session.as_ref().is_some_and(|session| {
            let app = self.store.summary(session).ok().flatten().map(|s| s.app);
            app.as_deref() != Some(job.app.as_str())
        });
        let publish = |to: &AssetOwner| {
            self.assets
                .publish(&output.bytes, output.media_type, to, Some(output.name))
                .map_err(|e| e.to_string())
        };
        let asset = publish(&owner)?;
        if also_app {
            publish(&AssetOwner {
                kind: AssetOwnerKind::App,
                id: job.app.clone(),
            })?;
        }
        Ok(asset.id)
    }

    /// A render request of a kind; a transcription carries the bytes of its
    /// WAV asset. A job made in a conversation is interactive, and goes
    /// before the batch jobs apps make on their own.
    fn request(
        &self,
        kind: Render,
        model: &str,
        input: &Value,
        interactive: bool,
    ) -> Result<Value, String> {
        let mut stated = Map::new();
        let word = match kind {
            Render::Image => {
                carry(&mut stated, "prompt", input.get("prompt"));
                carry_set(&mut stated, "size", input.get("size"));
                "image"
            }
            Render::Music => {
                carry(&mut stated, "prompt", input.get("prompt"));
                carry(&mut stated, "seconds", input.get("seconds"));
                carry_set(&mut stated, "lyrics", input.get("lyrics"));
                "music"
            }
            Render::Speech => {
                carry(&mut stated, "text", input.get("text"));
                carry_set(&mut stated, "voice", input.get("voice"));
                "speech"
            }
            Render::Transcription => {
                let audio = input
                    .get("audio")
                    .and_then(Value::as_str)
                    .ok_or("a transcription names no audio asset")?;
                if !matches!(self.assets.get(audio), Ok(Some(_))) {
                    return Err(format!("no asset {audio}"));
                }
                let bytes = std::fs::read(self.assets.path(audio)).map_err(|e| e.to_string())?;
                stated.insert(
                    "audio".into(),
                    json!(base64::engine::general_purpose::STANDARD.encode(bytes)),
                );
                carry_set(&mut stated, "language", input.get("language"));
                "transcription"
            }
        };
        let priority = if interactive { "interactive" } else { "batch" };
        Ok(json!({ "kind": word, "model": model, "input": stated, "priority": priority }))
    }

    /// One media job: the Server answers a job at once and runs it from its
    /// queue; the job is followed until it ends and its output read once.
    async fn render(
        &self,
        id: &str,
        endpoint: &Endpoint,
        request: &Value,
        cancel: &CancellationToken,
    ) -> Result<Vec<u8>, String> {
        let submitted = send(
            endpoint,
            Call::post("/control/renders", Some(request)).cancel(cancel),
        )
        .await
        .map_err(|e| e.message)?;
        if !submitted.ok() {
            return Err(refusal_of(submitted, &endpoint.provider).await.message);
        }
        let accepted = body_json(submitted, Some(cancel)).await?;
        let job = accepted
            .get("jobId")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let pair = (endpoint.provider.clone(), job.clone());
        self.followed(|pairs| pairs.push(pair.clone()));
        let followed = self.follow(id, endpoint, &job, cancel).await;
        self.followed(|pairs| pairs.retain(|p| *p != pair));
        followed
    }

    /// Follows a Server's render job until it ends, and reads its output
    /// once.
    async fn follow(
        &self,
        id: &str,
        endpoint: &Endpoint,
        job: &str,
        cancel: &CancellationToken,
    ) -> Result<Vec<u8>, String> {
        let ended = CancellationToken::new();
        let _ended = ended.clone().drop_guard();
        let host = endpoint.clone();
        let asked = cancel.clone();
        let cancel_path = format!("/control/renders/{job}/cancel");
        tokio::spawn(async move {
            tokio::select! {
                () = asked.cancelled() => {
                    let _ = send(&host, Call::post(&cancel_path, None)).await;
                }
                () = ended.cancelled() => {}
            }
        });
        let state_path = format!("/control/renders/{job}");
        let output_path = format!("/control/renders/{job}/output");
        loop {
            let res = send(endpoint, Call::get(&state_path).cancel(cancel))
                .await
                .map_err(|e| e.message)?;
            if !res.ok() {
                return Err(refusal_of(res, &endpoint.provider).await.message);
            }
            let state = body_json(res, Some(cancel)).await?;
            match state.get("state").and_then(Value::as_str) {
                Some("done") => {
                    let output = send(endpoint, Call::get(&output_path).cancel(cancel))
                        .await
                        .map_err(|e| e.message)?;
                    if !output.ok() {
                        return Err(refusal_of(output, &endpoint.provider).await.message);
                    }
                    return Ok(output.bytes(Some(cancel)).await?.to_vec());
                }
                Some("failed") => {
                    return Err(state
                        .get("error")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string());
                }
                Some("cancelled") => return Err("the job was cancelled on the host".into()),
                Some("waiting") => {
                    let reason = state
                        .get("reason")
                        .and_then(Value::as_str)
                        .map(String::from);
                    self.update(id, |job| {
                        let moved = reason != job.waiting;
                        job.waiting = reason;
                        moved
                    });
                }
                Some("running") => {
                    let fraction = state.get("progress").and_then(Value::as_f64);
                    self.update(id, |job| {
                        let before = job.progress.as_ref().and_then(|p| p.fraction).map(|f| f.0);
                        if fraction == before {
                            return false;
                        }
                        job.waiting = None;
                        job.progress = Some(JobProgress {
                            fraction: fraction.map(JsNumber),
                        });
                        true
                    });
                }
                _ => {}
            }
            tokio::select! {
                () = tokio::time::sleep(RENDER_POLL) => {}
                () = cancel.cancelled() => return Err("This operation was aborted".into()),
            }
        }
    }
}

/// Embeddings answer as one JSON document of vectors, in the order of the
/// texts.
async fn embed(
    endpoint: &Endpoint,
    model: &str,
    input: &Value,
    cancel: &CancellationToken,
) -> Result<Output, String> {
    let texts = input.get("texts").cloned().unwrap_or(Value::Null);
    let vectors = vectors(endpoint, model, &texts, cancel).await?;
    Ok(Output {
        bytes: serde_json::to_vec(&vectors).map_err(|e| e.to_string())?,
        media_type: "application/json",
        name: "embeddings.json",
    })
}

/// The vector of each text, in the order of the texts.
pub(crate) async fn vectors(
    endpoint: &Endpoint,
    model: &str,
    texts: &Value,
    cancel: &CancellationToken,
) -> Result<Vec<Value>, String> {
    let mut body = Map::new();
    body.insert("model".into(), json!(model));
    body.insert("input".into(), texts.clone());
    let body = Value::Object(body);
    let res = send(
        endpoint,
        Call::post("/v1/embeddings", Some(&body)).cancel(cancel),
    )
    .await
    .map_err(|e| e.message)?;
    if !res.ok() {
        return Err(refusal_of(res, &endpoint.provider).await.message);
    }
    let answer = body_json(res, Some(cancel)).await?;
    let mut rows: Vec<Value> = answer
        .get("data")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let index = |row: &Value| row.get("index").and_then(Value::as_f64).unwrap_or(f64::NAN);
    rows.sort_by(|a, b| {
        index(a)
            .partial_cmp(&index(b))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    Ok(rows
        .into_iter()
        .map(|row| js_whole(row.get("embedding").cloned().unwrap_or(Value::Null)))
        .collect())
}

/// The order a rerank model gives documents for a query: each document's
/// index with its score, best first.
pub(crate) async fn ranked(
    endpoint: &Endpoint,
    model: &str,
    query: &str,
    documents: &[String],
    cancel: &CancellationToken,
) -> Result<Vec<(usize, f64)>, String> {
    let body = json!({ "model": model, "query": query, "documents": documents });
    let res = send(
        endpoint,
        Call::post("/v1/rerank", Some(&body)).cancel(cancel),
    )
    .await
    .map_err(|e| e.message)?;
    if !res.ok() {
        return Err(refusal_of(res, &endpoint.provider).await.message);
    }
    let answer = body_json(res, Some(cancel)).await?;
    let mut order: Vec<(usize, f64)> = answer
        .get("results")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|row| {
            let index = usize::try_from(row.get("index")?.as_u64()?).ok()?;
            let score = row.get("relevance_score")?.as_f64()?;
            (index < documents.len()).then_some((index, score))
        })
        .collect();
    order.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    Ok(order)
}
