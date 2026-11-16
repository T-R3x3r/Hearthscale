//! The JSON Schema documents the contract emits, the generator rules that
//! make them match the wire, and the two value types the wire needs that
//! Rust has no word for: the literal `true` and a JavaScript number.

use std::borrow::Cow;

use schemars::generate::{Contract, SchemaSettings};
use schemars::transform::{RecursiveTransform, RemoveRefSiblings, Transform};
use schemars::{JsonSchema, Schema, SchemaGenerator, json_schema};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Value, json};

use crate::account::{AccountDirectory, AccountState};
use crate::accounts::{AccountCredential, AccountListing, AppAccount};
use crate::app::{
    AlarmFire, AppRecord, DeviceFire, EventFire, FolderFire, HotkeyFire, HotkeyKeys, HotkeyState,
    InUseFire, Manifest, ProgramFire, SystemFire, TriggerState,
};
use crate::asset::Asset;
use crate::authority::AuthorityEntry;
use crate::backend::{
    Alarm, AlarmRequest, AppAnswer, AppEvent, AppListing, AppNotice, AppQuestion, AppSkill,
    IndexDocument, IndexHit, IndexPage, ListenEvent, ModelListing, MountPath, OpenedSession,
    ProjectListing, SessionCreate, SessionListing, SurfaceAnswer, ToolAnswer, TurnOutcome,
};
use crate::catalogue::{
    AppCallResult, AppEnvironment, AppLeftover, AssetOpen, FileOpen, FileOpenRequest, HandRequest,
    LinkOpen, MarketEntry, MarketListing, MarketRefresh, MentionGroup, MentionResult,
    MentionSearch, PickedFiles, ProjectRecord, ReaderClaim, SystemOpen, ThemeManifest,
};
use crate::connectors::{AppServerInfo, AppSignIn, ConnectorInfo, ConnectorLogin, SecretSlot};
use crate::consent::LevelState;
use crate::db::{DbChange, DbParams, DbStatement};
use crate::events::{AttachedHello, PlatformEvent, SettingsPatch, SurfaceResult};
use crate::files::{
    FoundFiles, FsListing, FsRead, TerminalFrame, VcsCommit, VcsDiff, VcsDiffQuery, VcsFile,
    VcsFileQuery, VcsLog, VcsRefs, VcsRepo,
};
use crate::harness::{
    CapabilityEntry, CompactResult, CompletionRequest, HarnessView, MemoryState, SkillDetail,
    SkillIndex,
};
use crate::index::{IndexPlaceAdd, IndexSearch, IndexSearchRequest, IndexStatus, IndexUnread};
use crate::model_api::{ModelApiLaunch, ModelApiState};
use crate::models::{
    AppLanguages, CompletionDelta, DictationOpened, HubSearch, Job, JobRequest, ModelEvent,
    ModelInstall, ModelInstalled, ModelList, ModelServer, ModelsAnswer, NewDictation, NewProvider,
    PairedInstall, ProviderPatch,
};
use crate::peers::Room;
use crate::relay::{Conn, FetchAnswer, FetchParams, NetEvent};
use crate::remote::{PairAnswer, RemoteState};
use crate::sensors::{
    CaptureChunk, CaptureDevice, CaptureStarted, ComputerReport, Controller, ControllerChange,
    DesktopContext, MediaKeyPress, OverlayClosed, OverlayShown, OverlayView, SensorAnswer,
    SensorLogEntry, SensorsState, SystemState,
};
use crate::session::{
    AskAnswer, AskPreviewRequest, ComposerTarget, ConversationImport, Entry, ReplyDraft, Session,
    SessionCell, SessionEvent, SessionProcess, SessionStatus, WarmRequest,
};
use crate::surface::{DiscoveryFile, ErrorBody, Hello, SurfaceAttachment};
use crate::views::{
    ContextChip, DevicePick, DevicePicked, HostedView, ResourceWriteResult, ViewPolicy,
};

/// The literal `true`, for a flag that is either set or absent.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct True;

impl Serialize for True {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_bool(true)
    }
}

impl<'de> Deserialize<'de> for True {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match bool::deserialize(deserializer)? {
            true => Ok(True),
            false => Err(serde::de::Error::custom("must be true or absent")),
        }
    }
}

impl JsonSchema for True {
    fn inline_schema() -> bool {
        true
    }

    fn schema_name() -> Cow<'static, str> {
        "True".into()
    }

    fn json_schema(_: &mut SchemaGenerator) -> Schema {
        json_schema!({ "const": true })
    }
}

/// A number as JavaScript writes it: a whole value has no fraction, so the
/// same value is the same bytes in every line and answer that holds it.
#[derive(Debug, Clone, Copy, PartialEq, PartialOrd)]
pub struct JsNumber(pub f64);

/// The largest whole number a double holds exactly.
const SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;

impl Serialize for JsNumber {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let n = self.0;
        if n.fract() == 0.0 && n.abs() <= SAFE_INTEGER {
            serializer.serialize_i64(n as i64)
        } else {
            serializer.serialize_f64(n)
        }
    }
}

impl<'de> Deserialize<'de> for JsNumber {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        f64::deserialize(deserializer).map(JsNumber)
    }
}

impl JsonSchema for JsNumber {
    fn inline_schema() -> bool {
        true
    }

    fn schema_name() -> Cow<'static, str> {
        "JsNumber".into()
    }

    fn json_schema(_: &mut SchemaGenerator) -> Schema {
        json_schema!({ "type": "number" })
    }
}

fn is_null_schema(value: &Value) -> bool {
    value.get("type").and_then(Value::as_str) == Some("null")
}

/// Removes `null` from one property schema.
fn strip_null(schema: &mut Value) {
    let Some(obj) = schema.as_object_mut() else {
        return;
    };
    if let Some(Value::Array(types)) = obj.get_mut("type") {
        types.retain(|t| t != "null");
        if types.len() == 1 {
            let only = types.remove(0);
            obj.insert("type".into(), only);
        }
    }
    if let Some(Value::Array(values)) = obj.get_mut("enum") {
        values.retain(|v| !v.is_null());
        if values.len() == 1 {
            let only = values.remove(0);
            obj.remove("enum");
            obj.insert("const".into(), only);
        }
    }
    if let Some(Value::Array(branches)) = obj.get_mut("anyOf") {
        branches.retain(|b| !is_null_schema(b));
        if branches.len() == 1 {
            let only = branches.remove(0);
            obj.remove("anyOf");
            if let Value::Object(inner) = only {
                for (key, value) in inner {
                    obj.entry(key).or_insert(value);
                }
            }
        }
    }
}

/// A property that is not required may be absent and is never `null`,
/// unless its schema carries `x-nullable`.
fn absent_is_not_null(schema: &mut Schema) {
    let Some(obj) = schema.as_object_mut() else {
        return;
    };
    let required: Vec<String> = obj
        .get("required")
        .and_then(Value::as_array)
        .map(|r| {
            r.iter()
                .filter_map(Value::as_str)
                .map(String::from)
                .collect()
        })
        .unwrap_or_default();
    let Some(Value::Object(properties)) = obj.get_mut("properties") else {
        return;
    };
    for (name, property) in properties.iter_mut() {
        if required.contains(name) {
            continue;
        }
        let nullable = property
            .as_object_mut()
            .and_then(|p| p.remove("x-nullable"))
            .is_some_and(|v| v == Value::Bool(true));
        if !nullable {
            strip_null(property);
        } else if property.get("tsType").is_some() {
            // A type named from the inference half stands for its values
            // alone, so the null is a branch beside it.
            let mut named = property.take();
            strip_null(&mut named);
            *property = serde_json::json!({ "anyOf": [named, { "type": "null" }] });
        }
    }
}

/// Drops the integer widths schemars writes as `format`, which no JSON
/// Schema validator knows; `minimum` and `maximum` keep the bounds.
fn plain_integers(schema: &mut Schema) {
    if let Some(obj) = schema.as_object_mut() {
        let integer = match obj.get("type") {
            Some(Value::String(t)) => t == "integer" || t == "number",
            Some(Value::Array(ts)) => ts.iter().any(|t| t == "integer" || t == "number"),
            _ => false,
        };
        if integer {
            obj.remove("format");
        }
    }
}

/// Writes a flattened enum beside an object's own fields as the
/// intersection of the two, `allOf` of the fields and the variants: the
/// same values, in a shape whose TypeScript names no part of it.
fn fields_beside_variants(schema: &mut Schema) {
    let Some(obj) = schema.as_object_mut() else {
        return;
    };
    if !obj.contains_key("properties") {
        return;
    }
    let Some((key, variants)) = ["oneOf", "anyOf"]
        .into_iter()
        .find_map(|key| obj.remove(key).map(|variants| (key, variants)))
    else {
        return;
    };
    let mut fields = serde_json::Map::new();
    for key in ["type", "properties", "required", "additionalProperties"] {
        if let Some(value) = obj.remove(key) {
            fields.insert(key.into(), value);
        }
    }
    let mut members = vec![Value::Object(fields), json!({ key: variants })];
    if let Some(Value::Array(earlier)) = obj.remove("allOf") {
        members.extend(earlier);
    }
    obj.insert("allOf".into(), Value::Array(members));
}

#[derive(Clone)]
struct ContractRules;

impl Transform for ContractRules {
    fn transform(&mut self, schema: &mut Schema) {
        absent_is_not_null(schema);
        plain_integers(schema);
    }
}

/// The settings every schema of the contract is made with.
fn settings() -> SchemaSettings {
    SchemaSettings::draft07()
        .with(|s| s.contract = Contract::Serialize)
        .with_transform(RecursiveTransform(ContractRules))
        .with_transform(RecursiveTransform(fields_beside_variants))
        .with_transform(RemoveRefSiblings::default())
}

fn generator() -> SchemaGenerator {
    settings().into_generator()
}

/// The schema of one type as the platform writes it.
pub fn written<T: JsonSchema>() -> Schema {
    generator().into_root_schema_for::<T>()
}

/// The manifest's schema as the site publishes it for an editor's
/// completion, at its own address.
pub fn published_manifest() -> Schema {
    let mut published = serde_json::Map::new();
    published.insert(
        "$id".into(),
        "https://hearthscale.com/app.schema.json".into(),
    );
    published.insert("title".into(), "Hearthscale app manifest".into());
    if let Value::Object(schema) = written::<Manifest>().to_value() {
        for (key, value) in schema {
            published.entry(key).or_insert(value);
        }
    }
    Schema::from(published)
}

/// The Marketplace's catalogue entry as the api's OpenAPI document serves
/// it: `MarketEntry` and every type it references, each one schema by its
/// name, referenced where an OpenAPI document keeps them,
/// `#/components/schemas/<name>`.
pub fn market_components() -> Schema {
    let mut generator = settings()
        .with(|s| s.definitions_path = "/components/schemas".into())
        .into_generator();
    generator.subschema_for::<MarketEntry>();
    Schema::from(generator.take_definitions(true))
}

/// The types a client of the platform names. Each one, and every type it
/// references, is one definition of the contract's document.
const ROOTS: &[fn(&mut SchemaGenerator) -> Schema] = &[
    SchemaGenerator::subschema_for::<Entry>,
    SchemaGenerator::subschema_for::<AuthorityEntry>,
    SchemaGenerator::subschema_for::<Hello>,
    SchemaGenerator::subschema_for::<AttachedHello>,
    SchemaGenerator::subschema_for::<PlatformEvent>,
    SchemaGenerator::subschema_for::<SurfaceAttachment>,
    SchemaGenerator::subschema_for::<RemoteState>,
    SchemaGenerator::subschema_for::<PairAnswer>,
    SchemaGenerator::subschema_for::<DiscoveryFile>,
    SchemaGenerator::subschema_for::<ErrorBody>,
    SchemaGenerator::subschema_for::<Asset>,
    SchemaGenerator::subschema_for::<SessionCell>,
    SchemaGenerator::subschema_for::<SessionProcess>,
    SchemaGenerator::subschema_for::<SessionStatus>,
    SchemaGenerator::subschema_for::<Manifest>,
    SchemaGenerator::subschema_for::<AppRecord>,
    SchemaGenerator::subschema_for::<AppLanguages>,
    SchemaGenerator::subschema_for::<ModelsAnswer>,
    SchemaGenerator::subschema_for::<Job>,
    SchemaGenerator::subschema_for::<PairedInstall>,
    SchemaGenerator::subschema_for::<ModelServer>,
    SchemaGenerator::subschema_for::<ModelApiState>,
    SchemaGenerator::subschema_for::<ModelApiLaunch>,
    SchemaGenerator::subschema_for::<HubSearch>,
    SchemaGenerator::subschema_for::<ModelInstall>,
    SchemaGenerator::subschema_for::<ModelInstalled>,
    SchemaGenerator::subschema_for::<NewDictation>,
    SchemaGenerator::subschema_for::<DictationOpened>,
    SchemaGenerator::subschema_for::<CompletionDelta>,
    SchemaGenerator::subschema_for::<ModelEvent>,
    SchemaGenerator::subschema_for::<FetchParams>,
    SchemaGenerator::subschema_for::<FetchAnswer>,
    SchemaGenerator::subschema_for::<DbParams>,
    SchemaGenerator::subschema_for::<DbStatement>,
    SchemaGenerator::subschema_for::<DbChange>,
    SchemaGenerator::subschema_for::<AccountListing>,
    SchemaGenerator::subschema_for::<AppAccount>,
    SchemaGenerator::subschema_for::<AccountCredential>,
    SchemaGenerator::subschema_for::<Conn>,
    SchemaGenerator::subschema_for::<NetEvent>,
    SchemaGenerator::subschema_for::<CompletionRequest>,
    SchemaGenerator::subschema_for::<CapabilityEntry>,
    SchemaGenerator::subschema_for::<HarnessView>,
    SchemaGenerator::subschema_for::<CompactResult>,
    SchemaGenerator::subschema_for::<SkillIndex>,
    SchemaGenerator::subschema_for::<SkillDetail>,
    SchemaGenerator::subschema_for::<MemoryState>,
    SchemaGenerator::subschema_for::<LevelState>,
    SchemaGenerator::subschema_for::<ConnectorInfo>,
    SchemaGenerator::subschema_for::<AppServerInfo>,
    SchemaGenerator::subschema_for::<ConnectorLogin>,
    SchemaGenerator::subschema_for::<SecretSlot>,
    SchemaGenerator::subschema_for::<AppSignIn>,
    SchemaGenerator::subschema_for::<AppLeftover>,
    SchemaGenerator::subschema_for::<AppEnvironment>,
    SchemaGenerator::subschema_for::<ProjectRecord>,
    SchemaGenerator::subschema_for::<ReaderClaim>,
    SchemaGenerator::subschema_for::<MarketListing>,
    SchemaGenerator::subschema_for::<MarketRefresh>,
    SchemaGenerator::subschema_for::<AppCallResult>,
    SchemaGenerator::subschema_for::<MentionGroup>,
    SchemaGenerator::subschema_for::<FileOpen>,
    SchemaGenerator::subschema_for::<LinkOpen>,
    SchemaGenerator::subschema_for::<FsListing>,
    SchemaGenerator::subschema_for::<FsRead>,
    SchemaGenerator::subschema_for::<FoundFiles>,
    SchemaGenerator::subschema_for::<VcsRepo>,
    SchemaGenerator::subschema_for::<VcsRefs>,
    SchemaGenerator::subschema_for::<VcsDiff>,
    SchemaGenerator::subschema_for::<VcsFile>,
    SchemaGenerator::subschema_for::<VcsLog>,
    SchemaGenerator::subschema_for::<VcsCommit>,
    SchemaGenerator::subschema_for::<TerminalFrame>,
    SchemaGenerator::subschema_for::<ViewPolicy>,
    SchemaGenerator::subschema_for::<HostedView>,
    SchemaGenerator::subschema_for::<Room>,
    SchemaGenerator::subschema_for::<AccountState>,
    SchemaGenerator::subschema_for::<AccountDirectory>,
    SchemaGenerator::subschema_for::<ContextChip>,
    SchemaGenerator::subschema_for::<ResourceWriteResult>,
    SchemaGenerator::subschema_for::<Session>,
    SchemaGenerator::subschema_for::<SessionEvent>,
    SchemaGenerator::subschema_for::<ReplyDraft>,
    SchemaGenerator::subschema_for::<AskAnswer>,
    SchemaGenerator::subschema_for::<AskPreviewRequest>,
    SchemaGenerator::subschema_for::<ComposerTarget>,
    SchemaGenerator::subschema_for::<ConversationImport>,
    SchemaGenerator::subschema_for::<WarmRequest>,
    SchemaGenerator::subschema_for::<FileOpenRequest>,
    SchemaGenerator::subschema_for::<HandRequest>,
    SchemaGenerator::subschema_for::<AssetOpen>,
    SchemaGenerator::subschema_for::<SystemOpen>,
    SchemaGenerator::subschema_for::<PickedFiles>,
    SchemaGenerator::subschema_for::<VcsDiffQuery>,
    SchemaGenerator::subschema_for::<VcsFileQuery>,
    SchemaGenerator::subschema_for::<JobRequest>,
    SchemaGenerator::subschema_for::<ModelList>,
    SchemaGenerator::subschema_for::<NewProvider>,
    SchemaGenerator::subschema_for::<ProviderPatch>,
    SchemaGenerator::subschema_for::<SurfaceResult>,
    SchemaGenerator::subschema_for::<ThemeManifest>,
    SchemaGenerator::subschema_for::<MountPath>,
    SchemaGenerator::subschema_for::<ToolAnswer>,
    SchemaGenerator::subschema_for::<SurfaceAnswer>,
    SchemaGenerator::subschema_for::<SessionListing>,
    SchemaGenerator::subschema_for::<OpenedSession>,
    SchemaGenerator::subschema_for::<SessionCreate>,
    SchemaGenerator::subschema_for::<TurnOutcome>,
    SchemaGenerator::subschema_for::<IndexDocument>,
    SchemaGenerator::subschema_for::<IndexPage>,
    SchemaGenerator::subschema_for::<IndexHit>,
    SchemaGenerator::subschema_for::<IndexPlaceAdd>,
    SchemaGenerator::subschema_for::<IndexStatus>,
    SchemaGenerator::subschema_for::<IndexUnread>,
    SchemaGenerator::subschema_for::<IndexSearchRequest>,
    SchemaGenerator::subschema_for::<IndexSearch>,
    SchemaGenerator::subschema_for::<ListenEvent>,
    SchemaGenerator::subschema_for::<AppListing>,
    SchemaGenerator::subschema_for::<ModelListing>,
    SchemaGenerator::subschema_for::<ProjectListing>,
    SchemaGenerator::subschema_for::<AppQuestion>,
    SchemaGenerator::subschema_for::<AppAnswer>,
    SchemaGenerator::subschema_for::<AppEvent>,
    SchemaGenerator::subschema_for::<AppNotice>,
    SchemaGenerator::subschema_for::<AppSkill>,
    SchemaGenerator::subschema_for::<MentionSearch>,
    SchemaGenerator::subschema_for::<MentionResult>,
    SchemaGenerator::subschema_for::<SettingsPatch>,
    SchemaGenerator::subschema_for::<TriggerState>,
    SchemaGenerator::subschema_for::<HotkeyKeys>,
    SchemaGenerator::subschema_for::<HotkeyState>,
    SchemaGenerator::subschema_for::<HotkeyFire>,
    SchemaGenerator::subschema_for::<InUseFire>,
    SchemaGenerator::subschema_for::<ProgramFire>,
    SchemaGenerator::subschema_for::<DeviceFire>,
    SchemaGenerator::subschema_for::<SystemFire>,
    SchemaGenerator::subschema_for::<AlarmFire>,
    SchemaGenerator::subschema_for::<FolderFire>,
    SchemaGenerator::subschema_for::<EventFire>,
    SchemaGenerator::subschema_for::<AlarmRequest>,
    SchemaGenerator::subschema_for::<Alarm>,
    SchemaGenerator::subschema_for::<SensorsState>,
    SchemaGenerator::subschema_for::<SensorLogEntry>,
    SchemaGenerator::subschema_for::<ComputerReport>,
    SchemaGenerator::subschema_for::<SensorAnswer>,
    SchemaGenerator::subschema_for::<CaptureChunk>,
    SchemaGenerator::subschema_for::<CaptureStarted>,
    SchemaGenerator::subschema_for::<CaptureDevice>,
    SchemaGenerator::subschema_for::<DesktopContext>,
    SchemaGenerator::subschema_for::<Controller>,
    SchemaGenerator::subschema_for::<ControllerChange>,
    SchemaGenerator::subschema_for::<SystemState>,
    SchemaGenerator::subschema_for::<MediaKeyPress>,
    SchemaGenerator::subschema_for::<OverlayView>,
    SchemaGenerator::subschema_for::<OverlayClosed>,
    SchemaGenerator::subschema_for::<OverlayShown>,
    SchemaGenerator::subschema_for::<DevicePick>,
    SchemaGenerator::subschema_for::<DevicePicked>,
];

/// Whether a definition's name is another's with a number after it: the
/// name the generator gives a second type whose own name is taken.
fn renamed_copy(name: &str, definitions: &serde_json::Map<String, Value>) -> bool {
    let base = name.trim_end_matches(|c: char| c.is_ascii_digit());
    base.len() < name.len()
        && name[base.len()..].parse::<u32>().is_ok_and(|n| n >= 2)
        && definitions.contains_key(base)
}

/// The contract's one document: every type `ROOTS` names and every type
/// they reference, each once under `definitions` by its name. Two types of
/// one name are refused.
pub fn document() -> Result<Schema, String> {
    let mut generator = generator();
    for root in ROOTS {
        root(&mut generator);
    }
    let definitions = generator.take_definitions(true);
    let copies: Vec<&str> = definitions
        .keys()
        .filter(|name| renamed_copy(name, &definitions))
        .map(String::as_str)
        .collect();
    if !copies.is_empty() {
        return Err(format!(
            "two types share a name, and the generator renamed the second: {}",
            copies.join(", ")
        ));
    }
    Ok(json_schema!({
        "$schema": "http://json-schema.org/draft-07/schema#",
        "definitions": definitions,
    }))
}
