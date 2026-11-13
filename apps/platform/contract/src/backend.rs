//! What an app's backend sends and reads through its `ctx`: the files of
//! its mounts, the answer of a tool body, the conversations, apps,
//! projects and models it lists, its questions, events and notices, and
//! the endpoints of a sign-in.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::connectors::SchemedIcon;
use crate::schema::JsNumber;
use crate::session::{Content, Entry, StopReason, Structured, Usage};

/// An alarm a backend sets with `ctx.alarms.set`: the time trigger it
/// fires, the first time, a repeat in minutes on a fixed schedule from
/// that first time, and the data it fires with. Without `at` the first
/// fire is `every` minutes from now.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AlarmRequest {
    pub trigger: String,
    /// An ISO 8601 time with its offset, such as `Date.toISOString()`
    /// writes.
    pub at: Option<String>,
    #[schemars(range(min = 1))]
    pub every: Option<u32>,
    pub data: Option<Value>,
}

/// An alarm as `ctx.alarms` lists it; `at` is the next time it fires, in
/// UTC.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Alarm {
    pub id: String,
    pub trigger: String,
    pub at: String,
    pub every: Option<u32>,
    pub data: Option<Value>,
}

/// A path inside a mount, as the backend names files: the mount's handle
/// and the path under it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MountPath {
    pub root: String,
    pub path: String,
}

/// A skill an app adds while it runs, with `ctx.skills.add`: its name, a
/// lowercase kebab-case word of at most 64 characters; its title and its
/// description, each one line; and the body of its `SKILL.md`, the
/// instructions an agent reads. The app's own agents carry it, and the
/// composer's `/` lists it, as they do the skills of its package.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AppSkill {
    #[schemars(length(min = 1, max = 64))]
    pub name: String,
    #[schemars(length(min = 1, max = 80))]
    pub title: String,
    #[schemars(length(min = 1, max = 1024))]
    pub description: String,
    pub body: String,
}

/// What a tool body answers: content for the model and the view that
/// renders the result.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ToolAnswer {
    pub content: Vec<Content>,
    pub structured: Option<Structured>,
    /// Values for the view that renders the result, as MCP's result
    /// `_meta`; they never reach a model.
    pub meta: Option<Map<String, Value>>,
    pub view: Option<String>,
    /// The model tokens the body spent through `models.complete`, summed
    /// by the core.
    pub usage: Option<Usage>,
}

/// What a surface command answers a body: the page's address and title
/// after the command, a script's value, a screenshot's asset, and whether
/// the tab is in the conversation's panel, where the person sees it, which
/// every answer but `close`'s carries.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SurfaceAnswer {
    pub url: Option<String>,
    pub title: Option<String>,
    pub result: Option<Value>,
    pub asset: Option<String>,
    pub shown: Option<bool>,
}

/// One session as `sessions.list` lists it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SessionListing {
    pub id: String,
    pub app: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
}

/// One session with its entries, as `sessions.open` answers it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct OpenedSession {
    pub id: String,
    pub title: String,
    pub entries: Vec<Entry>,
}

/// A conversation `sessions.create` starts: in this app, or in another app
/// under the `sessions.create` grant, for a named agent and in a project.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SessionCreate {
    pub app: Option<String>,
    pub agent: Option<String>,
    pub project: Option<String>,
    pub title: Option<String>,
    pub message: Option<String>,
    /// A chat card `models.for` lists for the app.
    pub model: Option<String>,
}

/// A session's last turn: how it ended, its last reply, and the result its
/// agent answered through `finish`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TurnOutcome {
    pub turn: String,
    pub stop_reason: StopReason,
    pub text: String,
    pub result: Option<Structured>,
}

/// A document an app puts in the shared index: its source, which names it
/// for the app and replaces what was put under it before, its title, and
/// its text by page.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct IndexDocument {
    pub source: String,
    pub title: Option<String>,
    pub pages: Vec<IndexPage>,
}

/// One page of a document's text, with its number where the document has
/// pages.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct IndexPage {
    pub text: String,
    pub page: Option<u32>,
}

/// One answer of a search of the shared index: the passage, the document
/// it came from and its page, and how well it answers the query. A
/// passage of a file in a place has the file's absolute path as its
/// source and the place's id; a file that answers by its name alone has
/// a line of its name, folder, size and date as its text.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct IndexHit {
    /// Names the passage while it is in the index.
    pub id: String,
    pub source: String,
    pub title: Option<String>,
    pub page: Option<u32>,
    /// What a person calls the page, such as `Slide 4` or a sheet's name.
    pub label: Option<String>,
    /// The first and the last line of the passage on its page, from 1.
    pub start: Option<u32>,
    pub end: Option<u32>,
    pub place: Option<String>,
    pub text: String,
    pub score: JsNumber,
}

/// What a transcription stream tells an app's backend: the open
/// segment's text so far, a segment's final text with its start and end in
/// seconds of the sound written to the stream, counted from its first
/// sample, a failure, and the end after the last segment. A stream that is
/// written every part of a capture from its first holds the capture's own
/// time: a segment's start in milliseconds is the `at` of the capture's
/// sound at that point.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ListenEvent {
    Partial {
        stream: String,
        index: u32,
        text: String,
        /// The words after `text` that may still change.
        #[serde(skip_serializing_if = "Option::is_none")]
        tentative: Option<String>,
    },
    Segment {
        stream: String,
        index: u32,
        start: JsNumber,
        end: JsNumber,
        text: String,
    },
    Error {
        stream: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        index: Option<u32>,
        message: String,
    },
    Done {
        stream: String,
    },
}

/// One enabled app as `apps.list` lists it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppListing {
    pub id: String,
    pub name: String,
    pub description: String,
    /// The icon's file in the app's package per colour scheme, which a page
    /// loads from `/apps/<id>/ui/<file>`; null when it has none.
    #[serialize_always]
    pub icon: Option<SchemedIcon>,
    pub agent: bool,
    pub capabilities: Vec<String>,
}

/// One chat card an app's sessions may run on, as `models.for` lists it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModelListing {
    pub id: String,
    pub name: String,
    pub provider: String,
}

/// One project as `projects.list` lists it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ProjectListing {
    pub id: String,
    pub name: String,
    pub folder: String,
}

/// An app's own question to the person during a tool call: a choice, a
/// sign-in, a handoff; `kind` is one the manifest's `asks` declares. It
/// widens nothing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppQuestion {
    pub kind: String,
    pub text: String,
}

/// The person's answer to an app's question.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppAnswer {
    pub allow: bool,
    pub option: Option<String>,
}

/// A durable entry in one of the app's own sessions, or a transient event
/// for the app's views.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppEvent {
    pub name: String,
    pub session: Option<String>,
    pub data: Value,
    pub durable: bool,
    pub context: Option<String>,
}

/// An OS notification an app asks for. A press opens `session`, a
/// conversation of the app or one it started, or else the place `open`
/// names in the app's own surface.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppNotice {
    pub title: String,
    pub body: String,
    pub session: Option<String>,
    pub open: Option<NoticeOpen>,
    /// At most two buttons, where the system draws them.
    pub actions: Option<Vec<NoticeAction>>,
}

/// A place in an app a notice opens: a surface the app places in the rail
/// or a tab, at `path` inside a view.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct NoticeOpen {
    pub surface: String,
    pub path: Option<String>,
}

/// A button of a notice: one opens an `https:` address, the other tells
/// the app's backend its `id`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum NoticeAction {
    Link { title: String, url: String },
    Call { title: String, id: String },
}

/// The endpoints of an authorization server that publishes no metadata.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct OAuthEndpoints {
    pub authorization: Option<String>,
    pub token: String,
    pub device: Option<String>,
}
