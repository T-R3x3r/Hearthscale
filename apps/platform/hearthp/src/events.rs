//! The frames `GET /events` carries from the parts this daemon runs: the
//! durable entries of a replay, the authority acts and grant changes as
//! they happen, the apps and the open asks as they change, and the resync.

use apps::AppsEvent;
use contract::app::AppState;
use serde::Serialize;
use serde_json::value::RawValue;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum Frame {
    #[serde(rename = "entry")]
    Entry { entry: Box<RawValue> },
    #[serde(rename = "grant.changed")]
    GrantChanged,
    /// An app's state or availability moved.
    #[serde(rename = "app.changed")]
    AppChanged {
        id: String,
        state: AppState,
        available: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
    },
    /// A card opened or closed: windows read the open asks again.
    #[serde(rename = "ask.changed")]
    AskChanged,
    /// The authority log holds a new act, numbered `seq`.
    #[serde(rename = "authority.appended")]
    AuthorityAppended { seq: u64 },
    /// The stream is behind the writer or overflowed: the client re-reads
    /// state and opens the stream again from its last `seq`.
    #[serde(rename = "resync")]
    Resync,
}

impl From<AppsEvent> for Frame {
    fn from(event: AppsEvent) -> Frame {
        match event {
            AppsEvent::AppChanged {
                id,
                state,
                available,
                reason,
            } => Frame::AppChanged {
                id,
                state,
                available,
                reason,
            },
            AppsEvent::GrantChanged => Frame::GrantChanged,
        }
    }
}

/// How many frames one stream may hold unsent before it is told to
/// resync.
pub const STREAM_QUEUE_MAX: usize = 256;
