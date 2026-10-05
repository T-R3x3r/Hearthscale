//! The session log's entries and the shapes they carry.

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::authority::{Grant, Right};
use crate::manifest::ChatIconRole;
use crate::principal::{CallContext, Origin, PrincipalRef};
use crate::schema::{JsNumber, True};

/// What a card asks about, besides an app's own question.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum CoreAskKind {
    #[serde(rename = "tool")]
    Tool,
    #[serde(rename = "root")]
    Root,
    #[serde(rename = "connector.tools")]
    ConnectorTools,
    #[serde(rename = "connector.login")]
    ConnectorLogin,
    #[serde(rename = "app.login")]
    AppLogin,
    #[serde(rename = "terminal")]
    Terminal,
    #[serde(rename = "app.dev")]
    AppDev,
    #[serde(rename = "sandbox.violation")]
    SandboxViolation,
    /// The agent's own question to the person, which grants nothing.
    #[serde(rename = "question")]
    Question,
    /// A form an app's MCP server asks the person to fill, which grants
    /// nothing.
    #[serde(rename = "elicitation")]
    Elicitation,
}

/// An app's own question kind, `app:<id>/<kind>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AppAskKind(
    #[schemars(regex(pattern = "^app:"), extend("tsType" = "`app:${string}`"))] pub String,
);

/// What a card asks about. One `tool` kind covers a core tool, an app's
/// own tool, a connector tool and another app's capability; an app's own
/// question is `app:<id>/<kind>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum AskKind {
    Core(CoreAskKind),
    App(AppAskKind),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum PathShape {
    Folder,
    File,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum GrantScope {
    Session,
    Always,
}

/// The grant the core computed for one answer of a card.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct OptionGrant {
    pub principal: PrincipalRef,
    pub right: Right,
    pub subject: String,
    pub scope: GrantScope,
    pub pin: Option<String>,
}

/// One answer a card offers, with the grant the core computed for it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AskOption {
    pub id: String,
    pub label: String,
    /// The option is a pick: the person chooses a folder or a file, and the
    /// answer carries its path.
    pub pick: Option<PathShape>,
    pub grant: Option<OptionGrant>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ToolSummary {
    pub name: String,
    pub description: String,
}

/// The facts a card draws, as the core established them.
#[skip_serializing_none]
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AskFacts {
    /// The tool's name; `source` names where it comes from when it is not
    /// a core tool, and `sourceName` is that app's or connector's name.
    pub tool: Option<String>,
    pub source: Option<String>,
    pub source_name: Option<String>,
    /// The names of the apps a call made inside other calls went through,
    /// after the conversation's app and before the tool's source.
    pub via: Option<Vec<String>>,
    /// The words the card names the act by: a tool's manifest title, or an
    /// app question's title from its manifest.
    pub title: Option<String>,
    /// The agent's question, on a `question` card; its options are the
    /// choices it offers.
    pub question: Option<String>,
    /// The label of the control the person pressed in a view, as the view
    /// reported it.
    pub label: Option<String>,
    pub arguments: Option<String>,
    /// The absolute path a file call would touch.
    pub path: Option<String>,
    pub command: Option<String>,
    /// No fence holds the command.
    pub unfenced: Option<True>,
    /// A fenced run tripped over these; `stderr` holds the lines that said
    /// so.
    pub paths: Option<Vec<String>>,
    pub hosts: Option<Vec<String>>,
    pub stderr: Option<String>,
    /// What a backend wants a folder for, on a `root` card it raised.
    pub purpose: Option<String>,
    /// On a `root` card: whether it is about a folder or one file.
    pub shape: Option<PathShape>,
    /// An app's own question, or an elicitation's message: the app's words.
    pub text: Option<String>,
    /// On an elicitation card: the form, as the JSON Schema object the
    /// server sent.
    pub schema: Option<Map<String, Value>>,
    /// A connector card: the connector, and the tools waiting on a bulk
    /// card, or the sign-in's issuer, or the device code the person types
    /// at the verification address. An app's sign-in card carries the
    /// issuer, the scopes, and the code or the sign-in a window starts
    /// with the authorization endpoint its browser opens.
    pub connector: Option<String>,
    pub tools: Option<Vec<ToolSummary>>,
    pub issuer: Option<String>,
    pub user_code: Option<String>,
    pub verification_uri: Option<String>,
    pub scopes: Option<Vec<String>>,
    pub login: Option<String>,
    pub authorization_endpoint: Option<String>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Ask {
    pub id: String,
    pub kind: AskKind,
    pub principal: PrincipalRef,
    /// The principals the call crossed, outermost first.
    pub chain: Vec<PrincipalRef>,
    pub session: Option<String>,
    /// The root of the session's tree of helpers: where a helper's card is
    /// drawn, and the scope a session answer covers.
    pub authority_session: Option<String>,
    pub turn: Option<String>,
    pub call_id: Option<String>,
    pub facts: AskFacts,
    pub options: Vec<AskOption>,
    pub opened_at: String,
    /// Absolute; absent on a parked ask, which waits for a window.
    pub deadline: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum MountMode {
    Read,
    ReadWrite,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum RootKind {
    Home,
    Workspace,
    Project,
    Memory,
    Skill,
    Folder,
    File,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SessionStatus {
    Idle,
    Running,
    RequiresAction,
    Terminated,
}

/// One folder a session's tools reach, by the handle the model names.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SessionRoot {
    pub handle: String,
    pub path: String,
    pub mode: MountMode,
    pub kind: RootKind,
}

/// A program of a session that runs now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SessionCell {
    pub cell: u64,
    pub call_id: String,
}

/// A command of a session that runs in the background now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SessionProcess {
    pub process: u64,
    pub call_id: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ModelLocation {
    Local,
    Lan,
    Cloud,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum StopReason {
    EndTurn,
    Length,
    Budget,
    Cancelled,
    Error,
    Refused,
    AppDisabled,
    AppUpdate,
    Interrupted,
    /// A session asked for a result ended its turn twice without one.
    NoResult,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum AgentStop {
    EndTurn,
    ToolCalls,
    Length,
    Cancelled,
    Error,
    Refused,
    Interrupted,
}

/// A part of a user message.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum UserPart {
    Text {
        text: String,
    },
    Asset {
        asset: String,
        name: String,
        media_type: String,
    },
    /// A file or a folder the person named, by a root the session reaches
    /// and the path inside it; a one-file root names the file by its base
    /// name.
    File {
        root: String,
        path: String,
    },
    /// A skill the person named for the turn.
    Skill {
        name: String,
    },
    /// An item the person picked from the composer's `@` list. The model
    /// reads the app, the name and the address, and reaches the item
    /// through the app's tools.
    Mention {
        app: String,
        item: MentionItem,
    },
    /// One context chip the person kept: one block a view of `app`
    /// pushed with `ui/update-model-context`, labelled by its title.
    Context {
        app: String,
        title: Option<String>,
        content: Content,
    },
}

/// One item of the composer's `@` list, as an MCP resource link: the
/// address the app resolves it by, its name, and the words the list shows
/// in place of the name.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MentionItem {
    pub uri: String,
    pub name: String,
    pub title: Option<String>,
    pub mime_type: Option<String>,
}

/// A part of an agent message.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum AgentPart {
    Text { text: String },
    Reasoning { text: String },
}

/// What a tool result carries: a closed union, never a bare string. A
/// result's one structured value travels beside its content.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum Content {
    Text {
        text: String,
    },
    Asset {
        asset: String,
        media_type: String,
        name: Option<String>,
    },
    ResourceLink {
        uri: String,
        name: Option<String>,
    },
}

/// A tool's structured value: the object its declared output schema
/// describes.
pub type Structured = Map<String, Value>;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    /// JSON-encoded arguments exactly as the model emitted them.
    pub arguments: String,
}

/// Token counts as the runtime reported them, or as the shared estimator
/// counted them with `estimated: true`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Usage {
    pub input: u64,
    pub output: u64,
    pub estimated: Option<True>,
}

impl Usage {
    /// The tokens one request spent, both ways.
    pub fn total(&self) -> u64 {
        self.input + self.output
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ToolOutcome {
    Completed,
    Failed,
    Cancelled,
    Skipped,
    Unknown,
}

/// Who or what let a call run, or refused it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum DecisionBy {
    Level,
    Silent,
    Grant,
    Fence,
    Judge,
    Review,
    Person,
    Floor,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Risk {
    Low,
    High,
    TooDestructive,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Authorisation {
    ExplicitlyNo,
    Neutral,
    ExplicitlyYes,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReviewRecord {
    pub risk: Risk,
    pub authorisation: Authorisation,
    pub reason: String,
    pub model: String,
    /// The `user` and `steer` entries the reviewer read as authorisation.
    pub authorised_by: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SourceKind {
    App,
    Connector,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CallSource {
    pub kind: SourceKind,
    pub id: String,
    pub name: String,
}

/// How the transcript shows a call of a tool an app or a connector
/// declares, as the tool was when the call was prepared.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CallLabel {
    pub title: String,
    pub icon: Option<ChatIconRole>,
    /// The app or the connector that declares the tool, and the name the
    /// person knows it by.
    pub source: CallSource,
}

/// How a program ended: at its end, with an error or a limit, stopped, or
/// lost with a daemon that did not stop cleanly.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum CellOutcome {
    Finished,
    Failed,
    Stopped,
    Lost,
}

/// How a background command ended: it exited, it was stopped, or it was
/// lost with a daemon that did not stop cleanly.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ProcessOutcome {
    Exited,
    Stopped,
    Lost,
}

/// Why an image has no description in place of one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum DescriptionFailure {
    OverBudget,
    VisionModelAbsent,
    EngineFailed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Decision {
    Run,
    Refused,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum AskOutcome {
    Answered,
    Expired,
    Closed,
    Covered,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum BudgetWhat {
    Tokens,
    Rounds,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ForkPoint {
    pub session: String,
    pub leaf: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SpawnPoint {
    pub session: String,
    pub call_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Executor {
    pub principal: PrincipalRef,
    pub instance: String,
}

/// The provider's view that renders a result: the provider and the view's
/// id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ViewRef {
    pub app: String,
    pub id: String,
}

/// One line of a session log: the body its `type` names, and the envelope
/// every entry shares. Tree entries carry `parent`; the others are out of
/// the tree and apply to the whole session.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Entry {
    #[serde(flatten)]
    pub body: EntryBody,
    pub seq: u64,
    pub id: String,
    pub at: String,
    pub session: String,
    pub by: PrincipalRef,
    pub origin: Origin,
}

impl Entry {
    /// The parent of a node of the branch tree, `Some(None)` for a root
    /// node; `None` for an entry that is out of the tree.
    pub fn tree_parent(&self) -> Option<Option<&str>> {
        match &self.body {
            EntryBody::UserMessage { parent, .. }
            | EntryBody::AgentMessage { parent, .. }
            | EntryBody::AppEntry { parent, .. }
            | EntryBody::BudgetReached { parent, .. }
            | EntryBody::RepairInterrupted { parent, .. } => Some(parent.as_deref()),
            EntryBody::ToolResult { parent, .. } => parent.as_ref().map(|p| p.as_deref()),
            _ => None,
        }
    }
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum EntryBody {
    #[serde(rename = "session.created")]
    SessionCreated {
        app: String,
        app_version: String,
        agent: String,
        authority_session: String,
        project: Option<String>,
        forked_from: Option<ForkPoint>,
        spawned_by: Option<SpawnPoint>,
        started_by: Option<PrincipalRef>,
    },
    #[serde(rename = "session.title")]
    SessionTitle { title: String },
    /// The result an agent answered through `finish` in a turn; a later one
    /// replaces it.
    #[serde(rename = "session.result")]
    SessionResult { turn: String, result: Structured },
    /// A helper its parent closed: it takes no more messages from it.
    #[serde(rename = "session.closed")]
    SessionClosed,
    #[serde(rename = "session.filing")]
    SessionFiling {
        #[serialize_always]
        project: Option<String>,
        pinned: bool,
        archived: bool,
        rank: JsNumber,
    },
    #[serde(rename = "session.settings")]
    SessionSettings {
        #[serde(default, with = "::serde_with::rust::double_option")]
        #[schemars(with = "Option<String>", extend("x-nullable" = true))]
        model: Option<Option<String>>,
    },
    #[serde(rename = "session.leaf")]
    SessionLeaf {
        #[serialize_always]
        to: Option<String>,
    },
    #[serde(rename = "session.roots")]
    SessionRoots { attached: Vec<SessionRoot> },
    #[serde(rename = "turn.started")]
    TurnStarted {
        turn: String,
        model: String,
        provider: String,
        location: ModelLocation,
        revision: String,
    },
    #[serde(rename = "turn.finished")]
    TurnFinished {
        turn: String,
        stop_reason: StopReason,
    },
    #[serde(rename = "user.message")]
    UserMessage {
        #[serialize_always]
        parent: Option<String>,
        parts: Vec<UserPart>,
    },
    #[serde(rename = "agent.message")]
    AgentMessage {
        #[serialize_always]
        parent: Option<String>,
        turn: String,
        parts: Vec<AgentPart>,
        tool_calls: Option<Vec<ToolCall>>,
        usage: Option<Usage>,
        stop: AgentStop,
        model: String,
        provider: String,
        error: Option<String>,
    },
    #[serde(rename = "agent.part")]
    AgentPart {
        turn: String,
        part_id: String,
        text: String,
    },
    #[serde(rename = "call.prepared")]
    CallPrepared {
        call_id: String,
        turn: String,
        /// The call this one runs under; absent for a call of the turn.
        under: Option<String>,
        name: String,
        /// JSON-encoded, as the model emitted them.
        arguments: String,
        context: CallContext,
        pin: Option<String>,
        /// Absent for a core tool, and for a name that named no tool.
        label: Option<CallLabel>,
    },
    #[serde(rename = "call.dispatched")]
    CallDispatched {
        call_id: String,
        turn: String,
        under: Option<String>,
        executor: Executor,
    },
    #[serde(rename = "tool.result")]
    ToolResult {
        /// The tree parent; a call under another call has none and stays
        /// out of the tree.
        #[serde(default, with = "::serde_with::rust::double_option")]
        #[schemars(with = "Option<String>", extend("x-nullable" = true))]
        parent: Option<Option<String>>,
        turn: String,
        call_id: String,
        under: Option<String>,
        content: Vec<Content>,
        structured: Option<Structured>,
        /// Values for the view that renders the result; they never reach a
        /// model.
        meta: Option<Map<String, Value>>,
        is_error: bool,
        outcome: ToolOutcome,
        /// The provider's view that renders the result, as its manifest
        /// declares it for the tool.
        view: Option<ViewRef>,
        /// The paths the call changed, and the ones it read.
        wrote: Option<Vec<String>>,
        read: Option<Vec<String>>,
        /// The model tokens the body spent through `models.complete`.
        usage: Option<Usage>,
    },
    #[serde(rename = "consent.decision")]
    ConsentDecision {
        turn: String,
        call_id: String,
        decision: Decision,
        decided_by: DecisionBy,
        review: Option<ReviewRecord>,
        ask: Option<String>,
        grant: Option<Grant>,
        reason: Option<String>,
    },
    /// A program ran past its `exec` call's answer and keeps running.
    #[serde(rename = "cell.started")]
    CellStarted {
        cell: u64,
        call_id: String,
        turn: String,
    },
    #[serde(rename = "cell.ended")]
    CellEnded {
        cell: u64,
        call_id: String,
        outcome: CellOutcome,
        /// Why a program failed, in words.
        error: Option<String>,
        /// The tail of the program's output.
        output: String,
    },
    /// A command ran past its `bash` call's answer and runs on in the
    /// background; `pid` and `startedAt` name its operating-system
    /// process, so a later boot can end it.
    #[serde(rename = "process.started")]
    ProcessStarted {
        process: u64,
        call_id: String,
        turn: String,
        command: String,
        pid: u32,
        started_at: String,
    },
    #[serde(rename = "process.ended")]
    ProcessEnded {
        process: u64,
        call_id: String,
        outcome: ProcessOutcome,
        /// The exit code of a command that exited.
        code: Option<i64>,
        /// Why a command was stopped, in words.
        reason: Option<String>,
        /// The tail of the command's output.
        output: String,
    },
    #[serde(rename = "ask.opened")]
    AskOpened { ask: Box<Ask> },
    #[serde(rename = "ask.closed")]
    AskClosed {
        ask: String,
        outcome: AskOutcome,
        answered_by: Option<PrincipalRef>,
        option: Option<String>,
        allow: Option<bool>,
        grant: Option<Grant>,
        /// The person's own words, answering a question.
        text: Option<String>,
    },
    #[serde(rename = "app.entry")]
    AppEntry {
        #[serialize_always]
        parent: Option<String>,
        app: String,
        kind: String,
        data: Value,
        /// Text the model sees for the entry; absent, it is display only.
        context: Option<String>,
    },
    /// What a chat model read in place of a picture: the vision model's
    /// words, or the reason there are none. The newest entry for an asset
    /// is the one the next turn carries.
    #[serde(rename = "asset.described")]
    AssetDescribed {
        asset: String,
        #[serialize_always]
        model: Option<String>,
        /// The name the model that read the picture shows under.
        label: Option<String>,
        text: Option<String>,
        reason: Option<DescriptionFailure>,
        usage: Option<Usage>,
    },
    /// Tier 1 of compaction: from this entry on, tool results outside the
    /// newest `rounds` rounds and longer than the clearing floor are shown
    /// to the model as a one-line placeholder.
    #[serde(rename = "compaction.cleared")]
    CompactionCleared { watermark: String, rounds: u64 },
    /// Tier 2: the entries before `tailStart` that are not `kept` verbatim
    /// are replaced by the summary in the model's view.
    #[serde(rename = "compaction.folded")]
    CompactionFolded {
        tail_start: String,
        summary: String,
        sections: IndexMap<String, String>,
        kept: Vec<String>,
        tokens_before: u64,
        tokens_after: u64,
        model: String,
        provider: String,
        location: ModelLocation,
        usage: Option<Usage>,
    },
    #[serde(rename = "compaction.failed")]
    CompactionFailed { reason: String, model: String },
    #[serde(rename = "budget.reached")]
    BudgetReached {
        #[serialize_always]
        parent: Option<String>,
        turn: String,
        what: BudgetWhat,
    },
    #[serde(rename = "repair.interrupted")]
    RepairInterrupted {
        #[serialize_always]
        parent: Option<String>,
        turn: String,
        calls: Vec<String>,
    },
}
