//! The iroh dialer: reaches a peer by its endpoint id, through the
//! relay's lookup or, on this computer's network, the peer's mDNS service.
//! The endpoint it binds advertises no ALPN, accepts nothing and publishes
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
use iroh::endpoint::{Connection, default_relay_mode, presets};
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

/// A connection to a peer with the endpoint that dialled it; closing it
/// unbinds the endpoint.
pub struct Reached {
    endpoint: Endpoint,
    connection: Connection,
}

/// One dial as the registry keeps it. A completed dial is not an approved
/// dial, so the handle carries the peer's close reason beside the proxy's
/// URL, and closing it unbinds the endpoint.
pub struct Dial {
    pub base_url: String,
    reached: Reached,
    proxy: JoinHandle<()>,
    _served: Served,
}

const UNTRIED: DialFailed = DialFailed { close_reason: None };

/// How long a dial waits to reach its relay before it dials anyway.
const ONLINE: Duration = Duration::from_secs(5);

/// An endpoint id as a person typed it, in its hex form; the reason in
/// words when it is none.
pub fn endpoint_id_from(word: &str) -> Result<String, String> {
    EndpointId::from_str(word.trim())
        .map(|id| id.to_string())
        .map_err(|_| format!("\"{word}\" is not an endpoint id"))
}

/// Binds an endpoint with `key` and dials the peer by its endpoint id
/// alone, which the relay or the network's mDNS under `service` resolves,
/// on `alpn`.
pub async fn reach(
    key: SecretKey,
    endpoint_id: &str,
    alpn: &[u8],
    service: &str,
) -> Result<Reached, DialFailed> {
    let remote = EndpointId::from_str(endpoint_id).map_err(|_| UNTRIED)?;
    let endpoint = Endpoint::builder(presets::Minimal)
        .secret_key(key)
        .address_lookup(PkarrResolver::n0_dns())
        .address_lookup(DnsAddressLookup::n0_dns())
        .address_lookup(
            MdnsAddressLookup::builder()
                .service_name(service)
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
    match endpoint.connect(remote, alpn).await {
        Ok(connection) => Ok(Reached {
            endpoint,
            connection,
        }),
        Err(e) => {
            endpoint.close().await;
            Err(DialFailed {
                close_reason: Some(e.to_string()),
            })
        }
    }
}

/// Reaches the peer as `reach` does and binds the local proxy.
pub async fn dial(
    key: SecretKey,
    endpoint_id: &str,
    alpn: &[u8],
    service: &str,
) -> Result<Dial, DialFailed> {
    let reached = reach(key, endpoint_id, alpn, service).await?;
    let bound = TcpListener::bind(("127.0.0.1", 0))
        .await
        .and_then(|listener| listener.local_addr().map(|at| (listener, at.port())));
    let (listener, port) = match bound {
        Ok(bound) => bound,
        Err(_) => {
            reached.close().await;
            return Err(UNTRIED);
        }
    };
    let proxied = reached.connection.clone();
    let proxy = tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            tokio::spawn(bridge(socket, proxied.clone()));
        }
    });
    Ok(Dial {
        base_url: format!("http://127.0.0.1:{port}"),
        reached,
        proxy,
        _served: Served::hold(port),
    })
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
        self.endpoint.close().await;
    }
}

impl Dial {
    /// The peer's own close code and reason once the connection carries
    /// one: a handshake completes before the far side decides, so this is
    /// what separates a machine that refused this computer from one that
    /// was never reached.
    pub fn close_reason(&self) -> Option<String> {
        self.reached
            .connection
            .close_reason()
            .map(|e| e.to_string())
    }

    pub async fn close(&self) {
        self.proxy.abort();
        self.reached.close().await;
    }
}
