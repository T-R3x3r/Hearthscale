//! Model completion: the card a turn runs on, one streamed completion of
//! a request in the OpenAI v1 dialect, the description of a picture, and
//! one job of a kind other than chat.

use std::time::Duration;

use async_trait::async_trait;
use contract::app::{AgentDefinition, JsonSchemaObject, ModelKind, Reasoning};
use contract::harness::CompletionRequest;
use contract::models::CompletionStop;
use contract::session::{ModelLocation, ToolCall, Usage};
use serde_json::{Map, Value};
use tokio_util::sync::CancellationToken;

/// A card a request can run on: a model with a known window.
#[derive(Debug, Clone, PartialEq)]
pub struct Card {
    /// `<provider>/<model>`.
    pub id: String,
    pub provider: String,
    /// The name the model shows under.
    pub label: String,
    pub location: ModelLocation,
    /// The window one request gets.
    pub context_tokens: u64,
    /// The model's parameter count, a mixture's total, where its provider
    /// states it.
    pub params: Option<u64>,
    /// Whether the model reads a picture's pixels.
    pub vision: bool,
    /// Whether the model reasons before it answers, as its provider
    /// states it.
    pub reasoning: bool,
    /// The levels a request may set the model's reasoning to, least first,
    /// as its provider states them.
    pub reasoning_levels: Vec<Reasoning>,
    /// Whether the provider loads the model with at least the context a
    /// request states: a Hearthscale Server does, so the window grows to
    /// what a turn needs.
    pub sized: bool,
}

/// How far the engine has read a request's prompt, in tokens: `cache` of
/// them it found in its cache, and those count in `processed`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PromptProgress {
    pub processed: u64,
    pub total: u64,
    pub cache: u64,
}

/// One frame of a completion before its end.
#[derive(Debug, Clone, PartialEq)]
pub enum Frame {
    Text { text: String, reasoning: bool },
    Progress(PromptProgress),
}

/// How a completion ended.
#[derive(Debug, Clone, PartialEq)]
pub struct Finished {
    pub tool_calls: Vec<ToolCall>,
    pub usage: Option<Usage>,
    pub stop: CompletionStop,
    /// How long after the request the first fragment of the reply came:
    /// text, reasoning or a call.
    pub first_token: Option<Duration>,
}

/// Why a completion failed: the words, the contract's code where a
/// provider stated one, and whether a retry before any token could
/// reasonably succeed.
#[derive(Debug, Clone, PartialEq)]
pub struct ModelFailure {
    pub message: String,
    /// `context_overflow`, `upstream_unavailable`, `cancelled` and the
    /// rest of the contract's codes; none for a failure before any
    /// provider answered.
    pub code: Option<String>,
    pub transient: bool,
    /// On `context_overflow`, the sizes the provider stated, where it
    /// stated them.
    pub overflow: Option<Overflow>,
}

/// The sizes a provider states when it refuses a request as larger than
/// the window it loaded: the request's tokens and the window's.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Overflow {
    pub request: u64,
    pub window: u64,
}

/// The vision model that describes a picture for a card that cannot read
/// it, and the name it shows under.
#[derive(Debug, Clone, PartialEq)]
pub struct VisionTarget {
    pub card: String,
    pub label: String,
}

/// Why no card serves: the card that was set for the role, where one was,
/// and the reason in words.
#[derive(Debug, Clone, PartialEq)]
pub struct NoCard {
    pub card: Option<String>,
    pub reason: String,
}

/// A picture's description, and what writing it used.
#[derive(Debug, Clone, PartialEq)]
pub struct Described {
    pub text: String,
    pub usage: Option<Usage>,
}

/// One job a tool asks for: its kind and input, the card it names, the
/// app it runs for, and the session and the call it runs inside.
#[derive(Debug, Clone, PartialEq)]
pub struct Generation<'a> {
    pub kind: ModelKind,
    pub input: Map<String, Value>,
    pub model: Option<&'a str>,
    pub app: &'a str,
    pub session: Option<&'a str>,
    pub call: &'a str,
}

/// A usable card a job of an app may run on: its id, its kind, the input
/// the kind takes on it, and whether the app runs the kind on it when a
/// call names no card.
#[derive(Debug, Clone, PartialEq)]
pub struct JobCard {
    pub id: String,
    pub kind: ModelKind,
    pub input: JsonSchemaObject,
    pub chosen: bool,
}

/// One asset a job made, with its words where it is text, such as a
/// transcript.
#[derive(Debug, Clone, PartialEq)]
pub struct Made {
    pub asset: String,
    pub media_type: String,
    pub name: Option<String>,
    pub text: Option<String>,
}

/// What a job made, what it states beside its outputs, such as the seeds
/// of its pictures or the times of a transcript's segments, and the name
/// of the model that made it.
#[derive(Debug, Clone, PartialEq)]
pub struct Generated {
    pub label: String,
    pub made: Vec<Made>,
    pub data: Option<Map<String, Value>>,
}

#[async_trait]
pub trait Models: Send + Sync {
    /// The chat card a session's turn runs on: the session's own model,
    /// the app's card, the role, then what the agent needs; or the reason
    /// in words there is none.
    fn resolve(
        &self,
        app: &str,
        agent: &AgentDefinition,
        session_model: Option<&str>,
    ) -> Result<Card, String>;
    /// Whether the chat card a session cannot have now may come with this
    /// computer's Server, which may still be starting beside the platform:
    /// the card the session, its app or the role names is the Server's, or
    /// none is named.
    fn awaits_server(
        &self,
        app: &str,
        agent: &AgentDefinition,
        session_model: Option<&str>,
    ) -> bool;
    /// The utility card beside a chat card: the utility model the person
    /// set, or else the chat card itself; or the reason in words, which is
    /// the chat card's own reason when no utility model is set.
    fn utility(&self, chat: Result<Card, String>) -> Result<Card, NoCard>;
    /// The vision model that describes pictures for a card: the card
    /// itself when it sees, else this device's own vision model; none when
    /// neither answers.
    fn vision(&self, card: &Card) -> Option<VisionTarget>;
    /// Starts loading a card's model before a request needs it, with at
    /// least `context` tokens of context where its provider loads the
    /// context a request states. Nothing waits for the load.
    fn warm(&self, card: &Card, context: Option<u64>);
    /// The window a card's provider states for it now: on a Hearthscale
    /// Server, the window the runtime allocated while the model is loaded.
    /// None for a card no provider lists any more.
    fn window(&self, card: &Card) -> Option<u64>;
    /// The tokens a text takes on a card's model, counted by its provider's
    /// own tokenizer: a Hearthscale Server counts. None where the provider
    /// does not count.
    async fn count(&self, card: &Card, text: &str) -> Option<u64>;
    /// One description of a picture, at most `max_tokens` long.
    async fn describe(
        &self,
        target: &VisionTarget,
        bytes: &[u8],
        media_type: &str,
        max_tokens: u64,
        signal: &CancellationToken,
    ) -> Result<Described, String>;
    /// One streamed completion: every frame before the end goes to
    /// `frame`, and the end is the answer. The signal cancels it.
    async fn complete(
        &self,
        card: &Card,
        request: &CompletionRequest,
        signal: &CancellationToken,
        frame: &mut (dyn FnMut(Frame) + Send),
    ) -> Result<Finished, ModelFailure>;
    /// Every usable card of a kind other than chat that a job of the app
    /// may run on, in catalogue order.
    fn job_cards(&self, app: &str) -> Vec<JobCard>;
    /// One job on the card the call names, or else the card the app runs
    /// its kind on, chosen at the call, waited for until it ends: what it
    /// made, or the reason in words it made nothing. The signal cancels
    /// the job.
    async fn generate(
        &self,
        generation: Generation<'_>,
        signal: &CancellationToken,
    ) -> Result<Generated, String>;
}
