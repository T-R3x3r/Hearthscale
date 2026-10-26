//! Remote surfaces: the platform's API over iroh for the computers paired
//! with this one, while the person's switch lets paired computers control
//! it. The switch is off until the person turns it on; while it is off no
//! endpoint is bound, nothing is advertised and no pairing card opens. A
//! computer is paired once the person confirms it in a desktop window
//! here, and then reaches every route a window on this computer reaches,
//! with the person's full authority, through the attachments it registers
//! without the bootstrap token, until it is unpaired. Each bi-stream of a
//! connection carries one HTTP/1.1 connection to the platform's router,
//! every request marked with the peer it came from; a computer that is not
//! paired reaches `POST /pair` alone. The endpoint has a key of its own,
//! which is this computer's endpoint id on both sides: the id another
//! computer pairs with, and the id this computer dials the computers it
//! drives with. The computers on the same network find the endpoint over
//! mDNS.

mod computers;
mod routes;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use authority::http::refused;
use authority::log::AuthorityLog;
use authority::principals::Peer;
use authority::secrets::{KeychainStore, hex_key};
use authority::tokens::Attachments;
use axum::extract::Request;
use axum::middleware::{self, Next};
use axum::routing::post;
use axum::{Extension, Router};
use contract::authority::{AuthorityAct, DetachReason};
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use contract::remote::{PairedComputer, RemoteState};
use contract::surface::ErrorCode;
use hyper::server::conn::http1;
use hyper_util::rt::TokioIo;
use hyper_util::service::TowerToHyperService;
use iroh::endpoint::{Connection, presets};
use iroh::{Endpoint, EndpointId, SecretKey};
use iroh_mdns_address_lookup::MdnsAddressLookup;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use toolkit::files::atomic_write;
use toolkit::locked;

pub use computers::Computers;
pub use routes::routes;

/// The one protocol the platform's endpoint accepts.
pub const PLATFORM_ALPN: &[u8] = b"hearthscale/platform/1";
/// The mDNS service a platform advertises its endpoint under.
pub const MDNS_SERVICE: &str = "hearthscale-platform";
/// The keychain entry of this computer's key.
const KEY: &str = "remote-secret";
/// The file of the data root that keeps the switch.
const SWITCH_FILE: &str = "remote-control.json";
/// How long a computer waits after one pairing request before the next.
const ASK_EVERY: Duration = Duration::from_secs(30);

pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

pub struct RemoteOptions {
    pub data_root: PathBuf,
    pub secrets: Arc<KeychainStore>,
    pub asks: Arc<consent::asks::Asks>,
    pub attachments: Arc<Attachments>,
    pub authority: Arc<AuthorityLog>,
    pub log: Arc<dyn Log>,
    pub emit: Emit,
}

/// `remote-control.json`: the one switch.
#[derive(Serialize, Deserialize)]
struct Switch {
    on: bool,
}

/// The switch and the endpoint that runs while it is on.
struct Control {
    on: bool,
    endpoint: Option<Endpoint>,
    /// Why the endpoint does not run as the switch says.
    problem: Option<String>,
}

/// A computer's last pairing request: when it came, and whether its card
/// is still open.
struct Asked {
    at: Instant,
    open: bool,
}

pub struct Remote {
    /// This computer's key, or why the keychain did not give it.
    key: Result<SecretKey, String>,
    switch: PathBuf,
    paired: Computers,
    control: tokio::sync::Mutex<Control>,
    /// The router the endpoint serves, set once the daemon serves.
    router: OnceLock<Router>,
    asked: Mutex<HashMap<String, Asked>>,
    options: RemoteOptions,
}

/// This computer's name, as a computer that pairs with it shows it.
pub fn computer_name() -> String {
    gethostname::gethostname().to_string_lossy().into_owned()
}

/// This computer's key, minted on first use and kept in the platform's
/// keychain: the endpoint's own, and the key it drives other computers
/// with.
pub fn key(secrets: &KeychainStore) -> Result<SecretKey, String> {
    hex_key(secrets, KEY).map(|bytes| SecretKey::from_bytes(&bytes))
}

/// An endpoint id as a person reads and compares it: its first and last
/// eight characters.
pub fn short_id(id: &str) -> String {
    let head: String = id.chars().take(8).collect();
    let tail: String = id
        .chars()
        .skip(id.chars().count().saturating_sub(8))
        .collect();
    format!("{head}…{tail}")
}

/// The switch as the file keeps it, off before the person first turns it
/// on.
fn read_switch(file: &Path) -> Result<bool, String> {
    match std::fs::read(file) {
        Ok(bytes) => serde_json::from_slice::<Switch>(&bytes)
            .map(|switch| switch.on)
            .map_err(|e| format!("{} does not parse: {e}", file.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(format!("{} cannot be read: {e}", file.display())),
    }
}

/// One open pairing card of a computer; dropping it marks the card closed.
pub(crate) struct Asking {
    remote: Arc<Remote>,
    peer: String,
}

impl Drop for Asking {
    fn drop(&mut self) {
        if let Some(asked) = locked(&self.remote.asked).get_mut(&self.peer) {
            asked.open = false;
        }
    }
}

impl Remote {
    /// Reads the switch, the paired computers and this computer's key; the
    /// endpoint starts once `serve` has the router, when the switch is on.
    /// A switch file that cannot be read keeps remote control off, and the
    /// state says why.
    pub async fn start(options: RemoteOptions) -> Arc<Remote> {
        let (paired, problem) = Computers::load(options.data_root.join("paired.json"));
        if let Some(problem) = problem {
            options.log.write("remote", LogLevel::Warn, &problem);
        }
        let switch = options.data_root.join(SWITCH_FILE);
        let (on, problem) = match read_switch(&switch) {
            Ok(on) => (on, None),
            Err(words) => {
                let words = format!("{words}; remote control stays off");
                options.log.write("remote", LogLevel::Error, &words);
                (false, Some(words))
            }
        };
        Arc::new(Remote {
            key: key(&options.secrets),
            switch,
            paired,
            control: tokio::sync::Mutex::new(Control {
                on,
                endpoint: None,
                problem,
            }),
            router: OnceLock::new(),
            asked: Mutex::default(),
            options,
        })
    }

    pub async fn state(&self) -> RemoteState {
        let control = self.control.lock().await;
        RemoteState {
            on: control.on,
            endpoint_id: self.key.as_ref().ok().map(|k| k.public().to_string()),
            problem: control.problem.clone().or_else(|| {
                self.key
                    .as_ref()
                    .err()
                    .map(|why| format!("this computer has no endpoint id: {why}"))
            }),
            paired: self.paired.all(),
        }
    }

    /// Keeps the router the endpoint serves, and starts the endpoint when
    /// the switch is on.
    pub async fn serve(self: &Arc<Self>, router: Router) {
        let _ = self.router.set(router);
        let mut control = self.control.lock().await;
        if !control.on {
            return;
        }
        match self.open().await {
            Ok(endpoint) => control.endpoint = Some(endpoint),
            Err(why) => {
                let words = format!("remote control does not run: {why}");
                self.options.log.write("remote", LogLevel::Warn, &words);
                control.problem = Some(words);
            }
        }
    }

    /// Turns remote control on or off at once and keeps the switch: on
    /// starts the endpoint, off closes it with every connection and every
    /// open pairing card. A switch the file did not keep is reported after.
    pub async fn set_on(self: &Arc<Self>, on: bool) -> Result<(), String> {
        let mut control = self.control.lock().await;
        if on && control.endpoint.is_none() {
            control.endpoint = Some(self.open().await?);
        }
        if !on && let Some(endpoint) = control.endpoint.take() {
            endpoint.close().await;
        }
        control.on = on;
        control.problem = None;
        drop(control);
        (self.options.emit)(PlatformEvent::RemoteChanged);
        let text = serde_json::to_string_pretty(&Switch { on }).map_err(|e| e.to_string())?;
        atomic_write(&self.switch, format!("{text}\n").as_bytes())
            .map_err(|e| format!("{}: {e}", self.switch.display()))
    }

    /// Binds the endpoint with this computer's key and serves each
    /// connection it accepts until it closes: a paired computer's reaches
    /// the router, any other's the pairing alone.
    async fn open(self: &Arc<Self>) -> Result<Endpoint, String> {
        let key = self.key.clone()?;
        let router = self
            .router
            .get()
            .cloned()
            .ok_or("the platform does not serve yet")?;
        let endpoint = Endpoint::builder(presets::N0)
            .secret_key(key)
            .address_lookup(MdnsAddressLookup::builder().service_name(MDNS_SERVICE))
            .alpns(vec![PLATFORM_ALPN.to_vec()])
            .bind()
            .await
            .map_err(|e| e.to_string())?;
        let accepting = endpoint.clone();
        let remote = self.clone();
        tokio::spawn(async move {
            while let Some(incoming) = accepting.accept().await {
                let remote = remote.clone();
                let router = router.clone();
                tokio::spawn(async move {
                    match incoming.await {
                        Ok(connection) => remote.serve_connection(connection, router).await,
                        Err(e) => remote.options.log.write(
                            "remote",
                            LogLevel::Info,
                            &format!("a handshake failed: {e}"),
                        ),
                    }
                });
            }
        });
        Ok(endpoint)
    }

    /// Serves one connection: a paired computer's reaches the router for
    /// as long as it stays paired, request by request; any other's the
    /// pairing alone.
    async fn serve_connection(self: &Arc<Self>, connection: Connection, router: Router) {
        let peer = connection.remote_id().to_string();
        let routes = if self.paired.holds(&peer) {
            let remote = self.clone();
            router
                .route("/pair", post(routes::paired))
                .layer(middleware::from_fn(move |request: Request, next: Next| {
                    let remote = remote.clone();
                    async move {
                        match request.extensions().get::<Peer>() {
                            Some(Peer(peer)) if remote.paired.holds(peer) => {
                                next.run(request).await
                            }
                            _ => refused(ErrorCode::Unauthorized, routes::not_paired_words()),
                        }
                    }
                }))
        } else {
            routes::pairing(self.clone(), connection.clone())
        };
        let routes = routes.layer(Extension(Peer(peer)));
        while let Ok((send, recv)) = connection.accept_bi().await {
            let service = TowerToHyperService::new(routes.clone());
            tokio::spawn(async move {
                let io = TokioIo::new(tokio::io::join(recv, send));
                let _ = http1::Builder::new().serve_connection(io, service).await;
            });
        }
    }

    /// Takes a pairing request of a computer: refused while its card is
    /// open, and within `ASK_EVERY` of its last request.
    pub(crate) fn ask(self: &Arc<Self>, peer: &str) -> Result<Asking, String> {
        let mut asked = locked(&self.asked);
        asked.retain(|_, a| a.open || a.at.elapsed() < ASK_EVERY);
        if let Some(last) = asked.get(peer) {
            let name = computer_name();
            return Err(if last.open {
                format!("a pairing card of this computer is open on {name} already")
            } else {
                let wait = ASK_EVERY.saturating_sub(last.at.elapsed()).as_secs().max(1);
                format!(
                    "{name} takes one pairing request from a computer every {} seconds; ask again in {wait} seconds",
                    ASK_EVERY.as_secs()
                )
            });
        }
        asked.insert(
            peer.to_string(),
            Asked {
                at: Instant::now(),
                open: true,
            },
        );
        Ok(Asking {
            remote: self.clone(),
            peer: peer.to_string(),
        })
    }

    /// Keeps a computer the person confirmed.
    fn pair(&self, computer: PairedComputer) -> Result<(), String> {
        self.paired.keep(computer.clone())?;
        self.record(AuthorityAct::Paired {
            endpoint_id: computer.endpoint_id,
            name: computer.name,
        });
        (self.options.emit)(PlatformEvent::RemoteChanged);
        Ok(())
    }

    /// Forgets a paired computer: its requests are refused from now and its
    /// attachments end. False when it was not paired.
    pub fn unpair(&self, endpoint_id: &str) -> Result<bool, String> {
        if !self.paired.forget(endpoint_id)? {
            return Ok(false);
        }
        for attachment in self.options.attachments.list() {
            if attachment.peer.as_deref() == Some(endpoint_id) {
                self.options
                    .attachments
                    .end(&attachment.id, DetachReason::Unpaired);
            }
        }
        self.record(AuthorityAct::Unpaired {
            endpoint_id: endpoint_id.to_string(),
        });
        (self.options.emit)(PlatformEvent::RemoteChanged);
        Ok(true)
    }

    fn record(&self, act: AuthorityAct) {
        if let Err(e) = self.options.authority.append(PrincipalRef::Core, act) {
            self.options.log.write(
                "remote",
                LogLevel::Error,
                &format!("the authority log was not written: {e}"),
            );
        }
    }

    pub async fn close(&self) {
        if let Some(endpoint) = self.control.lock().await.endpoint.take() {
            endpoint.close().await;
        }
    }
}

/// An endpoint id as a person typed it, in its hex form; the reason in
/// words when it is none.
pub fn endpoint_id_of(word: &str) -> Result<String, String> {
    EndpointId::from_str(word.trim())
        .map(|id| id.to_string())
        .map_err(|_| format!("\"{word}\" is not an endpoint id"))
}

/// The computers this one drives, kept in its data root.
pub fn driven(data_root: &Path) -> (Computers, Option<String>) {
    Computers::load(data_root.join("remotes.json"))
}
