//! What a client meets before and while it is attached: the discovery
//! file, `GET /hello`, the attachment and the one error shape.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

/// The discovery file, `<data>/hearthp.json`, written last at boot and
/// removed at close. No token is in it. A reader treats a dead pid as
/// absent and compares `instanceId` and `api` against `GET /hello` before
/// trusting the port.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryFile {
    pub pid: u32,
    pub port: u16,
    pub instance_id: String,
    pub api: u32,
}

/// One registered client: a desktop window, the desktop's tray, or one
/// CLI command. `commands: true` means a desktop window, which can draw
/// cards and execute surface commands. `peer` is the endpoint id of the
/// paired computer an attachment drives this one from; none for a client
/// on this computer.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SurfaceAttachment {
    pub id: String,
    pub commands: bool,
    pub peer: Option<String>,
}

/// `GET /hello` before a token, with the proof of the daemon's identity
/// when the client sent a nonce.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Hello {
    pub api: u32,
    pub instance_id: String,
    /// The HMAC-SHA256 of the client's nonce keyed by the bootstrap token,
    /// as lowercase hex.
    pub proof: Option<String>,
}

/// Every error body is `{ error, message }`; the codes are a closed list.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum ErrorCode {
    #[serde(rename = "unauthorized")]
    Unauthorized,
    #[serde(rename = "scope")]
    Scope,
    #[serde(rename = "not-found")]
    NotFound,
    #[serde(rename = "invalid")]
    Invalid,
    #[serde(rename = "busy")]
    Busy,
    #[serde(rename = "unavailable")]
    Unavailable,
    #[serde(rename = "refused")]
    Refused,
    #[serde(rename = "storage.full")]
    StorageFull,
    #[serde(rename = "stale-leaf")]
    StaleLeaf,
    #[serde(rename = "turn-running")]
    TurnRunning,
    #[serde(rename = "call.settled")]
    CallSettled,
    #[serde(rename = "terminal.bound")]
    TerminalBound,
    #[serde(rename = "capability.denied")]
    CapabilityDenied,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ErrorBody {
    pub error: ErrorCode,
    pub message: String,
}
