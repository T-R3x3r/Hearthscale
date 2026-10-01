//! The frames `GET /events` carries from the parts this daemon runs: the
//! durable entries of a replay, the authority acts and grant changes as
//! they happen, the resync, and the model registry's and jobs' moves.

use contract::models::ModelEvent;
use serde::Serialize;
use serde_json::value::RawValue;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum Frame {
    #[serde(rename = "entry")]
    Entry { entry: Box<RawValue> },
    #[serde(rename = "grant.changed")]
    GrantChanged,
    /// The authority log holds a new act, numbered `seq`.
    #[serde(rename = "authority.appended")]
    AuthorityAppended { seq: u64 },
    /// The stream is behind the writer or overflowed: the client re-reads
    /// state and opens the stream again from its last `seq`.
    #[serde(rename = "resync")]
    Resync,
    /// A provider, a job or a Server's model moved.
    #[serde(untagged)]
    Models(ModelEvent),
}

/// How many frames one stream may hold unsent before it is told to
/// resync.
pub const STREAM_QUEUE_MAX: usize = 256;
