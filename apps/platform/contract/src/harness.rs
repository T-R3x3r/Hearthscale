//! What the agent harness sends a model and reads of the catalogue, and
//! what its routes answer: the messages and tools of one request, one
//! entry of the capability catalogue as a calling app sees it, the prompt
//! the next turn sends, a fold's outcome, the skills an agent carries and
//! the memory stores.

use std::borrow::Cow;

use schemars::{JsonSchema, Schema, SchemaGenerator, json_schema};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::app::{JsonSchemaObject, Reasoning, Sampling, ToolVisibility};
use crate::manifest::ChatIconRole;
use crate::schema::{JsNumber, True};
use crate::session::{SessionRoot, ToolCall};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ChatRole {
    System,
    User,
    Assistant,
    Tool,
}

/// A part of a message's content: text; a picture by its asset, which the
/// model registry turns into its data URL; or untrusted text, such as a
/// mail or a page, which the registry fences as data with `source` as its
/// label and explains in the system message.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(
    tag = "type",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum ChatContentPart {
    Text { text: String },
    Image { asset: String, media_type: String },
    Untrusted { text: String, source: String },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum ChatContent {
    Text(String),
    Parts(Vec<ChatContentPart>),
}

/// One message of a request, in the OpenAI v1 roles.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: ChatRole,
    pub content: ChatContent,
    pub tool_calls: Option<Vec<ToolCall>>,
    pub tool_call_id: Option<String>,
    /// The reasoning of a reply of the turn the request continues.
    pub reasoning: Option<String>,
}

/// One tool as a model sees it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ToolDefinition {
    pub name: String,
    pub description: String,
    /// JSON Schema for the arguments object.
    pub parameters: JsonSchemaObject,
}

/// The structured output a request asks for.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CompletionFormat {
    pub name: Option<String>,
    pub schema: Map<String, Value>,
}

/// What a completion asks of the runtime beyond its sampling. Each option
/// runs only on a card whose `options` names it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CompletionOptions {
    /// The log probability of each token of the answer, on the text
    /// frames.
    pub logprobs: Option<bool>,
    /// How many of the likeliest other tokens each token names, with
    /// `logprobs`.
    #[schemars(range(min = 0, max = 20))]
    pub top_logprobs: Option<u32>,
    /// Samples among this many likeliest tokens only; 0 turns it off.
    pub top_k: Option<u32>,
    /// Leaves out every token less likely than this share of the likeliest
    /// one.
    #[schemars(range(min = 0, max = 1))]
    pub min_p: Option<JsNumber>,
    /// A GBNF grammar the answer follows; a request with `format` names
    /// none.
    #[schemars(length(min = 1))]
    pub grammar: Option<String>,
    /// Texts that end the answer where it would write them.
    #[schemars(length(min = 1), inner(length(min = 1)))]
    pub stop: Option<Vec<String>>,
    /// The sampler's seed: the same request with the same seed gives the
    /// same answer as far as the runtime allows.
    pub seed: Option<u32>,
}

/// The body of `POST /models/complete` and of one model call of a turn.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CompletionRequest {
    pub messages: Vec<ChatMessage>,
    pub tools: Option<Vec<ToolDefinition>>,
    /// JSON against this schema, sent to the runtime as its structured
    /// output request; a runtime without the feature refuses with its own
    /// reason.
    pub format: Option<CompletionFormat>,
    pub sampling: Option<Sampling>,
    pub reasoning: Option<Reasoning>,
    /// Asks for the same answer to the same request as far as the runtime
    /// allows: a fixed seed, and on a Hearthscale Server the whole prompt
    /// read again rather than partly from an earlier request's cache.
    pub repeatable: Option<True>,
    /// The context, in tokens, the request needs at least: a Hearthscale
    /// Server loads the model with at least this many, or refuses the
    /// request in words before it runs. Other providers serve the window
    /// they have.
    pub context: Option<u64>,
    /// A usable chat card an app's own completion runs on; absent, the
    /// card the app runs chat on. A turn's model call names none.
    pub model: Option<String>,
    /// What an app's own completion asks of the runtime beyond its
    /// sampling. A turn's model call names none.
    pub options: Option<CompletionOptions>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum CapabilityKind {
    Tool,
    Skills,
    Event,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum CapabilityState {
    Available,
    Unavailable,
    Unenabled,
    Pending,
    Listed,
}

/// One entry of the catalogue, seen from the calling app: a tool another
/// app offers, a connector's tool, a skills folder, an event an app
/// offers, or a tool a Marketplace listing promises.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityEntry {
    /// `app:<id>/<name>`, also for a tool one of the app's MCP servers
    /// serves, `app:<id>/events:<name>` for an event, or
    /// `connector:<id>/<tool>`.
    pub id: String,
    /// The name the model uses: `<source>_<name>`, with an MCP tool name
    /// made one a model API takes.
    pub name: String,
    pub kind: CapabilityKind,
    pub source: String,
    pub source_name: String,
    pub title: String,
    /// The transcript mark an app's manifest names for the tool.
    pub icon: Option<ChatIconRole>,
    pub description: String,
    /// A tool's input, or the data an event carries; absent for a
    /// listing and for an app whose enable card is unanswered.
    pub parameters: Option<JsonSchemaObject>,
    /// The object schema of the tool's structured result, when it declares
    /// one.
    pub output: Option<JsonSchemaObject>,
    pub pin: Option<String>,
    pub mutating: bool,
    pub outbound: bool,
    pub state: CapabilityState,
    pub reason: Option<String>,
    /// Whether the calling app may call it: always for an app's tool, the
    /// person's attachment for a connector's.
    pub attached: bool,
    /// Who may call an MCP tool, as its server's `_meta.ui.visibility`
    /// names them. Absent, both.
    pub visibility: Option<Vec<ToolVisibility>>,
}

/// One layer of a prompt: its text, its cost by the estimator, and
/// whether its ceiling cut it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct PromptLayer {
    pub name: String,
    pub text: String,
    pub tokens: u64,
    pub cut: bool,
}

/// What one tool's definition costs the window.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ToolCost {
    pub name: String,
    pub tokens: u64,
}

/// The estimator's count of what the next request sends, the reply it
/// reserves, and where the fold starts.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ContextEstimate {
    pub prompt: u64,
    pub history: u64,
    pub reserve: u64,
    pub fold: u64,
}

/// What a conversation's requests have spent, by the log.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SpentTokens {
    pub tokens: u64,
    pub rounds: u64,
}

/// The deferred tools a session's searches found.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct FoundTools {
    pub found: Vec<String>,
}

/// The prompt as the next turn will send it, for the harness view.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct HarnessView {
    pub model: String,
    pub context_tokens: u64,
    pub layers: Vec<PromptLayer>,
    pub tools: Vec<ToolCost>,
    pub deferred: FoundTools,
    /// The block the next turn will fence on its newest message.
    pub turn_block: String,
    pub prefix_hash: String,
    pub estimate: ContextEstimate,
    pub spent: SpentTokens,
    pub roots: Vec<SessionRoot>,
    /// The running turn's limits, none while no turn runs or while its
    /// agent sets none.
    pub budget: Option<TurnBudget>,
}

/// Each limit a running turn's agent sets, with what the turn spent of it.
#[skip_serializing_none]
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct TurnBudget {
    pub tokens: Option<Spending>,
    pub rounds: Option<Spending>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Spending {
    pub spent: u64,
    pub limit: u64,
}

/// The literal `false`, the flag of a fold that did not fold.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct False;

impl Serialize for False {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_bool(false)
    }
}

impl<'de> Deserialize<'de> for False {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match bool::deserialize(deserializer)? {
            false => Ok(False),
            true => Err(serde::de::Error::custom("must be false")),
        }
    }
}

impl JsonSchema for False {
    fn inline_schema() -> bool {
        true
    }

    fn schema_name() -> Cow<'static, str> {
        "False".into()
    }

    fn json_schema(_: &mut SchemaGenerator) -> Schema {
        json_schema!({ "const": false })
    }
}

/// What a fold did: it folded, or why not: `nothing-to-fold` while the
/// newest round holds the whole history, else the failure in words.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum CompactResult {
    Folded { folded: True },
    Kept { folded: False, reason: String },
}

impl CompactResult {
    pub fn kept(reason: impl Into<String>) -> CompactResult {
        CompactResult::Kept {
            folded: False,
            reason: reason.into(),
        }
    }

    pub fn folded(&self) -> bool {
        matches!(self, CompactResult::Folded { .. })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SkillSource {
    User,
    App,
}

/// One skill folder the index carries.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SkillRow {
    pub name: String,
    /// The name in words: "summarise-notes" is "Summarise notes".
    pub title: String,
    pub description: String,
    /// The folder that holds SKILL.md.
    pub path: String,
    pub source: SkillSource,
    pub app: Option<String>,
    /// False once the person switched the skill off: no agent carries it
    /// and no composer offers it.
    pub enabled: bool,
}

/// One skill with the whole text of its `SKILL.md`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SkillDetail {
    pub skill: SkillRow,
    pub text: String,
}

/// One name declared twice: which owner's copy the index carries. An
/// owner is an app id, or `user` for the person's own folder.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SkillCollision {
    pub name: String,
    pub kept: String,
    pub dropped: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SkillIndex {
    pub skills: Vec<SkillRow>,
    pub collisions: Vec<SkillCollision>,
}

/// One file of a memory store, as the Memory page lists it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MemoryFile {
    /// The path inside the store.
    pub name: String,
    pub bytes: u64,
    pub updated_at: String,
    /// Whether a previous version is kept, so the last change can be
    /// undone.
    pub previous: bool,
}

/// One memory store: an app's notes for one project, or its user-wide
/// notes outside any project.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MemoryStore {
    pub app: String,
    /// `project-<id>` or `user`.
    pub scope: String,
    pub project: Option<String>,
    pub path: String,
    pub files: Vec<MemoryFile>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MemoryState {
    /// The Memory switch: off, no agent gets a memory root.
    pub enabled: bool,
    /// The apps whose agents keep notes in every conversation: outside a
    /// project, in the app's user-wide store.
    pub user_wide: Vec<String>,
    pub stores: Vec<MemoryStore>,
}
