//! Connectors as `GET /connectors` lists them and `<data>/connectors.json`
//! records them, what a started sign-in answers, and the services an app
//! is signed in to.

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

use crate::backend::OAuthEndpoints;
use crate::schema::True;

/// How the platform reaches a connector's one MCP server.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ConnectorTransport {
    /// A JavaScript entry inside `<data>/connectors/<id>/`, run in the JS
    /// host inside its own environment.
    Stdio { entry: String },
    /// `headers` rides every request to the server. An `Authorization`
    /// key is refused when the connector is written, so OAuth stays the
    /// only credential path.
    Http {
        url: String,
        headers: Option<IndexMap<String, String>>,
    },
}

/// One connector as `<data>/connectors.json` records it: written from the
/// one MCP server of a connector's `app.json`, or by the person.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorConfig {
    pub id: String,
    /// The name people see: the one its `app.json` declares, or the one the
    /// person gave it.
    pub name: String,
    pub transport: ConnectorTransport,
    pub enabled: bool,
    /// Environment variable → keychain reference; the reference must match
    /// `connector:<own id>/…`.
    pub env_secrets: Option<IndexMap<String, String>>,
    /// The remote endpoints a stdio server talks to; its environment can
    /// reach nothing else.
    pub endpoints: Option<Vec<String>>,
    /// A pre-registered OAuth client id, when the server issued one.
    pub client_id: Option<String>,
    /// The space-separated scope every authorization request for this
    /// connector asks for. It wins over the scope a `WWW-Authenticate`
    /// challenge names.
    pub scope: Option<String>,
    /// The endpoints of a server that publishes no OAuth metadata, from its
    /// package: a sign-in uses them with `clientId` in place of discovery.
    pub oauth: Option<OAuthEndpoints>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ConnectorState {
    Disabled,
    Connecting,
    Connected,
    NeedsAuth,
    NeedsClientRegistration,
    Failed,
    Unavailable,
}

/// One tool as the connector's page and the bulk card list it. `pinned`
/// means the person accepted this name with this description; an unpinned
/// tool is pending and reaches no agent.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ConnectorTool {
    pub name: String,
    pub description: String,
    pub pinned: bool,
    /// Set while the person has switched this tool off: it is never pinned
    /// and never offered again as new.
    pub off: bool,
    /// Only the server's own read-only declaration lowers this.
    pub mutating: bool,
}

/// One connector attached to one app, the person's act.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ConnectorBinding {
    pub app: String,
    pub connector: String,
    /// Switched off for the app: it gets none of the connector's tools, and
    /// the attachment and its grant stay.
    pub disabled: Option<True>,
    /// Loaded for the app: the connector's tools ride every request of its
    /// agent as the agent's own, beside the bridge.
    pub loaded: Option<True>,
}

/// An icon as a data URL per scheme.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SchemedIcon {
    pub light: String,
    pub dark: String,
}

/// One connector as `GET /connectors` lists it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ConnectorInfo {
    pub config: ConnectorConfig,
    pub state: ConnectorState,
    pub error: Option<String>,
    pub tools: Vec<ConnectorTool>,
    /// The apps the connector is attached to.
    pub bindings: Vec<ConnectorBinding>,
    /// Set while the catalogue lists another version of the package this
    /// connector was installed from, until the update run installs it.
    pub registry_changed: Option<bool>,
    /// The version its `app.json` declares; none for a connector configured
    /// by address.
    pub version: Option<String>,
    /// The icon its `app.json` declares.
    pub icon: Option<SchemedIcon>,
}

/// One MCP server an app's manifest names, as `GET /apps/:id/servers` lists
/// it: its address or entry, its state, and the tools the app waits to take
/// as they are now.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppServerInfo {
    pub server: String,
    pub state: ConnectorState,
    pub error: Option<String>,
    pub pending: Vec<String>,
}

/// A secret an MCP server's `env` names, and whether this computer's
/// keychain holds a value for it; the value never leaves the keychain.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SecretSlot {
    pub name: String,
    pub set: bool,
}

/// What a started sign-in answers: an address the surface opens after the
/// loopback grant's card, whose callback it posts back under `loginId`, or
/// a code the person types after the device grant's card, which the daemon
/// completes on its own.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ConnectorLogin {
    #[serde(rename_all = "camelCase")]
    Loopback {
        login_id: String,
        authorization_url: String,
    },
    #[serde(rename_all = "camelCase")]
    Device {
        user_code: String,
        verification_uri: String,
    },
}

/// A service an app is signed in to, `GET /apps/:id/logins`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppSignIn {
    pub issuer: String,
    pub scopes: Vec<String>,
    pub since: String,
}
