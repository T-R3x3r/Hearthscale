//! What a window learns of a view it hosts, and what the view's calls
//! answer.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::app::{DeviceFamily, Uses, ViewPermission, ViewSize};
use crate::events::SettingValues;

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
/// extensions it calls, its app's settings when the app declares any, and
/// whether a `ui://` view's server asks for the host's border.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct HostedView {
    pub instance: String,
    /// The address of the app's own package files under `assets/`, which
    /// its view fetches, streams and loads worklets from; a worker starts
    /// from the bytes of its file as a `blob:` address.
    pub assets: String,
    /// The address an asset the view's conversation references, or else
    /// its app holds, streams from: this address and the asset's id, read
    /// whole or by one byte range, by `fetch` or as the source of a
    /// picture, a sound or a video. It answers while the view is hosted.
    pub asset_bytes: String,
    /// The address a file of the app's data folder streams from: this
    /// address and the file's path inside the folder, its parts joined by
    /// `/` and each percent-encoded, read whole or by one byte range, by
    /// `fetch` or as the source of a picture, a sound or a video. It answers
    /// while the view is hosted.
    pub data_bytes: String,
    /// The path of the app's data folder on the platform's machine, which
    /// its view reads with `hearthscale/fs/*`.
    pub data: String,
    pub title: String,
    pub sizes: Vec<ViewSize>,
    pub policy: ViewPolicy,
    pub uses: Vec<Uses>,
    #[schemars(with = "Option<SettingValues>")]
    pub settings: Option<Map<String, Value>>,
    pub prefers_border: Option<bool>,
}

/// One MCP content block as a view sent it, or an update's structured
/// content as a block of type `structured`.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct ContentBlock {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(flatten)]
    pub fields: Map<String, Value>,
}

/// One block a view pushed with `ui/update-model-context`, as a chip of the
/// window that hosts the view: the app and the instance it came from, its
/// label, the block's `openai/title`, and the block. With `slot`, the
/// chip is aimed at that `chat` or `composer` slot of its view alone: it
/// shows on that slot's composer and rides only a message sent there, to
/// a conversation of its app.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct ContextChip {
    pub id: String,
    pub app: String,
    pub instance: String,
    pub title: Option<String>,
    pub slot: Option<String>,
    pub block: ContentBlock,
}

/// What a view's `openai/resources/write` of an opened file did: saved
/// with the new version's ETag; nothing written because the version on
/// disk is another, which `etag` names; or nothing written because the
/// bytes exceed `maxBytes`.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(tag = "outcome", rename_all_fields = "camelCase")]
pub enum ResourceWriteResult {
    #[serde(rename = "saved")]
    Saved { etag: String },
    #[serde(rename = "conflict")]
    Conflict { etag: String },
    #[serde(rename = "too-large")]
    TooLarge { max_bytes: u64 },
}

/// `POST /apps/{id}/devices/pick`: the devices a window offers the person
/// for one request of the app's view: the ones of the family that match
/// the app's filters and are not protected, each by the id the window's
/// chooser gives it and its name. A device with a `subject` stays the
/// app's once picked, as a `device` grant of that subject; one without is
/// the view's for this request alone.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DevicePick {
    pub family: DeviceFamily,
    #[schemars(length(min = 1))]
    pub devices: Vec<OfferedDevice>,
}

#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct OfferedDevice {
    #[schemars(length(min = 1))]
    pub id: String,
    #[schemars(length(min = 1))]
    pub name: String,
    pub subject: Option<String>,
}

/// What the person picked: the id of the device, or none.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct DevicePicked {
    pub device: Option<String>,
}
