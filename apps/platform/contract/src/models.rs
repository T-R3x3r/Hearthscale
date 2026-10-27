//! The model registry's wire: the cards every provider serves, the
//! provider rows, the roles and app cards with the choice they make, one
//! streamed completion's frames, the jobs, and the three events the
//! registry and the jobs emit.

use std::borrow::Cow;

use indexmap::IndexMap;
use schemars::{JsonSchema, Schema, SchemaGenerator};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use serde_with::skip_serializing_none;

use crate::app::ModelKind;
use crate::schema::{JsNumber, True};
use crate::session::{ModelLocation, ToolCall, Usage};

/// Every kind a model card answers on, in the order the wire lists them.
pub const MODEL_KINDS: [ModelKind; 7] = [
    ModelKind::Chat,
    ModelKind::Embedding,
    ModelKind::Rerank,
    ModelKind::Image,
    ModelKind::Music,
    ModelKind::Speech,
    ModelKind::Transcription,
];

/// The kind a word names.
pub fn model_kind(word: &str) -> Option<ModelKind> {
    MODEL_KINDS.into_iter().find(|kind| kind.as_str() == word)
}

/// The word of the role whose card the core's own work runs on, beside
/// one role per kind.
pub const UTILITY: &str = "utility";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum ProviderKind {
    Hearthd,
    Ollama,
    Lmstudio,
    OpenaiCompatible,
}

/// The model's publisher as a Server resolves it: the inference
/// contract's `ModelIdentity`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(inline, extend("tsType" = "ModelIdentity"))]
pub struct ModelIdentity {
    pub publisher: String,
    /// The Hub repository whose publisher supplies the artwork; null for
    /// other sources.
    pub repository: Option<String>,
}

/// What loading a model or running a job of it takes now, as a Server's
/// memory broker plans it, in MiB: the inference contract's `MemoryPlan`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
#[schemars(inline, extend("tsType" = "MemoryPlan"))]
pub struct MemoryPlan {
    pub graphics_mib: u64,
    pub system_mib: u64,
    pub growth_mib: u64,
    /// The graphics and system memory together, in the Server's words.
    pub takes: String,
    /// None for a media job.
    pub context_tokens: Option<u32>,
    pub ready: bool,
    pub words: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum CardState {
    Ready,
    Absent,
    /// On its way to the computer that serves it, which cannot run it yet.
    Downloading,
    Unavailable,
}

/// One model card: `<provider>/<model>`, what it answers on and the window
/// one request gets, as its provider publishes them. A card with no window
/// is listed and cannot run.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ModelCard {
    pub id: String,
    pub kind: ModelKind,
    pub provider: String,
    pub label: String,
    pub context_tokens: Option<u64>,
    pub params: Option<u64>,
    pub vision: Option<bool>,
    pub tools: Option<bool>,
    pub location: ModelLocation,
    pub state: CardState,
    /// The model's publisher as a Server resolves it; cards of other
    /// providers have none.
    pub identity: Option<ModelIdentity>,
    /// Why an unavailable card cannot run, in its provider's words, where
    /// the provider states it.
    pub reason: Option<String>,
    /// What loading the card's model, or a job of it, takes now, where a
    /// Server plans it.
    pub memory: Option<MemoryPlan>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ProviderStatus {
    Ready,
    Unreachable,
    Unauthenticated,
    Error,
    /// A runtime installed on this computer whose server does not run,
    /// which serves no models until it does.
    Stopped,
}

/// A Server on another computer: the endpoint id dialled over iroh, and
/// the computer's name, as the person was shown it when they added it or
/// as the network's mDNS states it in `GET /models/providers/nearby`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RemoteServer {
    pub endpoint_id: String,
    pub name: String,
}

/// One provider as `GET /models/providers` and `GET /models` list it: its
/// status, and the fields a person may edit on it. A key is never among
/// them; `hasKey` says whether the keychain holds one.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProviderSummary {
    pub id: String,
    pub kind: ProviderKind,
    pub label: String,
    pub location: ModelLocation,
    pub status: ProviderStatus,
    /// The upstream's own words, rendered as quoted untrusted text.
    pub message: Option<String>,
    pub checked_at: u64,
    pub has_key: bool,
    pub base_url: Option<String>,
    /// The window every card of this provider takes when the provider
    /// publishes none, as the person entered it.
    pub context_tokens: Option<u64>,
    /// What an endpoint that only lists its models cannot say, so the
    /// person does: whether its models take tool definitions and images.
    pub tools: Option<bool>,
    pub vision: Option<bool>,
    pub remote: Option<RemoteServer>,
    /// This machine's own Server reports its iroh endpoint id.
    pub endpoint_id: Option<String>,
    /// A Server's id, from its greeting, local or paired: the `distinct_id`
    /// of its usage events and the `server_id` of a desktop's message it
    /// answered. Other providers have none.
    pub server_id: Option<String>,
}

/// Where a chosen card comes from: the session's own model, the card the
/// person gave the app, the role of its kind, or, where none of them names
/// one, the recommendation: an agent author's, else a Server's for its
/// computer, else the first card its computer holds with room to spare. A
/// utility role that names no card takes the chat choice under this last
/// source.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ModelSource {
    Session,
    App,
    Role,
    Recommended,
}

/// The card a request runs on, or the reason in words that none can.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum EffectiveModel {
    Chosen { card: String, source: ModelSource },
    Refused { card: (), reason: String },
}

/// One app's choice of a kind: the card a request runs on or the reason,
/// and the ids of every card of the kind that meets the app's need, in any
/// state, in catalogue order.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppEffectiveModel {
    #[serde(flatten)]
    pub effective: EffectiveModel,
    pub candidates: Vec<String>,
}

/// An object whose keys are some of the given words, each holding a
/// string.
fn keyed_strings(name: &str, words: &[&str]) -> Schema {
    let properties: Map<String, Value> = words
        .iter()
        .map(|word| (word.to_string(), json!({ "type": "string" })))
        .collect();
    let mut schema = Map::new();
    schema.insert("title".into(), Value::String(name.into()));
    schema.insert("type".into(), Value::String("object".into()));
    schema.insert("properties".into(), Value::Object(properties));
    schema.insert("additionalProperties".into(), Value::Bool(false));
    Schema::from(schema)
}

/// The card each kind runs on and the utility card the core's own work
/// (folds, titles, reviews) runs on, by role word, in the order they were
/// set.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Roles(pub IndexMap<String, String>);

impl JsonSchema for Roles {
    fn schema_name() -> Cow<'static, str> {
        "Roles".into()
    }

    fn json_schema(_: &mut SchemaGenerator) -> Schema {
        let mut words: Vec<&str> = MODEL_KINDS.iter().map(|k| k.as_str()).collect();
        words.push(UTILITY);
        keyed_strings("Roles", &words)
    }
}

/// The card one app runs each kind on, where a person chose one for it,
/// by kind word, in the order they were set.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct AppCards(pub IndexMap<String, String>);

impl JsonSchema for AppCards {
    fn schema_name() -> Cow<'static, str> {
        "AppCards".into()
    }

    fn json_schema(_: &mut SchemaGenerator) -> Schema {
        let words: Vec<&str> = MODEL_KINDS.iter().map(|k| k.as_str()).collect();
        keyed_strings("AppCards", &words)
    }
}

/// The card each kind and the utility role run on outside any app.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Effective {
    pub chat: EffectiveModel,
    pub embedding: EffectiveModel,
    pub rerank: EffectiveModel,
    pub image: EffectiveModel,
    pub music: EffectiveModel,
    pub speech: EffectiveModel,
    pub transcription: EffectiveModel,
    pub utility: EffectiveModel,
}

/// One app's choice of each kind.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppEffective {
    pub chat: AppEffectiveModel,
    pub embedding: AppEffectiveModel,
    pub rerank: AppEffectiveModel,
    pub image: AppEffectiveModel,
    pub music: AppEffectiveModel,
    pub speech: AppEffectiveModel,
    pub transcription: AppEffectiveModel,
}

/// `GET /models`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ModelsAnswer {
    pub providers: Vec<ProviderSummary>,
    pub cards: Vec<ModelCard>,
    pub roles: Roles,
    /// The cards apps were given by hand, by app id.
    pub apps: IndexMap<String, AppCards>,
    pub effective: Effective,
    /// The card each kind runs on while no role names one.
    pub recommended: Recommended,
    /// The choice of each kind for each enabled app, by app id; the kind of
    /// an app's agent is chosen for the agent's need.
    pub app_effective: IndexMap<String, AppEffective>,
}

/// The card each kind runs on while no role names one, whatever role is
/// set: among the usable cards of the kind, the one a Server recommends
/// for its computer, else the first whose computer holds it with room to
/// spare for everything else; null where none is.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Recommended {
    pub chat: Option<String>,
    pub embedding: Option<String>,
    pub rerank: Option<String>,
    pub image: Option<String>,
    pub music: Option<String>,
    pub speech: Option<String>,
    pub transcription: Option<String>,
}

/// The body of `POST /models/dictations`: the app whose transcription
/// card hears the dictation, and the language spoken where the person
/// names one.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct NewDictation {
    pub app: String,
    pub language: Option<String>,
}

/// A dictation as it opened: its id, which names it on its routes and its
/// events.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct DictationOpened {
    pub id: String,
}

/// How soon a Hearthscale Server runs a completion or a job: `interactive`
/// for work a person waits on (a conversation's turn, a press or a key
/// inside a view, a tool call such work started), before the `batch` work
/// an app does on its own. The platform decides it; no caller names it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Priority {
    Interactive,
    Batch,
}

impl Priority {
    pub fn as_str(self) -> &'static str {
        match self {
            Priority::Interactive => "interactive",
            Priority::Batch => "batch",
        }
    }
}

/// The kinds a job runs on: every kind but chat.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum JobKind {
    Embedding,
    Image,
    Music,
    Speech,
    Transcription,
}

impl JobKind {
    pub const ALL: [JobKind; 5] = [
        JobKind::Embedding,
        JobKind::Image,
        JobKind::Music,
        JobKind::Speech,
        JobKind::Transcription,
    ];

    pub fn model_kind(self) -> ModelKind {
        match self {
            JobKind::Embedding => ModelKind::Embedding,
            JobKind::Image => ModelKind::Image,
            JobKind::Music => ModelKind::Music,
            JobKind::Speech => ModelKind::Speech,
            JobKind::Transcription => ModelKind::Transcription,
        }
    }

    pub fn parse(word: &str) -> Option<JobKind> {
        JobKind::ALL
            .into_iter()
            .find(|kind| kind.model_kind().as_str() == word)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum JobStatus {
    Queued,
    Running,
    Completed,
    Failed,
    Cancelled,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct JobProgress {
    pub fraction: Option<JsNumber>,
}

/// One job as `POST /models/jobs` answers it and `job.progress` frames it.
/// The result is one asset per output: a picture, a WAV, a text or a JSON
/// document, owned by the session the job ran for or else by the app.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: String,
    pub kind: JobKind,
    pub app: String,
    pub session: Option<String>,
    /// The tool call that submitted it, for a job a tool started.
    pub call_id: Option<String>,
    pub card: String,
    pub priority: Priority,
    pub status: JobStatus,
    pub submitted_at: String,
    /// Why the job has not started on the machine that runs it, such as
    /// busy models holding the memory it needs.
    pub waiting: Option<String>,
    pub progress: Option<JobProgress>,
    pub result: Option<Vec<String>>,
    pub error: Option<String>,
    pub finished_at: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CompletionStop {
    EndTurn,
    ToolCalls,
    Length,
    Cancelled,
    Error,
}

/// One frame of a streamed completion.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged, rename_all_fields = "camelCase")]
pub enum CompletionDelta {
    Text {
        text: String,
        reasoning: Option<bool>,
    },
    Done {
        done: True,
        tool_calls: Option<Vec<ToolCall>>,
        usage: Option<Usage>,
        stop: CompletionStop,
        error: Option<String>,
    },
}

/// Where one model of a Server stands, from absent to resident: the
/// inference contract's `CatalogModelState`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
#[schemars(inline, extend("tsType" = "CatalogModelState"))]
pub enum CatalogModelState {
    Absent,
    Downloading,
    Present,
    Loading,
    Resident,
    Failed,
    Unavailable,
}

/// How much of a download has arrived: the inference contract's
/// `DownloadProgressBytes`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
#[schemars(inline, extend("tsType" = "DownloadProgressBytes"))]
pub struct DownloadProgressBytes {
    pub received_bytes: u64,
    pub total_bytes: u64,
}

/// Where an installation plan of a Server stands: the inference contract's
/// `PlanState`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
#[schemars(inline, extend("tsType" = "PlanState"))]
pub enum PlanState {
    Prepared,
    AwaitingApproval,
    Installing,
    Ready,
    Failed,
    Cancelled,
    Denied,
    Expired,
}

/// A model this computer asked a paired Server to install, as
/// `GET /models/installs` lists it: its card, where the Server's newest
/// plan for it stands, and why a failed plan failed.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct PairedInstall {
    pub card: String,
    pub state: PlanState,
    pub reason: Option<String>,
}

/// The events the model registry and the jobs emit, as the event stream
/// carries them.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type")]
pub enum ModelEvent {
    #[serde(rename = "provider.changed")]
    ProviderChanged { provider: String },
    /// A plan of a paired Server for a model this computer asked it to
    /// install moved; `GET /models/installs` reads where it stands.
    #[serde(rename = "installs.changed")]
    InstallsChanged { provider: String },
    /// A job moved: queued, running with its fraction, or ended.
    #[serde(rename = "job.progress")]
    JobProgress { job: Box<Job> },
    #[serde(rename = "model.residency")]
    ModelResidency {
        model: String,
        state: CatalogModelState,
        progress: Option<DownloadProgressBytes>,
        /// How much of the load is done, 0 to 1, while `loading` and the
        /// Server reports it.
        load: Option<JsNumber>,
        /// Why the load has not started, while it waits for memory that
        /// busy models hold.
        waiting: Option<String>,
    },
}

/// The fields a person may write on a provider record.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProviderPatch {
    pub label: Option<String>,
    pub base_url: Option<String>,
    pub context_tokens: Option<u64>,
    pub tools: Option<bool>,
    pub vision: Option<bool>,
    /// Written to the keychain; empty deletes the stored key.
    pub key: Option<String>,
}

/// The kinds of provider a person adds by hand.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum NewProviderKind {
    OpenaiCompatible,
    Hearthd,
}

/// The body of `POST /models/providers`: an OpenAI-compatible endpoint, or
/// a paired Server named by its endpoint id from the account's directory.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct NewProvider {
    pub kind: NewProviderKind,
    pub label: String,
    pub base_url: Option<String>,
    pub context_tokens: Option<u64>,
    pub tools: Option<bool>,
    pub vision: Option<bool>,
    /// Written to the keychain.
    pub key: Option<String>,
    pub remote: Option<RemoteServer>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ImageJobInput {
    pub prompt: String,
    pub size: Option<String>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MusicJobInput {
    pub prompt: String,
    pub seconds: f64,
    pub lyrics: Option<String>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SpeechJobInput {
    pub text: String,
    pub voice: Option<String>,
}

/// `audio` is an asset.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct TranscriptionJobInput {
    pub audio: String,
    pub language: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct EmbeddingJobInput {
    pub texts: Vec<String>,
}

/// What one job of each kind takes, by kind. Audio and images cross as
/// assets.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct JobInputs {
    pub image: ImageJobInput,
    pub music: MusicJobInput,
    pub speech: SpeechJobInput,
    pub transcription: TranscriptionJobInput,
    pub embedding: EmbeddingJobInput,
}

/// What one job takes.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum JobInput {
    Image(ImageJobInput),
    Music(MusicJobInput),
    Speech(SpeechJobInput),
    Transcription(TranscriptionJobInput),
    Embedding(EmbeddingJobInput),
}
