//! What the agent harness sends a model and reads of the catalogue: the
//! messages and tools of one request, and one entry of the capability
//! catalogue as a calling app sees it.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::app::{JsonSchemaObject, Reasoning, Sampling, ToolVisibility};
use crate::manifest::ChatIconRole;
use crate::session::ToolCall;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ChatRole {
    System,
    User,
    Assistant,
    Tool,
}

/// A part of a message's content: text, or a picture by its asset, which
/// the model registry turns into its data URL.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(
    tag = "type",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum ChatContentPart {
    Text { text: String },
    Image { asset: String, media_type: String },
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
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum CapabilityKind {
    Tool,
    View,
    Skills,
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
/// app offers, a connector's tool, a view or a skills folder, or a tool a
/// Marketplace listing promises.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityEntry {
    /// `app:<id>/<name>`, also for a tool one of the app's MCP servers
    /// serves, or `connector:<id>/<tool>`.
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
    /// Absent for a listing and for an app whose enable card is unanswered.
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
