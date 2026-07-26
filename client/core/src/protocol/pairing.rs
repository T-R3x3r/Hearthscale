//! Pairing wire types, mirroring `packages/protocol/src/pairing.ts`.
//!
//! Pairing runs over HTTPS, not the WebSocket — the client has no token to
//! connect with yet.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairInitResponse {
    /// Short user-facing code, e.g. `7GX-K4P`.
    pub code: String,
    /// ISO 8601. Kept as a string deliberately: it is only ever shown to the
    /// user, and the authority on expiry is the broker's `expired` status —
    /// trusting a local clock to decide would make a skewed Mac unpairable.
    pub expires_at: String,
    pub poll_interval_seconds: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "lowercase", rename_all_fields = "camelCase")]
pub enum PairPollResponse {
    Pending,
    Complete {
        device_id: Uuid,
        device_token: String,
    },
    /// Also what an unknown code returns — the broker deliberately does not
    /// distinguish the two, so a guesser learns nothing from the response.
    Expired,
}
