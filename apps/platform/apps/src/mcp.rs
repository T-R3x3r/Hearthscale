//! What the apps module reaches of the MCP side: the connectors and the
//! MCP servers an app brings. The capability index lists their tools, the
//! dispatcher's lookup turns an entry of theirs into the tool it runs as,
//! the app lifecycle lets go of an app's servers and connectors, and the
//! market installs a connector package through it, and a view reaches
//! the `ui://` documents and resources its source serves. The crate that
//! runs MCP implements it; calls of its tools go through the `Tools` port
//! with a `Connector` or `AppServer` address.

use std::path::PathBuf;

use contract::app::{Manifest, ViewSize};
use contract::harness::CapabilityEntry;
use contract::principal::PrincipalRef;
use ports::async_trait;
use ports::tools::RemoteTool;
use serde_json::{Map, Value};

/// A `ui://` view as a source's MCP server serves it: the name a person
/// knows the source by, the whole document, the domains its `_meta.ui.csp`
/// asks the host for, whether it asks for the host's border, and the
/// display modes its resource allows.
#[derive(Debug, Clone, PartialEq)]
pub struct ServedView {
    pub title: String,
    pub html: String,
    pub connect_domains: Vec<String>,
    pub resource_domains: Vec<String>,
    pub frame_domains: Vec<String>,
    pub prefers_border: Option<bool>,
    pub modes: Vec<ViewSize>,
}

#[async_trait]
pub trait Mcp: Send + Sync {
    /// The entries of every connector's tools, seen from the calling app.
    fn connector_entries(&self, caller: &str) -> Vec<CapabilityEntry>;
    /// The entries of the tools an app's own MCP servers serve beyond the
    /// ones its manifest declares, as the app itself reaches them.
    fn server_entries(&self, app: &str) -> Vec<CapabilityEntry>;
    /// The tool an entry of a connector or of an app's server runs as, or
    /// the refusal in words.
    fn tool_of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String>;
    /// An app the catalogue holds no more: its servers stop, and the
    /// connectors attached to it are detached.
    async fn app_removed(&self, app: &str);
    /// An app updated, waiting for a review or switched off: its servers
    /// stop.
    async fn app_stopped(&self, app: &str);
    /// Whether a connector of this id is configured.
    fn has_connector(&self, id: &str) -> bool;
    /// Whether an app's agent carries a connector's tools as its own.
    fn connector_loaded(&self, app: &str, connector: &str) -> bool;
    /// Whether a configured connector is switched on; none while there is
    /// no such connector.
    fn connector_enabled(&self, id: &str) -> Option<bool>;
    /// The version of the package a connector's folder holds; none for a
    /// connector configured by address.
    fn connector_version(&self, id: &str) -> Option<String>;
    /// The folder a connector package of this id is unpacked into.
    fn connector_folder(&self, id: &str) -> PathBuf;
    /// Switches a connector off before its folder is replaced.
    async fn disconnect(&self, id: &str);
    /// Switches a connector on again from the folder it has.
    async fn reconnect(&self, id: &str);
    /// Writes the configuration of a connector package whose checked
    /// manifest lies in its folder, switched on or off as `enabled` says.
    async fn upsert_package(
        &self,
        manifest: &Manifest,
        enabled: bool,
        by: PrincipalRef,
    ) -> Result<(), String>;
    /// Attaches a connector to an app.
    async fn attach(&self, app: &str, connector: &str, by: PrincipalRef) -> Result<(), String>;
    /// Ends an absent app's sign-ins at their services; the words of what
    /// could not be revoked there, or none.
    async fn forget_logins(&self, app: &str) -> Option<String>;
    /// A `ui://` view a source serves: the app of this id when it names
    /// `mcp` servers, else the connector of this id; none when it serves
    /// none.
    async fn view(&self, source: &str, uri: &str) -> Result<Option<ServedView>, String>;
    /// One `resources/read` of a view of the source, with the `_meta` the
    /// view sent: a resource its MCP servers serve.
    async fn read(
        &self,
        source: &str,
        uri: &str,
        meta: Option<Map<String, Value>>,
    ) -> Result<Value, String>;
    /// Whether the app's own package serves the tool from a bundled MCP
    /// server, which runs inside the environment the person accepted.
    fn bundles(&self, app: &str, tool: &str) -> bool;
}
