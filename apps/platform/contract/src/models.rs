//! The model registry's wire: the cards every provider serves, the
//! provider rows, the roles and app cards with the choice they make, one
//! streamed completion's frames, the jobs, the Hearthscale Servers with
//! their Discover and the installs an app asks of them, and the events the
//! registry and the jobs emit.

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::app::{JsonSchemaObject, ModelKind, Reasoning};
use crate::backend::MountPath;
use crate::schema::{JsNumber, True};
use crate::session::{ModelLocation, ToolCall, Usage};

/// The kind of a card a conversation's turn, a completion and the core's
/// own work run on.
pub const CHAT: &str = "chat";
/// The kind of a card that turns texts into vectors, the one job the
/// platform runs itself.
pub const EMBEDDING: &str = "embedding";
/// The kind of a card that orders documents for a query.
pub const RERANK: &str = "rerank";
/// The kind of a card that writes down speech, as a dictation and a
/// stream hear it.
pub const TRANSCRIPTION: &str = "transcription";
/// The kind of a LoRA adapter's card; a job of a model it fits names it.
pub const ADAPTER: &str = "adapter";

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

/// One option of a completion beyond its sampling, as `CompletionOptions`
/// names it, which a chat card takes where its provider reads it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum CompletionOption {
    Logprobs,
    TopLogprobs,
    TopK,
    MinP,
    Grammar,
    Stop,
    Seed,
}

/// One job kind a card runs: the input it takes, a JSON Schema object, as
/// the inference contract's `JobSpec` states it. A property of
/// `"format": "asset"`, alone or as the items of an array, takes the id of
/// an asset its app holds, whose media type fits the property's
/// `contentMediaType`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(inline, extend("tsType" = "JobSpec"))]
pub struct JobSpec {
    pub input: JsonSchemaObject,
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
    /// The size of the model's files, where its provider states it.
    pub size_bytes: Option<u64>,
    /// The Hugging Face task words of the model, where its provider
    /// states them.
    pub tasks: Option<Vec<String>>,
    /// What a transcription model's card and file state about it, where its
    /// provider states it.
    pub speech: Option<SpeechFacts>,
    pub vision: Option<bool>,
    pub tools: Option<bool>,
    /// Whether the model reasons before it answers, where its provider
    /// states it.
    pub reasoning: Option<bool>,
    /// The levels the model thinks at, least first, where its provider
    /// states them.
    pub reasoning_levels: Option<Vec<Reasoning>>,
    /// The level the model thinks at when a request names none, where its
    /// provider states it.
    pub reasoning_level: Option<Reasoning>,
    /// The job kinds the card runs, by kind word, each with the input it
    /// takes.
    pub jobs: Option<IndexMap<String, JobSpec>>,
    /// The completion options a chat card's provider reads; a completion
    /// that names another is refused before it is sent.
    pub options: Option<Vec<CompletionOption>>,
    pub location: ModelLocation,
    pub state: CardState,
    /// The model's publisher as a Server resolves it; cards of other
    /// providers have none.
    pub identity: Option<ModelIdentity>,
    /// Why an unavailable card cannot run, or why the last download of an
    /// absent one failed, in its provider's words, where the provider
    /// states it.
    pub reason: Option<String>,
    /// What loading the card's model, or a job of it, takes now, where a
    /// Server plans it.
    pub memory: Option<MemoryPlan>,
    /// How much of a downloading card's model has arrived, where its
    /// Server reports it.
    pub progress: Option<DownloadProgressBytes>,
    /// For an adapter whose Server states them, the cards of the models it fits.
    pub fits: Option<Vec<String>>,
    /// For an adapter whose Server states them, its prompt trigger words.
    pub triggers: Option<Vec<String>>,
    /// The name of a licence that limits commercial use, where a Server's
    /// recommendation states one.
    pub limiting_license: Option<String>,
    /// How an embedding card's inputs are written, where its Server's
    /// recommendation states it; a card that states none takes its texts
    /// as they are.
    pub embedding: Option<Embedding>,
}

/// How an embedding model's inputs are written. Each template holds
/// `{text}` where the text goes, and a document's `{title}` where the
/// document's title goes; a template ends with the model's end token where
/// its file's tokenizer adds none.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Embedding {
    /// A search's words.
    pub query: String,
    /// A passage of a document with a title.
    pub document: String,
    /// A passage of a document with no title, where it is not `document`
    /// with an empty title.
    pub untitled: Option<String>,
    /// The length its vectors are cut to, where it is used shorter than it
    /// embeds.
    pub dimensions: Option<u32>,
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
    /// A Server of the linked account, kept only while it is on the account.
    pub account: bool,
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

/// The card each kind runs on and the utility card the core's own work
/// (folds, titles, reviews) runs on, by role word, in the order they were
/// set.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct Roles(pub IndexMap<String, String>);

/// The card one app runs each kind on, where a person chose one for it,
/// by kind word, in the order they were set.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct AppCards(pub IndexMap<String, String>);

/// The card each kind and the utility role run on outside any app, by
/// role word: `chat`, every kind a card answers on, a role names or an
/// app needs, then `utility`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct Effective(pub IndexMap<String, EffectiveModel>);

/// One app's choice of each kind `Effective` names, by kind word.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct AppEffective(pub IndexMap<String, AppEffectiveModel>);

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

/// The card each kind `Effective` names runs on while no role names one,
/// whatever role is set, by kind word: among the usable cards of the kind,
/// the one a Server recommends for its computer, else the first whose
/// computer holds it with room to spare for everything else; null where
/// none is.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct Recommended(pub IndexMap<String, Option<String>>);

/// The cards an app's backend or view may run a request on or install, as
/// `ctx.models.list` and `hearthscale/models/list` answer them: every card
/// of the kind, the task and the state asked, in catalogue order, the
/// usable ones where no state is asked, and the app's choice of each
/// kind, by kind word.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModelList {
    pub cards: Vec<ModelCard>,
    pub chosen: IndexMap<String, EffectiveModel>,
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

/// One job an app asks for: the kind, the input the card's schema for
/// the kind takes, the card it runs on where the caller names one, and the
/// folder of one of the app's writable mounts its outputs are written to
/// where it names one.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct JobRequest {
    pub kind: ModelKind,
    pub input: JsonSchemaObject,
    /// A usable card of the kind; absent, the card the app runs the kind
    /// on.
    pub model: Option<String>,
    pub save: Option<MountPath>,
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

/// Where a running job stands: the share done, the step it is on in its
/// runtime's words, and the asset of the latest picture of the work in
/// progress, where its runtime makes them.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct JobProgress {
    pub fraction: Option<JsNumber>,
    pub phase: Option<String>,
    pub preview: Option<String>,
}

/// One output of a job, under the file name its runtime gave it: an asset
/// owned by the session the job ran for or else by the app, or a file
/// written into the folder the request names, at its path inside that
/// mount.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct JobOutput {
    pub name: String,
    pub media_type: String,
    pub asset: Option<String>,
    pub path: Option<String>,
}

/// One job as `POST /models/jobs` answers it and `job.progress` frames it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: String,
    pub kind: ModelKind,
    pub app: String,
    pub session: Option<String>,
    /// The tool call that submitted it, for a job a tool started.
    pub call_id: Option<String>,
    /// The card it runs on.
    pub model: String,
    pub priority: Priority,
    pub status: JobStatus,
    pub submitted_at: String,
    /// Why the job has not started on the machine that runs it, such as
    /// busy models holding the memory it needs.
    pub waiting: Option<String>,
    pub progress: Option<JobProgress>,
    /// What a completed job made, in the order its runtime gave them.
    pub outputs: Option<Vec<JobOutput>>,
    /// What a completed job states beside its outputs, such as the seeds
    /// of its pictures or the times of a transcript's segments.
    pub data: Option<Map<String, Value>>,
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

/// One token of an answer: its text, its log probability, and the
/// likeliest tokens the model weighed in its place, as many as the
/// request's `topLogprobs` asks.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct TokenLogprob {
    pub token: String,
    pub logprob: JsNumber,
    pub top: Vec<TokenAlternative>,
}

/// A token the model weighed in another's place, with its log
/// probability.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct TokenAlternative {
    pub token: String,
    pub logprob: JsNumber,
}

/// One frame of a streamed completion. A text frame of a request that
/// asks for `logprobs` carries the tokens its text is made of.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged, rename_all_fields = "camelCase")]
pub enum CompletionDelta {
    Text {
        text: String,
        reasoning: Option<bool>,
        logprobs: Option<Vec<TokenLogprob>>,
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
/// `GET /models/installs` lists it: its card, which may be listed nowhere yet, that
/// Server, the name the Server shows the model under, the app it is for, where the
/// Server's newest plan for it stands, and why a failed plan failed.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct PairedInstall {
    pub card: String,
    pub server: String,
    pub label: String,
    pub app: Option<String>,
    pub state: PlanState,
    pub reason: Option<String>,
}

/// A Hearthscale Server this computer names, as `ctx.models.servers` and
/// `GET /models/servers` list it: its id, which the ids of its cards start
/// with; its name; whether it is this computer's own; and whether it
/// serves now, with its words where it does not.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModelServer {
    pub id: String,
    pub name: String,
    pub here: bool,
    pub status: ProviderStatus,
    pub message: Option<String>,
}

/// The kinds of model an app's Discover search lists, each a `HubTask` word
/// of the inference contract. Draft weights and upscalers have none.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum DiscoverTask {
    Text,
    Image,
    Video,
    Transcription,
    Diarization,
    Separation,
    Speech,
    Music,
    Embedding,
    Rerank,
    Adapter,
    All,
}

impl DiscoverTask {
    pub fn as_str(self) -> &'static str {
        match self {
            DiscoverTask::Text => "text",
            DiscoverTask::Image => "image",
            DiscoverTask::Video => "video",
            DiscoverTask::Transcription => "transcription",
            DiscoverTask::Diarization => "diarization",
            DiscoverTask::Separation => "separation",
            DiscoverTask::Speech => "speech",
            DiscoverTask::Music => "music",
            DiscoverTask::Embedding => "embedding",
            DiscoverTask::Rerank => "rerank",
            DiscoverTask::Adapter => "adapter",
            DiscoverTask::All => "all",
        }
    }
}

/// The order of a Discover search: the inference contract's `HubSort`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
#[schemars(inline, extend("tsType" = "HubSort"))]
pub enum HubSort {
    Trending,
    Downloads,
    Likes,
    Updated,
}

impl HubSort {
    pub fn as_str(self) -> &'static str {
        match self {
            HubSort::Trending => "trending",
            HubSort::Downloads => "downloads",
            HubSort::Likes => "likes",
            HubSort::Updated => "updated",
        }
    }
}

/// A search of a Hearthscale Server's Discover: the words it looks for,
/// where there are any, the kind of model it lists, and its order,
/// trending first where it names none.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HubSearch {
    pub search: Option<String>,
    pub task: DiscoverTask,
    pub sort: Option<HubSort>,
    /// The short codes of the languages a speech model must hear, with commas
    /// between them.
    pub language: Option<String>,
}

/// What a transcription model's card and file state about it: the inference
/// contract's `SpeechFacts`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
#[schemars(inline, extend("tsType" = "SpeechFacts"))]
pub struct SpeechFacts {
    pub languages: Vec<String>,
    pub errors: IndexMap<String, f64>,
    pub seconds: Option<f64>,
    pub processor_seconds: Option<f64>,
    pub translates: Option<bool>,
    pub detects: Option<bool>,
}

/// One Hugging Face repository as a Server's Discover lists it: the
/// inference contract's `HubRepository`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
#[schemars(inline, extend("tsType" = "HubRepository"))]
pub struct HubRepository {
    pub identity: ModelIdentity,
    pub formats: Vec<String>,
    pub tasks: Vec<String>,
    pub repo: String,
    pub author: String,
    pub base_model: Option<String>,
    pub downloads: u64,
    pub likes: u64,
    pub gated: bool,
    pub updated_at: Option<String>,
    pub pipeline: Option<String>,
    pub architecture: Option<String>,
    pub params: Option<u64>,
    pub context_length: Option<u64>,
    pub vision: bool,
    pub tools: bool,
    pub reasoning: bool,
    pub speech: Option<SpeechFacts>,
}

/// A file that can fill a companion role: the inference contract's
/// `CompanionOption`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
#[schemars(inline, extend("tsType" = "CompanionOption"))]
pub struct CompanionOption {
    pub repo: String,
    pub path: String,
    pub size_bytes: u64,
    pub verifiable: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub installed: Option<InstalledCompanion>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub contains_vision: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InstalledCompanion {
    pub model_id: String,
    pub path: String,
    pub source: InstalledCompanionSource,
    pub sha256: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct InstalledCompanionSource {
    #[serde(rename = "type")]
    pub kind: String,
    pub repo: String,
    pub revision: String,
}

/// A file a repository supplies beside a candidate's weights.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(inline)]
pub struct HubComponent {
    pub role: String,
    pub label: String,
    pub path: String,
}

/// A companion role a repository does not supply, with the files of the
/// model's family that fill it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(inline)]
pub struct HubRequirement {
    pub role: String,
    pub label: String,
    pub options: Vec<CompanionOption>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gated: Option<String>,
}

/// One vision projector a candidate may load beside it, with the model id
/// a pull with it makes.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
#[schemars(inline)]
pub struct HubProjector {
    pub path: String,
    pub id: String,
    pub size_bytes: u64,
    pub verifiable: bool,
}

/// One file of a repository a pull can name: the inference contract's
/// `HubCandidate`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
#[schemars(inline, extend("tsType" = "HubCandidate"))]
pub struct HubCandidate {
    pub id: String,
    pub name: String,
    pub path: String,
    pub quantization: String,
    pub size_bytes: u64,
    pub engine: String,
    pub verifiable: bool,
    pub components: Vec<HubComponent>,
    pub requires: Vec<HubRequirement>,
    /// The companion roles the model loads where a pull names a file for
    /// them, which the repository does not supply.
    pub offers: Vec<HubRequirement>,
    pub projector: bool,
    pub projector_options: Vec<HubProjector>,
    pub role: String,
    pub format: String,
    /// For an adapter, the cards of the installed models it fits.
    pub fits: Option<Vec<String>>,
    pub reason: Option<String>,
}

/// What a repository's model can do, as its card and its header state it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(inline)]
pub struct HubCapabilities {
    pub vision: bool,
    pub tools: bool,
    pub reasoning: bool,
    pub tasks: Vec<String>,
}

/// One repository as a Server's Discover lists its files: the inference
/// contract's `HubListing`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(inline, extend("tsType" = "HubListing"))]
pub struct HubListing {
    pub repo: String,
    pub model: HubRepository,
    pub files: u64,
    #[serde(rename = "fileToTake")]
    pub file_to_take: Option<String>,
    pub candidates: Vec<HubCandidate>,
    pub companions: Vec<CompanionOption>,
    pub capabilities: HubCapabilities,
}

/// The file that fills one companion role of a Hugging Face install: a
/// weights file of any repository, as a candidate's `requires` offers it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HubCompanion {
    pub role: String,
    pub repo: String,
    pub file: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub installed: Option<InstalledCompanion>,
}

/// A file of a Hugging Face repository to install on a Hearthscale Server,
/// as its Discover lists the repository: the Server, by its id; the kind
/// the app runs the model as, which names the install on that Server; the
/// repository and the file; the vision projector where the file has more
/// than one to choose from; and a file for each companion role the
/// repository does not supply.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HubInstall {
    pub server: String,
    pub kind: ModelKind,
    pub repo: String,
    pub file: String,
    pub projector: Option<String>,
    pub companions: Option<Vec<HubCompanion>>,
}

/// A file of a Hugging Face repository that an app's introduction card
/// installs on this computer's Server: a `HubInstall` without the Server.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HubFile {
    pub kind: ModelKind,
    pub repo: String,
    pub file: String,
    pub projector: Option<String>,
    pub companions: Option<Vec<HubCompanion>>,
}

/// What an app asks to install on a Hearthscale Server: a card a Server
/// lists and does not hold, by its id, or a file of a Hugging Face
/// repository.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum InstallTarget {
    Card(String),
    Hub(HubInstall),
}

/// The languages a person speaks to an app, as the person chose them on its page:
/// the body and the answer of `/models/apps/{app}/languages`. Each is a short
/// language code. With none chosen, the list is empty.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AppLanguages {
    #[schemars(length(max = 40))]
    pub languages: Vec<String>,
}

/// The body of `POST /apps/{id}/models/install`, which a window sends for
/// a view of the app on a press inside it, or for itself on a press of
/// its own.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ModelInstall {
    pub target: InstallTarget,
}

/// The answer of an install an app asked for: the card the model installs
/// as, once the person allowed it, or null where they did not.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModelInstalled {
    pub card: Option<String>,
}

/// Where a download of a model of a Hearthscale Server stands: its card;
/// `downloading`, with what has arrived, while it runs; and once it ends,
/// the state it left the card in, with the Server's words where a failed
/// download left it absent or the model cannot run.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModelDownload {
    pub card: String,
    pub state: CardState,
    pub progress: Option<DownloadProgressBytes>,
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
    /// A model of a Hearthscale Server is downloading, or its download
    /// ended; each running backend and view of an app that names `models`
    /// hears it.
    #[serde(rename = "model.download")]
    Download { download: ModelDownload },
    /// An app's model of a kind changed: the person chose it, gave the
    /// kind back to the default, a model installed for the app became it
    /// once ready, or a provider came up or went away; `chosen` is what
    /// `ctx.models.list` answers for the
    /// kind now. The app's running backend and its views that name
    /// `models` hear it.
    #[serde(rename = "model.chosen")]
    Chosen {
        app: String,
        kind: ModelKind,
        chosen: EffectiveModel,
    },
    /// The model API was turned on or off, its port opened or failed to,
    /// or its token was replaced; `GET /model-api` reads it now.
    #[serde(rename = "model-api.changed")]
    ApiChanged,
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
