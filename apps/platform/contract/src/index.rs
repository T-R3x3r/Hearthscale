//! The file index's wire: the places a person adds, how far the index has
//! read them, the files it could not read, and a search with the legs it
//! runs.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

use crate::backend::IndexHit;

/// A place the index reads: a folder, or every fixed drive of the device.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum IndexPlaceKind {
    Folder,
    Device,
}

/// One place of the index. The person added it, or an app that may read
/// it asked for it with `ctx.index.watch`, or both; it stays while one of
/// them holds it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct IndexPlace {
    pub id: String,
    pub kind: IndexPlaceKind,
    /// The folder's absolute path; a device place has none.
    pub path: Option<String>,
    /// When the place was added, as an ISO 8601 time.
    pub added: String,
    pub person: bool,
    /// The ids of the apps that asked for the place.
    pub apps: Vec<String>,
}

/// The body of `POST /index/places`: a folder by its absolute path, or
/// every fixed drive of the device.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum IndexPlaceAdd {
    Folder { path: String },
    Device,
}

/// Why the index waits.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum IndexPause {
    /// A conversation's turn runs.
    Chat,
    /// The device runs on its battery.
    Battery,
    BatterySaver,
}

/// How far the index has read one place.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct IndexPlaceStatus {
    pub place: IndexPlace,
    /// The index walks the place now.
    pub scanning: bool,
    /// Every file it found, by name.
    pub files: u64,
    /// The files whose words are searchable.
    pub read: u64,
    /// The files whose words wait to be read.
    pub waiting: u64,
    /// The files it could not read.
    pub unread: u64,
    /// The files kept only in the cloud, which are not downloaded.
    pub cloud: u64,
    /// The pages that hold no text, such as scans.
    pub blank: u64,
    pub passages: u64,
    /// The passages whose meaning is searchable.
    pub meanings: u64,
}

/// The embedding model the meanings come from, and the Server that runs
/// it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct IndexMeanings {
    pub model: Option<String>,
    /// The name of the device whose Server makes the meanings.
    pub server: Option<String>,
    /// Why no meanings are made now.
    pub unavailable: Option<String>,
    /// While the embedding model changes: the passages the new model has
    /// covered, of all. Search uses the earlier model's meanings until it
    /// has covered every one.
    pub switching: Option<IndexSwitch>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct IndexSwitch {
    pub model: String,
    pub done: u64,
    pub total: u64,
}

/// The answer of `GET /index/status`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct IndexStatus {
    pub places: Vec<IndexPlaceStatus>,
    /// The file whose words are read now.
    pub reading: Option<String>,
    pub paused: Option<IndexPause>,
    pub meanings: IndexMeanings,
}

/// A file the index could not read, or read only in part.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct IndexUnread {
    pub path: String,
    pub reason: String,
}

/// The parts of a search: the words of the passages and the names of the
/// files, the meanings, and the rerank model's order of the best.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum IndexLeg {
    Words,
    Vectors,
    Rerank,
}

/// The legs a search runs; a search with none named runs each.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct IndexLegs {
    pub words: bool,
    pub vectors: bool,
    pub rerank: bool,
}

impl Default for IndexLegs {
    fn default() -> Self {
        IndexLegs {
            words: true,
            vectors: true,
            rerank: true,
        }
    }
}

/// The body of `POST /index/search`: a search of every place the caller
/// may read, the person's reach for a window and the app's for a view.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct IndexSearchRequest {
    pub query: String,
    /// Ten when none is named.
    #[schemars(range(min = 1, max = 100))]
    pub limit: Option<u32>,
    pub legs: Option<IndexLegs>,
    /// The id of the one place to search in.
    pub place: Option<String>,
    /// The query is a phrase a passage holds word for word; only the words
    /// leg runs.
    pub phrase: Option<bool>,
}

/// A leg the search was asked to run and could not, with the reason.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct IndexUnavailable {
    pub leg: IndexLeg,
    pub reason: String,
}

/// The answer of a search: its hits, best first, and each leg it could
/// not run.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct IndexSearch {
    pub hits: Vec<IndexHit>,
    pub unavailable: Vec<IndexUnavailable>,
}
