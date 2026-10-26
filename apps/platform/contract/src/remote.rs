//! Remote surfaces: the computers paired with this one, which drive it
//! over iroh with the person's full authority, and the answer of a
//! pairing.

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

/// `GET /remote`: the endpoint id another computer pairs with, none when
/// this computer's endpoint did not bind, and the computers paired to
/// drive this one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct RemoteState {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub endpoint_id: Option<String>,
    pub paired: Vec<PairedComputer>,
}

/// What `POST /pair` over iroh answers once the person confirmed it: the
/// name of the computer that now takes this one's commands.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct PairAnswer {
    pub name: String,
}
