//! Rust mirror of the inference half of `packages/contract`: `control.ts`
//! and the constants of `index.ts`. The model settings, the plans, the
//! runtime spec and the render jobs are mirrored where the Server uses them. The TS package is the canonical statement of the shapes; the
//! two are kept in sync by hand, loudly.

use serde::{Deserialize, Serialize};

use crate::render::Priority;

pub const CONTRACT_VERSION: &str = "5.0.0";

/// Well-known loopback port for same-machine discovery. Never the directory
/// service: local use must work with no account and no internet.
pub const LOOPBACK_PORT: u16 = 7283;

/// ALPN for the identical protocol served over iroh streams.
pub const IROH_ALPN: &[u8] = b"hearthscale/contract/5";

/// A peer asking again to be let in; the connection carries nothing else.
pub const KNOCK_ALPN: &[u8] = b"hearthscale/knock/1";

/// `POST /v1/tokenize`: a text to count on a language model.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenizeRequest {
    pub model: String,
    pub text: String,
}

/// The tokens the text takes on the model, by its runtime's own tokenizer.
#[derive(Clone, Serialize, Deserialize)]
pub struct TokenCount {
    pub tokens: u64,
}

/// Every error body the Server answers.
#[derive(Serialize, Deserialize)]
pub struct InferenceError {
    pub error: InferenceErrorBody,
}

/// A `context_overflow` states the tokens the request takes and the window
/// the model loaded with, the longest the model reads where the request is
/// longer than that, or the longest that memory holds where a load with
/// the request's context does not fit, where the runtime counts them.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceErrorBody {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_tokens: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_tokens: Option<u64>,
}

/// `POST /v1/audio/transcriptions/streams` opens a transcription stream on
/// a transcription model; the answer names the stream. `pauses` says
/// whether a pause in the sound ends a segment; else one segment runs
/// until the stream ends. `words` names terms the sound holds, such as
/// names: an engine that takes hints favours them, and on any other the text
/// is corrected to them. `aliases` names, for a term, what the model may write
/// for it. `translate` asks for English on a model that translates, or not,
/// over the model's saved setting; any other model writes what it hears.
/// `filterSilence` leaves out what holds no voice, once the voice detector runs.
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct TranscriptionStreamOpen {
    pub model: String,
    pub language: Option<String>,
    pub pauses: bool,
    pub words: Option<Vec<String>>,
    pub aliases: Option<std::collections::BTreeMap<String, Vec<String>>>,
    pub translate: Option<bool>,
    #[serde(default)]
    pub filter_silence: bool,
}

/// `live` says whether the open segment's words come while they are
/// spoken, as `partial` frames; else each segment comes once it ends.
#[derive(Serialize)]
pub struct TranscriptionStreamOpened {
    pub id: String,
    pub live: bool,
}

/// `POST /v1/audio/transcriptions/streams/{id}/audio`: at most 10 s of
/// 16 kHz mono 16-bit little-endian PCM, in base64.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TranscriptionStreamAudio {
    pub pcm: String,
}

/// The frames on `GET /v1/audio/transcriptions/streams/{id}/events`: the
/// open segment's text so far, each segment's text with its start and end
/// in seconds from the stream's start, in order, a segment that failed,
/// and `done` after the last.
#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum TranscriptionStreamEvent {
    Partial {
        index: u64,
        text: String,
        /// The words after `text` that may still change.
        #[serde(skip_serializing_if = "Option::is_none")]
        tentative: Option<String>,
    },
    Segment {
        index: u64,
        start: f64,
        end: f64,
        text: String,
    },
    Error {
        index: u64,
        message: String,
    },
    Done,
}

/// The mDNS service a Server advertises itself under, its computer's name
/// the record's user data, so a computer on its network finds it with no
/// internet at all.
pub const MDNS_SERVICE: &str = "hearthscale-server";

/// The header that names an embedding or ranking request's priority,
/// `batch` for work no person waits on. A header keeps the request's body
/// one that every Server of this major takes.
pub const PRIORITY_HEADER: &str = "x-hearthscale-priority";

/// The Server's folder in the product's folder of the system's per-user
/// data.
pub const INFERENCE_FOLDER: &str = "inference";

/// The keychain entry of the inference token the Server mints, and the
/// owner-only file in the Server's folder that holds it on Linux.
pub const INFERENCE_TOKEN_SERVICE: &str = "hearthscale";
pub const INFERENCE_TOKEN_ACCOUNT: &str = "inference-token";
pub const INFERENCE_TOKEN_FILE: &str = "token";

/// `POST /control/renders`: one media job, answered with its id at once.
/// `kind` names the adapter, `input` must fit the input schema the model
/// lists for that kind in `jobs`, with each asset field a `RenderUpload`.
/// An interactive job, one a person waits on, runs before every batch job
/// of its lane; every job names its priority.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RenderRequest {
    pub kind: String,
    pub model: String,
    pub input: serde_json::Value,
    pub priority: Priority,
}

/// A job kind a model runs: the JSON Schema of its input. A property of
/// `"format": "asset"`, alone or as the items of an array, names a file by
/// its asset id on the app's side, `contentMediaType` saying what it takes
/// and its description the limits the model sets on it; it reaches the
/// Server as a `RenderUpload` in the same place. A property's `default` is
/// what the model's saved settings give a job that leaves it out, as an
/// image model's picture size, steps and guidance.
#[derive(Clone, Serialize, Deserialize)]
pub struct JobSpec {
    pub input: serde_json::Value,
}

/// An asset field's value in a render request: an upload of the
/// requester's.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RenderUpload {
    pub upload: String,
}

/// The answer to `POST /control/uploads`: the upload's id and the bytes
/// the Server holds.
#[derive(Serialize)]
pub struct UploadAccepted {
    pub upload: String,
    pub bytes: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HelloRequest {
    pub contract_version: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HelloResponse {
    pub contract_version: String,
    /// Set when the requester's major version differs from the server's.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub outdated: Option<String>,
    /// The Server's id, the `distinct_id` of its usage events.
    pub server_id: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthStatus {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    /// The daemon's own version, for the update card.
    pub version: &'static str,
    pub engines: Vec<EngineState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub degraded: Option<bool>,
    /// The runtime families whose newer build the person has not seen.
    pub runtime_updates: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineState {
    pub name: String,
    pub version: String,
    pub state: EngineRunState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EngineRunState {
    Running,
    Stopped,
    Failed,
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CatalogModelState {
    Absent,
    Downloading,
    Present,
    Loading,
    Resident,
    Failed,
    Unavailable,
}

/// What the engine allocated for a loaded model, and the load settings it
/// was asked for; present only while it is loaded. A setting no layer of
/// the resolution order stated is absent, because the value is the
/// engine's own and this daemon does not know it.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInstance {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_length: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gpu_offload: Option<crate::load::GpuOffload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub flash_attention: Option<bool>,
    pub loaded_at: u64,
    pub keep_alive_seconds: u64,
    /// Seconds since the last request through this model ended, which is
    /// what the keep-alive counts; null while one is streaming through it.
    pub idle_seconds: Option<u64>,
    pub pinned: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tokens_per_second: Option<f64>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogCapabilities {
    pub tasks: Vec<String>,
    pub vision: bool,
    pub tools: bool,
    pub reasoning: bool,
    /// The levels a request's `reasoning_effort` names that the model
    /// thinks at, least first; empty for a model that does not think.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub reasoning_levels: Vec<String>,
    /// The level a request that names none runs at, where the model's
    /// settings run it at one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning_level: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speech: Option<SpeechFacts>,
}

/// What a transcription model's card and file state about it. A list is
/// empty, and a field null, where neither says.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SpeechFacts {
    /// The languages it hears, by their short codes.
    pub languages: Vec<String>,
    /// The percent of words, or of characters in a language written without
    /// spaces, its publisher measured wrong on a public test set, by language.
    pub errors: std::collections::BTreeMap<String, f64>,
    /// How long 30 s of speech took on a graphics device, as its publisher
    /// measured it on the reference computer most like this Server.
    pub seconds: Option<f64>,
    /// The same on the processor.
    pub processor_seconds: Option<f64>,
    /// It writes English from another language.
    pub translates: Option<bool>,
    /// It tells the language by itself.
    pub detects: Option<bool>,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressBytes {
    pub received_bytes: u64,
    pub total_bytes: u64,
}

pub fn deserialize_catalog_role<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<String, D::Error> {
    let role = String::deserialize(deserializer)?;
    if !matches!(
        role.as_str(),
        "chat"
            | "utility"
            | "vision"
            | "image"
            | "video"
            | "transcription"
            | "speech"
            | "music"
            | "separation"
            | "upscale"
            | "diarization"
            | "embedding"
            | "rerank"
            | "draft-eagle3"
            | "draft-dflash"
            | "draft-dspark"
            | "draft-mtp"
            | "adapter"
    ) {
        return Err(serde::de::Error::custom(format!(
            "Unknown model role: {role}"
        )));
    }
    Ok(role)
}

/// Resolved publisher identity, independent of the model architecture.
/// `GET /v1/publishers/{owner}/picture` answers the picture of the Hub
/// user or organisation `repository` names first: its bytes as
/// `image/png`, `image/jpeg`, `image/webp`, `image/gif` or
/// `image/svg+xml`, with `cache-control: max-age=86400`. A 404
/// `invalid_request` says no picture is known for the owner, and a 400
/// `invalid_request` refuses a name that is not one Hub path segment of
/// ASCII letters, digits, `-`, `_` and `.`.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelIdentity {
    pub publisher: String,
    pub repository: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogModel {
    pub id: String,
    pub name: String,
    /// The name the person sees the model under, in every list and in the
    /// Server's own words.
    pub label: String,
    pub identity: ModelIdentity,
    #[serde(deserialize_with = "deserialize_catalog_role")]
    pub role: String,
    pub engine: String,
    pub format: String,
    pub quantization: String,
    pub size_bytes: u64,
    /// The projector's among `size_bytes`, 0 where the model has none.
    pub projector_bytes: u64,
    pub params: Option<u64>,
    pub max_context_length: Option<u32>,
    pub context_tokens: Option<u32>,
    pub capabilities: CatalogCapabilities,
    pub location: String,
    pub provider: String,
    pub state: CatalogModelState,
    /// On `failed` and `absent`, why the last load or download failed; on
    /// `unavailable`, in words, what the model needs to run here and where
    /// the person gets it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress: Option<DownloadProgressBytes>,
    /// How much of the load is done, 0 to 1, while the state is `loading`
    /// and the runtime reports it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub load: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub instance: Option<ModelInstance>,
    pub curated: bool,
    /// A download from a Hub search that no plan names: nothing installed
    /// through a plan still counts on it.
    pub unused: bool,
    /// The licence the recommendation states.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub license: Option<ModelLicense>,
    /// The bytes of the newer files the recommendation names for this model.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub newer_bytes: Option<u64>,
    /// Why this computer cannot hold the model and still leave half of its
    /// system memory to everything else, in words, weighed from its total
    /// memory and the model's files, never from what is free at the moment.
    /// Stated for a present model of a language runtime that does not fit.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cramped: Option<String>,
    /// What loading the model takes now, as the memory broker plans it:
    /// stated for a present model of a language runtime that its build has
    /// read, and not while it is resident; for a present media model, what
    /// a job of it takes for the request the plan's words name.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub memory: Option<MemoryPlan>,
    /// The kinds of media job the model runs, by kind.
    pub jobs: std::collections::BTreeMap<String, JobSpec>,
    /// Adapters only: the ids of the present models it fits.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fits: Vec<String>,
    /// Adapters only: the trigger words a prompt holds.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub triggers: Vec<String>,
    /// Embedding models only: how the recommendation writes their inputs.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub embedding: Option<Embedding>,
}

/// How an embedding model's inputs are written, as its recommendation
/// states it. Each template holds `{text}` where the text goes, and a
/// document's `{title}` where the document's title goes; a template ends
/// with the model's end token where its file's tokenizer adds none.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Embedding {
    /// A search's words.
    pub query: String,
    /// A passage of a document with a title.
    pub document: String,
    /// A passage of a document with no title, where it is not `document`
    /// with an empty title.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub untitled: Option<String>,
    /// The length its vectors are cut to, where it is used shorter than
    /// it embeds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dimensions: Option<u32>,
}

/// The plan of a load or a media job against the memory as it stands, in
/// MiB. A loaded model's process holds the graphics and system memory, and
/// may fill the growth beside them as it keeps conversations ready; a
/// job's process holds them at most while it runs.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryPlan {
    pub graphics_mib: u64,
    pub system_mib: u64,
    pub growth_mib: u64,
    /// The graphics and system memory together, written as the words write
    /// an amount of memory.
    pub takes: String,
    /// The context a language model's load takes, shorter than its settings
    /// ask where the memory free now holds no more; none for a media job.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_tokens: Option<u32>,
    /// Whether the broker takes the load or the job now: it starts at
    /// once, or once the busy models and jobs it waits for finish. It is
    /// the check a load or a job meets as it starts, on the memory free
    /// now, and the catalogue says it changed when it does.
    pub ready: bool,
    /// The plan in words, or why the load cannot start now: the limit that
    /// stops it, the system memory free or what Windows can still commit,
    /// and what the person closes or changes.
    pub words: String,
}

/// A model's licence: its name, and whether it is open for commercial use.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct ModelLicense {
    pub name: String,
    pub commercial: bool,
}

/// One model the first install offers: the role it fills there, and whether
/// the offer ticks it.
#[derive(Clone, Serialize, Deserialize)]
pub struct FirstInstall {
    pub role: String,
    pub id: String,
    pub ticked: bool,
}

/// What Hearthscale's api recommends for this computer, by its rows' ids.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Recommendations {
    /// Why the last question got no answer, in words.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
    /// For each kind, what runs on this computer, best first.
    pub ranked: std::collections::BTreeMap<String, Vec<String>>,
    pub first_install: Vec<FirstInstall>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelCatalog {
    /// The model the Server recommends on this computer for each role: the
    /// first install's for each role it names, the recommendation's best
    /// for each other kind.
    pub recommended: std::collections::BTreeMap<String, String>,
    /// Whether this computer runs models on a graphics device.
    pub graphics: bool,
    /// The Server still installs a runtime the recommendation and its
    /// models wait on; it settles once every one is in or has failed.
    pub runtimes_installing: bool,
    pub vision_model: Option<String>,
    pub models: Vec<CatalogModel>,
    #[serde(default)]
    pub recommendations: Recommendations,
}

/// The frames on `GET /control/events`.
#[derive(Clone, Serialize)]
#[serde(tag = "type")]
pub enum ControlEvent {
    #[serde(rename = "model/residency", rename_all = "camelCase")]
    ModelResidency {
        model_id: String,
        state: CatalogModelState,
        #[serde(skip_serializing_if = "Option::is_none")]
        progress: Option<DownloadProgressBytes>,
        /// How much of the load is done, 0 to 1, on a `loading` frame whose
        /// runtime reports it.
        #[serde(skip_serializing_if = "Option::is_none")]
        load: Option<f64>,
        /// Why the load has not started, on a `loading` frame whose load
        /// waits for memory that busy models hold.
        #[serde(skip_serializing_if = "Option::is_none")]
        waiting: Option<String>,
    },
    /// A render job moved. The frame reaches only the requester that
    /// asked for the job.
    #[serde(rename = "render/progress", rename_all = "camelCase")]
    RenderProgress {
        job_id: String,
        #[serde(flatten)]
        state: crate::render::JobState,
        #[serde(skip)]
        requester: String,
    },
    #[serde(rename = "engine/state")]
    EngineState { engines: Vec<EngineState> },
    #[serde(rename = "catalog/changed")]
    CatalogChanged,
    /// A plan record moved. The frame reaches only the requester that
    /// made the plan; the digest is what it reads next.
    #[serde(rename = "plan/changed")]
    PlanChanged {
        digest: String,
        #[serde(skip)]
        requester: String,
    },
}

/// `GET /local/models/folder`, and the answer to a change of it: where the
/// models live, the move to another folder under way, and why the last
/// move did not finish, until the next change.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelsFolder {
    pub path: std::path::PathBuf,
    pub moving: Option<ModelsFolderMove>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelsFolderMove {
    pub to: std::path::PathBuf,
    pub moved_bytes: u64,
    pub total_bytes: u64,
}

/// `POST /local/models/folder`: the folder the models move to, by its
/// absolute path; where it holds files, they move into a folder of their
/// own inside it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModelsFolderChange {
    pub path: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModelsFolderCheck {
    pub path: String,
    pub models: Vec<String>,
    pub runtime: Option<String>,
}
