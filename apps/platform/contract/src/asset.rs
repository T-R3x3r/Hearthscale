//! Content-addressed files in `<data>/assets` and the references that
//! keep them.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum AssetOwnerKind {
    App,
    Session,
}

impl AssetOwnerKind {
    /// The word the asset registry stores the kind as.
    pub fn as_str(self) -> &'static str {
        match self {
            AssetOwnerKind::App => "app",
            AssetOwnerKind::Session => "session",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AssetOwner {
    pub kind: AssetOwnerKind,
    pub id: String,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AssetReference {
    pub owner: AssetOwner,
    pub name: Option<String>,
}

/// One content-addressed file in `<data>/assets`, with the references
/// that keep it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    pub id: String,
    pub bytes: u64,
    pub media_type: String,
    pub references: Vec<AssetReference>,
}
