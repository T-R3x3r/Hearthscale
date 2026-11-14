//! What an attached client reads: `GET /hello` with an attachment token,
//! and every frame `GET /events` carries, the durable entries as they are
//! appended and the transient frames that never enter a log.

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::app::{AppState, Enforcement, EnvironmentKind};
use crate::backend::{NoticeOpen, SurfaceAnswer};
use crate::catalogue::OpenedFile;
use crate::models::ModelEvent;
use crate::peers::Room;
use crate::schema::{JsNumber, True};
use crate::sensors::SensorRequest;
use crate::session::Entry;
use crate::surface::{Hello, SurfaceAttachment};

/// What one fenced try showed: the target was blocked, it was reachable,
/// or it was not tried because it is not reachable outside the fence
/// either.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum FenceTry {
    Blocked,
    Reachable,
    Untested,
}

/// Whether the program the daemon runs on started inside the fence.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum NodeTry {
    Ran,
    Failed,
    Untested,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SandboxTries {
    pub keychain: FenceTry,
    pub port: FenceTry,
    pub node: NodeTry,
}

/// What the fence proved, once per boot: a fenced run tried to read the
/// platform keychain and to reach the daemon's port, and the fence is
/// enforced only when both were blocked. The third try runs the daemon's
/// own program inside the fence, which is what an app host needs.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SandboxReport {
    pub enforced: bool,
    pub status: String,
    pub tries: SandboxTries,
}

/// One environment kind this daemon runs, with what it enforces.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct EnvironmentReport {
    pub kind: EnvironmentKind,
    pub enforces: Enforcement,
}

/// `GET /hello` with an attachment token.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AttachedHello {
    #[serde(flatten)]
    pub hello: Hello,
    pub seq: u64,
    pub attachments: Vec<SurfaceAttachment>,
    /// Sessions with a turn running now.
    pub running: Vec<String>,
    pub sandbox: SandboxReport,
    /// Every environment kind this daemon runs, with what it enforces.
    pub environments: Vec<EnvironmentReport>,
}

/// The tab commands a tool body may send to the session's executor
/// surface. A command drives the page of the app's first surface, in the
/// manifest's order, placed in the rail or a tab: a `web` surface's own
/// page, or the web page of a view's tab. `navigate` loads an address in
/// the session's tab, opening it when the session has none, hidden for a
/// view's tab; `evaluate` runs a script and answers its value; `click`
/// presses the left button at a point of the page's viewport, in its CSS
/// pixels; `type` types text into the element with focus; `press` presses
/// a key or a combination such as `Control+a`, but none that pastes, since
/// a page may not read the clipboard; `screenshot` answers the page as an
/// asset; `show` puts the tab in front of the person; `close` ends it. The
/// page receives `click`, `type` and `press` as the person's own input,
/// which its scripts cannot tell apart from a person's.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SurfaceOp {
    Navigate,
    Evaluate,
    Click,
    Type,
    Press,
    Screenshot,
    Show,
    Close,
}

/// One command, sent to the session's executor only. `id` is the
/// command's own id; `callId` the tool call that issued it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceCommand {
    pub id: String,
    pub session: String,
    pub app: String,
    pub call_id: String,
    pub op: SurfaceOp,
    pub args: Map<String, Value>,
}

/// The executor's answer to a command: what the command answers the body,
/// or the error it met.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SurfaceResult {
    pub id: String,
    #[serde(flatten)]
    pub answer: SurfaceAnswer,
    pub error: Option<String>,
}

/// One tab of a tile that shows an app: the app, the surface by the id
/// its manifest declares, the title the tab shows, and the conversation
/// it shows, if any.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct WorkspaceTab {
    pub app: String,
    pub surface: String,
    pub title: String,
    pub session: Option<String>,
}

/// One tile: its app tabs in strip order, and the index of the one in
/// front, or null while a shell page is in front.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct WorkspaceTile {
    pub tabs: Vec<WorkspaceTab>,
    pub active: Option<u32>,
}

/// What one window shows: its tiles in layout order, and the index of the
/// tile with focus.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct WorkspaceReport {
    pub tiles: Vec<WorkspaceTile>,
    pub focus: u32,
}

/// An app surface the platform asks a window to open for an agent or an
/// app's backend, beside the tile that shows the conversation `from`, at
/// `path` inside a view, or on `file`, a file or an asset another app
/// handed the surface's app.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct WorkspaceOpen {
    pub app: String,
    pub surface: String,
    pub from: String,
    pub path: Option<String>,
    pub file: Option<OpenedFile>,
}

/// A button of a notice as the window draws it: one with `url` opens that
/// address, one without calls the app through the platform.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct NoticeButton {
    pub title: String,
    pub url: Option<String>,
}

/// One setting's value.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum SettingValue {
    Text(String),
    Number(JsNumber),
    Flag(bool),
    List(Vec<String>),
}

/// Every setting's value, by its name.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(transparent)]
pub struct SettingValues(pub IndexMap<String, SettingValue>);

/// The body of `PATCH /apps/:id/settings`: the settings to change, by
/// name. It answers every setting's value, as `GET /apps/:id/settings`
/// does.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SettingsPatch {
    pub set: SettingValues,
}

/// How far a catalogue install has got.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum InstallPhase {
    Downloading,
    Verifying,
    Unpacking,
    Installed,
    Failed,
}

/// What the chips of a view hold from its last `ui/update-model-context`:
/// the id the host gave that update, and its blocks.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ModelContextState {
    pub update_id: String,
    /// The MCP content blocks of the update.
    pub content: Option<Vec<Map<String, Value>>>,
    pub structured_content: Option<Map<String, Value>>,
}

/// One frame of `GET /events`. The frames of the model registry and its
/// jobs are the registry's own `ModelEvent`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum PlatformEvent {
    #[serde(rename = "entry")]
    Entry { entry: Box<Entry> },
    /// A tab command for the one attachment `to` names: the session's
    /// executor.
    #[serde(rename = "surface.command")]
    SurfaceCommand { command: SurfaceCommand, to: String },
    /// A request for the one attachment `to` names: the window that serves
    /// the sensors of its computer.
    #[serde(rename = "sensors.request")]
    SensorRequest { request: SensorRequest, to: String },
    /// What the sensors run, the switch or the computers changed.
    #[serde(rename = "sensors.changed")]
    SensorsChanged,
    #[serde(rename = "text.delta")]
    TextDelta {
        session: String,
        turn: String,
        part_id: String,
        delta: String,
        reasoning: Option<True>,
    },
    /// How far the model has read a turn's prompt before its first words,
    /// in tokens of the part the engine did not find in its cache.
    #[serde(rename = "prompt.progress")]
    PromptProgress {
        session: String,
        turn: String,
        processed: u64,
        total: u64,
    },
    #[serde(rename = "session.changed")]
    SessionChanged { session: String },
    #[serde(rename = "session.deleted")]
    SessionDeleted { id: String },
    #[serde(rename = "app.changed")]
    AppChanged {
        id: String,
        state: AppState,
        available: bool,
        reason: Option<String>,
    },
    /// A transient event an app's backend emitted.
    #[serde(rename = "app.event")]
    AppEvent {
        app: String,
        name: String,
        session: Option<String>,
        data: Value,
    },
    /// An OS notification an app asked for, through the surfaces. A press
    /// of a button that calls the app goes back as
    /// `POST /notices/{notice}/buttons/{index}`; `notice` is there while a
    /// button calls the app.
    #[serde(rename = "notify")]
    Notify {
        app: String,
        notice: Option<String>,
        title: String,
        body: String,
        session: Option<String>,
        open: Option<NoticeOpen>,
        buttons: Option<Vec<NoticeButton>>,
    },
    /// A snapshot of a running tool call's output.
    #[serde(rename = "run.output")]
    RunOutput {
        session: String,
        call_id: String,
        output: String,
    },
    #[serde(rename = "grant.changed")]
    GrantChanged,
    /// The authority log holds a new act, numbered `seq`.
    #[serde(rename = "authority.appended")]
    AuthorityAppended { seq: u64 },
    #[serde(rename = "level.changed")]
    LevelChanged,
    #[serde(rename = "project.changed")]
    ProjectChanged,
    #[serde(rename = "reader.changed")]
    ReaderChanged,
    /// A connector's state, tools or attachments moved.
    #[serde(rename = "connector.changed")]
    ConnectorChanged { connector: String },
    /// An account came, went, or was attached to an app or taken off it.
    #[serde(rename = "accounts.changed")]
    AccountsChanged,
    /// The account link or the account's directory moved.
    #[serde(rename = "account.changed")]
    AccountChanged,
    /// A connector's sign-in that waited for the browser ended without
    /// it: its time ran out, or the connector signed out or went.
    #[serde(rename = "login.ended")]
    LoginEnded { login: String },
    /// How far a catalogue install has got; `error` carries the refusal.
    #[serde(rename = "market.install")]
    MarketInstall {
        id: String,
        phase: InstallPhase,
        error: Option<String>,
    },
    /// An agent proposed a Marketplace entry that is not installed.
    #[serde(rename = "suggestion")]
    Suggestion {
        session: String,
        turn: String,
        entry: String,
        name: String,
    },
    /// A file under a memory root changed, by an agent or the person.
    #[serde(rename = "root.changed")]
    RootChanged { app: String, path: String },
    /// An ask outside any session opened or closed.
    #[serde(rename = "ask.changed")]
    AskChanged,
    /// A computer was paired with this one or unpaired.
    #[serde(rename = "remote.changed")]
    RemoteChanged,
    /// An attachment reported what its window shows.
    #[serde(rename = "workspace.changed")]
    WorkspaceChanged {
        attachment: String,
        workspace: WorkspaceReport,
    },
    /// An agent's `workspace_open`, for the one attachment `to` names.
    #[serde(rename = "workspace.open")]
    WorkspaceOpen { to: String, open: WorkspaceOpen },
    /// The chips of one view moved, for the one attachment `to` names:
    /// the window that hosts it. `state` is what the view's
    /// `openai/modelContext` holds now.
    #[serde(rename = "view.context")]
    ViewContext {
        to: String,
        instance: String,
        #[serialize_always]
        state: Option<ModelContextState>,
    },
    /// A view a window hosts ended, for the one attachment `to` names: its
    /// app, or the app whose conversation shows it, changed, was updated,
    /// switched off or removed. The window loads the view again in its
    /// place.
    #[serde(rename = "view.ended")]
    ViewEnded { to: String, instance: String },
    /// The bytes of an opened file a view subscribed to changed, for the
    /// one attachment `to` names: the window that hosts the view.
    #[serde(rename = "view.resource.updated")]
    ViewResourceUpdated {
        to: String,
        instance: String,
        uri: String,
    },
    /// An app's settings changed; `values` holds every setting.
    #[serde(rename = "settings.changed")]
    SettingsChanged { app: String, values: SettingValues },
    /// The person set or cleared the keys of a hotkey: the windows read
    /// the triggers again.
    #[serde(rename = "triggers.changed")]
    TriggersChanged,
    /// The places of the file index or how far it read them changed: the
    /// windows read `GET /index/status` again. It comes at most once in
    /// two seconds.
    #[serde(rename = "index.changed")]
    IndexChanged,
    /// An app opened or joined a room, or a member came to it or left it.
    #[serde(rename = "peers.changed")]
    PeersChanged { room: Room },
    /// An app is out of a room: it left, its opener left, or the room was
    /// lost.
    #[serde(rename = "peers.ended")]
    PeersEnded { app: String, room: String },
    /// A message another member of an app's room sent.
    #[serde(rename = "peers.message")]
    PeersMessage {
        app: String,
        room: String,
        from: String,
        data: Value,
    },
    /// The stream is behind the writer or overflowed: the client re-reads
    /// state and opens the stream again from its last `seq`.
    #[serde(rename = "resync")]
    Resync,
    #[serde(untagged)]
    Models(ModelEvent),
}
