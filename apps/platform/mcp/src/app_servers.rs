//! An app's own MCP servers: the entries of its manifest's `mcp`, held
//! connected while the app is enabled and runnable, and started again when
//! its revision moves. A bundled entry runs in an isolate of the JS host:
//! its package folder to read, its data folder to write, which is also its
//! home folder, the hosts its manifest names as its network, and the
//! secrets its `env` names, each read from the app's keychain. A remote
//! entry is reached at its address, with the token of the app's sign-in at
//! its issuer: a server that refuses for want of one waits until the
//! person signs the app in, through the app's own sign-ins, with the
//! endpoints its entry names or else those its discovery finds, which
//! reach only the hosts of those endpoints. The
//! servers' tools, `ui://` views and resources are the app's. The app
//! takes the tools each of its servers first lists once it is enabled; a
//! tool that is new or changed later waits until the app takes it at its
//! level, as a connector's does. `app-servers.json` keeps each remote
//! server's issuer and the tools the app took from each server, both by
//! the server's address or entry, so an update that moves an entry in
//! `mcp` moves neither a token nor a pin to another server.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, Weak};

use apps::catalogue::Catalogue;
use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::secrets::KeychainStore;
use consent::asks::Asks;
use consent::reviewer::Reviewer;
use contract::app::{Manifest, McpServerDeclaration, RemoteMcpServer};
use contract::authority::AuthorityAct;
use contract::connectors::{AppServerInfo, ConnectorState, SecretSlot};
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use fence::Fence;
use jshost::channel::AppCard;
use jshost::logins::{LoginAsk, LoginCaller, Logins};
use jshost::servers::{ServerSpec, Servers};
use ports::policy::{OutsideCard, Resolution};
use ports::tools::RemoteRun;
use ports::{Log, LogLevel};
use rmcp::transport::StreamableHttpClientTransport;
use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use tokio_util::sync::CancellationToken;
use toolkit::files::atomic_write;
use toolkit::locked;

use crate::changed::{Change, Deciders, summaries, take_changed};
use crate::connectors::{Emit, tool_pin, unnamed_secret};
use crate::oauth::logins::AppLogins;
use crate::oauth::relay::{discovered, is_local};
use crate::server::{BoxFuture, LiveTool, McpCallResult, McpServer, McpServerOptions, McpView};
use crate::transport::{HttpClient, Opened, Refused, open_bundled};

/// Where a remote server signed the app in: the issuer, and the hosts of
/// its endpoints, the only ones the sign-in and its refresh reach.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct SignedIn {
    issuer: String,
    hosts: Vec<String>,
}

/// What `app-servers.json` keeps, each by the key of its server.
#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
struct Kept {
    /// Where each remote server signed in.
    #[serde(default)]
    issuers: BTreeMap<String, SignedIn>,
    /// The tools the app took from each server that listed its tools: tool
    /// name, then the pin of the tool as the app took it.
    #[serde(default)]
    pins: BTreeMap<String, BTreeMap<String, String>>,
}

/// The hosts of a sign-in's endpoints as `environment.network` names one:
/// the host, with its port where the address names one.
fn hosts_of_endpoints(endpoints: &[Option<&String>]) -> Vec<String> {
    let mut hosts: Vec<String> = Vec::new();
    for endpoint in endpoints.iter().flatten() {
        let Ok(url) = url::Url::parse(endpoint) else {
            continue;
        };
        let Some(host) = url.host_str() else {
            continue;
        };
        let named = match url.port() {
            Some(port) => format!("{host}:{port}"),
            None => host.to_string(),
        };
        if !hosts.contains(&named) {
            hosts.push(named);
        }
    }
    hosts
}

/// The words a server is named by: its address or its entry.
fn server_words(declaration: &McpServerDeclaration) -> String {
    match declaration {
        McpServerDeclaration::Remote(remote) => remote.url.clone(),
        McpServerDeclaration::Bundled(bundled) => bundled.entry.clone(),
    }
}

/// The key of an app's server in `app-servers.json`: the app, and the
/// server's address or entry.
fn server_key(app: &str, words: &str) -> String {
    format!("{app}/{words}")
}

/// A sign-in card of an app's server, raised outside any conversation.
struct OutsideAsk {
    asks: Arc<Asks>,
    app: String,
}

impl LoginAsk for OutsideAsk {
    fn ask(
        &self,
        card: AppCard,
        signal: CancellationToken,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Resolution> + Send + '_>> {
        let principal = PrincipalRef::App {
            id: self.app.clone(),
        };
        Box::pin(self.asks.ask_outside(OutsideCard {
            kind: card.kind,
            principal: principal.clone(),
            chain: vec![principal],
            facts: card.facts,
            options: card.options,
            deadline: card.deadline,
            signal,
        }))
    }
}

struct Held {
    revision: String,
    servers: Vec<Arc<McpServer>>,
    /// The servers that run from an entry of the package.
    bundled: HashSet<usize>,
}

pub struct AppServersOptions {
    pub catalogue: Arc<Catalogue>,
    pub fence: Arc<Fence>,
    pub servers: Arc<Servers>,
    /// The apps' keychain, which holds the secrets a bundled entry names.
    pub secrets: Arc<KeychainStore>,
    pub app_data_dir: PathBuf,
    /// `app-servers.json`.
    pub file: PathBuf,
    /// The apps' sign-ins, which hold the remote servers' tokens.
    pub logins: Arc<AppLogins>,
    pub asks: Arc<Asks>,
    pub levels: Arc<LevelStore>,
    /// The reviewer of acts outside any conversation, for Auto.
    pub reviewer: Arc<Reviewer>,
    pub authority: Arc<AuthorityLog>,
    pub emit: Emit,
    pub log: Arc<dyn Log>,
}

pub struct AppServers {
    options: AppServersOptions,
    held: Mutex<HashMap<String, Held>>,
    kept: Mutex<Kept>,
    /// The apps that decide on their servers' tools now.
    deciding: Mutex<HashSet<String>>,
    /// Runs one sync at a time, so two changes never start a server twice.
    syncing: tokio::sync::Mutex<()>,
    me: Weak<AppServers>,
}

impl AppServers {
    /// Reads `app-servers.json`; one that does not parse stops the boot
    /// with its path rather than loading as empty and being overwritten.
    pub fn new(options: AppServersOptions) -> Result<Arc<AppServers>, String> {
        let kept = match std::fs::read(&options.file) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map_err(|e| format!("{}: {e}", options.file.display()))?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Kept::default(),
            Err(e) => return Err(format!("{}: {e}", options.file.display())),
        };
        Ok(Arc::new_cyclic(|me| AppServers {
            options,
            held: Mutex::new(HashMap::new()),
            kept: Mutex::new(kept),
            deciding: Mutex::new(HashSet::new()),
            syncing: tokio::sync::Mutex::new(()),
            me: me.clone(),
        }))
    }

    fn save(&self) {
        let text = serde_json::to_string_pretty(&*locked(&self.kept)).unwrap_or_default();
        if let Err(e) = atomic_write(&self.options.file, format!("{text}\n").as_bytes()) {
            self.options.log.write(
                "app-servers",
                LogLevel::Error,
                &format!("{}: {e}", self.options.file.display()),
            );
        }
    }

    /// The app's record changed for the window: its servers' tools or
    /// state moved.
    fn emit_changed(&self, app: &str) {
        if let Some(record) = self.options.catalogue.record(app) {
            (self.options.emit)(PlatformEvent::AppChanged {
                id: record.id,
                state: record.state,
                available: record.available,
                reason: record.reason,
            });
        }
    }

    /// Holds the servers of every enabled, runnable app that names `mcp`,
    /// at its revision, and stops the rest.
    pub async fn ensure(&self) {
        let _one = self.syncing.lock().await;
        let catalogue = &self.options.catalogue;
        let wanted: HashMap<String, String> = catalogue
            .records()
            .into_iter()
            .filter(|r| r.manifest.mcp.is_some() && catalogue.runnable(&r.id).is_none())
            .map(|r| (r.id, r.revision))
            .collect();
        let stale: Vec<String> = locked(&self.held)
            .iter()
            .filter(|(app, held)| wanted.get(*app) != Some(&held.revision))
            .map(|(app, _)| app.clone())
            .collect();
        for app in stale {
            self.stop(&app).await;
        }
        for (app, revision) in wanted {
            if locked(&self.held).contains_key(&app) {
                continue;
            }
            let Some(declarations) = catalogue.manifest(&app).and_then(|m| m.mcp) else {
                continue;
            };
            let servers: Vec<Arc<McpServer>> = declarations
                .iter()
                .enumerate()
                .map(|(index, declaration)| self.server_for(&app, index, declaration.clone()))
                .collect();
            let bundled = declarations
                .iter()
                .enumerate()
                .filter(|(_, d)| matches!(d, McpServerDeclaration::Bundled(_)))
                .map(|(i, _)| i)
                .collect();
            locked(&self.held).insert(
                app,
                Held {
                    revision,
                    servers: servers.clone(),
                    bundled,
                },
            );
            for server in servers {
                tokio::spawn(async move { server.connect().await });
            }
        }
    }

    fn server_for(
        &self,
        app: &str,
        index: usize,
        declaration: McpServerDeclaration,
    ) -> Arc<McpServer> {
        let (opener, changer, lister) = (self.me.clone(), self.me.clone(), self.me.clone());
        let (opened, changed, listed) = (app.to_string(), app.to_string(), app.to_string());
        McpServer::new(
            McpServerOptions {
                label: format!("app:{app}"),
                log: self.options.log.clone(),
                open: Box::new(move || {
                    let me = opener.clone();
                    let app = opened.clone();
                    let declaration = declaration.clone();
                    Box::pin(async move {
                        let servers = me.upgrade().ok_or("the app servers closed")?;
                        servers.open(&app, index, &declaration).await
                    })
                }),
                changed: Some(Box::new(move || {
                    if let Some(servers) = changer.upgrade() {
                        servers.emit_changed(&changed);
                    }
                })),
                listed: Some(Box::new(move || -> BoxFuture<'static, ()> {
                    let me = lister.clone();
                    let app = listed.clone();
                    Box::pin(async move {
                        if let Some(servers) = me.upgrade() {
                            servers.adopt(&app, index);
                        }
                    })
                })),
            },
            ConnectorState::Connecting,
        )
    }

    /// A remote server's transport: each request carries the token the
    /// app's sign-in at the server's issuer holds now, and a refusal for
    /// want of one parks the server until a sign-in.
    fn open_remote(
        &self,
        app: &str,
        index: usize,
        remote: &RemoteMcpServer,
    ) -> Result<Opened, String> {
        let logins = self.options.logins.clone();
        let signed_in = locked(&self.kept)
            .issuers
            .get(&server_key(app, &remote.url))
            .cloned();
        let owner = app.to_string();
        let me = self.me.clone();
        let refused_app = app.to_string();
        let client = HttpClient::new(
            Arc::new(move || {
                let logins = logins.clone();
                let signed_in = signed_in.clone();
                let app = owner.clone();
                Box::pin(async move {
                    let signed_in = signed_in?;
                    logins
                        .token(&app, &signed_in.hosts, &signed_in.issuer)
                        .await
                })
            }),
            Arc::new(move |refused| {
                let Some(server) = me
                    .upgrade()
                    .and_then(|s| s.servers_of(&refused_app).get(index).cloned())
                else {
                    return;
                };
                match refused {
                    Refused::Unauthorized => server.mark_unauthorized(),
                    Refused::Scope(words) => {
                        server.set_state(ConnectorState::NeedsAuth, Some(words))
                    }
                }
            }),
        )?;
        Ok(Opened::Http(Box::new(
            StreamableHttpClientTransport::with_client(
                client,
                StreamableHttpClientTransportConfig::with_uri(remote.url.as_str()),
            ),
        )))
    }

    /// The hosts the app's manifest names as its network.
    fn hosts_of(&self, app: &str) -> Vec<String> {
        self.options
            .catalogue
            .manifest(app)
            .and_then(|m| m.environment)
            .and_then(|e| e.network)
            .unwrap_or_default()
            .into_iter()
            .map(|h| h.0)
            .collect()
    }

    async fn open(
        &self,
        app: &str,
        index: usize,
        declaration: &McpServerDeclaration,
    ) -> Result<Opened, String> {
        let bundled = match declaration {
            McpServerDeclaration::Remote(remote) => return self.open_remote(app, index, remote),
            McpServerDeclaration::Bundled(bundled) => bundled,
        };
        let catalogue = &self.options.catalogue;
        let enforces = self.options.fence.enforcement();
        if !enforces.network {
            return Err(format!(
                "unavailable: {}",
                enforces
                    .reason
                    .unwrap_or_else(|| "the environment is not enforced".into())
            ));
        }
        let mut env = vec![
            ("HOME".to_string(), "/home".to_string()),
            ("USERPROFILE".to_string(), "/home".to_string()),
        ];
        for name in bundled.env.iter().flatten() {
            let value = self
                .options
                .secrets
                .get(&format!("app:{app}/secret/{name}"))
                .ok()
                .flatten()
                .ok_or_else(|| format!("unavailable: the secret {name} is not set"))?;
            env.push((name.clone(), value));
        }
        let package = catalogue
            .dir_of(app)
            .ok_or_else(|| format!("{app} is not installed"))?;
        let network = self.hosts_of(app);
        open_bundled(
            &self.options.servers,
            ServerSpec {
                label: format!("app:{app}"),
                app: app.to_string(),
                network,
                package,
                entry: bundled.entry.clone(),
                readable: Vec::new(),
                data: self.options.app_data_dir.join(app),
                env,
            },
        )
        .await
    }

    /// The secrets an app's bundled servers name, each with whether the
    /// keychain holds it; none for an app that is not installed.
    pub fn secret_slots(&self, app: &str) -> Option<Vec<SecretSlot>> {
        let manifest = self.options.catalogue.manifest(app)?;
        Some(
            secret_names(&manifest)
                .into_iter()
                .map(|name| SecretSlot {
                    set: matches!(
                        self.options
                            .secrets
                            .get(&format!("app:{app}/secret/{name}")),
                        Ok(Some(_))
                    ),
                    name,
                })
                .collect(),
        )
    }

    /// Keeps values for secrets an app's bundled servers name, in the
    /// app's keychain, and starts its servers again with them.
    pub async fn set_secrets(&self, app: &str, values: &[(String, String)]) -> Result<(), String> {
        let manifest = self
            .options
            .catalogue
            .manifest(app)
            .ok_or_else(|| format!("no app \"{app}\""))?;
        let named = secret_names(&manifest);
        for (name, _) in values {
            if !named.contains(name) {
                return Err(unnamed_secret(&manifest.name, name, named.iter()));
            }
        }
        for (name, value) in values {
            self.options
                .secrets
                .set(&format!("app:{app}/secret/{name}"), value)
                .map_err(|e| e.to_string())?;
        }
        self.stop(app).await;
        self.ensure().await;
        Ok(())
    }

    /// Stops an app's servers until the next sync wants them.
    pub async fn stop(&self, app: &str) {
        let Some(held) = locked(&self.held).remove(app) else {
            return;
        };
        for server in held.servers {
            server.close().await;
        }
    }

    pub async fn close_all(&self) {
        let apps: Vec<String> = locked(&self.held).keys().cloned().collect();
        for app in apps {
            self.stop(&app).await;
        }
    }

    /// Forgets what the file keeps of an app the catalogue holds no more.
    pub fn forget(&self, app: &str) {
        let prefix = format!("{app}/");
        {
            let mut kept = locked(&self.kept);
            kept.pins.retain(|key, _| !key.starts_with(&prefix));
            kept.issuers.retain(|key, _| !key.starts_with(&prefix));
        }
        self.save();
    }

    // ---- The tools the app took -------------------------------------------

    /// The key of each server of the app, by index.
    fn keys_of(&self, app: &str) -> Vec<String> {
        self.options
            .catalogue
            .manifest(app)
            .and_then(|m| m.mcp)
            .unwrap_or_default()
            .iter()
            .map(|declaration| server_key(app, &server_words(declaration)))
            .collect()
    }

    /// The tools the app's servers list now that the app has not taken as
    /// they are, each with the index of its server. Nothing of a server
    /// waits until the app holds that server's first listing.
    fn waiting(&self, app: &str) -> Vec<(LiveTool, usize)> {
        let keys = self.keys_of(app);
        let tools = self.tools(app);
        let kept = locked(&self.kept);
        tools
            .into_iter()
            .filter(|(t, _, index)| {
                keys.get(*index)
                    .and_then(|key| kept.pins.get(key))
                    .is_some_and(|pins| {
                        pins.get(&t.name).map(String::as_str) != Some(tool_pin(t).as_str())
                    })
            })
            .map(|(t, _, index)| (t, index))
            .collect()
    }

    /// The names of the tools the app waits to take.
    pub fn pending(&self, app: &str) -> HashSet<String> {
        self.waiting(app).into_iter().map(|(t, _)| t.name).collect()
    }

    /// A server listed its tools. The app takes the first listing of each
    /// server as it is, which its enable card, or the review of the update
    /// that named the server, covered; after that, it decides on the tools
    /// that changed on a task of its own, so the server connects while a
    /// card or a review waits.
    fn adopt(&self, app: &str, index: usize) {
        let Some(key) = self.keys_of(app).into_iter().nth(index) else {
            return;
        };
        let listed: Vec<(LiveTool, usize)> = self
            .tools(app)
            .into_iter()
            .filter(|(_, _, i)| *i == index)
            .map(|(t, _, i)| (t, i))
            .collect();
        let first = {
            let mut kept = locked(&self.kept);
            let first = !kept.pins.contains_key(&key);
            if first {
                let pins = listed
                    .iter()
                    .map(|(t, _)| (t.name.clone(), tool_pin(t)))
                    .collect();
                kept.pins.insert(key, pins);
            }
            first
        };
        if first {
            self.pin(app, &listed, PrincipalRef::Core);
        } else {
            let me = self.me.clone();
            let app = app.to_string();
            tokio::spawn(async move {
                if let Some(servers) = me.upgrade() {
                    servers.decide(&app).await;
                }
            });
        }
    }

    /// The app takes the tools it waits on at its level.
    pub async fn decide(&self, app: &str) {
        if !locked(&self.deciding).insert(app.to_string()) {
            return;
        }
        let waiting = self.waiting(app);
        if !waiting.is_empty() {
            self.take(app, waiting).await;
        }
        locked(&self.deciding).remove(app);
    }

    async fn take(&self, app: &str, waiting: Vec<(LiveTool, usize)>) {
        let options = &self.options;
        let servers = self.words_of(app, &waiting).join(", ");
        let deciders = Deciders {
            levels: &options.levels,
            reviewer: &options.reviewer,
            asks: &options.asks,
            log: options.log.as_ref(),
        };
        let change = Change {
            app,
            tools: summaries(waiting.iter().map(|(t, _)| t)),
            changed_by: format!("The MCP server {servers} of {app}"),
            server: servers,
            taken: "its servers' changed tools",
            source: format!("app:{app}"),
        };
        if let Some(by) = take_changed(deciders, change).await {
            self.pin(app, &waiting, by);
        }
    }

    /// The words of the servers that serve these tools, each once.
    fn words_of(&self, app: &str, tools: &[(LiveTool, usize)]) -> Vec<String> {
        let declarations = self
            .options
            .catalogue
            .manifest(app)
            .and_then(|m| m.mcp)
            .unwrap_or_default();
        let mut words: Vec<String> = Vec::new();
        for (_, index) in tools {
            if let Some(declaration) = declarations.get(*index) {
                let named = server_words(declaration);
                if !words.contains(&named) {
                    words.push(named);
                }
            }
        }
        words
    }

    fn pin(&self, app: &str, tools: &[(LiveTool, usize)], by: PrincipalRef) {
        let keys = self.keys_of(app);
        {
            let mut kept = locked(&self.kept);
            for (t, index) in tools {
                if let Some(key) = keys.get(*index) {
                    kept.pins
                        .entry(key.clone())
                        .or_default()
                        .insert(t.name.clone(), tool_pin(t));
                }
            }
        }
        self.save();
        let declarations = self
            .options
            .catalogue
            .manifest(app)
            .and_then(|m| m.mcp)
            .unwrap_or_default();
        for (index, declaration) in declarations.iter().enumerate() {
            let accepted: Vec<String> = tools
                .iter()
                .filter(|(_, i)| *i == index)
                .map(|(t, _)| t.name.clone())
                .collect();
            if accepted.is_empty() {
                continue;
            }
            let act = AuthorityAct::ServerTools {
                app: app.to_string(),
                server: server_words(declaration),
                accepted,
            };
            if let Err(e) = self.options.authority.append(by.clone(), act) {
                self.options.log.write(
                    "app-servers",
                    LogLevel::Error,
                    &format!("an act was not logged: {e}"),
                );
            }
        }
        self.emit_changed(app);
    }

    // ---- The servers on the app's page --------------------------------------

    /// Each server of the app with its state and the tools the app waits
    /// to take; none for an app that is not installed.
    pub fn info(&self, app: &str) -> Option<Vec<AppServerInfo>> {
        let manifest = self.options.catalogue.manifest(app)?;
        let servers = self.servers_of(app);
        let waiting = self.waiting(app);
        Some(
            manifest
                .mcp
                .iter()
                .flatten()
                .enumerate()
                .map(|(index, declaration)| {
                    let server = servers.get(index);
                    AppServerInfo {
                        server: server_words(declaration),
                        state: server.map_or(ConnectorState::Disabled, |s| s.state()),
                        error: server.and_then(|s| s.error()),
                        pending: waiting
                            .iter()
                            .filter(|(_, i)| *i == index)
                            .map(|(t, _)| t.name.clone())
                            .collect(),
                    }
                })
                .collect(),
        )
    }

    /// Signs the app in at the issuer of each remote server that waits for
    /// a sign-in, through the app's own sign-ins, and connects it again;
    /// answers whether each one signed in. The endpoints its entry names
    /// win over the server's discovery.
    pub async fn sign_in(&self, app: &str) -> Result<bool, String> {
        let manifest = self
            .options
            .catalogue
            .manifest(app)
            .ok_or_else(|| format!("no app \"{app}\""))?;
        let servers = self.servers_of(app);
        let mut every = true;
        for (index, declaration) in manifest.mcp.iter().flatten().enumerate() {
            let McpServerDeclaration::Remote(remote) = declaration else {
                continue;
            };
            let Some(server) = servers.get(index) else {
                continue;
            };
            if server.state() != ConnectorState::NeedsAuth {
                continue;
            }
            let local = is_local(&remote.url).await?;
            let endpoints = remote.oauth.as_ref().map(|o| &o.endpoints);
            let found = discovered(&remote.url, endpoints, local).await?;
            let mut params = json!({ "issuer": found.issuer, "resource": found.resource });
            match &remote.oauth {
                Some(oauth) => {
                    params["clientId"] = json!(oauth.client_id);
                    if let Some(scopes) = &oauth.scopes {
                        params["scopes"] = json!(scopes);
                    }
                    params["endpoints"] = json!(oauth.endpoints);
                    if oauth.endpoints.device.is_some() {
                        params["grant"] = json!("device");
                    }
                }
                None => {
                    if let Some(scope) = &found.scope {
                        params["scopes"] = json!(scope.split_whitespace().collect::<Vec<_>>());
                    }
                }
            }
            let hosts = hosts_of_endpoints(&[
                Some(&found.issuer),
                found.authorization_endpoint.as_ref(),
                Some(&found.token_endpoint),
                found.device_authorization_endpoint.as_ref(),
                found.registration_endpoint.as_ref(),
                found.revocation_endpoint.as_ref(),
            ]);
            let caller = LoginCaller {
                app: app.to_string(),
                name: manifest.name.clone(),
                hosts: hosts.clone(),
            };
            let ask = OutsideAsk {
                asks: self.options.asks.clone(),
                app: app.to_string(),
            };
            let signed = self
                .options
                .logins
                .login(caller, &params, &ask, CancellationToken::new())
                .await?;
            if !signed {
                every = false;
                continue;
            }
            locked(&self.kept).issuers.insert(
                server_key(app, &remote.url),
                SignedIn {
                    issuer: found.issuer,
                    hosts,
                },
            );
            self.save();
            server.restart().await;
        }
        Ok(every)
    }

    fn servers_of(&self, app: &str) -> Vec<Arc<McpServer>> {
        locked(&self.held)
            .get(app)
            .map(|h| h.servers.clone())
            .unwrap_or_default()
    }

    /// Every tool an app's connected servers list, each with the server
    /// that serves it; a name two servers list is the first one's. A server
    /// that is down lists none.
    pub fn tools(&self, app: &str) -> Vec<(LiveTool, Arc<McpServer>, usize)> {
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for (i, server) in self.servers_of(app).into_iter().enumerate() {
            for tool in server.tools().into_values() {
                if seen.insert(tool.name.clone()) {
                    out.push((tool, server.clone(), i));
                }
            }
        }
        out
    }

    /// Whether a server of the app's package, which runs inside the app's
    /// environment, serves the tool of this name.
    pub fn bundles(&self, app: &str, name: &str) -> bool {
        let Some((_, _, index)) = self.tools(app).into_iter().find(|(t, _, _)| t.name == name)
        else {
            return false;
        };
        locked(&self.held)
            .get(app)
            .is_some_and(|h| h.bundled.contains(&index))
    }

    pub async fn call(
        &self,
        app: &str,
        name: &str,
        args: Map<String, Value>,
        meta: Option<Map<String, Value>>,
        signal: &CancellationToken,
        run: &dyn RemoteRun,
    ) -> Result<McpCallResult, String> {
        let Some((_, server, _)) = self.tools(app).into_iter().find(|(t, _, _)| t.name == name)
        else {
            return Err(format!("no MCP server of {app} serves {name}"));
        };
        server.call(name, args, meta, signal, run).await
    }

    /// A `ui://` view of an app: from the server whose tools name it, else
    /// from the first connected server that serves it; none when none does.
    pub async fn view(&self, app: &str, uri: &str) -> Result<Option<McpView>, String> {
        let servers = self.servers_of(app);
        let naming: Vec<Arc<McpServer>> = servers
            .iter()
            .filter(|s| s.tools().values().any(|t| t.view.as_deref() == Some(uri)))
            .cloned()
            .collect();
        for server in if naming.is_empty() { servers } else { naming } {
            if server.state() != ConnectorState::Connected {
                continue;
            }
            if let Some(view) = server.view(uri).await? {
                return Ok(Some(view));
            }
        }
        Ok(None)
    }

    /// One `resources/read` on the app's servers, answered by the first
    /// connected server that serves the address.
    pub async fn read(
        &self,
        app: &str,
        uri: &str,
        meta: Option<Map<String, Value>>,
    ) -> Result<Value, String> {
        let mut refusal = format!("{app} serves no resource {uri}");
        for server in self.servers_of(app) {
            if server.state() != ConnectorState::Connected {
                continue;
            }
            match server.read(uri, meta.clone()).await {
                Ok(answer) => return Ok(answer),
                Err(e) => refusal = e,
            }
        }
        Err(refusal)
    }
}

/// The secrets the bundled servers of a manifest name, each once, in the
/// order they first appear.
fn secret_names(manifest: &Manifest) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for server in manifest.mcp.iter().flatten() {
        if let McpServerDeclaration::Bundled(bundled) = server {
            for name in bundled.env.iter().flatten() {
                if !names.contains(name) {
                    names.push(name.clone());
                }
            }
        }
    }
    names
}
