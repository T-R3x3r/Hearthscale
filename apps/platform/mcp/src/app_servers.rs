//! An app's own MCP servers: the entries of its manifest's `mcp`, held
//! connected while the app is enabled and runnable, and started again when
//! its revision moves. A bundled entry runs in an isolate of the JS host:
//! its package folder to read, its data folder to write, which is also its
//! home folder, the hosts its manifest names as its network, and the
//! secrets its `env` names, each read from the app's keychain. A remote
//! entry is reached at its address. The servers' tools, `ui://` views and
//! resources are the app's.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, Weak};

use apps::catalogue::Catalogue;
use authority::secrets::KeychainStore;
use contract::app::{Manifest, McpServerDeclaration};
use contract::connectors::{ConnectorState, SecretSlot};
use fence::Fence;
use jshost::servers::{ServerSpec, Servers};
use ports::Log;
use ports::tools::RemoteRun;
use serde_json::{Map, Value};
use tokio_util::sync::CancellationToken;
use toolkit::locked;

use crate::connectors::unnamed_secret;
use crate::server::{LiveTool, McpCallResult, McpServer, McpServerOptions, McpView};
use crate::transport::{Opened, open_bundled, open_remote};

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
    pub log: Arc<dyn Log>,
}

pub struct AppServers {
    options: AppServersOptions,
    held: Mutex<HashMap<String, Held>>,
    /// Runs one sync at a time, so two changes never start a server twice.
    syncing: tokio::sync::Mutex<()>,
    me: Weak<AppServers>,
}

impl AppServers {
    pub fn new(options: AppServersOptions) -> Arc<AppServers> {
        Arc::new_cyclic(|me| AppServers {
            options,
            held: Mutex::new(HashMap::new()),
            syncing: tokio::sync::Mutex::new(()),
            me: me.clone(),
        })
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
                .map(|declaration| self.server_for(&app, declaration.clone()))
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

    fn server_for(&self, app: &str, declaration: McpServerDeclaration) -> Arc<McpServer> {
        let me = self.me.clone();
        let owner = app.to_string();
        McpServer::new(
            McpServerOptions {
                label: format!("app:{app}"),
                log: self.options.log.clone(),
                open: Box::new(move || {
                    let me = me.clone();
                    let app = owner.clone();
                    let declaration = declaration.clone();
                    Box::pin(async move {
                        let servers = me.upgrade().ok_or("the app servers closed")?;
                        servers.open(&app, &declaration).await
                    })
                }),
                changed: None,
                listed: None,
            },
            ConnectorState::Connecting,
        )
    }

    async fn open(&self, app: &str, declaration: &McpServerDeclaration) -> Result<Opened, String> {
        let bundled = match declaration {
            McpServerDeclaration::Remote(remote) => return open_remote(remote.url.as_str()),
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
        let network = catalogue
            .manifest(app)
            .and_then(|m| m.environment)
            .and_then(|e| e.network)
            .unwrap_or_default()
            .into_iter()
            .map(|h| h.0)
            .collect();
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
