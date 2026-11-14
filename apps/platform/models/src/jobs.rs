//! Jobs: one request of a kind other than chat on a card, from submission
//! to its outputs. An embedding runs over the provider's synchronous
//! `/v1/embeddings`, a job that completes in one step, on the platform's
//! own input; every other kind runs as a Server render job on the input
//! the card's schema for the kind takes, followed until it ends, with the
//! share done, the step it is on and its latest preview picture on the
//! way, and cancelled on the host when the caller cancels. An input field
//! of format `asset` names an asset the app holds, which goes to the
//! Server first as an upload streamed from the store, the job's input
//! naming the upload in its place, and which is removed from the Server
//! again where the job fails before it queues. Every move of a job is a `job.progress`
//! frame. Each output is an asset of the session the job ran for, or else
//! of the app, and also of the app that submitted the job when the session
//! is another app's; or, where the request names a folder, a file written
//! there. A render job runs on the Server at the job's priority, and is
//! named in `renders.json` while it is followed, so the next start cancels
//! one the daemon stopped following.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use contract::app::{JsonSchemaObject, ModelKind};
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::models::{
    EMBEDDING, Job, JobOutput, JobProgress, JobSpec, JobStatus, ModelCard, ModelEvent, Priority,
};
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
use toolkit::schemas::schema_problem;

use crate::hearthd::PRIORITY_HEADER;
use crate::openai::{Call, Endpoint, body_json, refusal_of, send};
use crate::registry::{Emit, Registry, model_of};

/// How often a render job is asked where it stands.
const RENDER_POLL: Duration = Duration::from_secs(1);

/// How many ended jobs stay readable.
const KEPT_JOBS: usize = 200;

/// The most texts one embedding job takes.
const EMBED_TEXTS: u64 = 256;

/// The most texts one embeddings request carries.
const EMBED_BATCH: usize = 32;

/// The most documents one rerank request carries, as many as a Hearthscale
/// Server ranks in one request.
const RANK_BATCH: usize = 64;

/// The input an embedding job takes on any card: the texts, in the order
/// their vectors come back.
pub(crate) fn embedding_spec() -> JobSpec {
    let input = json!({
        "type": "object",
        "properties": {
            "texts": {
                "type": "array",
                "items": { "type": "string" },
                "minItems": 1,
                "maxItems": EMBED_TEXTS,
                "description": "The texts to turn into vectors",
            },
        },
        "required": ["texts"],
        "additionalProperties": false,
    });
    JobSpec {
        input: input.as_object().cloned().unwrap_or_default(),
    }
}

/// A folder of one of the app's writable mounts: the check that answers
/// where its files go on this computer, run when the outputs are written,
/// and the path inside the mount the outputs name.
pub struct Saved {
    pub folder: Box<dyn Fn() -> Result<PathBuf, String> + Send>,
    pub path: String,
}

/// One job as its caller asks for it: the kind, the input, the card it
/// names, where its outputs go, the app it runs for and the session and
/// the call it runs inside.
pub struct JobOrder<'a> {
    pub kind: ModelKind,
    pub input: Map<String, Value>,
    pub model: Option<&'a str>,
    pub save: Option<Saved>,
    pub app: &'a str,
    pub session: Option<&'a str>,
    pub call: Option<&'a str>,
    pub priority: Priority,
}

/// What a job made: its outputs, each with its name, its media type and
/// its bytes, and what it states beside them.
struct Made {
    outputs: Vec<(String, String, Vec<u8>)>,
    data: Option<Map<String, Value>>,
}

/// What a completed job keeps: its outputs as assets or files, and what it
/// states beside them.
struct Kept {
    outputs: Vec<JobOutput>,
    data: Option<Map<String, Value>>,
}

type EachField<'a> = dyn FnMut(&str, &Value) -> Result<Value, String> + 'a;

/// The latest preview a job shows, and the owners whose reference to it
/// the job added, which go when a newer preview or the job's end takes
/// its place.
#[derive(Default)]
struct Preview {
    asset: Option<String>,
    added: Vec<AssetOwner>,
}

struct Held {
    job: Job,
    input: Map<String, Value>,
    card: ModelCard,
    save: Option<Saved>,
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

/// Whether a media type is one a field takes: the same type, or any of a
/// top-level type a `type/*` names.
fn fits(wanted: &str, media_type: &str) -> bool {
    let essence = media_type.split(';').next().unwrap_or("").trim();
    match wanted.strip_suffix("/*") {
        Some(top) => essence.split('/').next() == Some(top),
        None => essence.eq_ignore_ascii_case(wanted),
    }
}

/// Replaces every id in a field of `format`, alone or in an array, at any
/// depth of the schema's properties.
fn each_field(
    format: &str,
    schema: &Value,
    value: &mut Value,
    each: &mut EachField<'_>,
) -> Result<(), String> {
    if schema.get("format").and_then(Value::as_str) == Some(format) {
        if let Some(id) = value.as_str() {
            *value = each(id, schema)?;
        }
        return Ok(());
    }
    if let (Some(properties), Some(fields)) = (
        schema.get("properties").and_then(Value::as_object),
        value.as_object_mut(),
    ) {
        for (name, field) in fields.iter_mut() {
            if let Some(inner) = properties.get(name) {
                each_field(format, inner, field, each)?;
            }
        }
    }
    if let (Some(items), Some(values)) = (schema.get("items"), value.as_array_mut()) {
        for item in values {
            each_field(format, items, item, each)?;
        }
    }
    Ok(())
}

/// A name a Server gave an output, as a file name in a folder.
fn file_name(name: &str) -> Result<&str, String> {
    let plain =
        !name.is_empty() && name != "." && name != ".." && !name.contains(['/', '\\', ':', '\0']);
    plain
        .then_some(name)
        .ok_or_else(|| format!("the Server named an output \"{name}\", which is not a file name"))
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

    /// The schema of the input a card takes for a kind, or the refusal in
    /// words for a card that runs no job of the kind.
    fn schema_of<'a>(
        card: &'a ModelCard,
        kind: &ModelKind,
    ) -> Result<&'a JsonSchemaObject, String> {
        card.jobs
            .as_ref()
            .and_then(|jobs| jobs.get(kind.as_str()))
            .map(|spec| &spec.input)
            .ok_or_else(|| format!("{} runs no {} job", card.label, kind.as_str()))
    }

    /// Also refuses an asset the app does not hold or of the wrong media
    /// type, and a model card of another provider.
    pub fn check(
        &self,
        card: &ModelCard,
        kind: &ModelKind,
        input: &Map<String, Value>,
        app: &str,
    ) -> Result<(), String> {
        let schema = Self::schema_of(card, kind)?;
        let mut value = Value::Object(input.clone());
        if let Some(problem) = schema_problem(schema, &value, "the input") {
            return Err(problem);
        }
        let schema = Value::Object(schema.clone());
        each_field("model", &schema, &mut value, &mut |id, _| {
            if id.starts_with(&format!("{}/", card.provider)) {
                Ok(Value::Null)
            } else {
                Err(format!(
                    "{id} is not a model of {}, which runs this job",
                    card.provider
                ))
            }
        })?;
        each_field("asset", &schema, &mut value, &mut |id, field| {
            let wanted = field.get("contentMediaType").and_then(Value::as_str);
            if !store::assets::app_holds(&self.assets, &self.store, app, id) {
                return Err(format!("this app holds no asset {id}"));
            }
            let media_type = self
                .assets
                .get(id)
                .map_err(|e| e.to_string())?
                .ok_or_else(|| format!("no asset {id}"))?
                .media_type;
            match wanted {
                Some(wanted) if !fits(wanted, &media_type) => Err(format!(
                    "the asset {id} is {media_type}, and the field takes {wanted}"
                )),
                _ => Ok(Value::Null),
            }
        })
    }

    /// Submits one checked job on a card and answers it queued; the work
    /// runs on.
    pub fn submit(self: &Arc<Self>, order: JobOrder<'_>, card: ModelCard) -> Job {
        let id = random_hex(8);
        let job = Job {
            id: id.clone(),
            kind: order.kind,
            app: order.app.to_string(),
            session: order.session.map(String::from),
            call_id: order.call.map(String::from),
            model: card.id.clone(),
            priority: order.priority,
            status: JobStatus::Queued,
            submitted_at: now_iso(),
            waiting: None,
            progress: None,
            outputs: None,
            data: None,
            error: None,
            finished_at: None,
        };
        {
            let mut held = self.lock();
            held.insert(
                id.clone(),
                Held {
                    job: job.clone(),
                    input: order.input,
                    card,
                    save: order.save,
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
        tokio::spawn(async move { jobs.run(&id).await });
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

    fn end(&self, id: &str, status: JobStatus, kept: Option<Kept>, error: Option<String>) {
        self.update(id, |job| {
            job.status = status;
            if let Some(kept) = kept {
                job.outputs = Some(kept.outputs);
                job.data = kept.data;
            }
            job.error = error;
            job.finished_at = Some(now_iso());
            job.progress = None;
            true
        });
        if let Some(held) = self.lock().get(id) {
            held.ended.notify_waiters();
        }
    }

    async fn run(&self, id: &str) {
        let Some((job, input, card, cancel)) = self.lock().get_mut(id).map(|held| {
            (
                held.job.clone(),
                std::mem::take(&mut held.input),
                held.card.clone(),
                held.cancel.clone(),
            )
        }) else {
            return;
        };
        let made = match self.produce(&job, input, &card, &cancel).await {
            _ if cancel.is_cancelled() => return self.end(id, JobStatus::Cancelled, None, None),
            Ok(made) => made,
            Err(words) => return self.end(id, JobStatus::Failed, None, Some(words)),
        };
        // Once its outputs are being kept, a job completes with them: a
        // cancel that comes now is too late.
        match self.keep(&job, made) {
            Ok(kept) => self.end(id, JobStatus::Completed, Some(kept), None),
            Err(words) => self.end(id, JobStatus::Failed, None, Some(words)),
        }
    }

    /// Runs the job on its card's provider.
    async fn produce(
        &self,
        job: &Job,
        input: Map<String, Value>,
        card: &ModelCard,
        cancel: &CancellationToken,
    ) -> Result<Made, String> {
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this device", card.provider))?;
        self.update(&job.id, |job| {
            job.status = JobStatus::Running;
            true
        });
        if job.kind == *EMBEDDING {
            let texts: Vec<String> = input
                .get("texts")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(String::from)
                .collect();
            let vectors = vectors(
                &endpoint,
                model_of(card),
                &texts,
                Wanted {
                    dimensions: None,
                    priority: job.priority,
                },
                cancel,
            )
            .await?;
            return Ok(Made {
                outputs: vec![(
                    "embeddings.json".into(),
                    "application/json".into(),
                    serde_json::to_vec(&vectors).map_err(|e| e.to_string())?,
                )],
                data: None,
            });
        }
        let schema = Value::Object(Self::schema_of(card, &job.kind)?.clone());
        let mut input = Value::Object(input);
        each_field("model", &schema, &mut input, &mut |id, _| {
            id.get(card.provider.len() + 1..)
                .map(|model| Value::String(model.to_string()))
                .ok_or_else(|| format!("{id} is not a model of {}", card.provider))
        })?;
        let mut named: Vec<String> = Vec::new();
        each_field("asset", &schema, &mut input, &mut |id, _| {
            if !named.iter().any(|known| known == id) {
                named.push(id.to_string());
            }
            Ok(Value::String(id.to_string()))
        })?;
        let mut uploads = HashMap::with_capacity(named.len());
        for id in named {
            match self.upload(&endpoint, &id, cancel).await {
                Ok(upload) => {
                    uploads.insert(id, upload);
                }
                Err(words) => {
                    self.discard(&endpoint, uploads.values()).await;
                    return Err(words);
                }
            }
        }
        each_field("asset", &schema, &mut input, &mut |id, _| {
            let upload = uploads
                .get(id)
                .ok_or_else(|| format!("asset {id} was not uploaded"))?;
            Ok(json!({ "upload": upload }))
        })?;
        let request = json!({
            "kind": job.kind,
            "model": model_of(card),
            "input": input,
            "priority": job.priority.as_str(),
        });
        self.render(job, &endpoint, &request, cancel, &uploads)
            .await
    }

    /// Removes the uploads of a job the Server did not queue, which would
    /// otherwise wait out their expiry on its disk; one the Server removed
    /// with its refusal is gone already.
    async fn discard<'a>(&self, endpoint: &Endpoint, uploads: impl Iterator<Item = &'a String>) {
        for upload in uploads {
            let path = format!("/control/uploads/{upload}");
            if let Err(e) = send(endpoint, Call::delete(&path)).await {
                self.log.write(
                    "models",
                    LogLevel::Warn,
                    &format!(
                        "{}: upload {upload} was not removed: {}",
                        endpoint.provider, e.message
                    ),
                );
            }
        }
    }

    /// Sends an asset the app holds to the Server as an upload, streamed
    /// from the store, and answers the upload's id.
    async fn upload(
        &self,
        endpoint: &Endpoint,
        id: &str,
        cancel: &CancellationToken,
    ) -> Result<String, String> {
        let asset = self
            .assets
            .get(id)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| format!("no asset {id}"))?;
        let file = tokio::fs::File::open(self.assets.path(id))
            .await
            .map_err(|e| format!("asset {id}: {e}"))?;
        let res = send(
            endpoint,
            Call::post_file("/control/uploads", file, asset.bytes, &asset.media_type)
                .cancel(cancel),
        )
        .await
        .map_err(|e| e.message)?;
        if !res.ok() {
            return Err(refusal_of(res, &endpoint.provider).await.message);
        }
        let accepted = body_json(res, Some(cancel)).await?;
        accepted
            .get("upload")
            .and_then(Value::as_str)
            .map(String::from)
            .ok_or_else(|| "the Server took the upload and named no id for it".to_string())
    }

    /// The owners of what a job keeps as assets: the session it ran for,
    /// or else its app, and also its app when the session is another app's.
    fn owners(&self, job: &Job) -> Vec<AssetOwner> {
        let app = AssetOwner {
            kind: AssetOwnerKind::App,
            id: job.app.clone(),
        };
        let Some(session) = &job.session else {
            return vec![app];
        };
        let owner = AssetOwner {
            kind: AssetOwnerKind::Session,
            id: session.clone(),
        };
        let theirs = self.store.summary(session).ok().flatten().map(|s| s.app);
        if theirs.as_deref() == Some(job.app.as_str()) {
            vec![owner]
        } else {
            vec![owner, app]
        }
    }

    /// Keeps each output: as a file in the folder the request names, or as
    /// an asset of the job's owners. Outputs that cannot all be kept keep
    /// none: the files written before the failure are removed, and the
    /// references published before it let go.
    fn keep(&self, job: &Job, made: Made) -> Result<Kept, String> {
        let saved = self
            .lock()
            .get_mut(&job.id)
            .and_then(|held| held.save.take());
        let outputs = match saved {
            Some(saved) => self.write(&saved, made.outputs)?,
            None => self.publish_all(job, made.outputs)?,
        };
        Ok(Kept {
            outputs,
            data: made.data,
        })
    }

    /// Writes each output into the folder the request names, as the
    /// folder's check answers it now.
    fn write(
        &self,
        saved: &Saved,
        outputs: Vec<(String, String, Vec<u8>)>,
    ) -> Result<Vec<JobOutput>, String> {
        for (name, ..) in &outputs {
            file_name(name)?;
        }
        let folder = (saved.folder)()?;
        let base = saved.path.trim_end_matches('/');
        let mut written: Vec<PathBuf> = Vec::with_capacity(outputs.len());
        let mut kept = Vec::with_capacity(outputs.len());
        for (name, media_type, bytes) in outputs {
            let target = folder.join(&name);
            if let Err(e) = atomic_write(&target, &bytes) {
                for file in &written {
                    if let Err(e) = std::fs::remove_file(file) {
                        self.log.write(
                            "models",
                            LogLevel::Warn,
                            &format!("{}: {e}", file.display()),
                        );
                    }
                }
                return Err(format!("{}: {e}", target.display()));
            }
            written.push(target);
            let path = if base.is_empty() {
                name.clone()
            } else {
                format!("{base}/{name}")
            };
            kept.push(JobOutput {
                name,
                media_type,
                asset: None,
                path: Some(path),
            });
        }
        Ok(kept)
    }

    /// Publishes each output as an asset of the job's owners.
    fn publish_all(
        &self,
        job: &Job,
        outputs: Vec<(String, String, Vec<u8>)>,
    ) -> Result<Vec<JobOutput>, String> {
        let owners = self.owners(job);
        let mut added: Vec<(String, Vec<AssetOwner>)> = Vec::with_capacity(outputs.len());
        let mut kept = Vec::with_capacity(outputs.len());
        for (name, media_type, bytes) in outputs {
            let (asset, by) = match self.publish(&bytes, &media_type, &owners, &name) {
                Ok(published) => published,
                Err(words) => {
                    for (asset, by) in &added {
                        self.release(asset, by);
                    }
                    return Err(words);
                }
            };
            added.push((asset.clone(), by));
            kept.push(JobOutput {
                name,
                media_type,
                asset: Some(asset),
                path: None,
            });
        }
        Ok(kept)
    }

    /// Publishes bytes for each owner that does not hold them yet, and
    /// answers their asset with the owners whose reference it added; a
    /// refusal lets go of those references before it answers.
    fn publish(
        &self,
        bytes: &[u8],
        media_type: &str,
        owners: &[AssetOwner],
        name: &str,
    ) -> Result<(String, Vec<AssetOwner>), String> {
        let id = store::assets::id_of(bytes);
        let mut added = Vec::with_capacity(owners.len());
        for owner in owners {
            if matches!(self.assets.held(&id, owner), Ok(true)) {
                continue;
            }
            if let Err(e) = self.assets.publish(bytes, media_type, owner, Some(name)) {
                self.release(&id, &added);
                return Err(e.to_string());
            }
            added.push(owner.clone());
        }
        Ok((id, added))
    }

    /// Lets go of the references to an asset that a job added.
    fn release(&self, id: &str, owners: &[AssetOwner]) {
        for owner in owners {
            if let Err(e) = self.assets.release(id, owner) {
                self.log
                    .write("models", LogLevel::Warn, &format!("asset {id}: {e}"));
            }
        }
    }

    /// Shows a preview picture as an asset of the job's owners, in the
    /// place of the one before.
    fn show(
        &self,
        job: &Job,
        preview: &mut Preview,
        bytes: &[u8],
        media_type: &str,
    ) -> Result<String, String> {
        let id = store::assets::id_of(bytes);
        if preview.asset.as_deref() == Some(id.as_str()) {
            return Ok(id);
        }
        let (id, added) = self.publish(bytes, media_type, &self.owners(job), "preview")?;
        self.hide(preview);
        *preview = Preview {
            asset: Some(id.clone()),
            added,
        };
        Ok(id)
    }

    /// Lets go of the references a preview added.
    fn hide(&self, preview: &mut Preview) {
        if let Some(id) = preview.asset.take() {
            self.release(&id, &std::mem::take(&mut preview.added));
        }
    }

    /// One render job: the Server answers a job at once and runs it from
    /// its queue; the job is followed until it ends, its previews shown on
    /// the way, and each of its outputs read once. A job the Server does
    /// not queue removes the uploads sent for it.
    async fn render(
        &self,
        job: &Job,
        endpoint: &Endpoint,
        request: &Value,
        cancel: &CancellationToken,
        uploads: &HashMap<String, String>,
    ) -> Result<Made, String> {
        let queued = async {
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
            accepted
                .get("jobId")
                .and_then(Value::as_str)
                .map(String::from)
                .ok_or_else(|| "the Server accepted the job and named no id for it".to_string())
        };
        let remote = match queued.await {
            Ok(remote) => remote,
            Err(words) => {
                self.discard(endpoint, uploads.values()).await;
                return Err(words);
            }
        };
        let pair = (endpoint.provider.clone(), remote.clone());
        self.followed(|pairs| pairs.push(pair.clone()));
        let mut preview = Preview::default();
        let followed = self
            .follow(job, endpoint, &remote, cancel, &mut preview)
            .await;
        self.hide(&mut preview);
        self.followed(|pairs| pairs.retain(|p| *p != pair));
        followed
    }

    /// The latest preview of a Server's render job, as an asset of the
    /// job's owners.
    async fn preview(
        &self,
        job: &Job,
        endpoint: &Endpoint,
        remote: &str,
        cancel: &CancellationToken,
        preview: &mut Preview,
    ) -> Result<String, String> {
        let path = format!("/control/renders/{remote}/preview");
        let res = send(endpoint, Call::get(&path).cancel(cancel))
            .await
            .map_err(|e| e.message)?;
        if !res.ok() {
            return Err(refusal_of(res, &endpoint.provider).await.message);
        }
        let media_type = res
            .content_type
            .as_ref()
            .and_then(|kind| kind.to_str().ok())
            .map(String::from)
            .ok_or("the Server named no media type for the preview")?;
        let bytes = res.bytes(Some(cancel)).await?;
        self.show(job, preview, &bytes, &media_type)
    }

    /// Follows a Server's render job until it ends, with its share, its
    /// step and its previews, and reads each of its outputs once.
    async fn follow(
        &self,
        job: &Job,
        endpoint: &Endpoint,
        remote: &str,
        cancel: &CancellationToken,
        preview: &mut Preview,
    ) -> Result<Made, String> {
        let ended = CancellationToken::new();
        let _ended = ended.clone().drop_guard();
        let host = endpoint.clone();
        let asked = cancel.clone();
        let cancel_path = format!("/control/renders/{remote}/cancel");
        tokio::spawn(async move {
            tokio::select! {
                () = asked.cancelled() => {
                    let _ = send(&host, Call::post(&cancel_path, None)).await;
                }
                () = ended.cancelled() => {}
            }
        });
        let state_path = format!("/control/renders/{remote}");
        let mut previews = 0;
        loop {
            let res = send(endpoint, Call::get(&state_path).cancel(cancel))
                .await
                .map_err(|e| e.message)?;
            if !res.ok() {
                return Err(refusal_of(res, &endpoint.provider).await.message);
            }
            let state = body_json(res, Some(cancel)).await?;
            match state.get("state").and_then(Value::as_str) {
                Some("completed") => return self.outputs(endpoint, remote, &state, cancel).await,
                Some("failed") => {
                    return Err(state
                        .get("error")
                        .and_then(Value::as_str)
                        .filter(|words| !words.is_empty())
                        .unwrap_or("the job failed on the Server, which named no reason")
                        .to_string());
                }
                Some("cancelled") => return Err("the job was cancelled on the host".into()),
                Some("queued") => {}
                Some("waiting") => {
                    let reason = state
                        .get("reason")
                        .and_then(Value::as_str)
                        .map(String::from);
                    self.update(&job.id, |job| {
                        let moved = reason != job.waiting;
                        job.waiting = reason;
                        moved
                    });
                }
                Some("running") => {
                    let made = state.get("preview").and_then(Value::as_u64).unwrap_or(0);
                    let shown = if made > previews {
                        previews = made;
                        match self.preview(job, endpoint, remote, cancel, preview).await {
                            Ok(asset) => Some(asset),
                            Err(words) => {
                                self.log.write(
                                    "models",
                                    LogLevel::Warn,
                                    &format!(
                                        "{}: a preview of job {}: {words}",
                                        endpoint.provider, job.id
                                    ),
                                );
                                None
                            }
                        }
                    } else {
                        None
                    };
                    let progress = JobProgress {
                        fraction: state.get("progress").and_then(Value::as_f64).map(JsNumber),
                        phase: state.get("phase").and_then(Value::as_str).map(String::from),
                        preview: shown.or_else(|| preview.asset.clone()),
                    };
                    self.update(&job.id, |job| {
                        if job.progress.as_ref() == Some(&progress) {
                            return false;
                        }
                        job.waiting = None;
                        job.progress = Some(progress);
                        true
                    });
                }
                Some(other) => {
                    return Err(format!(
                        "the Server named the job's state \"{other}\", which the platform does not know"
                    ));
                }
                None => return Err("the Server named no state for the job".into()),
            }
            tokio::select! {
                () = tokio::time::sleep(RENDER_POLL) => {}
                () = cancel.cancelled() => return Err("This operation was aborted".into()),
            }
        }
    }

    /// Reads each output a completed render job lists, in its order, with
    /// what the job states beside them.
    async fn outputs(
        &self,
        endpoint: &Endpoint,
        remote: &str,
        state: &Value,
        cancel: &CancellationToken,
    ) -> Result<Made, String> {
        let listed = state
            .get("outputs")
            .and_then(Value::as_array)
            .ok_or("the Server's completed job lists no outputs")?;
        let mut outputs = Vec::with_capacity(listed.len());
        for (index, output) in listed.iter().enumerate() {
            let name = output
                .get("name")
                .and_then(Value::as_str)
                .ok_or("the Server named no output")?;
            let media_type = output
                .get("mediaType")
                .and_then(Value::as_str)
                .ok_or_else(|| format!("the Server named no media type for {name}"))?;
            let path = format!("/control/renders/{remote}/outputs/{index}");
            let res = send(endpoint, Call::get(&path).cancel(cancel))
                .await
                .map_err(|e| e.message)?;
            if !res.ok() {
                return Err(refusal_of(res, &endpoint.provider).await.message);
            }
            let bytes = res.bytes(Some(cancel)).await?.to_vec();
            outputs.push((name.to_string(), media_type.to_string(), bytes));
        }
        Ok(Made {
            outputs,
            data: state.get("data").and_then(Value::as_object).cloned(),
        })
    }
}

/// What a Hearthscale Server is asked beside the texts of a vectors
/// request: the length each vector is cut to, where one is named, and the
/// priority it runs at.
#[derive(Clone, Copy)]
pub(crate) struct Wanted {
    pub dimensions: Option<u32>,
    pub priority: Priority,
}

/// The vector of each text, in the order of the texts, asked in requests of
/// at most `EMBED_BATCH` texts; a Hearthscale Server is also asked what
/// `wanted` names.
pub(crate) async fn vectors(
    endpoint: &Endpoint,
    model: &str,
    texts: &[String],
    wanted: Wanted,
    cancel: &CancellationToken,
) -> Result<Vec<Value>, String> {
    let mut out = Vec::with_capacity(texts.len());
    for batch in texts.chunks(EMBED_BATCH) {
        let mut body = json!({ "model": model, "input": batch });
        if endpoint.hearthd
            && let Some(dimensions) = wanted.dimensions
        {
            body["dimensions"] = json!(dimensions);
        }
        let mut call = Call::post("/v1/embeddings", Some(&body)).cancel(cancel);
        if endpoint.hearthd {
            call = call.header(PRIORITY_HEADER, wanted.priority.as_str());
        }
        let res = send(endpoint, call).await.map_err(|e| e.message)?;
        if !res.ok() {
            return Err(refusal_of(res, &endpoint.provider).await.message);
        }
        let answer = body_json(res, Some(cancel)).await?;
        let mut rows: Vec<Value> = answer
            .get("data")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        if rows.len() != batch.len() {
            return Err(format!(
                "{} answered {} vectors for {} texts",
                endpoint.provider,
                rows.len(),
                batch.len()
            ));
        }
        let index = |row: &Value| row.get("index").and_then(Value::as_f64).unwrap_or(f64::NAN);
        rows.sort_by(|a, b| {
            index(a)
                .partial_cmp(&index(b))
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        out.extend(
            rows.into_iter()
                .map(|row| js_whole(row.get("embedding").cloned().unwrap_or(Value::Null))),
        );
    }
    Ok(out)
}

/// The order a rerank model on a Hearthscale Server gives documents for a
/// query, asked at the priority in requests of at most `RANK_BATCH`
/// documents, each scored on its own: each document's index with its
/// score, best first.
pub(crate) async fn ranked(
    endpoint: &Endpoint,
    model: &str,
    query: &str,
    documents: &[String],
    priority: Priority,
    cancel: &CancellationToken,
) -> Result<Vec<(usize, f64)>, String> {
    let mut order: Vec<(usize, f64)> = Vec::with_capacity(documents.len());
    for (part, batch) in documents.chunks(RANK_BATCH).enumerate() {
        let body = json!({
            "model": model,
            "query": query,
            "documents": batch,
        });
        let res = send(
            endpoint,
            Call::post("/v1/rerank", Some(&body))
                .header(PRIORITY_HEADER, priority.as_str())
                .cancel(cancel),
        )
        .await
        .map_err(|e| e.message)?;
        if !res.ok() {
            return Err(refusal_of(res, &endpoint.provider).await.message);
        }
        let answer = body_json(res, Some(cancel)).await?;
        order.extend(
            answer
                .get("results")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|row| {
                    let index = usize::try_from(row.get("index")?.as_u64()?).ok()?;
                    let score = row.get("relevance_score")?.as_f64()?;
                    (index < batch.len()).then_some((part * RANK_BATCH + index, score))
                }),
        );
    }
    order.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    Ok(order)
}
