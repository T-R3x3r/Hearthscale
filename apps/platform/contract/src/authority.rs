//! Levels, grants and the acts of the authority log.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

use crate::principal::PrincipalRef;
use crate::session::AskKind;

/// `manual` is Supervised, `auto` is Auto, `skip` is Full access and
/// `bypass` is Bypass all permissions, which only an app's own level
/// holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum PermissionLevel {
    Manual,
    Auto,
    Skip,
    Bypass,
}

impl PermissionLevel {
    /// The words a level is named by.
    pub fn label(self) -> &'static str {
        match self {
            PermissionLevel::Manual => "Supervised",
            PermissionLevel::Auto => "Auto",
            PermissionLevel::Skip => "Full access",
            PermissionLevel::Bypass => "Bypass all permissions",
        }
    }

    /// Whether the level allows everything below the floor with no card
    /// and no review: Full access and Bypass all permissions.
    pub fn at_full_access(self) -> bool {
        matches!(self, PermissionLevel::Skip | PermissionLevel::Bypass)
    }
}

/// The rights a grant may hold; a closed list.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum Right {
    #[serde(rename = "fs.read")]
    FsRead,
    #[serde(rename = "fs.write")]
    FsWrite,
    #[serde(rename = "net.host")]
    NetHost,
    #[serde(rename = "connector")]
    Connector,
    #[serde(rename = "capability")]
    Capability,
    #[serde(rename = "sessions.create")]
    SessionsCreate,
    #[serde(rename = "terminal")]
    Terminal,
    #[serde(rename = "reader")]
    Reader,
    /// An account of the person's attached to an app, by its id.
    #[serde(rename = "account")]
    Account,
    /// A device the person picked for an app's views, by its family and
    /// what tells it from other devices: `hid:`, `usb:` or `serial:`
    /// and the ids the window reads.
    #[serde(rename = "device")]
    Device,
}

/// One durable allowance. `fs.write` implies `fs.read`. A grant with
/// `session` belongs to that session and its helpers, and ends with it.
/// `pin` is, on a tool's grant, the hash of its name, description, schemas
/// and flags; on a `net.host` grant, the SHA-256 of the server certificate
/// the person accepted for the host, in hexadecimal, which the relay then
/// trusts for it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Grant {
    pub principal: PrincipalRef,
    pub right: Right,
    pub subject: String,
    pub label: String,
    pub created_at: String,
    pub pin: Option<String>,
    pub session: Option<String>,
}

/// Why an attachment ended: its stream closed and the grace ran out, it
/// detached itself, or the daemon closed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum DetachReason {
    Closed,
    Detached,
    Restart,
    /// The computer it drove this one from was unpaired.
    Unpaired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum TokenKind {
    Bootstrap,
    View,
}

/// One act that created, moved or removed authority.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum AuthorityAct {
    #[serde(rename = "surface.registered")]
    SurfaceRegistered {
        id: String,
        commands: bool,
        peer: Option<String>,
    },
    #[serde(rename = "surface.detached")]
    SurfaceDetached { id: String, reason: DetachReason },
    #[serde(rename = "token.minted")]
    TokenMinted {
        kind: TokenKind,
        app: Option<String>,
    },
    #[serde(rename = "app.enabled")]
    AppEnabled { app: String },
    #[serde(rename = "app.disabled")]
    AppDisabled { app: String },
    #[serde(rename = "app.revoked")]
    AppRevoked { app: String },
    #[serde(rename = "app.removed")]
    AppRemoved { app: String },
    #[serde(rename = "app.dev-linked")]
    AppDevLinked { app: String, path: String },
    /// A computer the person confirmed may drive this one.
    #[serde(rename = "computer.paired")]
    Paired { endpoint_id: String, name: String },
    #[serde(rename = "computer.unpaired")]
    Unpaired { endpoint_id: String },
    #[serde(rename = "grant.added")]
    GrantAdded { grant: Grant },
    #[serde(rename = "grant.revoked")]
    GrantRevoked { grant: Grant },
    /// A grant the platform ended on its own, with the reason in words,
    /// such as a file one app handed another that the first no longer
    /// reaches.
    #[serde(rename = "grant.ended")]
    GrantEnded { grant: Grant, reason: String },
    #[serde(rename = "level.set")]
    LevelSet {
        app: Option<String>,
        #[serialize_always]
        level: Option<PermissionLevel>,
        label: String,
    },
    #[serde(rename = "ask.answered")]
    AskAnswered {
        ask: String,
        kind: AskKind,
        option: String,
        allow: bool,
    },
    /// A line an app page typed into a shell it opened, and whether it
    /// reached the shell.
    #[serde(rename = "terminal.line")]
    TerminalLine {
        app: String,
        terminal: String,
        line: String,
        allowed: bool,
    },
    #[serde(rename = "root.attached")]
    RootAttached { session: String, path: String },
    #[serde(rename = "memory.switched")]
    MemorySwitched { enabled: bool },
    #[serde(rename = "memory.userWide")]
    MemoryUserWide { app: String, on: bool },
    #[serde(rename = "connector.installed")]
    ConnectorInstalled { connector: String },
    #[serde(rename = "connector.removed")]
    ConnectorRemoved { connector: String },
    #[serde(rename = "headless.attached")]
    HeadlessAttached { headless: String, app: String },
    #[serde(rename = "headless.detached")]
    HeadlessDetached { headless: String, app: String },
    #[serde(rename = "connector.attached")]
    ConnectorAttached { connector: String, app: String },
    #[serde(rename = "connector.detached")]
    ConnectorDetached { connector: String, app: String },
    #[serde(rename = "connector.tools")]
    ConnectorTools {
        connector: String,
        app: String,
        accepted: Vec<String>,
    },
    #[serde(rename = "connector.tool-off")]
    ConnectorToolOff { connector: String, tool: String },
    /// An app took the new or changed tools of one of its own MCP servers,
    /// by the server's address or entry.
    #[serde(rename = "server.tools")]
    ServerTools {
        app: String,
        server: String,
        accepted: Vec<String>,
    },
    #[serde(rename = "connector.login")]
    ConnectorLogin { connector: String, issuer: String },
    #[serde(rename = "connector.logout")]
    ConnectorLogout { connector: String },
    #[serde(rename = "app.login")]
    AppLogin { app: String, issuer: String },
    #[serde(rename = "app.logout")]
    AppLogout { app: String, issuer: String },
    #[serde(rename = "account.linked")]
    AccountLinked {
        api: String,
        endpoint_id: String,
        label: String,
    },
    #[serde(rename = "account.unlinked")]
    AccountUnlinked { api: String },
}

/// One line of `<data>/authority.jsonl`: an act with the answering
/// principal.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AuthorityEntry {
    pub seq: u64,
    pub at: String,
    pub by: PrincipalRef,
    #[serde(flatten)]
    pub act: AuthorityAct,
}
