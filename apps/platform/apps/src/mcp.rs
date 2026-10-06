//! What the apps module reaches of the MCP side: the connectors and the
//! MCP servers an app brings. The capability index lists their tools, the
//! dispatcher's lookup turns an entry of theirs into the tool it runs as,
//! the app lifecycle lets go of an app's servers and connectors, and the
//! market installs a connector package through it. The crate that runs
//! MCP implements it; calls of its tools go through the `Tools` port with
//! a `Connector` or `AppServer` address.

use std::path::PathBuf;

use contract::app::Manifest;
use contract::harness::CapabilityEntry;
use contract::principal::PrincipalRef;
use ports::async_trait;
use ports::tools::RemoteTool;

#[async_trait]
pub trait Mcp: Send + Sync {
    /// The entries of every connector's tools, seen from the calling app.
    fn connector_entries(&self, caller: &str) -> Vec<CapabilityEntry>;
    /// The entries of the tools an app's own MCP servers serve beyond the
    /// ones its manifest declares; `attached` is the catalogue's word on
    /// whether the calling app reaches the app's offers.
    fn server_entries(&self, app: &str, attached: bool) -> Vec<CapabilityEntry>;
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
    /// Whether a configured connector is switched on; none while there is
    /// no such connector.
    fn connector_enabled(&self, id: &str) -> Option<bool>;
    /// The folder a connector package of this id is unpacked into.
    fn connector_folder(&self, id: &str) -> PathBuf;
    /// Switches a connector off before its folder is replaced.
    async fn disconnect(&self, id: &str);
    /// Switches a connector on again from the folder it has.
    async fn reconnect(&self, id: &str);
    /// Writes the configuration of a connector package whose checked
    /// manifest lies in its folder.
    async fn upsert_package(&self, manifest: &Manifest, by: PrincipalRef) -> Result<(), String>;
    /// Attaches a connector to an app.
    async fn attach(&self, app: &str, connector: &str, by: PrincipalRef) -> Result<(), String>;
    /// Ends an absent app's sign-ins at their services; the words of what
    /// could not be revoked there, or none.
    async fn forget_logins(&self, app: &str) -> Option<String>;
}
