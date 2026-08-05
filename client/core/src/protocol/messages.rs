//! Payload structs, mirroring `packages/protocol/src/messages.ts`.
//!
//! Every `Option` field here is `skip_serializing_if = "Option::is_none"`
//! rather than serialised as `null`: the Zod schemas use `.optional()`, which
//! rejects an explicit `null`. Omitting is the only correct encoding.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::errors::WireErrorCode;

pub const PROTOCOL_VERSION: u8 = 1;

// ---------- Shared fragments ----------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    System,
    User,
    Assistant,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: Role,
    pub content: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Platform {
    Macos,
    Windows,
    Linux,
}

/// Whether the loaded model can drive the agent loop, answered by the engine
/// (`GET /props`), not the catalog — a hand-maintained flag must never make
/// the composer offer agent mode to a model that cannot support it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ToolSupport {
    /// The chat template natively formats and parses tool calls.
    Native,
    /// Works through the engine's generic handler: more tokens, less reliable.
    Generic,
    /// No usable template; agent mode is off for this model.
    None,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledModel {
    /// Catalog identifier, e.g. `qwen3-8b-q4_k_m`.
    pub id: String,
    /// Human-readable name shown in the web app's model picker.
    pub name: String,
    pub tool_support: ToolSupport,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_length: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareInfo {
    pub platform: Platform,
    /// e.g. `Apple M4`.
    pub chip: String,
    pub memory_bytes: u64,
}

/// `f64`, not `f32`: Zod's `z.number()` is a double, and narrowing here would
/// turn a temperature of `0.7` into `0.699999988079071` the moment it was
/// re-encoded — visible in the request we send to `llama-server`, and enough
/// to fail a byte-level comparison against the fixtures.
#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceParams {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub temperature: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top_p: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_tokens: Option<u32>,
}

/// Per-conversation permission mode, chosen in the composer
/// (`docs/mvp/06-agent-harness.md` §1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentMode {
    Manual,
    Auto,
    Trusted,
    Bypass,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentOptions {
    pub mode: AgentMode,
    /// Compact the conversation instead of answering it (`/compact`, §7.6).
    /// Rides `chat.send` rather than earning a message type of its own: a
    /// separate one would need its own in-flight registration, cancellation,
    /// idle-timeout and error paths, none of which differ here.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub compact: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FinishReason {
    Stop,
    Length,
    Cancelled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    pub prompt_tokens: u32,
    pub completion_tokens: u32,
}

// ---------- Payloads: device ↔ broker ----------

/// One granted folder, as the device reports it. A mirror for display — the
/// authoritative list is `agent/policy.json` on the device, and this snapshot
/// goes stale between connects.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentFolder {
    pub path: String,
    pub write: bool,
}

/// One configured MCP server, as the device reports it. The same
/// display-mirror framing as [`AgentFolder`]: `agent/mcp.json` on the device
/// is authoritative, and this snapshot goes stale between connects.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum McpServerState {
    Disabled,
    Connecting,
    Ready,
    Failed,
    /// Ready, but over the loaded model's tool budget (§5.5).
    Skipped,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerStatus {
    pub name: String,
    pub status: McpServerState,
    pub tool_count: u32,
    /// The failure, the skip reason, or a note about refused tools.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// One installed skill, as the device reports it. The same display-mirror
/// framing again — `agent/skills/` on the device is authoritative. A skill
/// that failed to load is reported too, with `error` saying why: the settings
/// row exists mainly to answer "I dropped a folder in, why is nothing
/// happening?".
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSkill {
    pub name: String,
    pub description: String,
    pub loaded: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceHello {
    pub device_token: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device_name: Option<String>,
    pub hardware: HardwareInfo,
    pub models: Vec<InstalledModel>,
    pub agent_folders: Vec<AgentFolder>,
    pub mcp_servers: Vec<McpServerStatus>,
    pub agent_skills: Vec<AgentSkill>,
    /// How many notes the agent has recorded. A count, never the notes: they
    /// are the most personal thing the device holds, and the settings row only
    /// needs to say memory exists and where to look.
    pub agent_memory_notes: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceHeartbeat {
    pub active_requests: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub memory_used_bytes: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceRequest {
    pub request_id: Uuid,
    pub model: String,
    pub messages: Vec<ChatMessage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub params: Option<InferenceParams>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent: Option<AgentOptions>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceChunk {
    pub request_id: Uuid,
    /// May be empty; an empty delta is legal and must not be dropped.
    pub delta: String,
}

/// What a part is, beyond its text. Phase 1 has only tool calls; later phases
/// add kinds (compaction) rather than messages.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PartKind {
    Tool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PartStatus {
    Pending,
    Running,
    Completed,
    Failed,
}

/// One entry in an assistant turn's ordered part list. The same `part_id` is
/// re-sent as the part changes state; the receiver upserts by id rather than
/// appending (`docs/mvp/06-agent-harness.md` §1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferencePart {
    pub request_id: Uuid,
    pub part_id: String,
    pub kind: PartKind,
    pub status: PartStatus,
    /// Human line for the transcript, e.g. `read_file quarterly.xlsx`.
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

/// A summary that replaces part of the conversation, so the browser can
/// persist it and stop sending the messages it covers
/// (`docs/mvp/06-agent-harness.md` §7.6).
///
/// The indices address `messages` **as the device received it**: the summary
/// stands in for `messages[from_index..through_index]`. The device cannot
/// write to Postgres — the conversation routes authenticate with the browser's
/// session cookie — so this travels up and the browser persists it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceCompacted {
    pub request_id: Uuid,
    pub summary: String,
    pub from_index: u32,
    pub through_index: u32,
}

/// What an ask is for. One round trip serves all three, so "ask" never
/// becomes a special case inside the loop (`docs/mvp/06-agent-harness.md` §4.1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AskKind {
    Permission,
    Clarify,
    Directory,
}

/// A question the running turn puts to the user: a permission prompt, a
/// clarify question, or a directory request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceAsk {
    pub request_id: Uuid,
    pub ask_id: Uuid,
    pub kind: AskKind,
    /// The card's one-line claim, e.g. `Run: git status`.
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    /// Newline-separated options, `clarify` only.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub choices: Option<String>,
}

/// The user's answer. `text` carries a clarify reply; `remember` is only
/// meaningful with `allow: true`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatAnswer {
    pub request_id: Uuid,
    pub ask_id: Uuid,
    pub allow: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remember: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceDone {
    pub request_id: Uuid,
    pub finish_reason: FinishReason,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub usage: Option<Usage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceError {
    pub request_id: Uuid,
    pub code: WireErrorCode,
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InferenceCancel {
    pub request_id: Uuid,
}

// ---------- Payloads: browser ↔ broker ----------
//
// A device never receives these. They exist so that one arriving is recognised
// as a message sent in the wrong direction — which the broker logs and ignores
// — rather than as an unknown type, which is a different failure.

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSend {
    pub request_id: Uuid,
    pub device_id: Uuid,
    pub model: String,
    pub messages: Vec<ChatMessage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub params: Option<InferenceParams>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent: Option<AgentOptions>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatCancel {
    pub request_id: Uuid,
}

// ---------- Message registry ----------

/// The `type` + `payload` pair of the envelope.
///
/// Adjacently tagged, which is what produces the wire's two sibling keys
/// (`"type": "...", "payload": {...}`) rather than a nested or flattened shape.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload")]
pub enum Body {
    #[serde(rename = "device.hello")]
    DeviceHello(DeviceHello),
    #[serde(rename = "device.heartbeat")]
    DeviceHeartbeat(DeviceHeartbeat),
    #[serde(rename = "inference.request")]
    InferenceRequest(InferenceRequest),
    #[serde(rename = "inference.chunk")]
    InferenceChunk(InferenceChunk),
    #[serde(rename = "inference.part")]
    InferencePart(InferencePart),
    #[serde(rename = "inference.ask")]
    InferenceAsk(InferenceAsk),
    #[serde(rename = "inference.compacted")]
    InferenceCompacted(InferenceCompacted),
    #[serde(rename = "inference.done")]
    InferenceDone(InferenceDone),
    #[serde(rename = "inference.error")]
    InferenceError(InferenceError),
    #[serde(rename = "inference.cancel")]
    InferenceCancel(InferenceCancel),
    #[serde(rename = "chat.send")]
    ChatSend(ChatSend),
    #[serde(rename = "chat.answer")]
    ChatAnswer(ChatAnswer),
    #[serde(rename = "chat.cancel")]
    ChatCancel(ChatCancel),
}

/// Every `type` string the protocol defines, in registry order.
pub const MESSAGE_TYPES: [&str; 13] = [
    "device.hello",
    "device.heartbeat",
    "inference.request",
    "inference.chunk",
    "inference.part",
    "inference.ask",
    "inference.compacted",
    "inference.done",
    "inference.error",
    "inference.cancel",
    "chat.send",
    "chat.answer",
    "chat.cancel",
];

impl Body {
    pub fn type_name(&self) -> &'static str {
        match self {
            Self::DeviceHello(_) => "device.hello",
            Self::DeviceHeartbeat(_) => "device.heartbeat",
            Self::InferenceRequest(_) => "inference.request",
            Self::InferenceChunk(_) => "inference.chunk",
            Self::InferencePart(_) => "inference.part",
            Self::InferenceCompacted(_) => "inference.compacted",
            Self::InferenceAsk(_) => "inference.ask",
            Self::InferenceDone(_) => "inference.done",
            Self::InferenceError(_) => "inference.error",
            Self::InferenceCancel(_) => "inference.cancel",
            Self::ChatSend(_) => "chat.send",
            Self::ChatAnswer(_) => "chat.answer",
            Self::ChatCancel(_) => "chat.cancel",
        }
    }
}
