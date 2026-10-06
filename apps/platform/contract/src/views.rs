//! What a window learns of a view it hosts.

use schemars::JsonSchema;
use serde::Serialize;
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::app::{Uses, ViewPermission, ViewSize};
use crate::events::SettingValue;

/// What a view may reach, for the host that frames it.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ViewPolicy {
    /// `connect-src`: fetch, XHR and WebSocket.
    pub connect_domains: Vec<String>,
    /// Scripts, styles, pictures, fonts and media.
    pub resource_domains: Vec<String>,
    /// `frame-src`: the documents the view may frame.
    pub frame_domains: Vec<String>,
    pub permissions: Vec<ViewPermission>,
}

/// `POST /views/instances`: the instance a window names on the view's
/// behalf, and what it needs to frame the view: its title, the sizes it
/// may take, what it may reach, the `uses` of its app, which gate the
/// extensions it calls, and its app's settings when the app declares any.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct HostedView {
    pub instance: String,
    pub title: String,
    pub sizes: Vec<ViewSize>,
    pub policy: ViewPolicy,
    pub uses: Vec<Uses>,
    #[schemars(with = "Option<indexmap::IndexMap<String, SettingValue>>")]
    pub settings: Option<Map<String, Value>>,
}
