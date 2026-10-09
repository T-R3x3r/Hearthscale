//! The iroh dialer: reaches a paired Server by its endpoint id and pipes
//! each socket of a local loopback listener through one outbound
//! bi-stream, so the one HTTP client reaches it as it reaches every other
//! provider. The endpoint it binds advertises no ALPN and accepts nothing.
//! The listener's port is the platform's own while the dial lives, so no
//! fenced process and no app reaches the Server through it.

use std::str::FromStr;

use fence::hosts::Served;
use iroh::endpoint::{Connection, presets};
use iroh::{Endpoint, EndpointId, SecretKey};
use tokio::io::{AsyncWriteExt, copy};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;

use crate::hearthd::IROH_ALPN;

/// A dial that did not reach the peer. `close_reason` carries the words of
/// the failed connection, the peer's own close code and reason among them
/// where it sent one, and is none where no connection was attempted.
pub struct DialFailed {
    pub close_reason: Option<String>,
}

/// One paired Server's dialer as the registry holds it. A completed dial is
/// not an approved dial, so the handle carries the peer's close reason
/// beside the proxy's URL, and closing it unbinds the endpoint.
pub struct EngineDial {
    pub base_url: String,
    endpoint: Endpoint,
    connection: Connection,
    proxy: JoinHandle<()>,
    _served: Served,
}

const UNTRIED: DialFailed = DialFailed { close_reason: None };

/// Binds this machine's endpoint with its iroh secret (hex), dials the
/// Server by its endpoint id alone, which the relay resolves through
/// iroh's own discovery, and binds the local proxy.
pub async fn dial(secret: &str, endpoint_id: &str) -> Result<EngineDial, DialFailed> {
    let key: [u8; 32] = (0..secret.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(secret.get(at..at + 2).unwrap_or(""), 16))
        .collect::<Result<Vec<u8>, _>>()
        .ok()
        .and_then(|bytes| bytes.try_into().ok())
        .ok_or(UNTRIED)?;
    let remote = EndpointId::from_str(endpoint_id).map_err(|_| UNTRIED)?;
    let endpoint = Endpoint::builder(presets::N0)
        .secret_key(SecretKey::from_bytes(&key))
        .alpns(Vec::new())
        .bind()
        .await
        .map_err(|_| UNTRIED)?;
    endpoint.online().await;
    let connection = match endpoint.connect(remote, IROH_ALPN.as_bytes()).await {
        Ok(connection) => connection,
        Err(e) => {
            endpoint.close().await;
            return Err(DialFailed {
                close_reason: Some(e.to_string()),
            });
        }
    };
    let bound = TcpListener::bind(("127.0.0.1", 0))
        .await
        .and_then(|listener| listener.local_addr().map(|at| (listener, at.port())));
    let (listener, port) = match bound {
        Ok(bound) => bound,
        Err(_) => {
            endpoint.close().await;
            return Err(UNTRIED);
        }
    };
    let proxied = connection.clone();
    let proxy = tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            tokio::spawn(bridge(socket, proxied.clone()));
        }
    });
    Ok(EngineDial {
        base_url: format!("http://127.0.0.1:{port}"),
        endpoint,
        connection,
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

impl EngineDial {
    /// The peer's own close code and reason once the connection carries
    /// one: a handshake completes before the far side decides, so this is
    /// what separates a machine that refused this computer from one that
    /// was never reached.
    pub fn close_reason(&self) -> Option<String> {
        self.connection.close_reason().map(|e| e.to_string())
    }

    pub async fn close(&self) {
        self.proxy.abort();
        self.endpoint.close().await;
    }
}
