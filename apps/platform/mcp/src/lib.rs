//! MCP in the platform: the client of every MCP server the platform holds a
//! connection to, the connectors the person installs and attaches per app,
//! the MCP servers an app's manifest names, the OAuth of the http
//! connectors and of the apps' own sign-ins, the catalogue entries of
//! their tools, the calls of those tools, and the routes a surface reaches
//! them through.

mod app_servers;
mod connectors;
mod entries;
mod names;
mod oauth;
pub mod once;
mod routes;
mod sdk;
mod server;
mod sources;
mod tools;
mod transport;

use std::path::PathBuf;
use std::sync::{Arc, OnceLock};

use apps::catalogue::Catalogue;
use apps::mcp::ServedView;
use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::secrets::KeychainStore;
use consent::asks::Asks;
use consent::reviewer::Reviewer;
use contract::app::Manifest;
use contract::harness::CapabilityEntry;
use contract::principal::PrincipalRef;
use fence::Fence;
use jshost::servers::Servers;
use ports::Log;
use ports::async_trait;
use ports::tools::RemoteTool;
use serde_json::{Map, Value};

pub use connectors::{Emit, MarketHooks};
pub use oauth::logins::{AppLogins, AppLoginsOptions};
pub use routes::routes;
pub use tools::PlatformTools;
pub use transport::{Opened, open_bundled, open_remote};

use crate::app_servers::{AppServers, AppServersOptions};
use crate::connectors::{Connectors, ConnectorsOptions, connector_config};

pub struct McpOptions {
    pub data_root: PathBuf,
    pub catalogue: Arc<Catalogue>,
    /// The platform's keychain: the connectors' secrets and tokens.
    pub secrets: Arc<KeychainStore>,
    /// The apps' keychain: the secrets an app's bundled server reads and
    /// the apps' sign-ins.
    pub app_secrets: Arc<KeychainStore>,
    pub asks: Arc<Asks>,
    pub levels: Arc<LevelStore>,
    /// The reviewer of acts outside any conversation, for Auto.
    pub reviewer: Arc<Reviewer>,
    pub authority: Arc<AuthorityLog>,
    pub log: Arc<dyn Log>,
    pub fence: Arc<Fence>,
    pub servers: Arc<Servers>,
    /// The apps' sign-ins, which their backends reach too.
    pub logins: Arc<AppLogins>,
    pub emit: Emit,
}

pub struct Mcp {
    connectors: Arc<Connectors>,
    servers: Arc<AppServers>,
    pub logins: Arc<AppLogins>,
    catalogue: Arc<Catalogue>,
    market: Arc<OnceLock<MarketHooks>>,
}

impl Mcp {
    /// Reads the connectors' files; one that does not parse stops the boot.
    pub fn new(options: McpOptions) -> Result<Arc<Mcp>, String> {
        let market = Arc::new(OnceLock::new());
        let connectors = Connectors::new(ConnectorsOptions {
            data_root: options.data_root.clone(),
            secrets: options.secrets,
            asks: options.asks,
            levels: options.levels,
            reviewer: options.reviewer,
            authority: options.authority,
            log: options.log.clone(),
            fence: options.fence.clone(),
            servers: options.servers.clone(),
            emit: options.emit,
            market: market.clone(),
        });
        connectors.init()?;
        let servers = AppServers::new(AppServersOptions {
            catalogue: options.catalogue.clone(),
            fence: options.fence,
            servers: options.servers,
            secrets: options.app_secrets,
            app_data_dir: options.data_root.join("app-data"),
            log: options.log,
        });
        Ok(Arc::new(Mcp {
            connectors,
            servers,
            logins: options.logins,
            catalogue: options.catalogue,
            market,
        }))
    }

    /// Connects the connectors and the apps' servers, once the fence is
    /// known: a slow or broken server must not hold the listener.
    pub fn start(&self) {
        self.connectors.start();
        let servers = self.servers.clone();
        tokio::spawn(async move { servers.ensure().await });
    }

    /// The market's answers about the packages it installs.
    pub fn set_market(&self, hooks: MarketHooks) {
        let _ = self.market.set(hooks);
    }

    /// The apps changed: the servers of the apps that want them run, at
    /// their revision.
    pub async fn apps_changed(&self) {
        self.servers.ensure().await;
    }

    pub async fn close_all(&self) {
        self.connectors.close_all().await;
        self.servers.close_all().await;
    }
}

#[async_trait]
impl apps::mcp::Mcp for Mcp {
    fn connector_entries(&self, caller: &str) -> Vec<CapabilityEntry> {
        self.connector_entries_of(caller)
    }

    fn server_entries(&self, app: &str, attached: bool) -> Vec<CapabilityEntry> {
        self.server_entries_of(app, attached)
    }

    fn tool_of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String> {
        self.tool_of_entry(entry)
    }

    async fn app_removed(&self, app: &str) {
        // The connectors it was given are access, which goes with it.
        for info in self.connectors.list() {
            if self.connectors.attached(app, &info.config.id) {
                self.connectors
                    .set_attached(app, &info.config.id, false, PrincipalRef::Core);
            }
        }
        self.servers.stop(app).await;
    }

    async fn app_stopped(&self, app: &str) {
        self.servers.stop(app).await;
    }

    fn has_connector(&self, id: &str) -> bool {
        self.connectors.has(id)
    }

    fn connector_enabled(&self, id: &str) -> Option<bool> {
        self.connectors.config_of(id).map(|c| c.enabled)
    }

    fn connector_folder(&self, id: &str) -> PathBuf {
        self.connectors.folder_of(id)
    }

    async fn disconnect(&self, id: &str) {
        self.connectors.disconnect(id).await;
    }

    async fn reconnect(&self, id: &str) {
        self.connectors.reconnect(id).await;
    }

    async fn upsert_package(&self, manifest: &Manifest, by: PrincipalRef) -> Result<(), String> {
        let config = connector_config(manifest)?;
        self.connectors.upsert(config, by, &[]).await
    }

    async fn attach(&self, app: &str, connector: &str, by: PrincipalRef) -> Result<(), String> {
        if self.connectors.set_attached(app, connector, true, by) {
            Ok(())
        } else {
            Err(format!("no connector {connector}"))
        }
    }

    async fn forget_logins(&self, app: &str) -> Option<String> {
        self.logins.forget_all(app).await
    }

    async fn view(&self, source: &str, uri: &str) -> Result<Option<ServedView>, String> {
        self.served_view(source, uri).await
    }

    async fn read(
        &self,
        source: &str,
        uri: &str,
        meta: Option<Map<String, Value>>,
    ) -> Result<Value, String> {
        self.read_resource(source, uri, meta).await
    }

    fn bundles(&self, app: &str, tool: &str) -> bool {
        self.serves_bundled(app, tool)
    }
}
