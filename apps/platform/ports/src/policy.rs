//! The policy: the ladder a call climbs before it runs, at the level of
//! its conversation's app; what a fenced command was kept from; the cards
//! a turn raises; and the grants that widen the roots a session reaches.

use async_trait::async_trait;
use contract::authority::{Grant, PermissionLevel, Right};
use contract::principal::{Origin, PrincipalRef};
use contract::session::{
    Ask, AskFacts, AskKind, AskOption, AskOutcome, DecisionBy, ReviewRecord, SessionRoot,
};
use serde_json::{Map, Value};
use tokio_util::sync::CancellationToken;
use toolkit::addresses::address_words;

/// The durable allowance an "always" answer mints for a deferred tool,
/// pinned to the tool as it was described: `capability` or `connector`.
#[derive(Debug, Clone, PartialEq)]
pub struct CapabilityPin {
    pub right: Right,
    pub subject: String,
    pub pin: String,
}

/// The facts of a tool the policy decides on.
#[derive(Debug, Clone, PartialEq)]
pub struct ToolFacts {
    /// The name the model calls it by.
    pub name: String,
    /// The words a card names it by: its manifest title, or the core's own
    /// words for a core tool.
    pub title: String,
    pub mutating: bool,
    pub outbound: bool,
    /// Where a tool of an app or a connector comes from, and the name the
    /// card shows.
    pub source: Option<String>,
    pub source_name: Option<String>,
    pub capability: Option<CapabilityPin>,
}

/// The path a call would touch, as the tool resolved its arguments
/// against the session's roots.
#[derive(Debug, Clone, PartialEq)]
pub enum Target {
    /// The tool touches no path.
    None,
    /// An absolute path inside one of the roots.
    Inside { root: SessionRoot, path: String },
    /// An absolute path outside every root.
    Outside(String),
    /// The arguments name no path the tool takes: the refusal in words.
    Refused(String),
}

/// One call of a running turn at the gate.
#[derive(Debug, Clone)]
pub struct GateInput {
    pub tool: ToolFacts,
    pub target: Target,
    pub args: Map<String, Value>,
    /// The arguments as the model wrote them.
    pub arguments_text: String,
    /// The conversation's app: its level applies.
    pub app: String,
    pub session: String,
    pub authority_session: String,
    pub turn: String,
    pub call_id: String,
    pub origin: Origin,
    pub roots: Vec<SessionRoot>,
    /// The principals the call went through, outermost first.
    pub chain: Vec<PrincipalRef>,
    /// The names of the apps between the conversation's app and the tool's
    /// source, which its card names.
    pub via: Vec<String>,
    /// The person's click inside a view of the conversation that made the
    /// call.
    pub activation: Option<Activation>,
    pub signal: CancellationToken,
    /// The ask the log holds open for this call, on a resumed turn: it is
    /// waited on under its own id instead of a new card.
    pub restore: Option<Ask>,
}

/// The call a fenced command belongs to, when the fence kept it from
/// something.
#[derive(Debug, Clone)]
pub struct ViolationInput {
    /// The tool that started the command, `bash` or `python`.
    pub tool: String,
    pub app: String,
    pub session: String,
    pub authority_session: String,
    pub turn: String,
    pub call_id: String,
    pub origin: Origin,
    pub signal: CancellationToken,
}

/// What the fence kept a command from.
#[derive(Debug, Clone, PartialEq)]
pub struct Kept {
    pub command: String,
    pub paths: Option<Vec<String>>,
    pub hosts: Option<Vec<String>>,
    /// The lines of its error output that said so.
    pub stderr: Option<String>,
    /// The command still runs, and the fence holds its connection to the
    /// hosts until the decision.
    pub running: bool,
}

impl Kept {
    /// What the fence kept the command from, in words.
    pub fn words(&self) -> String {
        let paths = self
            .paths
            .iter()
            .flatten()
            .map(|p| format!("writing to {p}"));
        let hosts = self
            .hosts
            .iter()
            .flatten()
            .map(|h| format!("reaching {}", address_words(h)));
        paths.chain(hosts).collect::<Vec<_>>().join(", ")
    }
}

/// A call let through.
#[derive(Debug, Clone, PartialEq)]
pub struct Allowed {
    pub decided_by: DecisionBy,
    pub review: Option<ReviewRecord>,
    /// The card that asked.
    pub ask: Option<String>,
    pub grant: Option<Grant>,
    pub answered_by: Option<PrincipalRef>,
    /// A root this call alone reaches: a folder outside every root, or a
    /// read-only root the call writes into, made writable.
    pub widen: Option<SessionRoot>,
}

/// A call refused, with the reason in words.
#[derive(Debug, Clone, PartialEq)]
pub struct Refused {
    pub decided_by: DecisionBy,
    pub reason: String,
    pub review: Option<ReviewRecord>,
    pub ask: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Gate {
    Run(Box<Allowed>),
    Refused(Refused),
}

/// A card a running turn raises in its conversation: the agent's question,
/// or a form an MCP server asks the person to fill.
#[derive(Debug, Clone)]
pub struct OpenAsk {
    pub session: String,
    /// The root of the session's tree, for a helper's card.
    pub authority_session: String,
    pub turn: String,
    pub call_id: String,
    pub kind: AskKind,
    pub principal: PrincipalRef,
    pub chain: Vec<PrincipalRef>,
    pub facts: AskFacts,
    pub options: Vec<AskOption>,
    pub origin: Origin,
    /// When the card expires, in milliseconds since the epoch; none for
    /// the platform's own deadline.
    pub deadline: Option<i64>,
    pub signal: CancellationToken,
}

/// A person's act that made a call: a click inside a view or a control
/// of a window, with the label the control reported.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Activation {
    pub label: Option<String>,
}

/// One call outside a running turn at the gate: an app's own call, or a
/// call a window or a view makes for an app.
#[derive(Debug, Clone)]
pub struct OutsideInput {
    pub tool: ToolFacts,
    /// The arguments as written.
    pub arguments_text: String,
    /// The app the call runs for: its level and its grants apply.
    pub app: String,
    /// The principals the call went through, outermost first.
    pub chain: Vec<PrincipalRef>,
    /// The names of the apps between the calling app and the tool's
    /// source, which its card names.
    pub via: Vec<String>,
    pub activation: Option<Activation>,
    /// The consent fact the person accepted on the app's enable card that
    /// covers this call.
    pub given: Option<String>,
    pub signal: CancellationToken,
}

/// A card outside every conversation: what a call outside any turn asks
/// the person while it runs.
#[derive(Debug, Clone)]
pub struct OutsideCard {
    pub kind: AskKind,
    pub principal: PrincipalRef,
    pub chain: Vec<PrincipalRef>,
    pub facts: AskFacts,
    pub options: Vec<AskOption>,
    /// When the card expires, in milliseconds since the epoch; none for
    /// the platform's own deadline.
    pub deadline: Option<i64>,
    /// Closes the card.
    pub signal: CancellationToken,
}

/// How a card closed.
#[derive(Debug, Clone, PartialEq)]
pub struct Resolution {
    pub ask: String,
    pub allow: bool,
    pub outcome: AskOutcome,
    pub option: Option<String>,
    pub grant: Option<Grant>,
    pub answered_by: Option<PrincipalRef>,
    /// The path the person picked, on a pick option.
    pub path: Option<String>,
    /// The person's own words, answering a question.
    pub text: Option<String>,
    /// The form's values, on an allowed answer to an `elicitation` card.
    pub content: Option<Map<String, Value>>,
}

#[async_trait]
pub trait Policy: Send + Sync {
    /// The level a call runs at: its conversation's app's.
    fn level(&self, app: &str) -> PermissionLevel;
    /// The ladder of one call of a running turn.
    async fn gate(&self, input: GateInput) -> Gate;
    /// The consent of a call outside a running turn, at the level of the
    /// app it runs for.
    async fn outside(&self, input: OutsideInput) -> Gate;
    /// Raises a card outside every conversation and waits for it to close.
    async fn ask_outside(&self, card: OutsideCard) -> Resolution;
    /// What a fenced command was kept from: allowed for the later commands
    /// of the conversation, or refused with the reason.
    async fn violation(&self, input: ViolationInput, kept: Kept) -> Gate;
    /// Raises a card in a conversation and waits for it to close.
    async fn ask(&self, ask: OpenAsk) -> Resolution;
    /// Waits on a card the log holds open after a restart, under its id.
    async fn restore(&self, ask: Ask, origin: Origin, signal: CancellationToken) -> Resolution;
    /// The grants a principal holds, and those of a session's tree when
    /// its authority root is named.
    fn grants(&self, principal: &PrincipalRef, authority_session: Option<&str>) -> Vec<Grant>;
}
