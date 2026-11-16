//! The daemon's start sequence and its close. Start: the data root and its
//! format, the lock, the local log, the keychain and the bootstrap token,
//! the judge's table, the authority log, the grants and the levels, the
//! session store and the assets, the listener's port and the fence, the app
//! catalogue and the asks, the model registry, the account link and the
//! levels' routes, the ladder and the agent harness with the recovery of
//! the turns the log holds open, the listener, the fence's probe, the
//! discovery file, and last the turns that resume. Close: nothing new starts, the running
//! turns drain under a bound and what is left is stopped, the commands
//! end, the attachments end, the discovery file goes, everything is torn
//! down in the reverse order of start, and the lock goes last; each step is
//! logged and runs whatever the step before it did. A boot that fails
//! tears down what already started.

use std::fs;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use account::Account;
use api::events::{EventBus, Subscription};
use api::{Platform, router};
use apps::Apps;
use apps::calls::AppCalls;
use apps::capabilities::Capabilities;
use apps::catalogue::{AppChange, Catalogue, CatalogueOptions};
use apps::hands::Hands;
use apps::market::{Market, MarketOptions};
use apps::mcp::Mcp as _;
use apps::opens::Opens;
use apps::projects::ProjectStore;
use apps::readers::Readers;
use apps::settings::AppSettings;
use apps::triggers::Triggers;
use authority::grants::GrantStore;
use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::secrets::{apps_secrets, check_keychain, platform_secrets, platform_service};
use authority::tokens::Attachments;
use axum::Router;
use consent::Consent;
use consent::asks::{Asks, AsksOptions};
use consent::ladder::{Ladder, LadderOptions};
use consent::levels::{Levels, LevelsOptions};
use consent::reviewer::Reviewer;
use contract::PLATFORM_API;
use contract::app::{AppState, Uses};
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::authority::{AuthorityAct, DetachReason, Right, TokenKind};
use contract::events::PlatformEvent;
use contract::models::ModelEvent;
use contract::names::BOOTSTRAP_ACCOUNT;
use contract::principal::PrincipalRef;
use contract::session::{EntryBody, StopReason};
use contract::surface::DiscoveryFile;
use fence::relay::Relay;
use fence::{Fence, FenceOptions};
use files::Files;
use harness::{Config, Harness};
use index::{Index, IndexOptions};
use jshost::channel::Deps;
use jshost::hosts::{Hosts, HostsOptions};
use jshost::servers::Servers;
use jshost::surface::Surface;
use jshost::tools::AppTools;
use jshost::worker::{Worker, WorkerOptions};
use mcp::accounts::{Accounts, AccountsOptions};
use mcp::{AppLogins, AppLoginsOptions, MarketHooks, Mcp, McpOptions, PlatformTools};
use models::{AppCatalogue, EnabledApp, Models, ModelsOptions};
use peers::Peers;
use ports::{Log, LogLevel, Ports};
use remote::{Remote, RemoteOptions};
use sensors::Sensors;
use serde_json::json;
use sessions::Sessions;
use store::assets::AssetStore;
use store::lock::DataRootLock;
use store::sessions::SessionStore;
use terminals::Terminals;
use tokio::sync::{mpsc, watch};
use tokio::task::JoinHandle;
use toolkit::ids::random_hex;
use uuid::Uuid;
use views::{OpenedFiles, ViewContexts, Views, Workspaces};

use crate::discovery::{describe_holder, remove_discovery, write_discovery};
use crate::format::ensure_format;
use crate::log::LocalLog;
use crate::outlet::Outlet;
use crate::paths::{
    deny_read_roots, inference_data_root, installed_data_root, protected_data_root_entries,
    worker_program,
};

/// How long the listener may take to drop its connections before the next
/// step runs.
const LISTENER_MS: u64 = 2_000;

/// How often transcripts nobody reads leave memory.
const EVICTION: Duration = Duration::from_secs(30);

/// The whole close's bound, the share of it the teardown keeps after the
/// running turns drain, and the share the exit keeps after the teardown.
const SHUTDOWN_MS: u64 = 30_000;
const TEARDOWN_MS: u64 = 5_000;
const EXIT_MS: u64 = 1_000;

/// The apps as the model registry reads them from the catalogue.
struct CatalogueApps(Arc<Catalogue>);

impl AppCatalogue for CatalogueApps {
    fn enabled(&self) -> Vec<EnabledApp> {
        self.0
            .records()
            .into_iter()
            .filter(|record| record.state == AppState::Enabled)
            .map(|record| EnabledApp {
                id: record.id,
                name: record.manifest.name,
                models: record.manifest.models.unwrap_or_default(),
                agent: record.manifest.agent,
            })
            .collect()
    }
}

/// What the stop of an app's runs reaches, once boot has built it.
struct Stops {
    harness: Arc<Harness>,
    hosts: Arc<Hosts>,
    market: Arc<Market>,
}

pub enum BootError {
    /// Another process holds the data root; the words say who.
    Busy(String),
    Failed(String),
}

impl<E: std::fmt::Display> From<E> for BootError {
    fn from(e: E) -> Self {
        BootError::Failed(e.to_string())
    }
}

/// What boot started that a close ends, the last started first.
#[derive(Default)]
struct Started {
    store: Option<Arc<SessionStore>>,
    assets: Option<Arc<AssetStore>>,
    eviction: Option<JoinHandle<()>>,
    fence: Option<Arc<Fence>>,
    models: Option<Arc<Models>>,
    worker: Option<Arc<Worker>>,
    hosts: Option<Arc<Hosts>>,
    mcp: Option<Arc<Mcp>>,
    terminals: Option<Arc<Terminals>>,
    peers: Option<Arc<Peers>>,
    remote: Option<Arc<Remote>>,
    opened: Option<Arc<OpenedFiles>>,
    reactions: Option<Subscription>,
    hand_offs: Option<Subscription>,
    harness: Option<Arc<Harness>>,
    listener: Option<(watch::Sender<bool>, JoinHandle<()>)>,
}

pub struct Daemon {
    pub data_root: PathBuf,
    pub port: u16,
    log: Arc<LocalLog>,
    attachments: Arc<Attachments>,
    started: Started,
    lock: DataRootLock,
    /// Asks for the close, from `POST /shutdown`.
    pub shutdown: mpsc::Receiver<()>,
}

pub async fn start(data_root: &Path, port: u16, dev: bool) -> Result<Daemon, BootError> {
    fs::create_dir_all(data_root)?;
    ensure_format(data_root).map_err(BootError::Failed)?;
    let lock = DataRootLock::acquire(&data_root.join("hearthp.lock"), describe_holder(data_root))
        .map_err(|busy| BootError::Busy(busy.holder))?;
    let log = Arc::new(LocalLog::new(&data_root.join("logs")));
    let mut started = Started::default();
    match boot(data_root, port, dev, &log, &mut started).await {
        Ok((port, attachments, shutdown)) => Ok(Daemon {
            data_root: data_root.to_path_buf(),
            port,
            log,
            attachments,
            started,
            lock,
            shutdown,
        }),
        Err(e) => {
            teardown(&log, started).await;
            lock.release();
            Err(e)
        }
    }
}

type Booted = (u16, Arc<Attachments>, mpsc::Receiver<()>);

async fn boot(
    data_root: &Path,
    port: u16,
    dev: bool,
    log: &Arc<LocalLog>,
    started: &mut Started,
) -> Result<Booted, BootError> {
    let instance_id = Uuid::new_v4().to_string();
    let secrets = Arc::new(platform_secrets(data_root));
    check_keychain(&secrets).map_err(BootError::Failed)?;
    let events = EventBus::new();
    let announce = events.clone();
    let authority = Arc::new(AuthorityLog::open(
        &data_root.join("authority.jsonl"),
        move |seq| announce.emit(PlatformEvent::AuthorityAppended { seq }),
    ));
    let bootstrap = match secrets.get(BOOTSTRAP_ACCOUNT)? {
        Some(token) => token,
        None => {
            let token = random_hex(32);
            secrets.set(BOOTSTRAP_ACCOUNT, &token)?;
            authority.append(
                PrincipalRef::Core,
                AuthorityAct::TokenMinted {
                    kind: TokenKind::Bootstrap,
                    app: None,
                },
            )?;
            token
        }
    };
    // The judge's table is checked at every boot; a wrong rule stops the
    // daemon loudly rather than running a command it should not.
    consent::judge::check_table().map_err(BootError::Failed)?;
    let detached = authority.clone();
    // A window that ends takes its shells and the surface commands it
    // held with it.
    let surface: Arc<OnceLock<Arc<Surface>>> = Arc::new(OnceLock::new());
    let executors = surface.clone();
    // A window that ends takes the chips of the views it hosted with it.
    let contexts: Arc<OnceLock<Arc<ViewContexts>>> = Arc::new(OnceLock::new());
    let chips = contexts.clone();
    // A window that ends takes its workspace report with it.
    let workspaces: Arc<OnceLock<Arc<Workspaces>>> = Arc::new(OnceLock::new());
    let reported = workspaces.clone();
    // A window that ends takes its computer and the captures it ran with it.
    let sensing: Arc<OnceLock<Arc<Sensors>>> = Arc::new(OnceLock::new());
    let served = sensing.clone();
    let terminals = Arc::new(Terminals::default());
    started.terminals = Some(terminals.clone());
    let shells = terminals.clone();
    let attachments = Attachments::new(move |attachment, reason| {
        shells.close_for(&attachment.id);
        if let Some(surface) = executors.get() {
            surface.ended(&attachment.id);
        }
        if let Some(contexts) = chips.get() {
            contexts.ended(&attachment.id);
        }
        if let Some(workspaces) = reported.get() {
            workspaces.ended(&attachment.id);
        }
        if let Some(sensors) = served.get() {
            sensors.ended(&attachment.id);
        }
        let _ = detached.append(
            PrincipalRef::Core,
            AuthorityAct::SurfaceDetached {
                id: attachment.id.clone(),
                reason,
            },
        );
    });

    let deny_read = deny_read_roots(data_root);
    let grants = Arc::new(
        GrantStore::load(&data_root.join("grants.json"), deny_read.clone(), data_root)
            .map_err(BootError::Failed)?,
    );
    let levels =
        Arc::new(LevelStore::load(&data_root.join("levels.json")).map_err(BootError::Failed)?);

    for dir in ["sessions", "prompt", "workspace", "app-data"] {
        fs::create_dir_all(data_root.join(dir))?;
    }
    let store = Arc::new(SessionStore::open(
        &data_root.join("sessions"),
        &data_root.join("index.db"),
        &data_root.join("seq"),
        log.clone(),
    )?);
    started.store = Some(store.clone());
    store.init()?;
    let assets = Arc::new(AssetStore::open(data_root)?);
    assets.init()?;
    started.assets = Some(assets.clone());

    // The fence's proxy and its probe refuse the daemon's own port, so the
    // listener binds before them and serves once the routes are built.
    let listener = tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], port))).await?;
    let port = listener.local_addr()?.port();
    let worker_program = worker_program()?;
    let fence = Arc::new(Fence::new(FenceOptions {
        data_root: data_root.to_path_buf(),
        app_data_dir: data_root.join("app-data"),
        python_dir: data_root.join("python"),
        keychain_service: platform_service(data_root),
        daemon_port: port,
        host: Worker::probe(&worker_program),
        deny_read: deny_read.clone(),
        log: log.clone(),
    }));
    started.fence = Some(fence.clone());
    let relay = Arc::new(Relay::new(log.clone(), port));

    let emit = events.clone();
    let workspace = data_root.join("workspace");
    let projects = Arc::new(
        ProjectStore::load(data_root.join("projects.json"), workspace.clone())
            .map_err(BootError::Failed)?,
    );
    let late_mcp: Arc<OnceLock<Arc<Mcp>>> = Arc::new(OnceLock::new());
    let late_index: Arc<OnceLock<Arc<Index>>> = Arc::new(OnceLock::new());
    let rooms = events.clone();
    let peers = Peers::new(
        Arc::new(move |event| rooms.emit(event)),
        log.clone(),
        data_root.join("rooms.json"),
    );
    started.peers = Some(peers.clone());
    // A change that stops an app's backend also ends its turns, programs
    // and commands with the reason, so nothing runs on a definition that is
    // gone; a removed app's connectors and sandbox folders go with it.
    let stops: Arc<OnceLock<Stops>> = Arc::new(OnceLock::new());
    let held = assets.clone();
    let catalogue = Catalogue::new(CatalogueOptions {
        apps_dir: data_root.join("apps"),
        app_data_dir: data_root.join("app-data"),
        state_file: data_root.join("apps.json"),
        dev,
        log: log.clone(),
        authority: authority.clone(),
        grants: grants.clone(),
        levels: levels.clone(),
        secrets: Arc::new(apps_secrets(data_root)),
        emit: Box::new(move |event| emit.emit(event)),
        enforces: {
            let fence = fence.clone();
            Box::new(move || fence.enforcement())
        },
        on_enabled: Box::new(move |id| {
            fs::create_dir_all(workspace.join(id)).map_err(|e| e.to_string())
        }),
        on_changed: {
            let stops = stops.clone();
            let fence = fence.clone();
            let late_mcp = late_mcp.clone();
            let late_index = late_index.clone();
            let shells = terminals.clone();
            let windows = attachments.clone();
            let rooms = peers.clone();
            let views_ended = events.clone();
            Box::new(move |id, change| {
                let stops = stops.clone();
                let fence = fence.clone();
                let mcp = late_mcp.get().cloned();
                let index = late_index.get().cloned();
                let shells = shells.clone();
                let windows = windows.clone();
                let rooms = rooms.clone();
                let views_ended = views_ended.clone();
                Box::pin(async move {
                    if change != AppChange::Prompt {
                        rooms.end_app(&id).await;
                    }
                    let Some(stops) = stops.get() else {
                        return;
                    };
                    match change {
                        AppChange::Update | AppChange::Review => {
                            stops.harness.stop_runs(&id, StopReason::AppUpdate).await;
                        }
                        AppChange::Disabled | AppChange::Removed => {
                            stops.harness.stop_runs(&id, StopReason::AppDisabled).await;
                        }
                        AppChange::Prompt => {}
                    }
                    if change == AppChange::Removed {
                        stops.harness.app_skills().forget(&id);
                        fence.forget(&format!("app:{id}"));
                        if let Some(index) = &index {
                            index.forget(&id);
                        }
                        shells.close_app(&id);
                        let _ = stops.market.drop_installed(&id);
                    }
                    stops.hosts.stop(&id, change.words()).await;
                    if change == AppChange::Removed {
                        fence.remove_python(&id);
                    }
                    if let Some(mcp) = mcp {
                        if change == AppChange::Removed {
                            mcp.app_removed(&id).await;
                        } else {
                            mcp.app_stopped(&id).await;
                        }
                    }
                    for view in windows.end_views_of(&id) {
                        views_ended.emit(PlatformEvent::ViewEnded {
                            to: view.attachment,
                            instance: view.instance,
                        });
                    }
                })
            })
        },
        release_assets: Box::new(move |id| {
            let _ = held.release_all(&AssetOwner {
                kind: AssetOwnerKind::App,
                id: id.to_string(),
            });
        }),
        projects: projects.clone(),
    });
    catalogue.init().await.map_err(BootError::Failed)?;
    let emit = events.clone();
    let settings = Arc::new(
        AppSettings::load(
            data_root.join("app-settings.json"),
            catalogue.clone(),
            Box::new(move |event| emit.emit(event)),
        )
        .map_err(BootError::Failed)?,
    );
    let opens = Arc::new(
        Opens::new(
            catalogue.clone(),
            levels.clone(),
            grants.clone(),
            deny_read.clone(),
            data_root.to_path_buf(),
            data_root.join("opens.json"),
        )
        .map_err(BootError::Failed)?,
    );
    let emit = events.clone();
    let contexts = contexts
        .get_or_init(|| {
            Arc::new(ViewContexts::new(
                attachments.clone(),
                assets.clone(),
                store.clone(),
                Arc::new(move |event| emit.emit(event)),
            ))
        })
        .clone();
    let emit = events.clone();
    let workspaces = workspaces
        .get_or_init(|| {
            Arc::new(Workspaces::new(
                catalogue.clone(),
                store.clone(),
                attachments.clone(),
                Arc::new(move |event| emit.emit(event)),
            ))
        })
        .clone();
    let emit = events.clone();
    let readers = Arc::new(Readers::new(
        catalogue.clone(),
        grants.clone(),
        authority.clone(),
        Box::new(move |event| emit.emit(event)),
    ));
    let emit = events.clone();
    let windows = attachments.clone();
    let asks = Asks::new(AsksOptions {
        store: store.clone(),
        grants: grants.clone(),
        authority: authority.clone(),
        emit: Arc::new(move |event| emit.emit(event)),
        log: log.clone(),
        windows: Box::new(move || windows.list().iter().filter(|a| a.commands).count()),
    });
    let emit = events.clone();
    let hands = Arc::new(
        Hands::new(
            catalogue.clone(),
            opens.clone(),
            asks.clone(),
            grants.clone(),
            assets.clone(),
            store.clone(),
            authority.clone(),
            Arc::new(move |event| emit.emit(event)),
            log.clone(),
            data_root.join("hands.json"),
        )
        .map_err(BootError::Failed)?,
    );
    // A handed grant lives while the app that handed it reaches its file:
    // each change of the grants or of the apps ends the others.
    let swept = hands.clone();
    started.hand_offs = Some(events.subscribe(move |event| {
        if matches!(
            **event,
            PlatformEvent::GrantChanged | PlatformEvent::AppChanged { .. }
        ) {
            let swept = swept.clone();
            tokio::spawn(async move { swept.sweep() });
        }
    }));
    let emit = events.clone();
    let opened = OpenedFiles::new(
        opens.clone(),
        hands.clone(),
        attachments.clone(),
        Arc::new(move |event| emit.emit(event)),
    );
    started.opened = Some(opened.clone());
    // Auto's availability moves with the providers, so the levels hear of
    // each provider change once they exist.
    let level_state: Arc<OnceLock<Arc<Levels>>> = Arc::new(OnceLock::new());
    let emit = events.clone();
    let told = level_state.clone();
    let models = Models::start(ModelsOptions {
        data_root: data_root.to_path_buf(),
        inference_root: inference_data_root().map_err(BootError::Failed)?,
        secrets: secrets.clone(),
        assets: assets.clone(),
        store: store.clone(),
        apps: Arc::new(CatalogueApps(catalogue.clone())),
        log: log.clone(),
        emit: Arc::new(move |event| {
            let provider = matches!(event, ModelEvent::ProviderChanged { .. });
            emit.emit(PlatformEvent::Models(event));
            if let Some(levels) = told.get().filter(|_| provider) {
                levels.provider_changed();
            }
        }),
    })
    .await
    .map_err(BootError::Failed)?;
    started.models = Some(models.clone());
    let readable = grants.clone();
    let standing = catalogue.clone();
    let emit = events.clone();
    let started_harness: Arc<OnceLock<Arc<Harness>>> = Arc::new(OnceLock::new());
    let turning = started_harness.clone();
    let keeping = store.clone();
    let told = events.clone();
    let index = Index::open(IndexOptions {
        data_root: data_root.to_path_buf(),
        models: models.clone(),
        log: log.clone(),
        reach: Arc::new(move |app, place| {
            readable.covers(
                &PrincipalRef::App { id: app.into() },
                Right::FsRead,
                &place.to_string_lossy(),
                None,
            )
        }),
        uses: Arc::new(move |app| {
            let record = standing.record(app)?;
            (record.state != AppState::Error).then(|| {
                record
                    .manifest
                    .uses
                    .is_some_and(|uses| uses.contains(&Uses::Index))
            })
        }),
        busy: Arc::new(move || {
            turning
                .get()
                .is_some_and(|harness| !harness.running().is_empty())
        }),
        emit: Arc::new(move || emit.emit(PlatformEvent::IndexChanged)),
        gone: Arc::new(move |place| {
            sessions::forget_place(&keeping, &|event| told.emit(event), place)
        }),
        deny_read: deny_read.clone(),
    })
    .map_err(BootError::Failed)?;
    let _ = late_index.set(index.clone());
    index.refresh();
    let emit = events.clone();
    // A scratch daemon must never link or unlink the person's Server.
    let installed_root = (installed_data_root().map_err(BootError::Failed)? == data_root)
        .then(|| data_root.to_path_buf());
    let account = Account::start(
        secrets.clone(),
        authority.clone(),
        models.clone(),
        log.clone(),
        Arc::new(move |event| emit.emit(event)),
        &inference_data_root().map_err(BootError::Failed)?,
        installed_root,
    )
    .map_err(BootError::Failed)?;
    let worker = Arc::new(Worker::new(WorkerOptions {
        program: worker_program,
        fence: fence.clone(),
        log: log.clone(),
    }));
    started.worker = Some(worker.clone());
    let app_secrets = Arc::new(apps_secrets(data_root));
    let logins = AppLogins::new(AppLoginsOptions {
        secrets: app_secrets.clone(),
        relay: relay.clone(),
        asks: asks.clone(),
        authority: authority.clone(),
        log: log.clone(),
    });
    let emit = events.clone();
    let accounts = Accounts::new(AccountsOptions {
        file: data_root.join("accounts.json"),
        secrets: secrets.clone(),
        catalogue: catalogue.clone(),
        asks: asks.clone(),
        grants: grants.clone(),
        logins: logins.clone(),
        relay: relay.clone(),
        emit: Arc::new(move |event| emit.emit(event)),
    });
    let emit = events.clone();
    let mcp = Mcp::new(McpOptions {
        data_root: data_root.to_path_buf(),
        catalogue: catalogue.clone(),
        secrets: secrets.clone(),
        app_secrets: app_secrets.clone(),
        asks: asks.clone(),
        levels: levels.clone(),
        reviewer: Arc::new(Reviewer {
            store: store.clone(),
            agents: catalogue.clone(),
            models: models.clone(),
            log: log.clone(),
        }),
        authority: authority.clone(),
        log: log.clone(),
        fence: fence.clone(),
        servers: Servers::new(worker.clone(), relay.clone(), log.clone()),
        logins,
        accounts: accounts.clone(),
        emit: Arc::new(move |event| emit.emit(event)),
    })
    .map_err(BootError::Failed)?;
    started.mcp = Some(mcp.clone());
    let _ = late_mcp.set(mcp.clone());
    let emit = events.clone();
    let market = Market::new(MarketOptions {
        data_root: data_root.to_path_buf(),
        catalogue: catalogue.clone(),
        mcp: mcp.clone(),
        log: log.clone(),
        emit: Box::new(move |event| emit.emit(event)),
        stop_for_update: {
            let stops = stops.clone();
            Box::new(move |id| {
                let stops = stops.clone();
                Box::pin(async move {
                    if let Some(stops) = stops.get() {
                        stops.harness.stop_runs(&id, StopReason::AppUpdate).await;
                        stops.hosts.stop(&id, "update").await;
                    }
                })
            })
        },
    })
    .map_err(BootError::Failed)?;
    market.init().map_err(BootError::Failed)?;
    mcp.set_market(MarketHooks {
        registry_changed: {
            let market = Arc::downgrade(&market);
            Box::new(move |id, version| {
                market
                    .upgrade()
                    .is_some_and(|market| market.connector_changed(id, version))
            })
        },
        removed: {
            let market = Arc::downgrade(&market);
            Box::new(move |id| {
                if let Some(market) = market.upgrade() {
                    let _ = market.drop_installed(id);
                }
            })
        },
    });
    let capabilities = Arc::new(Capabilities {
        catalogue: catalogue.clone(),
        mcp: mcp.clone(),
        market: market.clone(),
    });
    let emit = events.clone();
    let utility = models.clone();
    let manifests = catalogue.clone();
    let level_store = levels.clone();
    let levels = level_state.get_or_init(|| {
        Levels::new(LevelsOptions {
            store: levels,
            authority: authority.clone(),
            emit: Arc::new(move |event| emit.emit(event)),
            utility: Box::new(move || utility.utility_card().err()),
            manifest: Box::new(move |id| manifests.manifest(id)),
        })
    });

    let program_levels = level_store.clone();
    let policy = Arc::new(Ladder::new(LadderOptions {
        levels: level_store.clone(),
        grants: grants.clone(),
        fence: fence.clone(),
        asks: asks.clone(),
        reviewer: Reviewer {
            store: store.clone(),
            agents: catalogue.clone(),
            models: models.clone(),
            log: log.clone(),
        },
        deny_read: deny_read.clone(),
        deny_write: protected_data_root_entries(data_root),
        reachable: {
            let hands = hands.clone();
            Box::new(move |grant| match &grant.principal {
                PrincipalRef::App { id } => hands.refusal(id, Path::new(&grant.subject)).is_none(),
                _ => true,
            })
        },
    }));
    let emit = events.clone();
    let surface = surface
        .get_or_init(|| {
            Surface::new(
                attachments.clone(),
                store.clone(),
                Arc::new(move |event| emit.emit(event)),
                log.clone(),
            )
        })
        .clone();
    let emit = events.clone();
    let sensors = sensing
        .get_or_init(|| {
            Sensors::open(
                data_root,
                attachments.clone(),
                assets.clone(),
                Arc::new(move |event| emit.emit(event)),
                log.as_ref(),
            )
        })
        .clone();
    let notices = Arc::new(apps::notices::Notices::default());
    let app_skills = Arc::new(harness::AppSkills::new(data_root.join("app-skills")));
    let emit = events.clone();
    let triggers = Triggers::open(
        data_root,
        catalogue.clone(),
        log.clone(),
        Box::new(move |event| emit.emit(event)),
    );
    let emit = events.clone();
    let hosts = Hosts::new(HostsOptions {
        worker: worker.clone(),
        app_data_dir: data_root.join("app-data"),
        log: log.clone(),
        deps: Deps {
            store: store.clone(),
            assets: assets.clone(),
            relay: relay.clone(),
            secrets: app_secrets.clone(),
            asks: asks.clone(),
            models: models.clone(),
            index: index.clone(),
            sensors: sensors.clone(),
            grants: grants.clone(),
            catalogue: catalogue.clone(),
            capabilities: capabilities.clone(),
            fence: fence.clone(),
            levels: program_levels,
            reviewer: Arc::new(Reviewer {
                store: store.clone(),
                agents: catalogue.clone(),
                models: models.clone(),
                log: log.clone(),
            }),
            deny_read: deny_read.clone(),
            settings: settings.clone(),
            readers: readers.clone(),
            surface: surface.clone(),
            workspace: workspaces.clone(),
            accounts,
            peers: peers.clone(),
            notices: notices.clone(),
            triggers: triggers.clone(),
            app_skills: app_skills.clone(),
            hands: hands.clone(),
            emit: Arc::new(move |event| emit.emit(event)),
            harness: started_harness.clone(),
        },
    });
    started.hosts = Some(hosts.clone());
    sensors.set_backends(hosts.clone());
    triggers.start(hosts.clone());
    started.reactions = Some(react(
        &events, &hosts, &catalogue, &store, &mcp, &index, &triggers, &models,
    ));
    let ports = Ports {
        log: log.clone(),
        sessions: store.clone(),
        models: models.clone(),
        tools: Arc::new(PlatformTools {
            backends: Arc::new(AppTools {
                catalogue: catalogue.clone(),
                capabilities: capabilities.clone(),
                readers: readers.clone(),
                hosts: hosts.clone(),
            }),
            mcp: mcp.clone(),
        }),
        agents: catalogue.clone(),
        capabilities: capabilities.clone(),
        policy: policy.clone(),
        sandbox: fence.clone(),
        cells: Arc::new(jshost::cells::Programs { worker }),
        outlet: Arc::new(Outlet {
            events: events.clone(),
            assets: assets.clone(),
        }),
        workspace: workspaces.clone(),
        index: index.clone(),
    };
    let harness = Harness::start(
        ports,
        Config {
            data_root: data_root.to_path_buf(),
            deny_read: deny_read.clone(),
            instance_id: instance_id.clone(),
            app_skills,
        },
    )
    .map_err(BootError::Failed)?;
    started.harness = Some(harness.clone());
    let _ = started_harness.set(harness.clone());
    let _ = stops.set(Stops {
        harness: harness.clone(),
        hosts: hosts.clone(),
        market: market.clone(),
    });
    let resumed = harness.recover().await.map_err(BootError::Failed)?;
    // A transcript nobody reads leaves memory with what the harness holds
    // for it; one with a running turn, and the sessions it was spawned
    // from, stay.
    let resident = store.clone();
    let turns = harness.clone();
    started.eviction = Some(tokio::spawn(async move {
        let mut every = tokio::time::interval_at(tokio::time::Instant::now() + EVICTION, EVICTION);
        loop {
            every.tick().await;
            turns.rest(&resident.evict_idle(&turns.busy()));
        }
    }));

    let emit = events.clone();
    let views = Views {
        attachments: attachments.clone(),
        catalogue: catalogue.clone(),
        settings: settings.clone(),
        store: store.clone(),
        assets: assets.clone(),
        authority: authority.clone(),
        harness: harness.clone(),
        capabilities: capabilities.clone(),
        mcp: mcp.clone(),
        asks: asks.clone(),
        calls: AppCalls {
            catalogue: catalogue.clone(),
            harness: harness.clone(),
            mcp: mcp.clone(),
            log: log.clone(),
        },
        contexts: contexts.clone(),
        opened,
        workspaces,
        surface: surface.clone(),
        app_data_dir: data_root.join("app-data"),
        emit: Arc::new(move |event| emit.emit(event)),
    };
    let emit = events.clone();
    let apps = Arc::new(Apps {
        catalogue: catalogue.clone(),
        capabilities,
        asks: asks.clone(),
        backends: hosts.clone(),
        mcp: mcp.clone(),
        calls: AppCalls {
            catalogue: catalogue.clone(),
            harness: harness.clone(),
            mcp: mcp.clone(),
            log: log.clone(),
        },
        settings: settings.clone(),
        projects,
        readers,
        market,
        opens,
        hands: hands.clone(),
        models: models.clone(),
        store: store.clone(),
        assets: assets.clone(),
        emit: Arc::new(move |event| emit.emit(event)),
    });
    // The kit every view loads lies beside the executable, as `ui/`.
    let open = apps::open_routes(
        catalogue.clone(),
        std::env::current_exe()?.with_file_name("ui"),
    )
    .merge(apps::triggers::inbound_route(triggers.clone()))
    .merge(models::open_routes(models.clone()));
    let (rejoining, members) = (peers.clone(), catalogue.clone());
    let model_api = models.api_routes();
    let emit = events.clone();
    // The routes a view reaches through the window that hosts it, which a
    // window reaches itself too.
    let reachable = Router::new()
        .merge(files::routes(Files {
            levels: level_store.clone(),
            deny_read,
            mounts_of: {
                let hosts = hosts.clone();
                Box::new(move |app| {
                    hosts
                        .mounts_of(app)
                        .into_iter()
                        .map(|mount| PathBuf::from(mount.path))
                        .filter(|path| hands.refusal(app, path).is_none())
                        .collect()
                })
            },
            app_data_dir: data_root.join("app-data"),
            store: store.clone(),
            agents: catalogue.clone(),
            roots: harness::Roots::new(data_root.to_path_buf()),
            fence: fence.clone(),
        }))
        .merge(terminals::routes(
            terminals,
            catalogue.clone(),
            grants.clone(),
            level_store,
            policy,
            authority.clone(),
        ))
        .merge(peers::routes(peers, catalogue.clone()))
        .merge(sessions::routes(Sessions {
            data_root: data_root.to_path_buf(),
            store: store.clone(),
            harness: harness.clone(),
            catalogue,
            models: models.clone(),
            assets,
            authority: authority.clone(),
            grants: grants.clone(),
            fence: fence.clone(),
            surface: surface.clone(),
            hosts: hosts.clone(),
            contexts,
            index: index.clone(),
            log: log.clone(),
            emit: Arc::new(move |event| emit.emit(event)),
        }))
        .merge(apps::routes(apps))
        .merge(index::search_routes(index.clone()))
        .nest("/models", models::routes(models));
    let emit = events.clone();
    let remote = Remote::start(RemoteOptions {
        data_root: data_root.to_path_buf(),
        secrets: secrets.clone(),
        asks: asks.clone(),
        attachments: attachments.clone(),
        authority: authority.clone(),
        log: log.clone(),
        emit: Arc::new(move |event| emit.emit(event)),
    });
    started.remote = Some(remote.clone());
    let (views, view_bytes) = views::routes(views, reachable);
    let open = open.merge(view_bytes);
    let modules = Router::new()
        .merge(views)
        .nest("/remote", remote::routes(remote.clone()))
        .nest("/model-api", model_api)
        .merge(consent::routes(Consent {
            asks,
            levels: levels.clone(),
            grants: grants.clone(),
            log: log.clone(),
        }))
        .merge(account::routes(account))
        .merge(jshost::surface::routes(surface))
        .merge(sensors::routes(sensors))
        .merge(apps::triggers::routes(triggers))
        .merge(apps::notices::routes(notices, hosts.clone()))
        .merge(mcp::routes(mcp.clone(), hosts.clone()))
        .merge(index::routes(index.clone()));

    let (closing, closed) = watch::channel(false);
    let (shutdown, asked) = mpsc::channel(1);
    let platform = Arc::new(Platform {
        instance_id: instance_id.clone(),
        bootstrap,
        log: log.clone(),
        authority,
        attachments: attachments.clone(),
        grants,
        store,
        events,
        fence: fence.clone(),
        running: {
            let turns = harness.clone();
            Box::new(move || turns.running())
        },
        closing: closed.clone(),
        shutdown,
    });
    let routes = router(platform, open, modules);
    let remote_routes = routes.clone();
    let mut until = closed;
    let serving = tokio::spawn(async move {
        let _ = axum::serve(listener, routes)
            .with_graceful_shutdown(async move {
                let _ = until.wait_for(|closing| *closing).await;
            })
            .await;
    });
    started.listener = Some((closing, serving));
    // The probe needs the listener, because a fenced run must fail to
    // reach the daemon's port.
    let report = fence.probe().await;
    let level = if report.enforced {
        LogLevel::Info
    } else {
        LogLevel::Warn
    };
    log.write("fence", level, &report.status);
    // The connectors and the apps' MCP servers connect once the fence is
    // known.
    mcp.start();

    write_discovery(
        data_root,
        &DiscoveryFile {
            pid: std::process::id(),
            port,
            instance_id: instance_id.clone(),
            api: PLATFORM_API,
        },
    )?;
    log.write(
        "boot",
        LogLevel::Info,
        &format!("listening on 127.0.0.1:{port} as {instance_id}"),
    );
    harness.resume_all(resumed);
    // Paired computers reach the router once the open turns resumed, so a
    // post of theirs never starts a turn beside one that resumes.
    remote.serve(remote_routes).await;
    // The rooms this platform joined before it stopped, for the apps that
    // may still be in a room.
    rejoining.resume(move |app| {
        members.runnable(app).is_none()
            && members
                .manifest(app)
                .and_then(|m| m.uses)
                .is_some_and(|uses| uses.contains(&Uses::Peers))
    });
    tokio::spawn(async move { hosts.ensure_services().await });
    Ok((port, attachments, asked))
}

/// Tells each running backend whose app's hotkeys moved the keys that
/// fire them now.
fn tell_hotkeys(triggers: &Triggers, hosts: &Hosts) {
    for (app, hotkeys) in triggers.hotkeys_moved() {
        hosts.event(&app, "triggers.hotkeys", json!({ "hotkeys": hotkeys }));
    }
}

/// The ids of the enabled apps, in id order.
fn enabled_apps(catalogue: &Catalogue) -> Vec<String> {
    catalogue
        .records()
        .into_iter()
        .filter(|record| record.state == AppState::Enabled)
        .map(|record| record.id)
        .collect()
}

/// What the backends and the index hear of the platform: a grant that
/// becomes a new mount restarts the backend that lacks it; an app that
/// becomes a service, or comes back, is started; a change of the set of
/// enabled apps reaches every running backend; every move of a job
/// reaches the backend of the app that owns it; a model download's
/// progress and its end reach every running backend that names `models`,
/// and a change of an app's model of a kind reaches that app's backend
/// where it names `models`; a conversation an app started tells that app
/// when a turn of it ends; a change of a grant or an app brings the
/// index's places and documents in line, and a change of a provider or a
/// role lets the index look for a new embedding model; a change of an app settles the
/// models waiting to become an app's own; a change of the triggers or the
/// apps tells each backend whose hotkeys moved their keys now. The work
/// runs on tasks of its own, because a store emits while it holds its lock.
#[allow(clippy::too_many_arguments)]
fn react(
    events: &Arc<EventBus>,
    hosts: &Arc<Hosts>,
    catalogue: &Arc<Catalogue>,
    store: &Arc<SessionStore>,
    mcp: &Arc<Mcp>,
    index: &Arc<Index>,
    triggers: &Arc<Triggers>,
    models: &Arc<Models>,
) -> Subscription {
    let index = index.clone();
    let triggers = triggers.clone();
    let hosts = hosts.clone();
    let mcp = mcp.clone();
    let catalogue = catalogue.clone();
    let store = store.clone();
    let models = models.clone();
    let enabled = Arc::new(Mutex::new(enabled_apps(&catalogue)));
    events.subscribe(move |event| match &**event {
        PlatformEvent::GrantChanged => {
            let changed = triggers.clone();
            tokio::spawn(async move { changed.grants_changed() });
            let hosts = hosts.clone();
            tokio::spawn(async move { hosts.grants_changed().await });
            let index = index.clone();
            tokio::spawn(async move { index.refresh() });
        }
        PlatformEvent::Models(ModelEvent::ProviderChanged { .. }) => {
            let index = index.clone();
            tokio::spawn(async move { index.models_changed() });
        }
        PlatformEvent::Models(ModelEvent::JobProgress { job }) => {
            hosts.event(&job.app, "job.progress", json!({ "job": job }));
        }
        PlatformEvent::Models(ModelEvent::Download { download }) => {
            hosts.event_using(
                Uses::Models,
                "models.download",
                &json!({ "download": download }),
            );
        }
        PlatformEvent::Models(ModelEvent::Chosen { app, kind, chosen }) => {
            hosts.event_of_using(
                app,
                Uses::Models,
                "models.chosen",
                json!({ "kind": kind, "chosen": chosen }),
            );
        }
        PlatformEvent::SettingsChanged { app, values } => {
            hosts.event(app, "settings.changed", json!({ "values": values }));
        }
        PlatformEvent::SessionDeleted { id } => hosts.session_deleted(id),
        PlatformEvent::PeersChanged { room } => {
            hosts.deliver(&room.app, "peers.changed", json!({ "room": room }));
        }
        PlatformEvent::PeersEnded { app, room } => {
            hosts.deliver(app, "peers.ended", json!({ "room": room }));
        }
        PlatformEvent::PeersMessage {
            app,
            room,
            from,
            data,
        } => {
            hosts.deliver(
                app,
                "peers.message",
                json!({ "room": room, "from": from, "data": data }),
            );
        }
        PlatformEvent::TriggersChanged => {
            let (changed, told) = (triggers.clone(), hosts.clone());
            tokio::spawn(async move { tell_hotkeys(&changed, &told) });
        }
        PlatformEvent::AppChanged { .. } => {
            let (changed, told) = (triggers.clone(), hosts.clone());
            tokio::spawn(async move {
                changed.apps_changed();
                tell_hotkeys(&changed, &told);
            });
            let servers = mcp.clone();
            tokio::spawn(async move { servers.apps_changed().await });
            let index = index.clone();
            tokio::spawn(async move { index.refresh() });
            let waiting = models.clone();
            tokio::spawn(async move { waiting.apps_changed().await });
            let hosts = hosts.clone();
            let catalogue = catalogue.clone();
            let enabled = enabled.clone();
            tokio::spawn(async move {
                hosts.ensure_services().await;
                let now = enabled_apps(&catalogue);
                let moved = {
                    let mut held = enabled.lock().unwrap_or_else(|e| e.into_inner());
                    let moved = *held != now;
                    *held = now;
                    moved
                };
                if moved {
                    hosts.event_all("apps.changed", &json!({}));
                }
            });
        }
        PlatformEvent::Entry { entry } => {
            let EntryBody::TurnFinished {
                turn, stop_reason, ..
            } = &entry.body
            else {
                return;
            };
            let hosts = hosts.clone();
            let store = store.clone();
            let session = entry.session.clone();
            let data = json!({ "session": session, "turn": turn, "stopReason": stop_reason });
            tokio::spawn(async move {
                let started_by = store
                    .summary(&session)
                    .ok()
                    .flatten()
                    .and_then(|s| s.started_by);
                if let Some(PrincipalRef::App { id }) = started_by {
                    hosts.event(&id, "session.finished", data);
                }
            });
        }
        _ => {}
    })
}

/// Logs how one step of a close ended.
fn logged(log: &LocalLog, name: &str, outcome: Result<(), String>) {
    match outcome {
        Ok(()) => log.write("boot", LogLevel::Info, &format!("closed {name}")),
        Err(e) => log.write("boot", LogLevel::Error, &format!("{name}: {e}")),
    }
}

/// Closes what boot started, the last first.
async fn teardown(log: &LocalLog, started: Started) {
    if let Some((closing, serving)) = started.listener {
        let _ = closing.send(true);
        let bound = Duration::from_millis(LISTENER_MS);
        match tokio::time::timeout(bound, serving).await {
            Ok(_) => logged(log, "the listener", Ok(())),
            Err(_) => log.write(
                "boot",
                LogLevel::Warn,
                &format!("the listener did not close within {LISTENER_MS} ms"),
            ),
        }
    }
    drop(started.reactions);
    drop(started.hand_offs);
    if let Some(peers) = started.peers {
        peers.close_all().await;
        logged(log, "the rooms", Ok(()));
    }
    if let Some(remote) = started.remote {
        remote.close().await;
        logged(log, "the remote endpoint", Ok(()));
    }
    if let Some(opened) = started.opened {
        opened.close_all();
        logged(log, "the watches of opened files", Ok(()));
    }
    if let Some(mcp) = started.mcp {
        mcp.close_all().await;
        logged(log, "the MCP servers", Ok(()));
    }
    if let Some(hosts) = started.hosts {
        hosts.stop_all("shutdown").await;
        logged(log, "the app hosts", Ok(()));
    }
    if let Some(worker) = started.worker {
        worker.close().await;
        logged(log, "the JS host", Ok(()));
    }
    if let Some(models) = started.models {
        models.close().await;
        logged(log, "the model registry", Ok(()));
    }
    if let Some(fence) = started.fence {
        fence.close();
        logged(log, "the fence", Ok(()));
    }
    if let Some(eviction) = started.eviction {
        eviction.abort();
        logged(log, "the transcript eviction", Ok(()));
    }
    if let Some(assets) = started.assets {
        assets.close();
        logged(log, "the asset store", Ok(()));
    }
    if let Some(store) = started.store {
        store.close();
        logged(log, "the session store", Ok(()));
    }
}

impl Daemon {
    /// The one shutdown path: nothing new starts, the running turns finish
    /// under the drain's share of the bound, what the drain cut is stopped
    /// and awaited until it stopped writing, and the commands end; then the
    /// attachments end with the restart, the discovery file goes, then the
    /// teardown and the lock.
    pub async fn close(self) {
        self.log.write("boot", LogLevel::Info, "closing");
        if let Some(harness) = &self.started.harness {
            harness.stop_accepting();
            let still = harness
                .drain(Duration::from_millis(SHUTDOWN_MS - TEARDOWN_MS))
                .await;
            if still > 0 {
                self.log.write(
                    "boot",
                    LogLevel::Warn,
                    &format!("{still} turns were cut by the drain"),
                );
            }
            let bound = Duration::from_millis(TEARDOWN_MS - EXIT_MS);
            let closed = tokio::time::timeout(bound, harness.close_all()).await;
            logged(
                &self.log,
                "the running turns",
                closed.map_err(|_| "they did not stop within the bound".to_string()),
            );
            harness.stop_all_programs();
            logged(&self.log, "the programs", Ok(()));
            harness.stop_all_commands().await;
            logged(&self.log, "the commands", Ok(()));
        }
        // The person's shells end before the process does.
        if let Some(terminals) = &self.started.terminals {
            terminals.close_all().await;
            logged(&self.log, "the terminals", Ok(()));
        }
        self.attachments.end_all(DetachReason::Restart);
        logged(&self.log, "the attachments", Ok(()));
        logged(
            &self.log,
            "the discovery file",
            remove_discovery(&self.data_root).map_err(|e| e.to_string()),
        );
        teardown(&self.log, self.started).await;
        self.lock.release();
        logged(&self.log, "the data root lock", Ok(()));
    }
}
