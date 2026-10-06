//! The JSON Schema documents the contract emits, the generator rules that
//! make them match the wire, and the two value types the wire needs that
//! Rust has no word for: the literal `true` and a JavaScript number.

use std::borrow::Cow;

use schemars::generate::{Contract, SchemaSettings};
use schemars::transform::{RecursiveTransform, RemoveRefSiblings, Transform};
use schemars::{JsonSchema, Schema, SchemaGenerator, json_schema};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;

use crate::account::{AccountDirectory, AccountState};
use crate::app::{AppRecord, Manifest};
use crate::asset::Asset;
use crate::authority::AuthorityEntry;
use crate::catalogue::{
    AppCallResult, AppEnvironment, AppLeftover, FileOpen, LinkOpen, MarketListing, MarketRefresh,
    MentionGroup, ProjectRecord, ReaderClaim,
};
use crate::connectors::{AppSignIn, ConnectorInfo, ConnectorLogin};
use crate::consent::LevelState;
use crate::events::{AttachedHello, PlatformEvent};
use crate::files::{
    FoundFiles, FsListing, FsRead, TerminalFrame, VcsDiff, VcsFile, VcsRefs, VcsRepo,
};
use crate::harness::{
    CapabilityEntry, CompactResult, CompletionRequest, HarnessView, MemoryState, SkillDetail,
    SkillIndex,
};
use crate::models::{CompletionDelta, Job, ModelEvent, ModelsAnswer};
use crate::peers::Room;
use crate::relay::{Conn, FetchAnswer, FetchParams, NetEvent};
use crate::session::{Entry, SessionCell, SessionProcess, SessionStatus};
use crate::surface::{DiscoveryFile, ErrorBody, Hello, SurfaceAttachment};
use crate::views::{ContextChip, HostedView, ResourceWriteResult, ViewPolicy};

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

#[derive(Clone)]
struct ContractRules;

impl Transform for ContractRules {
    fn transform(&mut self, schema: &mut Schema) {
        absent_is_not_null(schema);
        plain_integers(schema);
    }
}

/// The schema of one type as the platform writes it.
pub fn written<T: JsonSchema>() -> Schema {
    SchemaSettings::draft07()
        .with(|s| s.contract = Contract::Serialize)
        .with_transform(RecursiveTransform(ContractRules))
        .with_transform(RemoveRefSiblings::default())
        .into_generator()
        .into_root_schema_for::<T>()
}

/// Every document the contract emits, by the name its files take.
pub fn documents() -> Vec<(&'static str, Schema)> {
    vec![
        ("entry", written::<Entry>()),
        ("authority-entry", written::<AuthorityEntry>()),
        ("hello", written::<Hello>()),
        ("attached-hello", written::<AttachedHello>()),
        ("platform-event", written::<PlatformEvent>()),
        ("surface-attachment", written::<SurfaceAttachment>()),
        ("discovery-file", written::<DiscoveryFile>()),
        ("error-body", written::<ErrorBody>()),
        ("asset", written::<Asset>()),
        ("session-cell", written::<SessionCell>()),
        ("session-process", written::<SessionProcess>()),
        ("session-status", written::<SessionStatus>()),
        ("app", written::<Manifest>()),
        ("app-record", written::<AppRecord>()),
        ("models-answer", written::<ModelsAnswer>()),
        ("job", written::<Job>()),
        ("completion-delta", written::<CompletionDelta>()),
        ("model-event", written::<ModelEvent>()),
        ("fetch-params", written::<FetchParams>()),
        ("fetch-answer", written::<FetchAnswer>()),
        ("conn", written::<Conn>()),
        ("net-event", written::<NetEvent>()),
        ("completion-request", written::<CompletionRequest>()),
        ("capability-entry", written::<CapabilityEntry>()),
        ("harness-view", written::<HarnessView>()),
        ("compact-result", written::<CompactResult>()),
        ("skill-index", written::<SkillIndex>()),
        ("skill-detail", written::<SkillDetail>()),
        ("memory-state", written::<MemoryState>()),
        ("level-state", written::<LevelState>()),
        ("connector-info", written::<ConnectorInfo>()),
        ("connector-login", written::<ConnectorLogin>()),
        ("app-sign-in", written::<AppSignIn>()),
        ("app-leftover", written::<AppLeftover>()),
        ("app-environment", written::<AppEnvironment>()),
        ("project-record", written::<ProjectRecord>()),
        ("reader-claim", written::<ReaderClaim>()),
        ("market-listing", written::<MarketListing>()),
        ("market-refresh", written::<MarketRefresh>()),
        ("app-call-result", written::<AppCallResult>()),
        ("mention-group", written::<MentionGroup>()),
        ("file-open", written::<FileOpen>()),
        ("link-open", written::<LinkOpen>()),
        ("fs-listing", written::<FsListing>()),
        ("fs-read", written::<FsRead>()),
        ("found-files", written::<FoundFiles>()),
        ("vcs-repo", written::<VcsRepo>()),
        ("vcs-refs", written::<VcsRefs>()),
        ("vcs-diff", written::<VcsDiff>()),
        ("vcs-file", written::<VcsFile>()),
        ("terminal-frame", written::<TerminalFrame>()),
        ("view-policy", written::<ViewPolicy>()),
        ("hosted-view", written::<HostedView>()),
        ("room", written::<Room>()),
        ("account-state", written::<AccountState>()),
        ("account-directory", written::<AccountDirectory>()),
        ("context-chip", written::<ContextChip>()),
        ("resource-write-result", written::<ResourceWriteResult>()),
    ]
}
