//! What the permission levels answer.

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

use crate::authority::PermissionLevel;

/// `GET /levels`: the global level, the apps that set their own, and why
/// Auto cannot run now, while no model resolves for the utility role that
/// reviews for it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct LevelState {
    pub global: PermissionLevel,
    pub apps: IndexMap<String, PermissionLevel>,
    pub auto_unavailable: Option<String>,
}
