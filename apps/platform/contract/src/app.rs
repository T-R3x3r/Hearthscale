//! An app: its manifest, `app.json` at a package root, and its record in
//! the catalogue. Every manifest field beyond the five required ones is
//! absent by default, and absence means "none", never a substitute value.
//! Unknown fields are refused. The fields keep the order the manifest's
//! words are written in, so a manifest is written back as it was read.

use indexmap::IndexMap;
use schemars::{JsonSchema, Schema, SchemaGenerator, json_schema};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::accounts::{AccountNeed, AccountProvider};
use crate::backend::OAuthEndpoints;
use crate::manifest::ChatIconRole;
use crate::models::HubFile;
use crate::schema::{JsNumber, True};
use crate::sensors::Sensor;

/// The major of the app manifest format.
pub const MANIFEST_API: u32 = 7;

/// An app id, a connector id: lowercase kebab-case, never an underscore,
/// because the model-visible tool name `<id>_<tool>` splits at the first
/// underscore.
pub const APP_ID: &str = "^[a-z0-9][a-z0-9-]*$";
/// A tool name may keep an underscore: third-party MCP tool names use it.
const TOOL_NAME: &str = "^[a-zA-Z0-9_-]{1,64}$";
/// A tool a manifest names, for the app's own screens or for other apps,
/// which one of the app's MCP servers may serve under an MCP name: a dot
/// allowed, up to 128 characters.
const HOST_TOOL: &str = "^[a-zA-Z0-9_.-]{1,128}$";
const AGENT_NAME: &str = "^[a-z0-9][a-z0-9-]*$";
/// An entry of `environment.network`: a host as the relay matches it, with
/// an optional port, or `*` alone, which covers every host.
const NETWORK_ENTRY: &str =
    r"^\*$|^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$";
const SETTING_NAME: &str = "^[a-zA-Z][a-zA-Z0-9_]*$";
/// A file extension as a surface opens it: a dot and lowercase letters or
/// digits.
const EXTENSION: &str = r"^\.[a-z0-9]+$";
/// What a view surface opens in place of the system's own app: a file
/// extension, or `https:` or `http:`, the web addresses of that scheme.
const OPENED: &str = r"^(\.[a-z0-9]+|https?:)$";
/// `icon.svg`, `icon.png` or a path under `assets/`, never holding `..`.
const SERVED_PICTURE: &str = r"^(icon\.svg|icon\.png|assets/([^.]|\.[^.])*\.?)$";
/// A relative path inside the package: no leading `/`, no drive letter, no
/// `..` segment. An empty path matches: `minLength` refuses it in words of
/// its own.
const PACKAGE_PATH: &str = r"^(?!/)(?![a-zA-Z]:)(?!([\s\S]*/)?\.\.(/|$))[\s\S]*$";
/// A view's document: a `ui://` resource of one of the app's MCP servers,
/// or a relative path inside the package. An empty entry matches:
/// `minLength` refuses it in words of its own.
const VIEW_ENTRY: &str = r"^(ui://\S+|(?!/)(?![a-zA-Z]:)(?!([\s\S]*/)?\.\.(/|$))[\s\S]*)$";

/// A Hearthscale version as a manifest names it: three numbers, no
/// pre-release.
const HEARTHSCALE_VERSION: &str = r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$";

const API_WORDS: &str = "must be 7, the api of this Hearthscale; an app built for an earlier api has to be rebuilt, and one built for a later api needs a newer Hearthscale";
const HEARTHSCALE_WORDS: &str = "must be a Hearthscale version such as 0.4.0";
const ID_WORDS: &str = "must be lowercase kebab-case without an underscore";
const SERVED_PICTURE_WORDS: &str = r#"is not "icon.svg", "icon.png" or a path under "assets/""#;
const PACKAGE_PATH_WORDS: &str = "must be a relative path inside the package";
const VIEW_ENTRY_WORDS: &str = "must be a relative path inside the package or a ui:// address";
const NETWORK_WORDS: &str = r#"is not a host[:port] or "*""#;
const OPENED_WORDS: &str = "is not a dot and an extension, or https: or http:";
const SETTING_NAME_WORDS: &str = "is not a setting name";
const CATEGORY_TWICE_WORDS: &str = "names a category twice";
const NO_SETTING_WORDS: &str = "declares no setting";
const MCP_WORDS: &str = r#"is { "url" } or { "entry", "env" }"#;

/// A JSON Schema object as a tool declares its input or output.
pub type JsonSchemaObject = Map<String, Value>;

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Manifest {
    /// The address of this schema, for an editor's completion; nothing in
    /// Hearthscale reads it.
    #[serde(rename = "$schema")]
    pub schema: Option<String>,
    #[schemars(regex(pattern = APP_ID), extend("errorMessage" = ID_WORDS))]
    pub id: String,
    #[schemars(length(min = 1))]
    pub name: String,
    /// Semver, shown and never interpreted.
    #[schemars(length(min = 1))]
    pub version: String,
    #[schemars(extend("const" = MANIFEST_API, "errorMessage" = API_WORDS))]
    pub api: u32,
    /// The lowest Hearthscale version the package runs on. A Hearthscale
    /// of a lower version refuses the package, and the Marketplace offers
    /// it the newest release it meets.
    #[schemars(regex(pattern = HEARTHSCALE_VERSION), extend("errorMessage" = HEARTHSCALE_WORDS))]
    pub hearthscale: Option<String>,
    #[schemars(length(min = 1))]
    pub description: String,
    pub icon: Option<Schemed>,
    #[schemars(length(min = 1))]
    pub license: Option<String>,
    /// One to three categories, each once.
    #[schemars(
        length(min = 1, max = 3),
        extend("uniqueItems" = true, "errorMessage" = { "uniqueItems": CATEGORY_TWICE_WORDS })
    )]
    pub categories: Option<Vec<Category>>,
    pub payment: Option<PaymentKind>,
    #[schemars(length(min = 1))]
    pub author: Option<String>,
    pub environment: Option<Environment>,
    pub agent: Option<AgentDefinition>,
    #[schemars(extend("propertyNames" = { "pattern": AGENT_NAME }))]
    pub agents: Option<IndexMap<String, AgentDefinition>>,
    #[schemars(schema_with = "models_schema")]
    pub models: Option<IndexMap<ModelKind, ModelNeed>>,
    pub tools: Option<Vec<ToolDeclaration>>,
    pub capabilities: Option<Capabilities>,
    /// The questions the app's backend raises from inside a tool call, by
    /// kind, each with the title its card shows: a sign-in, a handoff.
    pub asks: Option<Vec<AskDeclaration>>,
    /// The person's accounts the app uses, by provider: the person
    /// attaches each, and the app reads its credential, never its sign-in.
    pub accounts: Option<Vec<AccountNeed>>,
    /// Kinds of account the package adds to the ones Hearthscale names.
    pub providers: Option<Vec<AccountProvider>>,
    /// The file formats the app's backend turns into text for the read
    /// tool, each an id and the extensions it claims.
    pub formats: Option<Vec<FormatDeclaration>>,
    /// The events that start the app's backend and reach its
    /// `ctx.triggers.on(name)`, each a consent fact.
    #[schemars(length(min = 1))]
    pub triggers: Option<Vec<TriggerDeclaration>>,
    pub uses: Option<Vec<Uses>>,
    #[schemars(inner(regex(pattern = APP_ID)))]
    pub recommends: Option<Vec<String>>,
    pub onboarding: Option<Onboarding>,
    /// What the app shows in tiles, in the rail and in transcripts.
    #[schemars(length(min = 1))]
    pub surfaces: Option<Vec<SurfaceDeclaration>>,
    pub settings: Option<SettingsDeclaration>,
    /// The tool that answers the composer's `@` list with the app's items:
    /// it takes `MentionSearch` and answers `MentionResult` as its
    /// structured result. A consent fact: the person's `@` runs it at
    /// every level.
    pub mentions: Option<Mentions>,
    #[schemars(length(min = 1))]
    pub mcp: Option<Vec<McpServerDeclaration>>,
    #[schemars(length(min = 1))]
    pub permissions: Option<Vec<ViewPermission>>,
    /// Sample prompts the app's Marketplace listing shows.
    #[schemars(length(min = 1), inner(length(min = 1)))]
    pub examples: Option<Vec<String>>,
}

/// A picture the platform lets out of the package beside its page:
/// `icon.svg`, `icon.png` or a path under `assets/`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ServedPicture(
    #[schemars(regex(pattern = SERVED_PICTURE), extend("errorMessage" = SERVED_PICTURE_WORDS))]
    pub String,
);

/// One picture for both colour schemes, or one per scheme.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum Schemed {
    One(ServedPicture),
    PerScheme(SchemePair),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SchemePair {
    pub light: ServedPicture,
    pub dark: ServedPicture,
}

/// A relative path inside the package, forward slashes, never leaving it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct PackagePath(
    #[schemars(
        length(min = 1),
        regex(pattern = PACKAGE_PATH),
        extend("errorMessage" = { "pattern": PACKAGE_PATH_WORDS })
    )]
    pub String,
);

/// An entry of `environment.network`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct NetworkEntry(
    #[schemars(regex(pattern = NETWORK_ENTRY), extend("errorMessage" = NETWORK_WORDS))] pub String,
);

/// What a view surface opens: a file extension, or a scheme of web
/// addresses.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Opened(
    #[schemars(regex(pattern = OPENED), extend("errorMessage" = OPENED_WORDS))] pub String,
);

/// What a view surface shows at an address the window opens it on,
/// `/?path=<absolute path>` with the path percent-encoded: `file`, a file
/// of this machine in its folder; `change`, a file's change in the working
/// tree of its git repository.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Shown {
    File,
    Change,
}

/// What an app is for: one to three per listing, from this list and no
/// other.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Category {
    Chat,
    Writing,
    Coding,
    Research,
    Notes,
    Productivity,
    Communication,
    Data,
    Finance,
    Design,
    Audio,
    Video,
    Games,
    Education,
    Health,
    Lifestyle,
    Automation,
    Utilities,
}

/// What a listing discloses about money, never a price: nothing is paid,
/// something behind it is, or the whole of it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum PaymentKind {
    Free,
    Optional,
    Paid,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum EnvironmentKind {
    Process,
    Vm,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Lifetime {
    Service,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Environment {
    pub kind: EnvironmentKind,
    /// The hosts the app reaches: its backend through the relay, its views
    /// and its web surfaces. Each is a consent fact.
    pub network: Option<Vec<NetworkEntry>>,
    /// The ports of this computer's loopback the backend listens on, for
    /// programs on this computer to connect to. Each is a consent fact,
    /// and a backend that listens is a service.
    pub listen: Option<Vec<ListenPort>>,
    pub lifetime: Option<Lifetime>,
}

/// An entry of `environment.listen`: a port no system service holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ListenPort(#[schemars(range(min = 1024))] pub u16);

/// A kind word: a lowercase letter, then lowercase letters, digits and
/// dashes; never `utility`, the word of a role.
const KIND_WORD: &str = "^(?!utility$)[a-z][a-z0-9-]*$";
const KIND_WORDS: &str = "must be a kind word: a lowercase letter, then lowercase letters, digits and dashes, and not utility";

/// What a model card answers on, and what a job runs: a role word of the
/// runtimes, such as `chat`, `embedding`, `image` or `transcription`.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct ModelKind(String);

impl ModelKind {
    /// The kind a word names, or none for a word that is not a kind word.
    pub fn parse(word: &str) -> Option<ModelKind> {
        let mut chars = word.chars();
        let first = chars.next().is_some_and(|c| c.is_ascii_lowercase());
        let rest = chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
        (first && rest && word != "utility").then(|| ModelKind(word.to_string()))
    }

    /// A kind the platform names itself, by one of its kind words, such
    /// as `models::CHAT`.
    pub fn named(word: &'static str) -> ModelKind {
        ModelKind(word.to_string())
    }

    /// The word the kind is written as.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for ModelKind {
    type Error = String;

    fn try_from(word: String) -> Result<Self, Self::Error> {
        ModelKind::parse(&word).ok_or_else(|| format!("\"{word}\" {KIND_WORDS}"))
    }
}

impl From<ModelKind> for String {
    fn from(kind: ModelKind) -> String {
        kind.0
    }
}

impl PartialEq<str> for ModelKind {
    fn eq(&self, word: &str) -> bool {
        self.0 == word
    }
}

impl JsonSchema for ModelKind {
    fn schema_name() -> std::borrow::Cow<'static, str> {
        "ModelKind".into()
    }

    fn json_schema(_: &mut SchemaGenerator) -> Schema {
        json_schema!({
            "description": "What a model card answers on, and what a job runs: a role word of
        the runtimes, such as chat, embedding, image or transcription.",
            "type": "string",
            "pattern": KIND_WORD,
            "errorMessage": { "pattern": KIND_WORDS },
        })
    }
}

/// How much a model thinks before it answers, least first: `none` is Off and
/// `max` thinks with no limit. A model that lacks a level runs at the
/// nearest one it has, the higher of two as near. The inference contract's
/// `Reasoning`: a Server's `reasoning_effort` takes the same words.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
#[schemars(inline, extend("tsType" = "Reasoning"))]
pub enum Reasoning {
    None,
    Low,
    Medium,
    High,
    Max,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Sampling {
    #[schemars(range(min = 0, max = 2))]
    pub temperature: Option<JsNumber>,
    #[schemars(range(min = 0, max = 1))]
    pub top_p: Option<JsNumber>,
    #[schemars(extend("exclusiveMinimum" = 0))]
    pub max_tokens: Option<u64>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ModelRequirement {
    pub kind: ModelKind,
    pub tools: Option<bool>,
    pub vision: Option<bool>,
    /// Models the author knows the agent runs well on, as a catalogue
    /// spells them; a preference in the pick, never a requirement.
    #[schemars(inner(length(min = 1)))]
    pub recommend: Option<Vec<String>>,
    pub sampling: Option<Sampling>,
    /// The level the agent's turns think at; a level the person picks for
    /// a conversation goes over it on a model that lists two or more
    /// levels.
    pub reasoning: Option<Reasoning>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Budget {
    #[schemars(extend("exclusiveMinimum" = 0))]
    pub tokens: Option<u64>,
    #[schemars(extend("exclusiveMinimum" = 0))]
    pub rounds: Option<u64>,
}

/// The well-known roots an agent may name; a project adds `project` on its
/// own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum AgentRoot {
    Home,
    Workspace,
    Memory,
}

impl AgentRoot {
    /// The word the root is written as.
    pub fn as_str(self) -> &'static str {
        match self {
            AgentRoot::Home => "home",
            AgentRoot::Workspace => "workspace",
            AgentRoot::Memory => "memory",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Compaction {
    #[schemars(length(min = 1, max = 2000))]
    pub focus: String,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AgentDefinition {
    #[schemars(length(min = 1))]
    pub name: String,
    #[schemars(length(min = 1, max = 300))]
    pub description: Option<String>,
    pub model: ModelRequirement,
    pub prompt: Option<Vec<PackagePath>>,
    pub compaction: Option<Compaction>,
    pub skills: Option<Vec<PackagePath>>,
    #[schemars(inner(regex(pattern = TOOL_NAME)))]
    pub tools: Option<Vec<String>>,
    pub roots: Option<Vec<AgentRoot>>,
    pub budget: Option<Budget>,
    pub projects: Option<bool>,
    /// The result a session of this agent answers through `finish`, when a
    /// helper's parent or an app started it: an object schema.
    pub result: Option<JsonSchemaObject>,
}

/// Who may call a tool, as MCP Apps names them: `model`, the agents;
/// `app`, the app's own views; and `person`, a call that a person's press
/// or key in any app's view or in a window started, through apps' own code
/// with no agent deciding a call on its way, such as a tool that sends,
/// answers, pays or deletes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ToolVisibility {
    Model,
    App,
    Person,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ToolDeclaration {
    #[schemars(regex(pattern = TOOL_NAME))]
    pub name: String,
    #[schemars(length(min = 1))]
    pub title: String,
    #[schemars(length(min = 1))]
    pub description: String,
    pub input: JsonSchemaObject,
    pub output: Option<JsonSchemaObject>,
    pub mutating: bool,
    pub outbound: bool,
    #[schemars(extend("exclusiveMinimum" = 0))]
    pub timeout_ms: Option<u64>,
    /// The view that renders the tool's result: a view surface placed
    /// `inline`.
    #[schemars(length(min = 1))]
    pub view: Option<String>,
    pub icon: Option<ChatIconRole>,
    /// Who may call the tool. Absent, both.
    #[schemars(length(min = 1))]
    pub visibility: Option<Vec<ToolVisibility>>,
}

/// Where a framed view may show: `inline` under its result, and
/// `fullscreen` in a tab of its own or a modal over its tile. A view
/// surface takes `inline` where it is placed inline, and `fullscreen`
/// where it is placed in the rail, a tab or a modal.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ViewSize {
    Inline,
    Fullscreen,
}

/// A right-click entry of the app's rail button: a call of one of the
/// app's tools with these arguments, `{}` when absent. A result that names
/// a view opens that view as a tab of the focused tile.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct QuickAction {
    #[schemars(length(min = 1))]
    pub title: String,
    #[schemars(regex(pattern = HOST_TOOL))]
    pub tool: String,
    pub args: Option<Map<String, Value>>,
}

/// Where a surface appears: `rail` gives the app its rail button, which
/// opens the surface in the focused tile; `tab` lists it in the launcher as
/// a tab of a tile; `inline` draws it in a transcript, under the result of
/// each of the app's tools whose `view` names it; `modal` draws it over a
/// tile of its app when a view of the app opens it with
/// `hearthscale/ui/open-modal`; `overlay` draws it over the person's other
/// programs, in a window of its own that never takes the focus, when the
/// app's backend shows it with `ctx.overlay.view`; `popover` draws it at
/// the tray icon, whose menu opens it, until it loses the focus.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Placement {
    Rail,
    Tab,
    Inline,
    Modal,
    Overlay,
    Popover,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ViewSurface {
    #[schemars(regex(pattern = APP_ID))]
    pub id: String,
    #[schemars(length(min = 1))]
    pub title: String,
    /// The mark of the surface's tab and launcher row; absent, they show
    /// the app's icon.
    pub icon: Option<Schemed>,
    #[schemars(length(min = 1))]
    pub placements: Vec<Placement>,
    #[schemars(length(min = 1))]
    pub quick_actions: Option<Vec<QuickAction>>,
    /// The view's document: a file in the package, or a `ui://` resource
    /// of one of the app's MCP servers.
    #[schemars(
        length(min = 1),
        regex(pattern = VIEW_ENTRY),
        extend("errorMessage" = { "pattern": VIEW_ENTRY_WORDS })
    )]
    pub entry: String,
    /// The tool the host calls when the surface opens, with `{}`, or with
    /// the `FileInput` of the file it opens; its result is the view's first
    /// tool result. Absent, the view receives the tool input alone.
    #[schemars(regex(pattern = HOST_TOOL))]
    pub tool: Option<String>,
    /// The file extensions the view opens, in a tab, in place of the
    /// system's own app; with `https:` and `http:`, the web addresses of
    /// those schemes, each as the web page of a new tab of the view, which
    /// makes the app one the person may pick as their browser.
    #[schemars(length(min = 1))]
    pub opens: Option<Vec<Opened>>,
    /// What the view shows at an address. A file a turn changed opens in
    /// the one usable app whose view shows its change when the working
    /// tree of its repository holds one, and in the one whose view shows
    /// files when it does not; the window first gives that app read
    /// access to the repository or the file's folder.
    #[schemars(length(min = 1))]
    pub shows: Option<Vec<Shown>>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WebSurface {
    #[schemars(regex(pattern = APP_ID))]
    pub id: String,
    #[schemars(length(min = 1))]
    pub title: String,
    /// The mark of the surface's tab and launcher row; absent, they show
    /// the app's icon.
    pub icon: Option<Schemed>,
    #[schemars(length(min = 1))]
    pub placements: Vec<Placement>,
    #[schemars(length(min = 1))]
    pub quick_actions: Option<Vec<QuickAction>>,
    /// The page the surface opens on: an `https:` address, or `http:` on
    /// this machine, whose host `environment.network` covers.
    pub entry: String,
    /// Local storage the page finds at each load: on the origin of
    /// `entry`, each key holds its value before the page's own scripts
    /// run, so a setting the site keeps there, such as its theme, is the
    /// app's.
    pub storage: Option<IndexMap<String, String>>,
}

/// What a surface is: `view`, an MCP Apps document in a sandboxed frame,
/// which may reserve slots for the chat the shell draws for the app's own
/// agent; `web`, a web page on the app's own partition.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum SurfaceDeclaration {
    View(ViewSurface),
    Web(WebSurface),
}

impl SurfaceDeclaration {
    pub fn id(&self) -> &str {
        match self {
            SurfaceDeclaration::View(s) => &s.id,
            SurfaceDeclaration::Web(s) => &s.id,
        }
    }

    pub fn icon(&self) -> Option<&Schemed> {
        match self {
            SurfaceDeclaration::View(s) => s.icon.as_ref(),
            SurfaceDeclaration::Web(s) => s.icon.as_ref(),
        }
    }

    pub fn placements(&self) -> &[Placement] {
        match self {
            SurfaceDeclaration::View(s) => &s.placements,
            SurfaceDeclaration::Web(s) => &s.placements,
        }
    }

    pub fn quick_actions(&self) -> &[QuickAction] {
        match self {
            SurfaceDeclaration::View(s) => s.quick_actions.as_deref(),
            SurfaceDeclaration::Web(s) => s.quick_actions.as_deref(),
        }
        .unwrap_or_default()
    }
}

/// The literal `object`, the type of a settings schema.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ObjectType {
    Object,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BooleanSetting {
    /// The setting's label.
    #[schemars(length(min = 1))]
    pub title: String,
    /// The tooltip of the setting's row.
    #[schemars(length(min = 1))]
    pub description: Option<String>,
    /// The value the platform holds until the person changes it.
    pub default: bool,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StringSetting {
    /// The setting's label.
    #[schemars(length(min = 1))]
    pub title: String,
    /// The tooltip of the setting's row.
    #[schemars(length(min = 1))]
    pub description: Option<String>,
    #[serde(rename = "enum")]
    #[schemars(length(min = 1))]
    pub choices: Option<Vec<String>>,
    #[schemars(range(min = 0))]
    pub min_length: Option<u64>,
    #[schemars(range(min = 0))]
    pub max_length: Option<u64>,
    #[schemars(length(min = 1))]
    pub pattern: Option<String>,
    /// The tool that lists the values to pick from, for a list only the
    /// computer knows, such as its microphones. It is called with `{}` and
    /// answers `{ options: [{ value, label }] }`. The page calls it with no
    /// press, so it is one the app declares, its views may call, and that
    /// neither changes anything nor reaches out.
    #[schemars(regex(pattern = HOST_TOOL))]
    pub options_from: Option<String>,
    /// The field takes several lines.
    pub multiline: Option<bool>,
    /// What the empty field shows.
    #[schemars(length(min = 1))]
    pub placeholder: Option<String>,
    /// The value the platform holds until the person changes it.
    pub default: String,
}

/// A list of strings, drawn as a field that adds an entry and a chip for each.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListSetting {
    /// The setting's label.
    #[schemars(length(min = 1))]
    pub title: String,
    /// The tooltip of the setting's row.
    #[schemars(length(min = 1))]
    pub description: Option<String>,
    pub items: ListSettingItems,
    #[schemars(range(min = 0))]
    pub max_items: Option<u64>,
    /// What the empty field shows.
    #[schemars(length(min = 1))]
    pub placeholder: Option<String>,
    /// The value the platform holds until the person changes it.
    pub default: Vec<String>,
}

/// The entries of a list setting: strings, each at most `maxLength` long.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListSettingItems {
    #[serde(rename = "type")]
    pub kind: StringType,
    #[schemars(range(min = 1))]
    pub max_length: Option<u64>,
}

/// The one type a list setting's entries have.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum StringType {
    String,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NumberSetting {
    /// The setting's label.
    #[schemars(length(min = 1))]
    pub title: String,
    /// The tooltip of the setting's row.
    #[schemars(length(min = 1))]
    pub description: Option<String>,
    pub minimum: Option<JsNumber>,
    pub maximum: Option<JsNumber>,
    #[schemars(extend("exclusiveMinimum" = 0))]
    pub multiple_of: Option<JsNumber>,
    /// The value the platform holds until the person changes it.
    pub default: JsNumber,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct IntegerSetting {
    /// The setting's label.
    #[schemars(length(min = 1))]
    pub title: String,
    /// The tooltip of the setting's row.
    #[schemars(length(min = 1))]
    pub description: Option<String>,
    pub minimum: Option<i64>,
    pub maximum: Option<i64>,
    #[schemars(extend("exclusiveMinimum" = 0))]
    pub multiple_of: Option<u64>,
    /// The value the platform holds until the person changes it.
    pub default: i64,
}

/// One setting as a JSON Schema property.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum SettingDeclaration {
    Boolean(BooleanSetting),
    String(StringSetting),
    Number(NumberSetting),
    Integer(IntegerSetting),
    Array(ListSetting),
}

/// One row of a settings group: a setting by its name, with a button at the
/// end of its row where it names one, or a button alone. A button calls one of
/// the app's tools with `{}`. A tool whose result names a view opens that view
/// in a modal over the settings; any other shows its text in a tooltip of the
/// button.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum SettingsItem {
    Property {
        #[schemars(length(min = 1))]
        property: String,
        /// The row shows only while another setting holds a value.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        when: Option<SettingsWhen>,
        /// The buttons beside the setting's control, in their order. A list or a
        /// field of several lines fills its row and takes none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[schemars(length(min = 1))]
        actions: Option<Vec<SettingsAction>>,
    },
    Tool {
        #[schemars(regex(pattern = HOST_TOOL))]
        tool: String,
        #[schemars(length(min = 1))]
        title: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        confirm: Option<SettingsConfirm>,
    },
}

/// A button beside a setting's control.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SettingsAction {
    #[schemars(regex(pattern = HOST_TOOL))]
    pub tool: String,
    #[schemars(length(min = 1))]
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub confirm: Option<SettingsConfirm>,
}

/// What a button asks before it runs its tool, for a press that cannot be undone.
/// The answer that goes ahead carries the button's own title.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SettingsConfirm {
    #[schemars(length(min = 1))]
    pub title: String,
    #[schemars(length(min = 1))]
    pub body: String,
}

/// A setting and the value that shows a row.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SettingsWhen {
    #[schemars(length(min = 1))]
    pub property: String,
    pub is: Value,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SettingsGroup {
    #[schemars(length(min = 1))]
    pub title: String,
    #[schemars(length(min = 1))]
    pub items: Vec<SettingsItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SettingsSchema {
    #[serde(rename = "type")]
    pub kind: ObjectType,
    #[schemars(extend(
        "propertyNames" = { "pattern": SETTING_NAME, "errorMessage": SETTING_NAME_WORDS },
        "minProperties" = 1,
        "errorMessage" = { "minProperties": NO_SETTING_WORDS }
    ))]
    pub properties: IndexMap<String, SettingDeclaration>,
}

/// The app's settings: a JSON Schema object of booleans, strings and
/// numbers, which the platform stores and hands to the app's backend and
/// views, and the groups the settings page draws them in. With `layout`,
/// every setting sits in exactly one group; without it, the settings show
/// in the order the schema declares them.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SettingsDeclaration {
    pub schema: SettingsSchema,
    #[schemars(length(min = 1))]
    pub layout: Option<Vec<SettingsGroup>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Mentions {
    #[schemars(regex(pattern = HOST_TOOL))]
    pub tool: String,
}

/// A remote MCP server, by its address, with the sign-in its service
/// documents where the server publishes no OAuth metadata.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RemoteMcpServer {
    pub url: String,
    pub oauth: Option<RemoteOAuth>,
}

/// The sign-in of a remote MCP server that publishes no OAuth metadata, as
/// its service documents it: the public client the service issued, its
/// endpoints, and the scopes a sign-in asks for. With a device endpoint the person types a code at the service;
/// without one the browser comes back to this computer, which needs the
/// authorization endpoint.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RemoteOAuth {
    pub client_id: String,
    pub endpoints: OAuthEndpoints,
    pub scopes: Option<Vec<String>>,
}

/// A JavaScript file in the package the platform runs in the app's
/// environment, with the environment variables it reads, each a secret the
/// person enters.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BundledMcpServer {
    pub entry: String,
    pub env: Option<Vec<String>>,
}

/// One MCP server the app brings. Its tools, `ui://` views and resources
/// are the app's.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
#[schemars(extend("errorMessage" = MCP_WORDS))]
pub enum McpServerDeclaration {
    Remote(RemoteMcpServer),
    Bundled(BundledMcpServer),
}

/// What a view may use of the computer, each a consent fact: a device
/// capability as the MCP Apps sandbox permissions name it, a word; or a
/// family of devices the view opens through the browser's device API,
/// with the filters that name the devices the person may pick for it.
/// Neither a filter nor a pick reaches a keyboard, a mouse, a security
/// key, a smart card, or a device of the USB mass storage, audio or video
/// classes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum ViewPermission {
    #[serde(rename = "camera")]
    Camera,
    #[serde(rename = "microphone")]
    Microphone,
    #[serde(rename = "geolocation")]
    Geolocation,
    #[serde(rename = "clipboard-write")]
    ClipboardWrite,
    /// HID devices, through WebHID.
    #[serde(rename = "device.hid")]
    Hid(#[schemars(length(min = 1))] Vec<HidFilter>),
    /// USB devices, through WebUSB.
    #[serde(rename = "device.usb")]
    Usb(#[schemars(length(min = 1))] Vec<UsbFilter>),
    /// Serial ports of USB devices, through Web Serial.
    #[serde(rename = "device.serial")]
    Serial(#[schemars(length(min = 1))] Vec<SerialFilter>),
    /// Bluetooth Low Energy devices, through Web Bluetooth.
    #[serde(rename = "device.bluetooth")]
    Bluetooth(#[schemars(length(min = 1))] Vec<BluetoothFilter>),
    /// Every MIDI port, through Web MIDI, which no pick narrows.
    #[serde(rename = "device.midi")]
    Midi(MidiAccess),
}

/// The HID devices a filter names: a vendor's, one product of it, the
/// devices of a usage page or of one usage of it, or both.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HidFilter {
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub vendor_id: Option<String>,
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub product_id: Option<String>,
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub usage_page: Option<String>,
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub usage: Option<String>,
}

/// The USB devices a filter names: a vendor's, one product of it, the
/// devices of a class, or both.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsbFilter {
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub vendor_id: Option<String>,
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub product_id: Option<String>,
    #[schemars(regex(pattern = HEX_BYTE), extend("errorMessage" = HEX_BYTE_WORDS))]
    pub class_code: Option<String>,
}

/// The serial ports a filter names: those of a USB vendor's devices, or of
/// one product of it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SerialFilter {
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub usb_vendor_id: String,
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub usb_product_id: Option<String>,
}

/// The Bluetooth devices a filter names: those that offer every one of
/// the GATT services, those whose name starts with the prefix, or both.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BluetoothFilter {
    #[schemars(length(min = 1))]
    pub services: Option<Vec<GattService>>,
    #[schemars(
        length(min = 1, max = 100),
        regex(pattern = DEVICE_NAME),
        extend("errorMessage" = { "pattern": DEVICE_NAME_WORDS })
    )]
    pub name_prefix: Option<String>,
}

/// A GATT service as Web Bluetooth names it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct GattService(
    #[schemars(regex(pattern = GATT_SERVICE), extend("errorMessage" = GATT_SERVICE_WORDS))]
    pub  String,
);

/// What MIDI a view takes: the notes and controls of every port, and with
/// `sysex` the system exclusive messages, which can change a device's
/// settings and its firmware.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MidiAccess {
    pub sysex: Option<bool>,
}

/// A family of devices a view picks from, as the person's pick names it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum DeviceFamily {
    Hid,
    Usb,
    Serial,
    Bluetooth,
}

impl DeviceFamily {
    /// The word the family is written as.
    pub fn as_str(self) -> &'static str {
        match self {
            DeviceFamily::Hid => "hid",
            DeviceFamily::Usb => "usb",
            DeviceFamily::Serial => "serial",
            DeviceFamily::Bluetooth => "bluetooth",
        }
    }
}

/// A value inside a consent fact, with the characters that separate a
/// fact's parts written as `%` and their code: `%`, `,`, `:`, `+`, `=`
/// and `/`.
pub fn fact_value(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '%' => out.push_str("%25"),
            ',' => out.push_str("%2C"),
            ':' => out.push_str("%3A"),
            '+' => out.push_str("%2B"),
            '=' => out.push_str("%3D"),
            '/' => out.push_str("%2F"),
            c => out.push(c),
        }
    }
    out
}

/// A filter's fields as its consent fact names them, `<field>=<value>`
/// joined by `+`, in the order the filter declares them.
fn filter_fact(fields: &[(&str, Option<String>)]) -> String {
    fields
        .iter()
        .filter_map(|(name, value)| value.as_ref().map(|v| format!("{name}={v}")))
        .collect::<Vec<_>>()
        .join("+")
}

impl HidFilter {
    pub fn fact(&self) -> String {
        filter_fact(&[
            ("vendorId", self.vendor_id.clone()),
            ("productId", self.product_id.clone()),
            ("usagePage", self.usage_page.clone()),
            ("usage", self.usage.clone()),
        ])
    }
}

impl UsbFilter {
    pub fn fact(&self) -> String {
        filter_fact(&[
            ("vendorId", self.vendor_id.clone()),
            ("productId", self.product_id.clone()),
            ("classCode", self.class_code.clone()),
        ])
    }
}

impl SerialFilter {
    pub fn fact(&self) -> String {
        filter_fact(&[
            ("usbVendorId", Some(self.usb_vendor_id.clone())),
            ("usbProductId", self.usb_product_id.clone()),
        ])
    }
}

impl BluetoothFilter {
    pub fn fact(&self) -> String {
        filter_fact(&[
            (
                "services",
                self.services.as_ref().map(|services| {
                    services
                        .iter()
                        .map(|s| s.0.as_str())
                        .collect::<Vec<_>>()
                        .join("/")
                }),
            ),
            ("namePrefix", self.name_prefix.as_deref().map(fact_value)),
        ])
    }
}

impl ViewPermission {
    /// The word the permission is written as: its own, or its family's.
    pub fn word(&self) -> &'static str {
        match self {
            ViewPermission::Camera => "camera",
            ViewPermission::Microphone => "microphone",
            ViewPermission::Geolocation => "geolocation",
            ViewPermission::ClipboardWrite => "clipboard-write",
            ViewPermission::Hid(_) => "device.hid",
            ViewPermission::Usb(_) => "device.usb",
            ViewPermission::Serial(_) => "device.serial",
            ViewPermission::Bluetooth(_) => "device.bluetooth",
            ViewPermission::Midi(_) => "device.midi",
        }
    }

    /// The family of devices the person picks from for it; none for a
    /// permission with no pick.
    pub fn family(&self) -> Option<DeviceFamily> {
        match self {
            ViewPermission::Hid(_) => Some(DeviceFamily::Hid),
            ViewPermission::Usb(_) => Some(DeviceFamily::Usb),
            ViewPermission::Serial(_) => Some(DeviceFamily::Serial),
            ViewPermission::Bluetooth(_) => Some(DeviceFamily::Bluetooth),
            _ => None,
        }
    }

    /// Its consent fact: `permission:<word>`, with a family's filters
    /// after it, comma-separated, or `sysex` for MIDI that takes system
    /// exclusive messages.
    pub fn fact(&self) -> String {
        let filters = match self {
            ViewPermission::Hid(filters) => filters.iter().map(HidFilter::fact).collect(),
            ViewPermission::Usb(filters) => filters.iter().map(UsbFilter::fact).collect(),
            ViewPermission::Serial(filters) => filters.iter().map(SerialFilter::fact).collect(),
            ViewPermission::Bluetooth(filters) => {
                filters.iter().map(BluetoothFilter::fact).collect()
            }
            ViewPermission::Midi(MidiAccess { sysex: Some(true) }) => vec!["sysex".to_string()],
            _ => Vec::new(),
        };
        if filters.is_empty() {
            format!("permission:{}", self.word())
        } else {
            format!("permission:{}:{}", self.word(), filters.join(","))
        }
    }
}

/// A Hugging Face task word, such as `text-to-image`; never `required`,
/// the flag that stands beside the tasks in a need's consent fact.
const TASK_WORD: &str = "^(?!required$)[a-z][a-z0-9-]*$";

/// The kinds of model a package needs, each marked as required or not, in
/// the order the manifest names them.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ModelNeed {
    pub required: bool,
    /// The setting that holds the device this kind of model hears, which its
    /// test on the app's page opens.
    #[schemars(length(min = 1))]
    pub input: Option<String>,
    /// The tool that says which of a search's models the app recommends: it takes
    /// `{ languages, models }` and answers `{ recommended: [{ repo, word }] }`, the
    /// one it recommends most first. It runs with no press.
    #[schemars(length(min = 1))]
    pub recommend: Option<String>,
    /// The Hugging Face tasks the kind's card states, every one of them.
    #[schemars(length(min = 1), inner(regex(pattern = TASK_WORD)))]
    pub tasks: Option<Vec<String>>,
}

/// The schema of `models`: an object whose keys are kind words, each
/// named at most once.
fn models_schema(generator: &mut SchemaGenerator) -> Schema {
    let need = generator.subschema_for::<ModelNeed>();
    json_schema!({
        "type": "object",
        "additionalProperties": need,
        "propertyNames": { "pattern": KIND_WORD, "errorMessage": KIND_WORDS },
    })
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Capabilities {
    /// The tools other apps' agents reach: declared ones, or ones the
    /// app's MCP servers serve.
    #[schemars(inner(regex(pattern = HOST_TOOL)))]
    pub tools: Option<Vec<String>>,
    pub skills: Option<Vec<PackagePath>>,
    /// The events the app's backend publishes with `ctx.events.publish`,
    /// which other apps hear through an `event` trigger. Each is a
    /// consent fact.
    #[schemars(length(min = 1))]
    pub events: Option<Vec<EventOffer>>,
}

/// An event an app offers: its name, what it means, and the JSON Schema
/// of the data each one carries, which the platform holds every publish
/// to.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EventOffer {
    #[schemars(regex(pattern = APP_ID), extend("errorMessage" = EVENT_WORDS))]
    pub name: String,
    #[schemars(length(min = 1, max = 300))]
    pub description: String,
    pub data: JsonSchemaObject,
}

const EVENT_WORDS: &str = "must be lowercase kebab-case, such as note-saved";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AskDeclaration {
    #[schemars(regex(pattern = APP_ID))]
    pub kind: String,
    #[schemars(length(min = 1))]
    pub title: String,
}

/// One key alone, modifiers of one side together, or a mouse button: keys only the
/// helper's hooks hold.
macro_rules! hook_keys {
    () => {
        r"(Left|Right)(Control|Shift|Alt|Super)(\+(Left|Right)(Control|Shift|Alt|Super))*|CapsLock|NumLock|ScrollLock|Pause|Menu|Insert|F([1-9]|1[0-9]|2[0-4])|((Control|Alt|Shift|Super|Command)\+)*Mouse[345]"
    };
}

/// The keys a manifest may name: a combination as Electron's accelerators write
/// it, with at least one modifier, such as `CommandOrControl+Shift+Space`; or,
/// for a hotkey with `armed: false` only, Escape or keys of `PERSON_KEYS`. The
/// manifest check refuses the combinations other programs need.
pub const ACCELERATOR: &str = concat!(
    r"^(Escape|",
    hook_keys!(),
    r"|((Command|Cmd|Control|Ctrl|CommandOrControl|CmdOrCtrl|Alt|Option|AltGr|Shift|Super|Meta)\+)+([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Tab|Enter|Return|Up|Down|Left|Right|Home|End|PageUp|PageDown|Escape|Esc|Backspace|Delete|Insert|Plus))$"
);
pub const ACCELERATOR_WORDS: &str = "must be keys such as Ctrl+Shift+Space";

/// Keys a person may set for a hotkey beside a combination: modifiers of one side
/// alone or together, a lock key, a spare key, or a mouse button with or without
/// modifiers. A key that types text alone is not among them, nor the left and right
/// buttons, which every click needs.
pub const PERSON_KEYS: &str = concat!("^(", hook_keys!(), ")$");

/// The file name of a program, with no folder: `zoom.exe`. It holds no
/// comma or colon, which separate the values of a consent fact.
pub const PROGRAM: &str = r#"^[^\x00-\x1f\\/:*?"<>|,]{1,100}$"#;
const PROGRAM_WORDS: &str = "must be a program's file name, such as zoom.exe";

/// A USB or HID id: four lowercase hex digits.
const HEX_WORD: &str = r"^[0-9a-f]{4}$";
const HEX_WORD_WORDS: &str = "must be four lowercase hex digits, such as 046d";
/// A USB class: two lowercase hex digits.
const HEX_BYTE: &str = r"^[0-9a-f]{2}$";
const HEX_BYTE_WORDS: &str = "must be two lowercase hex digits, such as ff";
/// A GATT service as Web Bluetooth names it: its name in the Bluetooth
/// registry, such as `heart_rate`, or its whole UUID in lowercase.
const GATT_SERVICE: &str =
    r"^([a-z0-9_]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$";
const GATT_SERVICE_WORDS: &str =
    "must be a GATT service's name, such as heart_rate, or its whole UUID in lowercase";
/// The start of a device's name: no control character.
const DEVICE_NAME: &str = r"^[^\x00-\x1f\x7f]*$";
const DEVICE_NAME_WORDS: &str = "holds a control character";

/// An event that starts the app's backend. The person's desktop client
/// fires a hotkey, a tray item, a device in use, a program, a device and
/// a system event; the platform fires a time, a folder and another app's
/// event.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum TriggerDeclaration {
    /// A combination of keys pressed in any program. `keys` are the keys
    /// it starts with, which the person may change; without them the
    /// hotkey has none until the person sets some. A `hold` hotkey fires
    /// when the keys go down and again when they come up. With `armed: false`
    /// it holds its keys only while the backend arms it, which may name one key
    /// alone: the keys reach the program in front at every other moment.
    Hotkey {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
        #[schemars(regex(pattern = ACCELERATOR), extend("errorMessage" = ACCELERATOR_WORDS))]
        keys: Option<String>,
        hold: Option<bool>,
        armed: Option<bool>,
    },
    /// An item of the tray's menu.
    Tray {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
        #[schemars(length(min = 1, max = 60))]
        title: String,
    },
    /// A call on the local inbound API, from a script, a webhook relay or a
    /// browser extension on this computer.
    Inbound {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
    },
    /// The alarms the backend sets with `ctx.alarms`.
    Time {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
    },
    /// A change in a folder the backend watches with `ctx.triggers.watch`.
    Folder {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
    },
    /// Another program starts or stops using a device.
    DeviceInUse {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
        #[schemars(length(min = 1))]
        devices: Vec<InUseDevice>,
    },
    /// A program starts, ends or comes to the front: one of `programs`,
    /// compared without case, or any program when none are named.
    Program {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
        #[schemars(length(min = 1))]
        programs: Option<Vec<ProgramName>>,
        #[schemars(length(min = 1))]
        events: Vec<ProgramEvent>,
    },
    /// A USB or HID device connected or removed that one of the filters
    /// names.
    Device {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
        #[schemars(length(min = 1))]
        filters: Vec<DeviceFilter>,
    },
    /// An event of the computer. `idle` and `active` are measured against
    /// `idleSeconds` with no input.
    System {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
        #[schemars(length(min = 1))]
        events: Vec<SystemEvent>,
        #[schemars(range(min = 1, max = 86400))]
        idle_seconds: Option<u32>,
    },
    /// An event another app offers in `capabilities.events` and
    /// publishes, while that app is installed and enabled.
    Event {
        #[schemars(regex(pattern = APP_ID))]
        name: String,
        #[schemars(regex(pattern = APP_ID), extend("errorMessage" = ID_WORDS))]
        app: String,
        #[schemars(regex(pattern = APP_ID), extend("errorMessage" = EVENT_WORDS))]
        event: String,
    },
}

/// The file name of a program a program trigger names.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ProgramName(
    #[schemars(regex(pattern = PROGRAM), extend("errorMessage" = PROGRAM_WORDS))] pub String,
);

/// A device another program uses.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum InUseDevice {
    Microphone,
    Camera,
}

impl InUseDevice {
    pub fn as_str(self) -> &'static str {
        match self {
            InUseDevice::Microphone => "microphone",
            InUseDevice::Camera => "camera",
        }
    }
}

/// What a program does: it starts, it ends, or its window comes to the
/// front.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ProgramEvent {
    Start,
    End,
    Front,
}

impl ProgramEvent {
    pub fn as_str(self) -> &'static str {
        match self {
            ProgramEvent::Start => "start",
            ProgramEvent::End => "end",
            ProgramEvent::Front => "front",
        }
    }
}

/// The devices a device trigger hears: a vendor's, or one product of it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeviceFilter {
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub vendor_id: String,
    #[schemars(regex(pattern = HEX_WORD), extend("errorMessage" = HEX_WORD_WORDS))]
    pub product_id: Option<String>,
}

impl DeviceFilter {
    /// The filter as its consent fact names it: `<vendor>` or
    /// `<vendor>:<product>`.
    pub fn words(&self) -> String {
        match &self.product_id {
            Some(product) => format!("{}:{product}", self.vendor_id),
            None => self.vendor_id.clone(),
        }
    }
}

/// An event of the computer: `idle`, no input for `idleSeconds`;
/// `active`, input again after it; `power`, a move between mains power
/// and the battery; `network`, going online or offline.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SystemEvent {
    Idle,
    Active,
    Lock,
    Unlock,
    Sleep,
    Wake,
    Power,
    Network,
}

impl SystemEvent {
    pub fn as_str(self) -> &'static str {
        match self {
            SystemEvent::Idle => "idle",
            SystemEvent::Active => "active",
            SystemEvent::Lock => "lock",
            SystemEvent::Unlock => "unlock",
            SystemEvent::Sleep => "sleep",
            SystemEvent::Wake => "wake",
            SystemEvent::Power => "power",
            SystemEvent::Network => "network",
        }
    }
}

/// A trigger of an enabled app, as `GET /triggers` lists it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TriggerState {
    pub app: String,
    /// The app's name, which the window shows beside the trigger's own
    /// words.
    pub app_name: String,
    pub trigger: TriggerDeclaration,
    /// For a hotkey: the keys it names, the person's or else the declared
    /// ones; none when neither names any. `takenBy` and `armed` say
    /// whether they fire now.
    pub keys: Option<String>,
    /// For an inbound trigger: the path on this platform's address that a
    /// program on this computer posts to.
    pub path: Option<String>,
    /// For a hotkey whose keys another trigger holds: that trigger's app.
    pub taken_by: Option<String>,
    /// For a hotkey declared with `armed: false`: the backend armed it.
    pub armed: Option<bool>,
}

/// A hotkey trigger of an app, as its backend reads it with
/// `ctx.triggers.hotkeys`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyState {
    pub name: String,
    /// The keys the hotkey names, the person's or else the declared ones;
    /// none where neither names any, or where another app's hotkey holds
    /// them. A hotkey declared with `armed: false` fires them only while
    /// its backend arms it.
    pub keys: Option<String>,
    /// The app whose hotkey holds the keys this one names.
    pub taken_by: Option<String>,
}

/// The keys the person sets for a hotkey, `PUT
/// /triggers/{app}/{name}/keys`; null goes back to the declared keys.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HotkeyKeys {
    pub keys: Option<String>,
}

impl TriggerDeclaration {
    pub fn name(&self) -> &str {
        match self {
            TriggerDeclaration::Hotkey { name, .. }
            | TriggerDeclaration::Tray { name, .. }
            | TriggerDeclaration::Inbound { name }
            | TriggerDeclaration::Time { name }
            | TriggerDeclaration::Folder { name }
            | TriggerDeclaration::DeviceInUse { name, .. }
            | TriggerDeclaration::Program { name, .. }
            | TriggerDeclaration::Device { name, .. }
            | TriggerDeclaration::System { name, .. }
            | TriggerDeclaration::Event { name, .. } => name,
        }
    }

    /// The kind as the manifest writes it.
    pub fn kind(&self) -> &'static str {
        match self {
            TriggerDeclaration::Hotkey { .. } => "hotkey",
            TriggerDeclaration::Tray { .. } => "tray",
            TriggerDeclaration::Inbound { .. } => "inbound",
            TriggerDeclaration::Time { .. } => "time",
            TriggerDeclaration::Folder { .. } => "folder",
            TriggerDeclaration::DeviceInUse { .. } => "device-in-use",
            TriggerDeclaration::Program { .. } => "program",
            TriggerDeclaration::Device { .. } => "device",
            TriggerDeclaration::System { .. } => "system",
            TriggerDeclaration::Event { .. } => "event",
        }
    }
}

/// What a hotkey fires with. A `hold` hotkey fires `pressed` and
/// `released`; any other only `pressed`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HotkeyFire {
    pub phase: HotkeyPhase,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum HotkeyPhase {
    Pressed,
    Released,
    /// Another key went down with a key alone, so the press was meant for
    /// that key.
    Cancelled,
}

/// What a device-in-use trigger fires with: one of its devices, and
/// whether another program uses it now.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InUseFire {
    pub device: InUseDevice,
    pub in_use: bool,
}

/// What a program trigger fires with: one of its events, and the
/// program's file name.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ProgramFire {
    pub event: ProgramEvent,
    #[schemars(regex(pattern = PROGRAM))]
    pub program: String,
}

/// What a device trigger fires with: the device's ids, which one of its
/// filters names, and the name the device gives itself.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeviceFire {
    pub event: DeviceEvent,
    #[schemars(regex(pattern = HEX_WORD))]
    pub vendor_id: String,
    #[schemars(regex(pattern = HEX_WORD))]
    pub product_id: String,
    #[schemars(length(min = 1, max = 200))]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum DeviceEvent {
    Connected,
    Removed,
}

/// What a system trigger fires with: one of its events, the power source
/// after a `power` event, and whether the computer is online after a
/// `network` event.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SystemFire {
    pub event: SystemEvent,
    pub power: Option<PowerSource>,
    pub online: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum PowerSource {
    Ac,
    Battery,
}

/// What a time trigger fires with: the alarm that came due, and the data
/// it was set with.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AlarmFire {
    pub alarm: String,
    pub data: Option<Value>,
}

/// What a folder trigger fires with: the mount, the path inside it that
/// changed, and how. With `many`, the path is the watched place, which
/// changed in more places than fire one by one.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct FolderFire {
    pub root: String,
    pub path: String,
    pub change: FolderChange,
    pub many: Option<True>,
}

/// What an event trigger fires with: the app that published, its event,
/// and the data, which matches the schema that app's offer names.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct EventFire {
    pub app: String,
    pub event: String,
    pub data: Value,
}

/// How a path changed: `created`, made or moved in; `changed`; or
/// `removed`, removed or moved out.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum FolderChange {
    Created,
    Changed,
    Removed,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct FormatDeclaration {
    #[schemars(regex(pattern = APP_ID))]
    pub id: String,
    #[schemars(length(min = 1), inner(regex(pattern = EXTENSION)))]
    pub extensions: Vec<String>,
}

/// The namespaces `uses` may name: the backend's channel namespaces, the
/// view extensions, and `files.open`. A backend and a view reach `store`,
/// `events`, `models`, `jobs` and `peers` alike, each only when its app
/// names it here. An agent's core tools need no namespace here.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum Uses {
    #[serde(rename = "sessions")]
    Sessions,
    #[serde(rename = "sessions.create")]
    SessionsCreate,
    #[serde(rename = "secrets")]
    Secrets,
    #[serde(rename = "notifications")]
    Notifications,
    #[serde(rename = "readers")]
    Readers,
    #[serde(rename = "roots")]
    Roots,
    /// The backend may ask the person to let it reach a host they name.
    #[serde(rename = "net.ask")]
    NetAsk,
    #[serde(rename = "exec")]
    Exec,
    #[serde(rename = "catalogue")]
    Catalogue,
    #[serde(rename = "surface")]
    Surface,
    #[serde(rename = "store")]
    Store,
    #[serde(rename = "db")]
    Db,
    #[serde(rename = "events")]
    Events,
    #[serde(rename = "models")]
    Models,
    #[serde(rename = "jobs")]
    Jobs,
    #[serde(rename = "terminals")]
    Terminals,
    #[serde(rename = "files.open")]
    FilesOpen,
    #[serde(rename = "surfaces.open")]
    SurfacesOpen,
    #[serde(rename = "peers")]
    Peers,
    #[serde(rename = "index")]
    Index,
    #[serde(rename = "capture.microphone")]
    CaptureMicrophone,
    #[serde(rename = "capture.system-sound")]
    CaptureSystemSound,
    #[serde(rename = "capture.program-sound")]
    CaptureProgramSound,
    #[serde(rename = "capture.screen")]
    CaptureScreen,
    #[serde(rename = "capture.window")]
    CaptureWindow,
    #[serde(rename = "capture.camera")]
    CaptureCamera,
    #[serde(rename = "desktop.context")]
    DesktopContext,
    /// The text around the cursor of the focused field in the program in
    /// front.
    #[serde(rename = "desktop.around")]
    DesktopAround,
    #[serde(rename = "desktop.actions")]
    DesktopActions,
    /// Notes, and the app's views placed in `overlay`, over the person's
    /// other programs.
    #[serde(rename = "desktop.overlay")]
    DesktopOverlay,
    /// Game controllers: their buttons, sticks and triggers, also while
    /// the person uses other programs, and their rumble.
    #[serde(rename = "input.controller")]
    InputController,
    /// The state of the computer: idle time, lock, power, network,
    /// displays and theme.
    #[serde(rename = "system.state")]
    SystemState,
}

impl EnvironmentKind {
    /// The word the kind is written as.
    pub fn as_str(self) -> &'static str {
        match self {
            EnvironmentKind::Process => "process",
            EnvironmentKind::Vm => "vm",
        }
    }
}

impl Uses {
    /// The word the namespace is written as.
    pub fn as_str(self) -> &'static str {
        match self {
            Uses::Sessions => "sessions",
            Uses::SessionsCreate => "sessions.create",
            Uses::Secrets => "secrets",
            Uses::Notifications => "notifications",
            Uses::Readers => "readers",
            Uses::Roots => "roots",
            Uses::NetAsk => "net.ask",
            Uses::Exec => "exec",
            Uses::Catalogue => "catalogue",
            Uses::Surface => "surface",
            Uses::Store => "store",
            Uses::Db => "db",
            Uses::Events => "events",
            Uses::Models => "models",
            Uses::Jobs => "jobs",
            Uses::Terminals => "terminals",
            Uses::FilesOpen => "files.open",
            Uses::SurfacesOpen => "surfaces.open",
            Uses::Peers => "peers",
            Uses::Index => "index",
            Uses::CaptureMicrophone => "capture.microphone",
            Uses::CaptureSystemSound => "capture.system-sound",
            Uses::CaptureProgramSound => "capture.program-sound",
            Uses::CaptureScreen => "capture.screen",
            Uses::CaptureWindow => "capture.window",
            Uses::CaptureCamera => "capture.camera",
            Uses::DesktopContext => "desktop.context",
            Uses::DesktopAround => "desktop.around",
            Uses::DesktopActions => "desktop.actions",
            Uses::DesktopOverlay => "desktop.overlay",
            Uses::InputController => "input.controller",
            Uses::SystemState => "system.state",
        }
    }

    /// The namespace of a sensor or an action.
    pub fn of_sensor(sensor: Sensor) -> Uses {
        match sensor {
            Sensor::Microphone => Uses::CaptureMicrophone,
            Sensor::SystemSound => Uses::CaptureSystemSound,
            Sensor::ProgramSound => Uses::CaptureProgramSound,
            Sensor::Screen => Uses::CaptureScreen,
            Sensor::Window => Uses::CaptureWindow,
            Sensor::Camera => Uses::CaptureCamera,
            Sensor::Context => Uses::DesktopContext,
            Sensor::Around => Uses::DesktopAround,
            Sensor::Actions => Uses::DesktopActions,
            Sensor::Overlay => Uses::DesktopOverlay,
            Sensor::Controller => Uses::InputController,
            Sensor::System => Uses::SystemState,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct OnboardingRow {
    pub icon: ChatIconRole,
    pub title: String,
    pub text: String,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct OnboardingCard {
    #[schemars(length(min = 1))]
    pub title: String,
    pub text: Option<String>,
    pub image: Option<ServedPicture>,
    pub rows: Option<Vec<OnboardingRow>>,
    pub download: Option<OnboardingDownload>,
}

/// The model an introduction card downloads on this computer's Server: a
/// file of a Hugging Face repository, or the best model of a kind.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum OnboardingDownload {
    Hub(HubFile),
    Best(BestModel),
}

/// The model of a kind that the app's own tool recommends, where its manifest
/// names one, else the first recommended for the user's device, else
/// the first of a search, found when the card opens.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BestModel {
    pub best: ModelKind,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Onboarding {
    #[schemars(extend("exclusiveMinimum" = 0))]
    pub version: u64,
    #[schemars(length(min = 1))]
    pub cards: Vec<OnboardingCard>,
}

/// Where an app stands in the catalogue.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum AppState {
    Found,
    NeedsReview,
    Enabled,
    Disabled,
    Quarantined,
    Error,
}

/// One app as the catalogue holds it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AppRecord {
    pub id: String,
    /// For an app in error, the manifest its folder held before, or else
    /// only the name, version, description and icon its `app.json` names,
    /// each where it reads, with an empty version or description where
    /// that does not.
    pub manifest: Manifest,
    /// The consent facts the person accepted, or null before the first
    /// enable.
    #[serialize_always]
    pub facts: Option<Vec<String>>,
    /// The facts an update added that the person has not accepted.
    pub review: Option<Vec<String>>,
    /// The consent facts the folder holds now, which its card shows: an
    /// enable names them, and is refused when the folder holds others.
    /// Null when they do not read.
    #[serialize_always]
    pub offered: Option<Vec<String>>,
    pub state: AppState,
    /// Whether this machine can run the app as its manifest needs.
    pub available: bool,
    pub reason: Option<String>,
    /// The definition a session pins: the version for an installed app,
    /// `<version>+<n>` for a dev-link, where `n` counts its changes.
    pub revision: String,
    /// A stamp of the files the package runs and serves, its manifest, its
    /// backend, its views, its assets and its icons, by their sizes and
    /// times: it moves whenever one of them changes. Null while the folder
    /// itself cannot be read.
    #[serialize_always]
    pub content: Option<String>,
    /// Whether the folder is a developer's dev-link, and where it is.
    pub dev: bool,
    pub dev_path: Option<String>,
    /// For a headless app, the other enabled apps with an agent it is
    /// attached to, whose agents get its tools and skills. Empty for an app
    /// with a surface and for a connector.
    pub attached_to: Vec<String>,
}

/// What the environment an app's backend runs in enforces on this
/// machine, with the reason in words when it falls short.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Enforcement {
    pub files: bool,
    pub network: bool,
    pub listen: bool,
    pub children: bool,
    pub reason: Option<String>,
}
