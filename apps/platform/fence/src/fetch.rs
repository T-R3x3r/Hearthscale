//! The platform's own downloads: one GET of an address with the resolved
//! address pinned, so a name cannot resolve one way for the check and
//! another for the dial, and redirects followed by hand with the same
//! checks, five at most. An address that resolves into a private range is
//! refused unless the download is local, and anything but https is
//! refused unless every address of the host is private. The body is
//! handed back unread.

use std::net::{IpAddr, SocketAddr};

use bytes::Bytes;
use http_body_util::Empty;
use hyper::Request;
use hyper::body::Incoming;
use hyper::header::{HOST, LOCATION};
use hyper_util::rt::TokioIo;
use tokio::net::TcpStream;
use url::{Position, Url};

use crate::hosts::{bare, is_private_address, lookup_host};
use crate::relay::tls_over;

const REDIRECTS_MAX: usize = 5;

/// An answer whose body is still on the wire.
pub struct Fetched {
    pub status: u16,
    pub body: Incoming,
}

fn is_loopback_host(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "::1")
}

/// Every address a host resolves to; a loopback name is this computer.
async fn resolve_all(host: &str) -> Result<Vec<IpAddr>, String> {
    if let Ok(address) = host.parse::<IpAddr>() {
        return Ok(vec![address]);
    }
    if is_loopback_host(host) {
        return Ok(vec![IpAddr::from([127, 0, 0, 1])]);
    }
    lookup_host(host)
        .await
        .map_err(|_| format!("{host} did not resolve"))
}

/// The address a hop is dialled at, once its host passed the checks.
async fn checked_address(url: &Url, local: bool) -> Result<IpAddr, String> {
    let host = bare(url.host_str().unwrap_or_default()).to_string();
    let addresses = resolve_all(&host).await?;
    let first = addresses
        .first()
        .copied()
        .ok_or_else(|| format!("{host} did not resolve"))?;
    if local && is_loopback_host(&host) {
        return Ok(first);
    }
    if !local && let Some(private) = addresses.iter().find(|a| is_private_address(**a)) {
        return Err(format!(
            "refused: {host} resolves into a private address range ({private})"
        ));
    }
    let inside = addresses.iter().all(|a| is_private_address(*a));
    if url.scheme() != "https" && !(url.scheme() == "http" && inside) {
        return Err(format!("refused: {} is not an https address", url.as_str()));
    }
    Ok(first)
}

/// One GET at a pinned address, plain or under TLS.
async fn hop(url: &Url, address: IpAddr) -> Result<hyper::Response<Incoming>, String> {
    let port = url.port_or_known_default().unwrap_or(80);
    let plain = TcpStream::connect(SocketAddr::new(address, port))
        .await
        .map_err(|e| e.to_string())?;
    let request = Request::builder()
        .uri(&url[Position::BeforePath..Position::AfterQuery])
        .header(HOST, &url[Position::BeforeHost..Position::AfterPort])
        .body(Empty::<Bytes>::new())
        .map_err(|e| e.to_string())?;
    if url.scheme() == "https" {
        let secure = tls_over(plain, url.host_str().unwrap_or_default())
            .await
            .map_err(|e| e.to_string())?;
        send(TokioIo::new(secure), request).await
    } else {
        send(TokioIo::new(plain), request).await
    }
}

async fn send<S>(
    io: TokioIo<S>,
    request: Request<Empty<Bytes>>,
) -> Result<hyper::Response<Incoming>, String>
where
    S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin + Send + 'static,
{
    let (mut sender, connection) = hyper::client::conn::http1::handshake(io)
        .await
        .map_err(|e| e.to_string())?;
    tokio::spawn(connection);
    sender
        .send_request(request)
        .await
        .map_err(|e| e.to_string())
}

/// One GET of an address and the redirects it answers. `local` lets a
/// download reach addresses on this computer and the local network.
pub async fn safe_get(address: &str, local: bool) -> Result<Fetched, String> {
    let mut url = Url::parse(address).map_err(|_| "Invalid URL".to_string())?;
    for _ in 0..REDIRECTS_MAX {
        let pinned = checked_address(&url, local).await?;
        let answer = hop(&url, pinned).await?;
        let status = answer.status().as_u16();
        if (300..400).contains(&status) {
            let Some(location) = answer
                .headers()
                .get(LOCATION)
                .and_then(|l| l.to_str().ok())
                .map(String::from)
            else {
                return Ok(Fetched {
                    status,
                    body: answer.into_body(),
                });
            };
            url = url
                .join(&location)
                .map_err(|_| format!("{location} is not a URL"))?;
            continue;
        }
        return Ok(Fetched {
            status,
            body: answer.into_body(),
        });
    }
    Err("too many redirects".into())
}
