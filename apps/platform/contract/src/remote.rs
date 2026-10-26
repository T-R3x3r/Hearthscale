//! Remote surfaces: the switch that lets paired computers control this
//! one, the computers paired with it, which drive it over iroh with the
//! person's full authority, and the answer of a pairing.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// A computer paired with another, by its endpoint id and its name: on the
/// computer it drives, one confirmed in a desktop window there; on the
/// computer that drives, one it paired with.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct PairedComputer {
    pub endpoint_id: String,
    pub name: String,
    pub paired_at: String,
}

/// `GET /remote` and `PUT /remote`: whether paired computers may control
/// this one, this computer's endpoint id, and the computers paired to
/// drive it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RemoteState {
    /// The person's switch, off until they turn it on: while it is off,
    /// no endpoint takes connections from other computers and no pairing
    /// card opens.
    pub on: bool,
    /// The id another computer pairs with, and the id this computer shows
    /// on the cards of the computers it pairs with; none when the keychain
    /// did not give this computer's key.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub endpoint_id: Option<String>,
    /// Why remote control does not run as the switch says, or why there
    /// is no endpoint id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
    pub paired: Vec<PairedComputer>,
}

/// What `POST /pair` over iroh answers once the person confirmed it: the
/// name of the computer that now takes this one's commands.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct PairAnswer {
    pub name: String,
}
