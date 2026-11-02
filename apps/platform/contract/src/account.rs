//! The account link as `GET /account` and `GET /account/directory` answer
//! it.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// `GET /account`: local state only, answered offline.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AccountState {
    pub linked: bool,
    /// The approval URL while a link is in flight, and null otherwise.
    pub linking: Option<String>,
    /// The account service's origin.
    pub origin: String,
}

/// The identity a machine linked: its platform key or its inference key.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum DeviceKind {
    Platform,
    Inference,
}

/// One device on the account. The name comes from another machine, so a
/// surface renders it as plain text.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AccountDevice {
    pub endpoint_id: String,
    pub kind: DeviceKind,
    pub name: String,
    /// Whether the device is this platform itself.
    #[serde(rename = "self")]
    pub is_self: bool,
    /// The endpoint id of the other program of the device's computer,
    /// while the two rows are live and each names the other; null for a
    /// device that stands alone.
    pub partner: Option<String>,
}

/// The account: its usage id and its own name. The usage id is a random id
/// that the account's usage events carry as `account_id`, never the
/// account's own id or its email.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AccountIdentity {
    pub id: String,
    pub name: String,
}

/// `GET /account/directory`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AccountDirectory {
    pub account: AccountIdentity,
    pub devices: Vec<AccountDevice>,
}
