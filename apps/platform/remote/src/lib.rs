//! Remote surfaces: the platform's API over iroh for the computers paired
//! with this one. A computer is paired once the person confirms it in a
//! desktop window here, and then reaches every route a window on this
//! computer reaches, with the person's full authority, through the
//! attachments it registers without the bootstrap token, until it is
//! unpaired. Each bi-stream of a connection carries one HTTP/1.1
//! connection to the platform's router, every request marked with the
//! peer it came from; a computer that is not paired reaches `POST /pair`
//! alone. The endpoint has a key of its own, so the dialer of the Servers
//! and the account link keep theirs, and the computers on the same network
//! find it over mDNS.

mod computers;
mod routes;

use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::Arc;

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

pub use computers::Computers;
pub use routes::routes;

/// The one protocol the platform's endpoint accepts.
pub const PLATFORM_ALPN: &[u8] = b"hearthscale/platform/1";
/// The mDNS service a platform advertises its endpoint under.
pub const MDNS_SERVICE: &str = "hearthscale-platform";
/// The keychain entry of the endpoint's key.
const KEY: &str = "remote-secret";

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

pub struct Remote {
    /// None when the endpoint did not bind; the reason went to the log.
    endpoint: Option<Endpoint>,
    paired: Computers,
    options: RemoteOptions,
}

/// This computer's name, as a computer that pairs with it shows it.
pub fn computer_name() -> String {
    gethostname::gethostname().to_string_lossy().into_owned()
}

/// The key a computer drives other computers with, minted on first use and
/// kept in the platform's keychain beside the endpoint's own.
pub fn driver_key(secrets: &KeychainStore) -> Result<SecretKey, String> {
    hex_key(secrets, "driver-secret").map(|bytes| SecretKey::from_bytes(&bytes))
}

impl Remote {
    /// Reads the paired computers and binds the endpoint; the routes over
    /// it are served once `serve` has the router.
    pub async fn start(options: RemoteOptions) -> Arc<Remote> {
        let (paired, problem) = Computers::load(options.data_root.join("paired.json"));
        if let Some(problem) = problem {
            options.log.write("remote", LogLevel::Warn, &problem);
        }
        let endpoint = match bind(&options.secrets).await {
            Ok(endpoint) => Some(endpoint),
            Err(why) => {
                options.log.write(
                    "remote",
                    LogLevel::Warn,
                    &format!("no computer can pair with this one: {why}"),
                );
                None
            }
        };
        Arc::new(Remote {
            endpoint,
            paired,
            options,
        })
    }

    pub fn state(&self) -> RemoteState {
        RemoteState {
            endpoint_id: self.endpoint.as_ref().map(|e| e.id().to_string()),
            paired: self.paired.all(),
        }
    }

    /// Accepts every connection: a paired computer's reaches `router`, any
    /// other's the pairing alone.
    pub fn serve(self: &Arc<Self>, router: Router) {
        let Some(endpoint) = self.endpoint.clone() else {
            return;
        };
        let remote = self.clone();
        tokio::spawn(async move {
            while let Some(incoming) = endpoint.accept().await {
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
                            _ => refused(ErrorCode::Unauthorized, "this computer is not paired"),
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
        if let Some(endpoint) = &self.endpoint {
            endpoint.close().await;
        }
    }
}

/// Binds the endpoint with its key from the keychain.
async fn bind(secrets: &KeychainStore) -> Result<Endpoint, String> {
    let key = hex_key(secrets, KEY)?;
    Endpoint::builder(presets::N0)
        .secret_key(SecretKey::from_bytes(&key))
        .address_lookup(MdnsAddressLookup::builder().service_name(MDNS_SERVICE))
        .alpns(vec![PLATFORM_ALPN.to_vec()])
        .bind()
        .await
        .map_err(|e| e.to_string())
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
