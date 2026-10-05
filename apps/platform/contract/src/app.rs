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

use crate::manifest::ChatIconRole;
use crate::schema::JsNumber;

/// The major of the app manifest format.
pub const MANIFEST_API: u32 = 4;

/// An app id, a connector id: lowercase kebab-case, never an underscore,
/// because the model-visible tool name `<id>_<tool>` splits at the first
/// underscore.
pub const APP_ID: &str = "^[a-z0-9][a-z0-9-]*$";
/// A tool name may keep an underscore: third-party MCP tool names use it.
const TOOL_NAME: &str = "^[a-zA-Z0-9_-]{1,64}$";
/// A tool the host calls for the app's own screens, which one of the app's
/// MCP servers may serve under an MCP name: a dot allowed, up to 128
/// characters.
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

const API_WORDS: &str =
    "must be 4; an app built for an earlier api is refused and has to be rebuilt";
const ID_WORDS: &str = "must be lowercase kebab-case without an underscore";
const SERVED_PICTURE_WORDS: &str = r#"is not "icon.svg", "icon.png" or a path under "assets/""#;
const PACKAGE_PATH_WORDS: &str = "must be a relative path inside the package";
const VIEW_ENTRY_WORDS: &str = "must be a relative path inside the package or a ui:// address";
const NETWORK_WORDS: &str = r#"is not a host[:port] or "*""#;
const EXTENSION_WORDS: &str = "is not a dot and an extension";
const SETTING_NAME_WORDS: &str = "is not a setting name";
const CATEGORY_TWICE_WORDS: &str = "names a category twice";
const NO_SETTING_WORDS: &str = "declares no setting";
const MCP_WORDS: &str = r#"is { "url" } or { "entry", "env" }"#;

/// A JSON Schema object as a tool declares its input or output.
pub type JsonSchemaObject = Map<String, Value>;

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[schemars(title = "Hearthscale app manifest")]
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
    pub contributes: Option<Contributes>,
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
    /// Sample prompts the app's page shows.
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

/// A file extension a view surface opens.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct OpenedExtension(
    #[schemars(regex(pattern = EXTENSION), extend("errorMessage" = EXTENSION_WORDS))] pub String,
);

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
    pub lifetime: Option<Lifetime>,
}

/// The kinds a model card answers on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ModelKind {
    Chat,
    Embedding,
    Image,
    Music,
    Speech,
    Transcription,
}

impl ModelKind {
    /// The word the kind is written as.
    pub fn as_str(self) -> &'static str {
        match self {
            ModelKind::Chat => "chat",
            ModelKind::Embedding => "embedding",
            ModelKind::Image => "image",
            ModelKind::Music => "music",
            ModelKind::Speech => "speech",
            ModelKind::Transcription => "transcription",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Reasoning {
    None,
    Auto,
    High,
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
/// `app`, the app's own views.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ToolVisibility {
    Model,
    App,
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
    #[schemars(length(min = 1))]
    pub view: Option<String>,
    pub icon: Option<ChatIconRole>,
    /// Who may call the tool. Absent, both.
    #[schemars(length(min = 1))]
    pub visibility: Option<Vec<ToolVisibility>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ViewSize {
    Inline,
    Panel,
    Fullscreen,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ViewDeclaration {
    #[schemars(regex(pattern = APP_ID))]
    pub id: String,
    #[schemars(length(min = 1))]
    pub title: String,
    pub entry: PackagePath,
    #[schemars(length(min = 1))]
    pub sizes: Vec<ViewSize>,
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
/// a tab of a tile; `inline` draws it in a transcript, under the tool
/// result it renders.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Placement {
    Rail,
    Tab,
    Inline,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChatSurface {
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
    /// system's own app.
    #[schemars(length(min = 1))]
    pub opens: Option<Vec<OpenedExtension>>,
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
}

/// What a surface is: `chat`, the transcript and composer the shell draws
/// for the app's own agent; `view`, an MCP Apps document in a sandboxed
/// frame; `web`, a web page on the app's own partition.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum SurfaceDeclaration {
    Chat(ChatSurface),
    View(ViewSurface),
    Web(WebSurface),
}

impl SurfaceDeclaration {
    pub fn id(&self) -> &str {
        match self {
            SurfaceDeclaration::Chat(s) => &s.id,
            SurfaceDeclaration::View(s) => &s.id,
            SurfaceDeclaration::Web(s) => &s.id,
        }
    }

    pub fn icon(&self) -> Option<&Schemed> {
        match self {
            SurfaceDeclaration::Chat(s) => s.icon.as_ref(),
            SurfaceDeclaration::View(s) => s.icon.as_ref(),
            SurfaceDeclaration::Web(s) => s.icon.as_ref(),
        }
    }

    pub fn placements(&self) -> &[Placement] {
        match self {
            SurfaceDeclaration::Chat(s) => &s.placements,
            SurfaceDeclaration::View(s) => &s.placements,
            SurfaceDeclaration::Web(s) => &s.placements,
        }
    }

    pub fn quick_actions(&self) -> &[QuickAction] {
        match self {
            SurfaceDeclaration::Chat(s) => s.quick_actions.as_deref(),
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
    /// The value the platform holds until the person changes it.
    pub default: String,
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
}

/// One row of a settings group: a setting by its name, or a button that
/// calls one of the app's tools with `{}`. A tool whose result names a view
/// opens that view in a modal over the settings; any other shows its text
/// in a tooltip of the button.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum SettingsItem {
    Property {
        #[schemars(length(min = 1))]
        property: String,
    },
    Tool {
        #[schemars(regex(pattern = HOST_TOOL))]
        tool: String,
        #[schemars(length(min = 1))]
        title: String,
    },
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

/// A remote MCP server, by its address.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RemoteMcpServer {
    pub url: String,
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

/// The device capabilities a view may ask for, each a consent fact, as the
/// MCP Apps sandbox permissions name them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum ViewPermission {
    Camera,
    Microphone,
    Geolocation,
    ClipboardWrite,
}

impl ViewPermission {
    /// The word the permission is written as.
    pub fn as_str(self) -> &'static str {
        match self {
            ViewPermission::Camera => "camera",
            ViewPermission::Microphone => "microphone",
            ViewPermission::Geolocation => "geolocation",
            ViewPermission::ClipboardWrite => "clipboard-write",
        }
    }
}

/// The kinds of model a package needs, each marked as required or not, in
/// the order the manifest names them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ModelNeed {
    pub required: bool,
}

/// The schema of `models`: an object that names each kind at most once, a
/// record whose keys `propertyNames` lists.
fn models_schema(generator: &mut SchemaGenerator) -> Schema {
    let need = generator.subschema_for::<ModelNeed>();
    let kinds = [
        ModelKind::Chat,
        ModelKind::Embedding,
        ModelKind::Image,
        ModelKind::Music,
        ModelKind::Speech,
        ModelKind::Transcription,
    ];
    let properties: Map<String, Value> = kinds
        .iter()
        .map(|kind| (kind.as_str().to_string(), need.clone().to_value()))
        .collect();
    let names: Vec<&str> = kinds.iter().map(|kind| kind.as_str()).collect();
    json_schema!({
        "type": "object",
        "properties": properties,
        "propertyNames": { "enum": names },
        "additionalProperties": false,
    })
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Capabilities {
    #[schemars(inner(regex(pattern = TOOL_NAME)))]
    pub tools: Option<Vec<String>>,
    pub views: Option<Vec<ViewDeclaration>>,
    pub skills: Option<Vec<PackagePath>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum MainKind {
    Chat,
    Own,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MainWindow {
    pub kind: MainKind,
    #[schemars(length(min = 1))]
    pub title: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Instances {
    One,
    Many,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PanelDeclaration {
    #[schemars(regex(pattern = APP_ID))]
    pub id: String,
    #[schemars(length(min = 1))]
    pub title: String,
    pub icon: Option<ServedPicture>,
    pub instances: Option<Instances>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum CorePanel {
    Browser,
    Files,
    Diff,
    Terminal,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AskDeclaration {
    #[schemars(regex(pattern = APP_ID))]
    pub kind: String,
    #[schemars(length(min = 1))]
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct FormatDeclaration {
    #[schemars(regex(pattern = APP_ID))]
    pub id: String,
    #[schemars(length(min = 1), inner(regex(pattern = EXTENSION)))]
    pub extensions: Vec<String>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Contributes {
    pub main: Option<MainWindow>,
    pub panels: Option<Vec<PanelDeclaration>>,
    pub core_panels: Option<Vec<CorePanel>>,
    pub asks: Option<Vec<AskDeclaration>>,
    pub formats: Option<Vec<FormatDeclaration>>,
}

/// The namespaces `uses` may name: the backend's channel namespaces, the
/// view extensions, and `files.open`. A backend and a view reach `store`,
/// `events`, `models` and `jobs` alike, each only when its app names it
/// here. An agent's core tools need no namespace here.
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
    #[serde(rename = "exec")]
    Exec,
    #[serde(rename = "catalogue")]
    Catalogue,
    #[serde(rename = "oauth")]
    Oauth,
    #[serde(rename = "surface")]
    Surface,
    #[serde(rename = "store")]
    Store,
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
            Uses::Exec => "exec",
            Uses::Catalogue => "catalogue",
            Uses::Oauth => "oauth",
            Uses::Surface => "surface",
            Uses::Store => "store",
            Uses::Events => "events",
            Uses::Models => "models",
            Uses::Jobs => "jobs",
            Uses::Terminals => "terminals",
            Uses::FilesOpen => "files.open",
            Uses::SurfacesOpen => "surfaces.open",
            Uses::Peers => "peers",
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
    /// A model this computer's engine can pull, by the id its device row
    /// gives it.
    pub download: Option<String>,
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
    pub manifest: Manifest,
    /// The consent facts the person accepted, or null before the first
    /// enable.
    #[serialize_always]
    pub facts: Option<Vec<String>>,
    /// The facts an update added that the person has not accepted.
    pub review: Option<Vec<String>>,
    pub state: AppState,
    /// Whether this machine can run the app as its manifest needs.
    pub available: bool,
    pub reason: Option<String>,
    /// The definition a session pins: the version for an installed app,
    /// `<version>+<n>` for a dev-link, where `n` counts its changes.
    pub revision: String,
    /// Whether the folder is a developer's dev-link, and where it is.
    pub dev: bool,
    pub dev_path: Option<String>,
    /// For a plugin, the enabled apps with an agent it is attached to:
    /// their agents get its tools and their windows its panels. Empty for
    /// an app with a window of its own.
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
