//! The connector supervisor: install once, attach per app. A connector is
//! one MCP server the daemon owns for the whole install and the person
//! alone removes: `<data>/connectors.json` holds the configurations,
//! `<data>/connector-grants.json` the attachments, the pinned tool set and
//! the tools switched off. A connector's folder under
//! `<data>/connectors/<id>/` holds the package it was installed from, an
//! `app.json` with one MCP server: a stdio connector runs its entry there
//! in an isolate of the JS host, with the hosts the package declares as
//! its only network; an http connector reaches its server with the OAuth
//! token the relay holds.
//!
//! Every connector tool is outbound and reaches an agent only through the
//! bridge, only for an app the person attached the connector to. Each
//! attached app holds its own pin of the tool set: attaching is the consent
//! to the tools listed then. A new tool name, or a changed description or
//! schema, is taken per app at that app's level: Bypass all permissions and
//! Full access take it at once, Auto sends the change to the reviewer, and
//! Supervised asks, naming the connector and the app. Until an app takes
//! it, the changed tool is refused to its agent. An attachment the person
//! switched off gives its app none of the tools and decides on no change;
//! it keeps its pins, and the app decides on what changed meanwhile when it
//! is switched on again.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, Weak};

use apps::read_manifest;
use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::secrets::KeychainStore;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use consent::asks::Asks;
use consent::ladder::review_runs;
use consent::reviewer::Reviewer;
use contract::app::{Manifest, McpServerDeclaration, Schemed};
use contract::authority::{AuthorityAct, PermissionLevel};
use contract::connectors::{
    ConnectorBinding, ConnectorConfig, ConnectorInfo, ConnectorState, ConnectorTool,
    ConnectorTransport, SchemedIcon, SecretSlot,
};
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use contract::schema::True;
use contract::session::{AskFacts, AskKind, AskOption, CoreAskKind, ToolSummary};
use fence::Fence;
use indexmap::IndexMap;
use jshost::servers::{ServerSpec, Servers};
use ports::policy::OutsideCard;
use ports::tools::RemoteRun;
use ports::{Log, LogLevel};
use reqwest::header::{HeaderName, HeaderValue};
use rmcp::transport::StreamableHttpClientTransport;
use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;
use toolkit::files::atomic_write;
use toolkit::ids::hex;
use toolkit::js;
use toolkit::kinds::media_type_of;
use toolkit::locked;

use crate::names::model_names;
use crate::oauth::relay::{OAuthRelay, OAuthRelayOptions};
use crate::sdk::{ensure_sdk, link_sdk};
use crate::server::{LiveTool, McpCallResult, McpServer, McpServerOptions, McpView, state_words};
use crate::transport::{HttpClient, Opened, Refused, open_bundled};

pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

/// Whether the catalogue lists another version, the second argument being
/// the version held, of the package a connector was installed from.
pub type RegistryChanged = Box<dyn Fn(&str, &str) -> bool + Send + Sync>;

/// What the market answers the supervisor about the packages it installs.
pub struct MarketHooks {
    pub registry_changed: RegistryChanged,
    /// Drops a removed connector from what this machine took from the
    /// catalogue, so no fetch updates it.
    pub removed: Box<dyn Fn(&str) + Send + Sync>,
}

/// A connector's configuration as its `app.json` declares it: the address
/// of a remote server; or a bundled server's entry, the hosts its
/// environment reaches, and a keychain reference under the connector's own
/// prefix for each secret it names. Fails for a manifest that names more
/// than one server.
pub fn connector_config(manifest: &Manifest) -> Result<ConnectorConfig, String> {
    let servers = manifest.mcp.as_deref().unwrap_or_default();
    let [server] = servers else {
        return Err(format!(
            "app.json: a connector brings one MCP server, and \"mcp\" names {}",
            servers.len()
        ));
    };
    let mut config = ConnectorConfig {
        id: manifest.id.clone(),
        name: manifest.name.clone(),
        transport: ConnectorTransport::Stdio {
            entry: String::new(),
        },
        enabled: true,
        env_secrets: None,
        endpoints: None,
        client_id: None,
        scope: None,
        oauth: None,
    };
    match server {
        McpServerDeclaration::Remote(remote) => {
            config.transport = ConnectorTransport::Http {
                url: remote.url.clone(),
                headers: None,
            };
            if let Some(oauth) = &remote.oauth {
                config.client_id = Some(oauth.client_id.clone());
                config.scope = oauth.scopes.as_ref().map(|scopes| scopes.join(" "));
                config.oauth = Some(oauth.endpoints.clone());
            }
        }
        McpServerDeclaration::Bundled(bundled) => {
            config.transport = ConnectorTransport::Stdio {
                entry: bundled.entry.clone(),
            };
            config.endpoints = manifest
                .environment
                .as_ref()
                .and_then(|e| e.network.as_ref())
                .map(|hosts| hosts.iter().map(|h| h.0.clone()).collect());
            config.env_secrets = bundled.env.as_ref().map(|names| {
                names
                    .iter()
                    .map(|n| (n.clone(), format!("connector:{}/{n}", manifest.id)))
                    .collect()
            });
        }
    }
    Ok(config)
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
struct GrantsFile {
    #[serde(default)]
    bindings: Vec<ConnectorBinding>,
    /// connector → attached app → tool name → the pin of the tool as that
    /// app took it.
    #[serde(default)]
    pins: IndexMap<String, IndexMap<String, IndexMap<String, String>>>,
    /// connector → the tool names the person switched off.
    #[serde(default)]
    off: IndexMap<String, Vec<String>>,
}

/// The version of the package a connector's folder holds, and its icon as
/// data URLs.
#[derive(Debug, Clone)]
struct HeldPackage {
    version: String,
    icon: Option<SchemedIcon>,
}

struct Runtime {
    config: ConnectorConfig,
    server: Arc<McpServer>,
    /// The apps a changed-tools decision is open for, one at a time.
    deciding: HashSet<String>,
    /// The package its folder holds, absent for a connector the person
    /// configured by address.
    package: Option<HeldPackage>,
}

pub struct ConnectorsOptions {
    pub data_root: PathBuf,
    pub secrets: Arc<KeychainStore>,
    pub asks: Arc<Asks>,
    pub levels: Arc<LevelStore>,
    /// The reviewer of acts outside any conversation, for Auto.
    pub reviewer: Arc<Reviewer>,
    pub authority: Arc<AuthorityLog>,
    pub log: Arc<dyn Log>,
    pub fence: Arc<Fence>,
    pub servers: Arc<Servers>,
    pub emit: Emit,
    pub market: Arc<OnceLock<MarketHooks>>,
}

/// One connector tool as one app sees it.
pub struct SeenTool {
    pub connector: String,
    /// The connector's name people see.
    pub connector_name: String,
    pub tool: LiveTool,
    /// The name the model calls it by.
    pub name: String,
    pub mutating: bool,
    pub available: bool,
    /// Why the tool cannot run now, in words; none when it can.
    pub reason: Option<String>,
    pub pending: bool,
}

pub struct Connectors {
    options: ConnectorsOptions,
    runtimes: Mutex<IndexMap<String, Runtime>>,
    grants: Mutex<GrantsFile>,
    pub oauth: Arc<OAuthRelay>,
    me: Weak<Connectors>,
}

/// The pin of an MCP tool as an app takes it: its description and its
/// input and output schemas.
pub fn tool_pin(tool: &LiveTool) -> String {
    let mut pinned = Map::new();
    pinned.insert(
        "description".into(),
        Value::String(tool.description.clone()),
    );
    pinned.insert("input".into(), Value::Object(tool.input_schema.clone()));
    pinned.insert(
        "output".into(),
        tool.output_schema
            .clone()
            .map_or(Value::Null, Value::Object),
    );
    hex(&Sha256::digest(
        js::stringify(&Value::Object(pinned)).as_bytes(),
    ))
}

fn read_json(file: &Path) -> Result<Option<Value>, String> {
    let Ok(raw) = fs::read_to_string(file) else {
        return Ok(None);
    };
    serde_json::from_str(&raw)
        .map(Some)
        .map_err(|e| format!("{} does not parse ({e})", file.display()))
}

impl Connectors {
    pub fn new(options: ConnectorsOptions) -> Arc<Connectors> {
        Arc::new_cyclic(|me: &Weak<Connectors>| {
            let authorized = me.clone();
            let refused = me.clone();
            let ended = me.clone();
            let oauth = OAuthRelay::new(OAuthRelayOptions {
                secrets: options.secrets.clone(),
                asks: options.asks.clone(),
                log: options.log.clone(),
                on_authorized: Box::new(move |id, issuer, by| {
                    if let Some(connectors) = authorized.upgrade() {
                        tokio::spawn(async move {
                            connectors.append(
                                by,
                                AuthorityAct::ConnectorLogin {
                                    connector: id.clone(),
                                    issuer,
                                },
                            );
                            connectors.reconnect(&id).await;
                        });
                    }
                }),
                on_refused: Box::new(move |id, reason| {
                    if let Some(connectors) = refused.upgrade() {
                        connectors.set_state(&id, ConnectorState::Failed, Some(reason));
                    }
                }),
                on_ended: Box::new(move |login| {
                    if let Some(connectors) = ended.upgrade() {
                        (connectors.options.emit)(PlatformEvent::LoginEnded { login });
                    }
                }),
            });
            Connectors {
                options,
                runtimes: Mutex::new(IndexMap::new()),
                grants: Mutex::new(GrantsFile::default()),
                oauth,
                me: me.clone(),
            }
        })
    }

    fn registry_file(&self) -> PathBuf {
        self.options.data_root.join("connectors.json")
    }

    fn grants_file(&self) -> PathBuf {
        self.options.data_root.join("connector-grants.json")
    }

    pub fn folder_of(&self, id: &str) -> PathBuf {
        self.options.data_root.join("connectors").join(id)
    }

    fn append(&self, by: PrincipalRef, act: AuthorityAct) {
        if let Err(e) = self.options.authority.append(by, act) {
            self.options.log.write(
                "connectors",
                LogLevel::Error,
                &format!("an act was not logged: {e}"),
            );
        }
    }

    fn emit_changed(&self, id: &str) {
        (self.options.emit)(PlatformEvent::ConnectorChanged {
            connector: id.to_string(),
        });
    }

    /// Reads the two files; one that does not parse stops the boot with
    /// its path rather than loading as empty and being overwritten.
    pub fn init(&self) -> Result<(), String> {
        let registry = read_json(&self.registry_file())?;
        if let Some(grants) = read_json(&self.grants_file())? {
            *locked(&self.grants) = serde_json::from_value(grants)
                .map_err(|e| format!("{} does not parse ({e})", self.grants_file().display()))?;
        }
        let entries = match registry {
            Some(Value::Object(entries)) => entries,
            _ => Map::new(),
        };
        for (id, stored) in entries {
            let name = stored
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or_default();
            if name.is_empty() {
                return Err(format!(
                    "{}: the connector {id} has no name",
                    self.registry_file().display()
                ));
            }
            let mut stored = stored;
            if let Value::Object(fields) = &mut stored {
                fields.insert("id".into(), Value::String(id.clone()));
            }
            let config: ConnectorConfig = serde_json::from_value(stored).map_err(|e| {
                format!(
                    "{}: the connector {id} does not read ({e})",
                    self.registry_file().display()
                )
            })?;
            let package = self.package_of(&id).unwrap_or_else(|e| {
                self.options.log.write(
                    &format!("connector:{id}"),
                    LogLevel::Error,
                    &format!("the package could not be read: {e}"),
                );
                None
            });
            let mut runtime = self.fresh_runtime(config);
            runtime.package = package;
            locked(&self.runtimes).insert(id, runtime);
        }
        Ok(())
    }

    /// Connects every connector, after the boot returned: a slow or broken
    /// server must not hold the listener. Starts the refresh sweep.
    pub fn start(&self) {
        let ids: Vec<String> = locked(&self.runtimes).keys().cloned().collect();
        for id in ids {
            let me = self.me.clone();
            tokio::spawn(async move {
                if let Some(connectors) = me.upgrade() {
                    connectors.connect(&id).await;
                }
            });
        }
        let me = self.me.clone();
        self.oauth.start_sweep(Box::new(move || {
            me.upgrade().map_or_else(Vec::new, |connectors| {
                locked(&connectors.runtimes)
                    .values()
                    .filter(|r| matches!(r.config.transport, ConnectorTransport::Http { .. }))
                    .map(|r| r.config.clone())
                    .collect()
            })
        }));
    }

    /// The version of the package a connector's folder holds; none for a
    /// connector configured by address, or a folder that does not read.
    pub fn version_of(&self, id: &str) -> Option<String> {
        self.package_of(id).ok().flatten().map(|p| p.version)
    }

    /// The package a connector's folder holds; none for a folder with no
    /// `app.json`, as a connector configured by address has.
    fn package_of(&self, id: &str) -> Result<Option<HeldPackage>, String> {
        let folder = self.folder_of(id);
        if !folder.join("app.json").exists() {
            return Ok(None);
        }
        let manifest = read_manifest(&folder)?;
        let Some(icon) = &manifest.icon else {
            return Ok(Some(HeldPackage {
                version: manifest.version,
                icon: None,
            }));
        };
        let data_url = |name: &str| -> Result<String, String> {
            let media_type = media_type_of(name);
            if !media_type.starts_with("image/") {
                return Err(format!("the icon {name} is not a picture"));
            }
            let bytes = fs::read(folder.join(name)).map_err(|e| e.to_string())?;
            Ok(format!(
                "data:{media_type};base64,{}",
                STANDARD.encode(bytes)
            ))
        };
        let (light, dark) = match icon {
            Schemed::One(one) => (one.0.clone(), one.0.clone()),
            Schemed::PerScheme(pair) => (pair.light.0.clone(), pair.dark.0.clone()),
        };
        Ok(Some(HeldPackage {
            version: manifest.version,
            icon: Some(SchemedIcon {
                light: data_url(&light)?,
                dark: data_url(&dark)?,
            }),
        }))
    }

    fn fresh_runtime(&self, config: ConnectorConfig) -> Runtime {
        let id = config.id.clone();
        let state = if config.enabled {
            ConnectorState::Connecting
        } else {
            ConnectorState::Disabled
        };
        let opener = self.me.clone();
        let changer = self.me.clone();
        let lister = self.me.clone();
        let (open_id, changed_id, listed_id) = (id.clone(), id.clone(), id.clone());
        let server = McpServer::new(
            McpServerOptions {
                label: format!("connector:{id}"),
                log: self.options.log.clone(),
                open: Box::new(move || {
                    let opener = opener.clone();
                    let id = open_id.clone();
                    Box::pin(async move {
                        let connectors = opener.upgrade().ok_or("the connectors closed")?;
                        connectors.build_transport(&id).await
                    })
                }),
                changed: Some(Box::new(move || {
                    if let Some(connectors) = changer.upgrade() {
                        connectors.emit_changed(&changed_id);
                    }
                })),
                listed: Some(Box::new(move || {
                    let lister = lister.clone();
                    let id = listed_id.clone();
                    Box::pin(async move {
                        if let Some(connectors) = lister.upgrade() {
                            connectors.adopt_pins(&id);
                        }
                    })
                })),
            },
            state,
        );
        Runtime {
            config,
            server,
            deciding: HashSet::new(),
            package: None,
        }
    }

    // ---- The registry -----------------------------------------------------

    pub fn list(&self) -> Vec<ConnectorInfo> {
        let ids: Vec<String> = locked(&self.runtimes).keys().cloned().collect();
        ids.iter().filter_map(|id| self.info(id)).collect()
    }

    pub fn has(&self, id: &str) -> bool {
        locked(&self.runtimes).contains_key(id)
    }

    pub fn config_of(&self, id: &str) -> Option<ConnectorConfig> {
        locked(&self.runtimes).get(id).map(|r| r.config.clone())
    }

    /// The secrets a connector's server names, each with whether the
    /// keychain holds it; none for a connector that is not installed.
    pub fn secret_slots(&self, id: &str) -> Option<Vec<SecretSlot>> {
        let config = self.config_of(id)?;
        Some(
            config
                .env_secrets
                .iter()
                .flatten()
                .map(|(name, reference)| SecretSlot {
                    name: name.clone(),
                    set: matches!(self.options.secrets.get(reference), Ok(Some(_))),
                })
                .collect(),
        )
    }

    /// Keeps values for secrets a connector's server names, in the
    /// keychain, and connects it again with them.
    pub async fn set_secrets(&self, id: &str, values: &[(String, String)]) -> Result<(), String> {
        let config = self
            .config_of(id)
            .ok_or_else(|| format!("no connector {id}"))?;
        let named = config.env_secrets.unwrap_or_default();
        for (name, _) in values {
            if !named.contains_key(name) {
                return Err(unnamed_secret(&config.name, name, named.keys()));
            }
        }
        for (name, value) in values {
            self.options
                .secrets
                .set(&named[name], value)
                .map_err(|e| e.to_string())?;
        }
        self.reconnect(id).await;
        Ok(())
    }

    fn server(&self, id: &str) -> Option<Arc<McpServer>> {
        locked(&self.runtimes).get(id).map(|r| r.server.clone())
    }

    pub fn info(&self, id: &str) -> Option<ConnectorInfo> {
        let (config, server, package) = {
            let runtimes = locked(&self.runtimes);
            let r = runtimes.get(id)?;
            (r.config.clone(), r.server.clone(), r.package.clone())
        };
        let (off, pinned_names) = {
            let grants = locked(&self.grants);
            let off: HashSet<String> = grants.off.get(id).into_iter().flatten().cloned().collect();
            let mut names: Vec<String> = Vec::new();
            for pins in grants.pins.get(id).into_iter().flat_map(|p| p.values()) {
                for name in pins.keys() {
                    if !names.contains(name) {
                        names.push(name.clone());
                    }
                }
            }
            (off, names)
        };
        let waiting: HashSet<String> = self.pending(id).into_iter().map(|t| t.name).collect();
        let live = server.tools();
        let mut tools: Vec<ConnectorTool> = live
            .values()
            .map(|t| ConnectorTool {
                name: t.name.clone(),
                description: t.description.clone(),
                pinned: !off.contains(&t.name) && !waiting.contains(&t.name),
                off: off.contains(&t.name),
                mutating: !t.read_only,
            })
            .collect();
        // A disconnected connector still lists what the apps took.
        for name in pinned_names {
            if !live.contains_key(&name) {
                tools.push(ConnectorTool {
                    name,
                    description: String::new(),
                    pinned: true,
                    off: false,
                    mutating: true,
                });
            }
        }
        let registry_changed = package.as_ref().is_some_and(|p| {
            self.options
                .market
                .get()
                .is_some_and(|market| (market.registry_changed)(id, &p.version))
        });
        Some(ConnectorInfo {
            state: server.state(),
            error: server.error(),
            tools,
            bindings: self.bindings_of(id),
            registry_changed: registry_changed.then_some(true),
            version: package.as_ref().map(|p| p.version.clone()),
            icon: package.and_then(|p| p.icon),
            config,
        })
    }

    /// Installs or updates one connector. Secret values ride the call and
    /// land in the keychain, never in a file; the reference names must live
    /// under the connector's own prefix.
    pub async fn upsert(
        &self,
        config: ConnectorConfig,
        by: PrincipalRef,
        secret_values: &[(String, String)],
    ) -> Result<(), String> {
        let id = config.id.clone();
        let held = self.package_of(&id)?;
        if let ConnectorTransport::Http {
            headers: Some(headers),
            ..
        } = &config.transport
            && let Some(name) = headers
                .keys()
                .find(|name| name.eq_ignore_ascii_case("authorization"))
        {
            return Err(format!(
                "the header {name} is refused: an http connector's only credential is its OAuth token"
            ));
        }
        let prefix = format!("connector:{id}/");
        for reference in config.env_secrets.iter().flat_map(|s| s.values()) {
            if !reference.starts_with(&prefix) {
                return Err(format!(
                    "secret reference {reference} must start with {prefix}"
                ));
            }
        }
        for (name, value) in secret_values {
            if !name.starts_with(&prefix) {
                return Err(format!("secret {name} must start with {prefix}"));
            }
            self.options
                .secrets
                .set(name, value)
                .map_err(|e| e.to_string())?;
        }
        self.oauth
            .drop_token_for_other_scope(&id, config.scope.as_deref());
        if self.has(&id) {
            self.disconnect(&id).await;
            let mut runtimes = locked(&self.runtimes);
            if let Some(r) = runtimes.get_mut(&id) {
                r.config = config.clone();
            }
        } else {
            let runtime = self.fresh_runtime(config.clone());
            locked(&self.runtimes).insert(id.clone(), runtime);
            self.append(
                by,
                AuthorityAct::ConnectorInstalled {
                    connector: id.clone(),
                },
            );
        }
        self.save_registry()?;
        fs::create_dir_all(self.folder_of(&id)).map_err(|e| e.to_string())?;
        if let Some(r) = locked(&self.runtimes).get_mut(&id) {
            r.package = held;
        }
        if config.enabled {
            self.set_state(&id, ConnectorState::Connecting, None);
            let me = self.me.clone();
            tokio::spawn(async move {
                if let Some(connectors) = me.upgrade() {
                    connectors.connect(&id).await;
                }
            });
        } else {
            self.set_state(&id, ConnectorState::Disabled, None);
        }
        Ok(())
    }

    /// Removes the connector, its attachments, its pins, its folder and its
    /// keychain entries; its tokens go as a sign-out's do, revoked at the
    /// server where its issuer offers that. The answer is the words when
    /// the server may still hold the access.
    pub async fn remove(&self, id: &str, by: PrincipalRef) -> Option<String> {
        let config = self.config_of(id)?;
        let unrevoked = self.oauth.logout(&config).await;
        self.disconnect(id).await;
        locked(&self.runtimes).shift_remove(id);
        {
            let mut grants = locked(&self.grants);
            grants.bindings.retain(|b| b.connector != id);
            grants.pins.shift_remove(id);
            grants.off.shift_remove(id);
        }
        self.save_grants();
        let _ = self.save_registry();
        for reference in config.env_secrets.iter().flat_map(|s| s.values()) {
            let _ = self.options.secrets.delete(reference);
        }
        let _ = fs::remove_dir_all(self.folder_of(id));
        if let Some(market) = self.options.market.get() {
            (market.removed)(id);
        }
        self.append(
            by,
            AuthorityAct::ConnectorRemoved {
                connector: id.to_string(),
            },
        );
        self.emit_changed(id);
        unrevoked
    }

    fn save_registry(&self) -> Result<(), String> {
        let mut registry = Map::new();
        for (id, r) in locked(&self.runtimes).iter() {
            let mut stored = serde_json::to_value(&r.config).map_err(|e| e.to_string())?;
            if let Value::Object(fields) = &mut stored {
                fields.shift_remove("id");
            }
            registry.insert(id.clone(), stored);
        }
        atomic_write(
            &self.registry_file(),
            js::stringify_pretty(&Value::Object(registry)).as_bytes(),
        )
        .map_err(|e| e.to_string())
    }

    fn save_grants(&self) {
        let text = serde_json::to_value(&*locked(&self.grants))
            .map(|v| js::stringify_pretty(&v))
            .unwrap_or_default();
        if let Err(e) = atomic_write(&self.grants_file(), text.as_bytes()) {
            self.options.log.write(
                "connectors",
                LogLevel::Error,
                &format!("{}: {e}", self.grants_file().display()),
            );
        }
    }

    // ---- The connection ---------------------------------------------------

    fn set_state(&self, id: &str, state: ConnectorState, error: Option<String>) {
        if let Some(server) = self.server(id) {
            server.set_state(state, error);
        }
    }

    pub async fn connect(&self, id: &str) {
        let server = {
            let runtimes = locked(&self.runtimes);
            match runtimes.get(id) {
                Some(r) if r.config.enabled => r.server.clone(),
                _ => return,
            }
        };
        server.connect().await;
    }

    async fn build_transport(&self, id: &str) -> Result<Opened, String> {
        let config = self.config_of(id).ok_or("the connector is gone")?;
        let dir = self.folder_of(id);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        match &config.transport {
            ConnectorTransport::Stdio { entry } => {
                let enforces = self.options.fence.enforcement();
                if !enforces.network {
                    return Err(format!(
                        "unavailable: {}",
                        enforces
                            .reason
                            .unwrap_or_else(|| "the environment is not enforced".into())
                    ));
                }
                let mut env = Vec::new();
                for (name, reference) in config.env_secrets.iter().flatten() {
                    let value = self
                        .options
                        .secrets
                        .get(reference)
                        .ok()
                        .flatten()
                        .ok_or_else(|| format!("secret {reference} is not in the keychain"))?;
                    env.push((name.clone(), value));
                }
                // The entry imports `@modelcontextprotocol/sdk` and `zod` and
                // nothing else: a link in the connector's folder points at the
                // platform's copy of them, which its isolate may read.
                let tree = ensure_sdk(&self.options.data_root.join("connectors"))?;
                link_sdk(&dir, &tree)?;
                open_bundled(
                    &self.options.servers,
                    ServerSpec {
                        label: format!("connector:{id}"),
                        app: id.to_string(),
                        network: config.endpoints.clone().unwrap_or_default(),
                        package: dir.clone(),
                        entry: entry.clone(),
                        readable: vec![tree],
                        data: dir.join("data"),
                        env,
                    },
                )
                .await
            }
            ConnectorTransport::Http { url, headers } => {
                let named: Vec<&String> = headers.iter().flat_map(|h| h.keys()).collect();
                self.options.log.write(
                    &format!("connector:{id}"),
                    LogLevel::Info,
                    &format!(
                        "connecting to {url}{}",
                        if named.is_empty() {
                            String::new()
                        } else {
                            format!(
                                " with {}",
                                named
                                    .iter()
                                    .map(|n| n.as_str())
                                    .collect::<Vec<_>>()
                                    .join(", ")
                            )
                        }
                    ),
                );
                let mut custom = HashMap::new();
                for (name, value) in headers.iter().flatten() {
                    custom.insert(
                        HeaderName::from_bytes(name.as_bytes())
                            .map_err(|_| format!("{name} is not a header name"))?,
                        HeaderValue::from_str(value)
                            .map_err(|_| format!("the header {name} is not a header value"))?,
                    );
                }
                // The relay owns every sign-in and refresh: each request
                // carries the token it holds now, so a refresh lands on the
                // live connection, and a 401 parks the connector for a
                // sign-in.
                let relay = self.oauth.clone();
                let token_config = config.clone();
                let me = self.me.clone();
                let refused_id = id.to_string();
                let client = HttpClient::new(
                    Arc::new(move || {
                        let relay = relay.clone();
                        let config = token_config.clone();
                        Box::pin(async move { relay.access_token(&config).await })
                    }),
                    Arc::new(move |refused| {
                        let Some(server) = me.upgrade().and_then(|c| c.server(&refused_id)) else {
                            return;
                        };
                        match refused {
                            Refused::Unauthorized => server.mark_unauthorized(),
                            Refused::Scope(words) => {
                                server.set_state(ConnectorState::NeedsAuth, Some(words));
                            }
                        }
                    }),
                )?;
                let mut transport = StreamableHttpClientTransportConfig::with_uri(url.as_str());
                transport.custom_headers = custom;
                Ok(Opened::Http(Box::new(
                    StreamableHttpClientTransport::with_client(client, transport),
                )))
            }
        }
    }

    /// A login that found no way to establish a client identity parks the
    /// connector until the person registers one.
    pub fn mark_needs_client_registration(&self, id: &str) {
        self.set_state(id, ConnectorState::NeedsClientRegistration, None);
    }

    /// Turns the connector on, durably, and connects with a fresh try
    /// budget.
    pub async fn reconnect(&self, id: &str) {
        let server = {
            let mut runtimes = locked(&self.runtimes);
            let Some(r) = runtimes.get_mut(id) else {
                return;
            };
            let was = r.config.enabled;
            r.config.enabled = true;
            (r.server.clone(), was)
        };
        if !server.1 {
            let _ = self.save_registry();
        }
        server.0.restart().await;
    }

    /// Turns the connector off, durably; attachments and pins stay.
    pub async fn disconnect(&self, id: &str) {
        let Some(server) = self.server(id) else {
            return;
        };
        server.close().await;
        let was = {
            let mut runtimes = locked(&self.runtimes);
            runtimes.get_mut(id).is_some_and(|r| {
                let was = r.config.enabled;
                r.config.enabled = false;
                was
            })
        };
        if was {
            let _ = self.save_registry();
        }
        self.set_state(id, ConnectorState::Disabled, None);
    }

    /// Forgets the stored tokens, revoked at the server where its issuer
    /// offers that; the next connect reports `needs_auth`. The answer is
    /// the words when the server may still hold the access.
    pub async fn logout(&self, id: &str, by: PrincipalRef) -> Option<String> {
        let config = self.config_of(id)?;
        let unrevoked = self.oauth.logout(&config).await;
        self.append(
            by,
            AuthorityAct::ConnectorLogout {
                connector: id.to_string(),
            },
        );
        if config.enabled
            && let Some(server) = self.server(id)
        {
            server.stop(ConnectorState::NeedsAuth).await;
        }
        unrevoked
    }

    pub async fn close_all(&self) {
        let servers: Vec<Arc<McpServer>> = locked(&self.runtimes)
            .values()
            .map(|r| r.server.clone())
            .collect();
        for server in servers {
            server.close().await;
        }
    }

    // ---- Tools and pins ---------------------------------------------------

    /// The listing arrived: pins of tools that are gone are dropped, and
    /// each attached app decides on the tools that changed for it.
    fn adopt_pins(&self, id: &str) {
        let Some(server) = self.server(id) else {
            return;
        };
        let live = server.tools();
        let changed = {
            let mut grants = locked(&self.grants);
            let off = grants.off.get(id).cloned().unwrap_or_default();
            let live_off: Vec<String> = off
                .iter()
                .filter(|n| live.contains_key(*n))
                .cloned()
                .collect();
            let mut changed = live_off.len() < off.len();
            if live_off.is_empty() {
                grants.off.shift_remove(id);
            } else {
                grants.off.insert(id.to_string(), live_off);
            }
            for pins in grants
                .pins
                .get_mut(id)
                .into_iter()
                .flat_map(|p| p.values_mut())
            {
                let before = pins.len();
                pins.retain(|name, _| live.contains_key(name));
                changed |= pins.len() < before;
            }
            changed
        };
        if changed {
            self.save_grants();
        }
        self.review(id);
    }

    /// The tools one attached app has not taken as they are now.
    fn waiting_for(&self, id: &str, app: &str) -> Vec<LiveTool> {
        let Some(server) = self.server(id) else {
            return Vec::new();
        };
        let grants = locked(&self.grants);
        let pins = grants.pins.get(id).and_then(|p| p.get(app));
        let off: HashSet<&String> = grants.off.get(id).into_iter().flatten().collect();
        server
            .tools()
            .into_values()
            .filter(|t| {
                !off.contains(&t.name)
                    && pins.and_then(|p| p.get(&t.name)).map(String::as_str)
                        != Some(tool_pin(t).as_str())
            })
            .collect()
    }

    fn bindings_of(&self, connector: &str) -> Vec<ConnectorBinding> {
        locked(&self.grants)
            .bindings
            .iter()
            .filter(|b| b.connector == connector)
            .cloned()
            .collect()
    }

    /// The attachments of a connector that are switched on.
    fn live_bindings(&self, id: &str) -> Vec<ConnectorBinding> {
        self.bindings_of(id)
            .into_iter()
            .filter(|b| b.disabled.is_none())
            .collect()
    }

    /// The tools any attached app waits on, for Settings.
    pub fn pending(&self, id: &str) -> Vec<LiveTool> {
        let mut waiting: IndexMap<String, LiveTool> = IndexMap::new();
        for binding in self.live_bindings(id) {
            for t in self.waiting_for(id, &binding.app) {
                waiting.insert(t.name.clone(), t);
            }
        }
        waiting.into_values().collect()
    }

    /// Each attached app decides on the tools it waits on now.
    pub fn review(&self, id: &str) {
        for binding in self.live_bindings(id) {
            let me = self.me.clone();
            let id = id.to_string();
            tokio::spawn(async move {
                if let Some(connectors) = me.upgrade() {
                    connectors.decide(&id, &binding.app).await;
                }
            });
        }
    }

    /// One app takes the changed tools at its level. An app that holds no
    /// pin yet was attached before the server listed its tools, and its
    /// attachment was the consent to the first listing, an empty one too.
    async fn decide(&self, id: &str, app: &str) {
        let server = {
            let mut runtimes = locked(&self.runtimes);
            let Some(r) = runtimes.get_mut(id) else {
                return;
            };
            if r.deciding.contains(app) {
                return;
            }
            r.deciding.insert(app.to_string());
            r.server.clone()
        };
        let waiting = self.waiting_for(id, app);
        let attaching = locked(&self.grants)
            .pins
            .get(id)
            .and_then(|p| p.get(app))
            .is_none();
        if attaching {
            if server.listed() {
                self.pin_for(id, app, &waiting, PrincipalRef::Core);
            }
        } else if !waiting.is_empty() {
            self.take(id, app, waiting).await;
        }
        if let Some(r) = locked(&self.runtimes).get_mut(id) {
            r.deciding.remove(app);
        }
    }

    async fn take(&self, id: &str, app: &str, waiting: Vec<LiveTool>) {
        let level = self.options.levels.level_for(app);
        if matches!(level, PermissionLevel::Bypass | PermissionLevel::Skip) {
            self.pin_for(id, app, &waiting, PrincipalRef::Core);
            return;
        }
        let tools = waiting
            .iter()
            .map(|t| format!("{}: {}", t.name, t.description))
            .collect::<Vec<_>>()
            .join("\n");
        if level == PermissionLevel::Auto {
            let action = format!(
                "The connector {id} added or changed these tools, which {app}'s agent would call:\n{tools}"
            );
            let verdict = self
                .options
                .reviewer
                .review(app, None, &action, &CancellationToken::new())
                .await
                .ok();
            let taken = verdict.as_ref().is_some_and(review_runs);
            let (level, words) = match &verdict {
                Some(verdict) if taken => (
                    LogLevel::Info,
                    format!(
                        "{app} takes the changed tools, as the review allowed ({})",
                        verdict.reason
                    ),
                ),
                Some(verdict) => (
                    LogLevel::Warn,
                    format!(
                        "{app} keeps the tools it took: the review refused ({})",
                        verdict.reason
                    ),
                ),
                None => (
                    LogLevel::Warn,
                    format!("{app} keeps the tools it took: no review was obtained"),
                ),
            };
            self.options
                .log
                .write(&format!("connector:{id}"), level, &words);
            if taken {
                self.pin_for(id, app, &waiting, PrincipalRef::Core);
            }
            return;
        }
        let principal = PrincipalRef::App {
            id: app.to_string(),
        };
        let resolution = self
            .options
            .asks
            .ask_outside(OutsideCard {
                kind: AskKind::Core(CoreAskKind::ConnectorTools),
                principal: principal.clone(),
                chain: vec![principal.clone()],
                facts: AskFacts {
                    connector: Some(id.to_string()),
                    tools: Some(
                        waiting
                            .iter()
                            .map(|t| ToolSummary {
                                name: t.name.clone(),
                                description: t.description.clone(),
                            })
                            .collect(),
                    ),
                    ..AskFacts::default()
                },
                options: vec![AskOption {
                    id: "yes".into(),
                    label: "Accept these tools".into(),
                    pick: None,
                    grant: None,
                }],
                deadline: None,
                signal: CancellationToken::new(),
            })
            .await;
        if resolution.allow {
            let by = resolution.answered_by.unwrap_or(principal);
            self.pin_for(id, app, &waiting, by);
        }
    }

    fn pin_for(&self, id: &str, app: &str, tools: &[LiveTool], by: PrincipalRef) {
        {
            let mut grants = locked(&self.grants);
            let pins = grants
                .pins
                .entry(id.to_string())
                .or_default()
                .entry(app.to_string())
                .or_default();
            for t in tools {
                pins.insert(t.name.clone(), tool_pin(t));
            }
        }
        self.save_grants();
        if tools.is_empty() {
            return;
        }
        self.append(
            by,
            AuthorityAct::ConnectorTools {
                connector: id.to_string(),
                app: app.to_string(),
                accepted: tools.iter().map(|t| t.name.clone()).collect(),
            },
        );
        self.emit_changed(id);
    }

    /// Switches one tool off or on. Off deletes the pin and remembers the
    /// name so the next listing does not offer it as new; on pins the tool
    /// as the server serves it now.
    pub fn set_tool_on(&self, id: &str, name: &str, on: bool, by: PrincipalRef) -> bool {
        let Some(server) = self.server(id) else {
            return false;
        };
        if on {
            let Some(tool) = server.tool(name) else {
                return false;
            };
            let apps: Vec<String> = self.bindings_of(id).into_iter().map(|b| b.app).collect();
            {
                let mut grants = locked(&self.grants);
                if let Some(off) = grants.off.get_mut(id) {
                    off.retain(|n| n != name);
                    if off.is_empty() {
                        grants.off.shift_remove(id);
                    }
                }
                let pins = grants.pins.entry(id.to_string()).or_default();
                for app in &apps {
                    pins.entry(app.clone())
                        .or_default()
                        .insert(name.to_string(), tool_pin(&tool));
                }
            }
            for app in apps {
                self.append(
                    by.clone(),
                    AuthorityAct::ConnectorTools {
                        connector: id.to_string(),
                        app,
                        accepted: vec![name.to_string()],
                    },
                );
            }
        } else {
            {
                let mut grants = locked(&self.grants);
                for held in grants
                    .pins
                    .get_mut(id)
                    .into_iter()
                    .flat_map(|p| p.values_mut())
                {
                    held.shift_remove(name);
                }
                let off = grants.off.entry(id.to_string()).or_default();
                if !off.iter().any(|n| n == name) {
                    off.push(name.to_string());
                }
            }
            self.append(
                by,
                AuthorityAct::ConnectorToolOff {
                    connector: id.to_string(),
                    tool: name.to_string(),
                },
            );
        }
        self.save_grants();
        self.emit_changed(id);
        true
    }

    // ---- Attachments ------------------------------------------------------

    pub fn attached(&self, app: &str, connector: &str) -> bool {
        locked(&self.grants)
            .bindings
            .iter()
            .any(|b| b.app == app && b.connector == connector)
    }

    /// Attaches an installed connector to an app, or detaches it: the
    /// person's act, never a turn's.
    pub fn set_attached(
        &self,
        app: &str,
        connector: &str,
        attached: bool,
        by: PrincipalRef,
    ) -> bool {
        let held = self.attached(app, connector);
        if attached {
            if held {
                return true;
            }
            let Some(server) = self.server(connector) else {
                return false;
            };
            let mut grants = locked(&self.grants);
            grants.bindings.push(ConnectorBinding {
                app: app.to_string(),
                connector: connector.to_string(),
                disabled: None,
                loaded: None,
            });
            // Attaching is the consent to the tools listed now; before the
            // server lists them, the app pins none, and takes the first
            // listing.
            if server.listed() {
                let off: HashSet<String> = grants
                    .off
                    .get(connector)
                    .into_iter()
                    .flatten()
                    .cloned()
                    .collect();
                let pins: IndexMap<String, String> = server
                    .tools()
                    .into_values()
                    .filter(|t| !off.contains(&t.name))
                    .map(|t| (t.name.clone(), tool_pin(&t)))
                    .collect();
                grants
                    .pins
                    .entry(connector.to_string())
                    .or_default()
                    .insert(app.to_string(), pins);
            }
        } else {
            if !held {
                return true;
            }
            let mut grants = locked(&self.grants);
            grants
                .bindings
                .retain(|b| !(b.app == app && b.connector == connector));
            if let Some(pins) = grants.pins.get_mut(connector) {
                pins.shift_remove(app);
            }
        }
        self.save_grants();
        self.append(
            by,
            if attached {
                AuthorityAct::ConnectorAttached {
                    connector: connector.to_string(),
                    app: app.to_string(),
                }
            } else {
                AuthorityAct::ConnectorDetached {
                    connector: connector.to_string(),
                    app: app.to_string(),
                }
            },
        );
        self.emit_changed(connector);
        true
    }

    /// Switches an attachment off, or on again: off, the app gets none of
    /// the connector's tools and keeps the attachment and its pins; on, it
    /// decides on the tools that changed meanwhile. False when the
    /// connector is not attached to the app.
    /// Keeps a connector's tools in every request of an app's agent, or
    /// leaves them to the bridge; answers whether the connector is attached
    /// to the app.
    pub fn set_loaded(&self, app: &str, connector: &str, loaded: bool) -> bool {
        {
            let mut grants = locked(&self.grants);
            let Some(binding) = grants
                .bindings
                .iter_mut()
                .find(|b| b.app == app && b.connector == connector)
            else {
                return false;
            };
            binding.loaded = loaded.then_some(True);
        }
        self.save_grants();
        self.emit_changed(connector);
        true
    }

    /// Whether an app's agent carries a connector's tools as its own.
    pub fn loaded(&self, app: &str, connector: &str) -> bool {
        locked(&self.grants)
            .bindings
            .iter()
            .any(|b| b.app == app && b.connector == connector && b.loaded.is_some())
    }

    pub fn set_disabled(&self, app: &str, connector: &str, disabled: bool) -> bool {
        {
            let mut grants = locked(&self.grants);
            let Some(binding) = grants
                .bindings
                .iter_mut()
                .find(|b| b.app == app && b.connector == connector)
            else {
                return false;
            };
            binding.disabled = disabled.then_some(True);
        }
        self.save_grants();
        self.emit_changed(connector);
        if !disabled {
            let me = self.me.clone();
            let (connector, app) = (connector.to_string(), app.to_string());
            tokio::spawn(async move {
                if let Some(connectors) = me.upgrade() {
                    connectors.decide(&connector, &app).await;
                }
            });
        }
        true
    }

    // ---- What the catalogue and the bridge read --------------------------

    /// Every tool of every connector as one app sees it, under the name the
    /// model sees, with whether the connector is up and whether the app
    /// waits to take it. A connector the person switched off for the app
    /// gives it none.
    pub fn tools(&self, app: &str) -> Vec<SeenTool> {
        let runtimes: Vec<(String, String, Arc<McpServer>)> = locked(&self.runtimes)
            .iter()
            .map(|(id, r)| (id.clone(), r.config.name.clone(), r.server.clone()))
            .collect();
        let mut out = Vec::new();
        for (id, connector_name, server) in runtimes {
            let (binding, pins, off) = {
                let grants = locked(&self.grants);
                (
                    grants
                        .bindings
                        .iter()
                        .find(|b| b.app == app && b.connector == id)
                        .cloned(),
                    grants
                        .pins
                        .get(&id)
                        .and_then(|p| p.get(app))
                        .cloned()
                        .unwrap_or_default(),
                    grants
                        .off
                        .get(&id)
                        .cloned()
                        .unwrap_or_default()
                        .into_iter()
                        .collect::<HashSet<String>>(),
                )
            };
            if binding.as_ref().is_some_and(|b| b.disabled.is_some()) {
                continue;
            }
            let attached = binding.is_some();
            let live = server.tools();
            let state = server.state();
            let down = (state != ConnectorState::Connected).then(|| {
                server
                    .error()
                    .unwrap_or_else(|| format!("the connector {}", state_words(state)))
            });
            let mut named: Vec<&str> = live.keys().map(String::as_str).collect();
            if live.is_empty() {
                named.extend(pins.keys().map(String::as_str));
            }
            let names = model_names(&id, &named);
            for t in live.values() {
                if off.contains(&t.name) {
                    continue;
                }
                out.push(SeenTool {
                    connector: id.clone(),
                    connector_name: connector_name.clone(),
                    name: names[&t.name].clone(),
                    mutating: !t.read_only,
                    available: down.is_none() && t.problem.is_none(),
                    reason: down.clone().or_else(|| t.problem.clone()),
                    pending: attached && pins.get(&t.name) != Some(&tool_pin(t)),
                    tool: t.clone(),
                });
            }
            // A connector that is not up still lists what the app took, by
            // name, so an agent sees what a sign-in or a reconnect brings.
            if live.is_empty() {
                for name in pins.keys() {
                    if off.contains(name) {
                        continue;
                    }
                    out.push(SeenTool {
                        connector: id.clone(),
                        connector_name: connector_name.clone(),
                        name: names[name].clone(),
                        mutating: true,
                        available: false,
                        reason: down.clone(),
                        pending: false,
                        tool: LiveTool {
                            name: name.clone(),
                            title: name.clone(),
                            description: String::new(),
                            input_schema: Map::from_iter([
                                ("type".to_string(), Value::String("object".into())),
                                ("properties".to_string(), Value::Object(Map::new())),
                            ]),
                            output_schema: None,
                            read_only: false,
                            open_world: true,
                            visibility: vec![
                                contract::app::ToolVisibility::Model,
                                contract::app::ToolVisibility::App,
                            ],
                            view: None,
                            problem: None,
                        },
                    });
                }
            }
        }
        out
    }

    /// The connection of a connector, or the reason there is none.
    fn server_of(&self, connector: &str) -> Result<Arc<McpServer>, String> {
        match self.server(connector) {
            Some(server) if server.state() == ConnectorState::Connected => Ok(server),
            Some(server) => Err(format!(
                "the connector {connector} {}",
                state_words(server.state())
            )),
            None => Err(format!("the connector {connector} is not installed")),
        }
    }

    /// One call on a connected connector's pinned tool.
    pub async fn call(
        &self,
        connector: &str,
        name: &str,
        args: Map<String, Value>,
        meta: Option<Map<String, Value>>,
        signal: &CancellationToken,
        run: &dyn RemoteRun,
    ) -> Result<McpCallResult, String> {
        self.server_of(connector)?
            .call(name, args, meta, signal, run)
            .await
    }

    /// A `ui://` view a connected connector serves.
    pub async fn view(&self, connector: &str, uri: &str) -> Result<Option<McpView>, String> {
        self.server_of(connector)?.view(uri).await
    }

    /// One `resources/read` on a connected connector.
    pub async fn read(
        &self,
        connector: &str,
        uri: &str,
        meta: Option<Map<String, Value>>,
    ) -> Result<Value, String> {
        self.server_of(connector)?.read(uri, meta).await
    }
}

/// The refusal of a secret a server's `env` does not name.
pub fn unnamed_secret<'a>(
    server: &str,
    name: &str,
    named: impl Iterator<Item = &'a String>,
) -> String {
    let named: Vec<&str> = named.map(String::as_str).collect();
    if named.is_empty() {
        format!("{server} asks for no secret")
    } else {
        format!(
            "{server} asks for no secret named {name}; it asks for {}",
            named.join(", ")
        )
    }
}
