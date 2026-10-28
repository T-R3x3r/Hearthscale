//! MCP in the platform: the client of every MCP server the platform holds a
//! connection to, the connectors the person installs and attaches per app,
//! the MCP servers an app's manifest names, the OAuth of the http
//! connectors and of the apps' own sign-ins, the catalogue entries of
//! their tools, the calls of those tools, and the routes a surface reaches
//! them through.

pub mod accounts;
mod app_servers;
mod changed;
mod connectors;
mod names;
mod oauth;
pub mod once;
mod port;
mod routes;
mod sdk;
mod server;
mod tools;
mod transport;

use std::path::PathBuf;
use std::sync::{Arc, OnceLock};

use apps::catalogue::Catalogue;
use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::secrets::KeychainStore;
use consent::asks::Asks;
use consent::reviewer::Reviewer;
use fence::Fence;
use jshost::servers::Servers;
use ports::Log;

pub use connectors::{Emit, MarketHooks};
pub use oauth::logins::{AppLogins, AppLoginsOptions};
pub use routes::routes;
pub use tools::PlatformTools;
pub use transport::{Opened, open_bundled, open_remote};

use crate::app_servers::{AppServers, AppServersOptions};
use crate::connectors::{Connectors, ConnectorsOptions};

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
    /// The person's accounts, which the backends reach too.
    pub accounts: Arc<accounts::Accounts>,
    pub emit: Emit,
}

pub struct Mcp {
    connectors: Arc<Connectors>,
    servers: Arc<AppServers>,
    pub logins: Arc<AppLogins>,
    pub accounts: Arc<accounts::Accounts>,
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
            asks: options.asks.clone(),
            levels: options.levels.clone(),
            reviewer: options.reviewer.clone(),
            authority: options.authority.clone(),
            log: options.log.clone(),
            fence: options.fence.clone(),
            servers: options.servers.clone(),
            emit: options.emit.clone(),
            market: market.clone(),
        });
        connectors.init()?;
        let servers = AppServers::new(AppServersOptions {
            catalogue: options.catalogue.clone(),
            fence: options.fence,
            servers: options.servers,
            secrets: options.app_secrets,
            app_data_dir: options.data_root.join("app-data"),
            file: options.data_root.join("app-servers.json"),
            logins: options.logins.clone(),
            asks: options.asks,
            levels: options.levels,
            reviewer: options.reviewer,
            authority: options.authority,
            emit: options.emit,
            log: options.log,
        })?;
        Ok(Arc::new(Mcp {
            connectors,
            servers,
            logins: options.logins,
            accounts: options.accounts,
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
