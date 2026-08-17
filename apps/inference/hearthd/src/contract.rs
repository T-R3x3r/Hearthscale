//! Rust mirror of `packages/contract`. The TS package is the canonical
//! statement of the shapes; the two are kept in sync by hand, loudly.

use serde::{Deserialize, Serialize};

pub const CONTRACT_VERSION: &str = "0.1.0";

/// Well-known loopback port for same-machine discovery. Never the directory
/// service: local use must work with no account and no internet.
pub const LOOPBACK_PORT: u16 = 7283;

/// ALPN for the identical protocol served over iroh streams.
pub const IROH_ALPN: &[u8] = b"hearthscale/contract/0";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HelloRequest {
    pub contract_version: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HelloResponse {
    pub contract_version: &'static str,
    /// Set when the requester's major version is older than the server's.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub outdated: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TierBundle {
    pub tier: String,
    pub version: String,
    pub models: Vec<ModelInfo>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: String,
    /// Human name for surfaces; the id stays the API handle.
    pub name: String,
    pub role: String,
    pub tool_call_format: String,
    pub context_length: u32,
    /// "cloud" for provider-proxied models. Absent means local — surfaces
    /// must render cloud models visibly distinct; a cloud path is never
    /// silent.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub location: Option<String>,
}

/// Eviction is synchronous — a killed engine process — so it is never an
/// observable state.
#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ModelLoadState {
    Cold,
    Loading,
    Resident,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    pub id: String,
    pub state: ModelLoadState,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub model_id: String,
    pub received_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthStatus {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}
