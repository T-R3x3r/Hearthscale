//! What an app's backend sends out through the relay and what it reads
//! back: one HTTP request with its result whole, and the events of a TCP
//! or TLS stream. Bytes cross as base64.

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

/// What `net.fetch` takes.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct FetchParams {
    pub url: String,
    pub method: Option<String>,
    pub headers: Option<IndexMap<String, String>>,
    pub body: Option<String>,
}

/// What `net.fetch` answers.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct FetchAnswer {
    pub status: u16,
    pub headers: IndexMap<String, String>,
    pub body: String,
}

/// Whether a relayed stream speaks TLS.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ConnState {
    Plain,
    Tls,
}

/// What `net.connect` and `net.startTls` answer.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct Conn {
    pub conn: String,
    pub state: ConnState,
}

/// The events of one relayed stream, in the order the socket raises them:
/// for a stream a listener accepted its acceptance first, then its bytes,
/// its end, an error, and last its close.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(tag = "name", content = "data")]
pub enum NetEvent {
    #[serde(rename = "net.accepted")]
    Accepted { listener: String, conn: String },
    #[serde(rename = "net.data")]
    Data { conn: String, bytes: String },
    #[serde(rename = "net.end")]
    End { conn: String },
    #[serde(rename = "net.error")]
    Error {
        conn: String,
        code: String,
        message: String,
    },
    #[serde(rename = "net.closed")]
    Closed { conn: String },
}
