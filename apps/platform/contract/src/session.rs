//! The session log's entries and the shapes they carry.

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::app::{DeviceFamily, Reasoning};
use crate::authority::{Grant, PermissionLevel, Right};
use crate::harness::SpentTokens;
use crate::manifest::ChatIconRole;
use crate::models::EffectiveModel;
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
    /// A computer that asks to drive this one; only a desktop window on
    /// this computer answers it.
    #[serde(rename = "pair")]
    Pair,
    #[serde(rename = "sandbox.violation")]
    SandboxViolation,
    /// The agent's own question to the person, which grants nothing.
    #[serde(rename = "question")]
    Question,
    /// A form an app's MCP server asks the person to fill, which grants
    /// nothing.
    #[serde(rename = "elicitation")]
    Elicitation,
    /// A host a backend asks to reach, which the person named in the app.
    #[serde(rename = "net.host")]
    NetHost,
    /// An account of the person's for an app: a pick of one held, or a
    /// form of a new one.
    #[serde(rename = "account")]
    Account,
    /// A model a backend asks a Hearthscale Server to install for it.
    #[serde(rename = "model.install")]
    ModelInstall,
    /// A device for an app's view, which the person picks among the ones
    /// the options offer.
    #[serde(rename = "device")]
    Device,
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
    /// On a card of an app's or a connector's tool: what the call would do,
    /// in one sentence the utility model wrote once the card was open.
    pub plain: Option<String>,
    /// The utility model is still writing `plain`.
    pub writing: Option<True>,
    /// The absolute path a file call would touch.
    pub path: Option<String>,
    pub command: Option<String>,
    /// No fence holds the command.
    pub unfenced: Option<True>,
    /// A fenced run tripped over these; `stderr` holds the lines that said
    /// so.
    pub paths: Option<Vec<String>>,
    /// On a `net.host` card, the one host asked for.
    pub hosts: Option<Vec<String>>,
    /// On a `net.host` card: the SHA-256 of the certificate the host
    /// presented, which no authority the system trusts signed, in
    /// hexadecimal; allowing the host trusts it.
    pub certificate: Option<String>,
    pub stderr: Option<String>,
    /// The command still runs, and the fence holds its connection to the
    /// hosts until the answer.
    pub running: Option<True>,
    /// What a backend wants a folder for, on a `root` card it raised, or
    /// a host for, on a `net.host` card.
    pub purpose: Option<String>,
    /// On a `root` card: whether it is about a folder or one file.
    pub shape: Option<PathShape>,
    /// An app's own question, or an elicitation's message: the app's words.
    pub text: Option<String>,
    /// On a card with a form: the form, as a JSON Schema object. An
    /// elicitation card's is the one its server sent; an account card's
    /// names the account's fields, a secret one `writeOnly`.
    pub schema: Option<Map<String, Value>>,
    /// A connector card: the connector by its id, with the name the person
    /// knows it or its app by in `sourceName`, and the tools waiting on a
    /// bulk card, or the sign-in's issuer, or the device code the person
    /// types at the verification address. An app's sign-in card carries the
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
    /// On a `pair` card: the computer that asks to drive this one, by its
    /// name and its endpoint id.
    pub computer: Option<String>,
    pub endpoint_id: Option<String>,
    /// On a `model.install` card: the model, by the name its Server shows
    /// it under, and what it takes on that Server's disk once installed.
    pub model: Option<String>,
    pub size_bytes: Option<u64>,
    /// On a `model.install` card: the Server on another computer that
    /// installs the model once the person there approves; none for this
    /// computer's own.
    pub server: Option<String>,
    /// On a `device` card: the family of the devices its options offer.
    pub family: Option<DeviceFamily>,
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

/// A person's answer to a card: the option they chose, or a refusal, with
/// what a pick, a question or a form adds.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AskAnswer {
    pub allow: bool,
    pub option: Option<String>,
    /// What the person picked for a pick option.
    pub path: Option<String>,
    /// The person's own words, answering a `question` card.
    pub text: Option<String>,
    /// The form's values, answering an `elicitation` card.
    pub content: Option<Map<String, Value>>,
}

/// The body of `POST /asks/:id/previews`: one resource a field of an open
/// form offers, by the field's name and the resource's address. It
/// answers, as `AppCallResult`, what the preview the form's server names
/// for that resource shows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AskPreviewRequest {
    pub field: String,
    pub uri: String,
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
    /// The model's replies in a row made only calls that repeat: refused as
    /// repeats, or answered as the same call was before in the turn.
    Repeated,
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

/// `POST /sessions/import`: a conversation another AI app kept, as its
/// words. It becomes a conversation of `app` whose agent reads its history
/// as its own, the replies shown as written by the model `source` names.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ConversationImport {
    pub app: String,
    pub title: String,
    /// The app it comes from, by the name the person knows it by.
    pub source: String,
    /// The person's messages and the replies in turn, the person's first.
    pub messages: Vec<ImportedMessage>,
}

/// One message of an imported conversation.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ImportedMessage {
    pub role: ImportedRole,
    pub text: String,
    /// The model that wrote a reply, as the other app names it.
    pub model: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ImportedRole {
    User,
    Assistant,
}

/// Where the composer's menus look: a session, or before a conversation's
/// first message, the app and the project it will be created in.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum ComposerTarget {
    Session {
        session: String,
    },
    App {
        app: String,
        project: Option<String>,
    },
}

/// What the next turn of the composer's target reads, for the warm-up
/// while the person writes the message: a session, with the folders on
/// its shelf; or before a conversation's first message, its app, its
/// project and the model picked for it, with the folders on the shelf and
/// the files held there that the message attaches by their paths.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum WarmRequest {
    Session {
        session: String,
        folders: Vec<ShelfFolder>,
    },
    App {
        app: String,
        project: Option<String>,
        model: Option<String>,
        folders: Vec<ShelfFolder>,
        files: Vec<String>,
    },
}

/// A folder on the composer's shelf, which the message attaches to its
/// conversation with this mode.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ShelfFolder {
    pub path: String,
    pub mode: MountMode,
}

/// A part of an agent message.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum AgentPart {
    Text {
        text: String,
        /// The words came as the model's reasoning, and stand as its
        /// answer because the reply held no other words and no call.
        reasoning: Option<True>,
    },
    Reasoning {
        text: String,
    },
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
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct Structured(pub Map<String, Value>);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    /// JSON-encoded arguments. A reply the log keeps holds each call as it
    /// runs; its `call.prepared` keeps what the model wrote.
    pub arguments: String,
}

/// A call the model wrote out of form, as it runs: the tool's name where
/// the model wrote it in another case or with `-` for `_`, and the
/// arguments read as a JSON object of the types the tool's schema names.
/// `written` marks a call written in the words of the reply.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Repaired {
    pub name: String,
    /// JSON-encoded.
    pub arguments: String,
    pub written: Option<True>,
}

/// Token counts as the runtime reported them, or as the shared estimator
/// counted them with `estimated: true`.
#[skip_serializing_none]
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Usage {
    pub input: u64,
    pub output: u64,
    /// The tokens of `output` the model spent reasoning, where the runtime
    /// states them.
    pub reasoning: Option<u64>,
    pub estimated: Option<True>,
}

impl Usage {
    /// The tokens one request spent, both ways.
    pub fn total(&self) -> u64 {
        self.input + self.output
    }

    /// Adds another request's tokens to these.
    pub fn add(&mut self, other: &Usage) {
        self.input += other.input;
        self.output += other.output;
        if let Some(reasoning) = other.reasoning {
            *self.reasoning.get_or_insert(0) += reasoning;
        }
    }
}

/// An attempt of a round that was thrown away and sent again, and when.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Retry {
    pub reason: RetryReason,
    pub at: String,
}

/// Why an attempt was sent again: its reply held no words and no call, the
/// provider failed in a way that passes before any token, the request did
/// not fit the runtime's window, or, and the attempt sent again carried a
/// reminder, the reply announced a step and made no call, or it stated
/// figures that nothing it was given holds and no program ran in the turn.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum RetryReason {
    Empty,
    Transient,
    Overflow,
    Announced,
    Figures,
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

/// Who or what let a call run, or refused it. A call whose arguments name
/// no path the tool takes is refused by its path, in words that say how to
/// name one.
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
    Path,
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

/// A turn's block and the message it follows.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct TurnBlock {
    /// The id of the message that started the turn.
    pub after: String,
    /// The block as the model reads it after that message.
    pub text: String,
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

    /// The name and the arguments a prepared call runs with.
    pub fn call_run(&self) -> Option<(&str, &str)> {
        match &self.body {
            EntryBody::CallPrepared {
                repaired: Some(r), ..
            } => Some((&r.name, &r.arguments)),
            EntryBody::CallPrepared {
                name, arguments, ..
            } => Some((name, arguments)),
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
    /// What the person chose for the session's next turns; a field the
    /// entry leaves out keeps its value, and null clears it.
    #[serde(rename = "session.settings")]
    SessionSettings {
        #[serde(default, with = "::serde_with::rust::double_option")]
        #[schemars(with = "Option<String>", extend("x-nullable" = true))]
        model: Option<Option<String>>,
        #[serde(default, with = "::serde_with::rust::double_option")]
        #[schemars(with = "Option<Reasoning>", extend("x-nullable" = true))]
        reasoning: Option<Option<Reasoning>>,
        /// The id of the index's place the agent's `file_search` reads in; with
        /// none it reads every place the app may read.
        #[serde(default, with = "::serde_with::rust::double_option")]
        #[schemars(with = "Option<String>", extend("x-nullable" = true))]
        place: Option<Option<String>>,
    },
    #[serde(rename = "session.leaf")]
    SessionLeaf {
        #[serialize_always]
        to: Option<String>,
    },
    #[serde(rename = "session.roots")]
    SessionRoots { attached: Vec<SessionRoot> },
    /// The level the session's turns run at from here on, written as a
    /// turn starts at a level other than the one the log last holds.
    #[serde(rename = "session.level")]
    SessionLevel { level: PermissionLevel },
    #[serde(rename = "turn.started")]
    TurnStarted {
        turn: String,
        model: String,
        provider: String,
        location: ModelLocation,
        revision: String,
        /// The turn block the message that started the turn carries for
        /// the model in this and every later request; none when nothing it
        /// tells changed since the turns before.
        block: Option<TurnBlock>,
        /// A hash of the apps the window showed and of their tools, when the
        /// block named them.
        shown: Option<String>,
        /// The context window, in tokens, the turn planned its first
        /// request with.
        window: Option<u64>,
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
        /// Milliseconds from the request to the first streamed fragment of
        /// the reply: text, reasoning or a call.
        first_token_ms: Option<u64>,
        /// The attempts of the round thrown away before this reply, oldest
        /// first.
        retries: Option<Vec<Retry>>,
        /// The streamed calls that named no tool, left out of `toolCalls`.
        dropped: Option<u64>,
    },
    #[serde(rename = "call.prepared")]
    CallPrepared {
        call_id: String,
        turn: String,
        /// The call this one runs under; absent for a call of the turn.
        under: Option<String>,
        /// The name as the model wrote it.
        name: String,
        /// The arguments as the model wrote them: JSON-encoded, or the
        /// markup of a call written in the words of the reply.
        arguments: String,
        context: CallContext,
        pin: Option<String>,
        /// Absent for a core tool, and for a name that named no tool.
        label: Option<CallLabel>,
        /// How the call runs, where the model wrote it out of form.
        repaired: Option<Repaired>,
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
    /// From this entry on, the model reads the result of `callId` with
    /// only its first and its last `chars` characters: the newest round's
    /// result that left the next request no room in the window.
    #[serde(rename = "compaction.clipped")]
    CompactionClipped { call_id: String, chars: u64 },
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

/// The words of the reply a turn is writing now, as far as they were
/// kept: the session's one reply file, written again as they grow and gone
/// once the reply is in the log, so a crash keeps them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReplyDraft {
    pub turn: String,
    pub part_id: String,
    pub text: String,
}

/// A message posted to a session, with who posted it and where it came
/// from; one posted to a running turn is kept beside the log until the log
/// holds it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostedMessage {
    pub parts: Vec<UserPart>,
    pub by: PrincipalRef,
    pub origin: Origin,
}

/// The turn a session ended last, and why.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct LastTurn {
    pub id: String,
    pub stop_reason: StopReason,
}

/// A session as its log and the index know it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SessionRecord {
    pub id: String,
    pub app: String,
    pub app_version: String,
    pub agent: String,
    pub project: Option<String>,
    pub started_by: Option<PrincipalRef>,
    pub title: String,
    pub preview: String,
    /// The card the next turn uses, when a person chose one.
    pub model: Option<String>,
    /// The level the next turn thinks at, when a person chose one and the
    /// model lists two or more levels.
    pub reasoning: Option<Reasoning>,
    /// The id of the index's place the agent's `file_search` reads in, when a
    /// person chose one.
    pub place: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub status: SessionStatus,
    pub stop_reason: Option<StopReason>,
    #[serialize_always]
    pub leaf: Option<String>,
    pub entries: u64,
    pub bytes: u64,
    pub pinned: bool,
    pub archived: bool,
    pub rank: JsNumber,
    pub forked_from: Option<String>,
    pub spawned_by: Option<String>,
    /// On a helper: the parent's `spawn_agent` call that started it.
    pub spawned_by_call: Option<String>,
    pub authority_session: String,
    pub spent: SpentTokens,
    pub roots: Vec<SessionRoot>,
    pub last_turn: Option<LastTurn>,
    /// The programs running now, each with the `exec` call that started
    /// it.
    pub cells: Vec<SessionCell>,
    /// The commands running in the background now, each with the `bash`
    /// call that started it.
    pub processes: Vec<SessionProcess>,
}

/// One session as `GET /sessions` lists it: its record, its agent's display
/// name, its own name else the app's, and the card its next turn runs on
/// by the daemon's rule.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    #[serde(flatten)]
    pub record: SessionRecord,
    pub agent_name: String,
    pub effective: EffectiveModel,
}

/// What a surface posts to `/sessions/:id/events`: a message, or a stop of
/// the running turn and every program of the session.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum SessionEvent {
    #[serde(rename = "user.message")]
    UserMessage {
        parts: Vec<UserPart>,
        /// The leaf the client believes is current; a mismatch answers
        /// `stale-leaf` with the real one.
        #[serde(default, with = "::serde_with::rust::double_option")]
        #[schemars(with = "Option<String>", extend("x-nullable" = true))]
        expected_leaf: Option<Option<String>>,
        /// The slot of a view whose composer sends the message: the chips
        /// that view aims at that slot ride it, beside every chip aimed at
        /// none.
        slot: Option<ChipSlot>,
    },
    #[serde(rename = "user.interrupt")]
    UserInterrupt,
}

/// A `chat` or `composer` slot of one view a window hosts: the view's
/// instance and the slot's id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ChipSlot {
    pub instance: String,
    pub id: String,
}
