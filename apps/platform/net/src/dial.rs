//! The iroh dialer: reaches a peer by its endpoint id, through the
//! relay's lookup or, on this computer's network, the peer's mDNS service.
//! A `Dialer` binds one endpoint for its key and dials every peer from it,
//! because the relay routes a key's traffic to the newest endpoint that
//! holds the key: two endpoints of one key would take each other's
//! answers. The endpoint advertises no ALPN, accepts nothing and publishes
//! no address, so a dial with the key of an endpoint that serves leaves
//! that endpoint's record as it is. The command line sends its requests to
//! a paired computer straight over the connection. The registry pipes each
//! socket of a loopback listener through one bi-stream of a paired
//! Server's connection instead, so one HTTP client reaches the Server as
//! it reaches every other address; the listener's port is the daemon's
//! own while the dial lives, so no fenced process and no app reaches the
//! Server through it.

use std::str::FromStr;
use std::time::Duration;

use fence::hosts::Served;
use iroh::address_lookup::{DnsAddressLookup, PkarrResolver};
use iroh::endpoint::{Connection, VarInt, default_relay_mode, presets};
use iroh::{Endpoint, EndpointId, SecretKey};
use iroh_mdns_address_lookup::MdnsAddressLookup;
use tokio::io::{AsyncWriteExt, copy};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;

/// A dial that did not reach the peer. `close_reason` carries the words of
/// the failed connection, the peer's own close code and reason among them
/// where it sent one, and is none where no connection was attempted.
pub struct DialFailed {
    pub close_reason: Option<String>,
}

/// One key's endpoint, bound at its first dial and again after it closed,
/// and the mDNS service its peers advertise under.
pub struct Dialer {
    key: SecretKey,
    service: String,
    endpoint: tokio::sync::Mutex<Option<Endpoint>>,
}

/// A command's one connection to a peer, from an endpoint of its own;
/// closing it unbinds the endpoint.
pub struct Reached {
    dialer: Dialer,
    connection: Connection,
}

/// One dial as the registry keeps it. A completed dial is not an approved
/// dial, so the handle carries the peer's close reason beside the proxy's
/// URL; closing it closes its connection, never the shared endpoint.
pub struct Dial {
    pub base_url: String,
    connection: Connection,
    proxy: JoinHandle<()>,
    _served: Served,
}

const UNTRIED: DialFailed = DialFailed { close_reason: None };

/// How long a newly bound endpoint waits to reach its relay before it
/// dials anyway.
const ONLINE: Duration = Duration::from_secs(5);

/// An endpoint id as a person typed it, in its hex form; the reason in
/// words when it is none.
pub fn endpoint_id_from(word: &str) -> Result<String, String> {
    EndpointId::from_str(word.trim())
        .map(|id| id.to_string())
        .map_err(|_| format!("\"{word}\" is not an endpoint id"))
}

/// Closes a connection this side is done with.
pub fn hang_up(connection: &Connection) {
    connection.close(VarInt::from_u32(0), b"done");
}

impl Dialer {
    /// A dialer for `key` that finds peers on this computer's network
    /// under the mDNS `service`; nothing binds until the first dial.
    pub fn new(key: SecretKey, service: &str) -> Dialer {
        Dialer {
            key,
            service: service.to_string(),
            endpoint: tokio::sync::Mutex::new(None),
        }
    }

    /// The endpoint every dial of this key leaves from, bound now where
    /// none is open.
    async fn endpoint(&self) -> Result<Endpoint, DialFailed> {
        let mut held = self.endpoint.lock().await;
        if let Some(endpoint) = held.as_ref().filter(|e| !e.is_closed()) {
            return Ok(endpoint.clone());
        }
        let endpoint = Endpoint::builder(presets::Minimal)
            .secret_key(self.key.clone())
            .address_lookup(PkarrResolver::n0_dns())
            .address_lookup(DnsAddressLookup::n0_dns())
            .address_lookup(
                MdnsAddressLookup::builder()
                    .service_name(&self.service)
                    .advertise(false),
            )
            .relay_mode(default_relay_mode())
            .alpns(Vec::new())
            .bind()
            .await
            .map_err(|_| UNTRIED)?;
        // With no internet no relay answers, and the peer's mDNS still gives
        // its addresses on the same network.
        let _ = tokio::time::timeout(ONLINE, endpoint.online()).await;
        *held = Some(endpoint.clone());
        Ok(endpoint)
    }

    /// Dials the peer by its endpoint id alone, which the relay or the
    /// network's mDNS resolves, on `alpn`.
    pub async fn connect(&self, endpoint_id: &str, alpn: &[u8]) -> Result<Connection, DialFailed> {
        let remote = EndpointId::from_str(endpoint_id).map_err(|_| UNTRIED)?;
        let endpoint = self.endpoint().await?;
        endpoint
            .connect(remote, alpn)
            .await
            .map_err(|e| DialFailed {
                close_reason: Some(e.to_string()),
            })
    }

    /// Reaches the peer as `connect` does and binds the local proxy.
    pub async fn dial(&self, endpoint_id: &str, alpn: &[u8]) -> Result<Dial, DialFailed> {
        let connection = self.connect(endpoint_id, alpn).await?;
        let bound = TcpListener::bind(("127.0.0.1", 0))
            .await
            .and_then(|listener| listener.local_addr().map(|at| (listener, at.port())));
        let (listener, port) = match bound {
            Ok(bound) => bound,
            Err(_) => {
                hang_up(&connection);
                return Err(UNTRIED);
            }
        };
        let proxied = connection.clone();
        let proxy = tokio::spawn(async move {
            while let Ok((socket, _)) = listener.accept().await {
                tokio::spawn(bridge(socket, proxied.clone()));
            }
        });
        Ok(Dial {
            base_url: format!("http://127.0.0.1:{port}"),
            connection,
            proxy,
            _served: Served::hold(port),
        })
    }

    /// Closes the endpoint with every connection of it.
    pub async fn close(&self) {
        if let Some(endpoint) = self.endpoint.lock().await.take() {
            endpoint.close().await;
        }
    }
}

/// Dials one peer from an endpoint bound for this one connection, which
/// the relay or the network's mDNS under `service` resolves, on `alpn`.
pub async fn reach(
    key: SecretKey,
    endpoint_id: &str,
    alpn: &[u8],
    service: &str,
) -> Result<Reached, DialFailed> {
    let dialer = Dialer::new(key, service);
    match dialer.connect(endpoint_id, alpn).await {
        Ok(connection) => Ok(Reached { dialer, connection }),
        Err(failed) => {
            dialer.close().await;
            Err(failed)
        }
    }
}

/// Pipes one proxied socket through its own bi-stream. A stream that dies
/// takes the socket with it, so the request on this side fails at once
/// instead of waiting out its own deadline.
async fn bridge(socket: TcpStream, connection: Connection) {
    let Ok((mut send, mut recv)) = connection.open_bi().await else {
        return;
    };
    let (mut read, mut write) = socket.into_split();
    let up = async {
        let _ = copy(&mut read, &mut send).await;
        let _ = send.finish();
    };
    let down = async {
        let _ = copy(&mut recv, &mut write).await;
        let _ = write.shutdown().await;
    };
    tokio::join!(up, down);
}

impl Reached {
    pub fn connection(&self) -> Connection {
        self.connection.clone()
    }

    pub async fn close(&self) {
        self.dialer.close().await;
    }
}

impl Dial {
    /// The peer's own close code and reason once the connection carries
    /// one: a handshake completes before the far side decides, so this is
    /// what separates a machine that refused this computer from one that
    /// was never reached.
    pub fn close_reason(&self) -> Option<String> {
        self.connection.close_reason().map(|e| e.to_string())
    }

    pub fn close(&self) {
        self.proxy.abort();
        hang_up(&self.connection);
    }
}
