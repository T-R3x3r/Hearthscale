//! The fence's own network proxy: one HTTP proxy and one SOCKS5 proxy on
//! loopback, the only way out of the fence. Every fenced process gets a
//! credential of its own when it starts, bound to the hosts its policy
//! names then and to whether its level lets it reach every address, which
//! is read at each request. A request goes through only to a host its
//! credential covers, at the address the name resolved to when it was
//! checked. A credential that can ask holds the request to another host
//! while it asks, one host at a time, and an allowed host joins what it
//! covers; a refused one is refused again without asking. A host refused
//! with nobody to ask is kept for the process, as a violation. No request
//! reaches a port of the platform's own on this computer, whatever the
//! credential covers. A refused HTTP request is answered with status 403.
//! A credential ends when the fence lets go of its process. A process
//! whose network the sandbox cuts off from loopback hands the proxy a pair
//! of listeners it opened where only it reaches them, and the proxy serves
//! them as its own until the credential ends.

use std::collections::HashMap;
use std::convert::Infallible;
use std::net::{IpAddr, Ipv6Addr, SocketAddr};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use bytes::Bytes;
use http_body_util::combinators::BoxBody;
use http_body_util::{BodyExt, Full};
use hyper::body::Incoming;
use hyper::ext::ReasonPhrase;
use hyper::header::{self, HeaderMap, HeaderValue};
use hyper::server::conn::http1;
use hyper::service::service_fn;
use hyper::{Method, Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use indexmap::IndexSet;
use ports::CancellationToken;
use tokio::io::{AsyncReadExt, AsyncWriteExt, copy_bidirectional};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;
use toolkit::ids::random_hex;

use crate::hosts::{
    Served, allows, bare, host_port, lookup_host, on_this_computer, platform_port, private_refusal,
};

pub use ports::sandbox::{AskHost, EveryHost};

/// How long an accept loop rests after a failed accept, such as one with
/// no file handle left, before it accepts again.
pub(crate) const ACCEPT_REST: Duration = Duration::from_millis(100);

/// The realm a request without a valid credential is asked to sign in to.
const REALM: &str = "Basic realm=\"Hearthscale\"";

/// The headers that belong to one hop and are never forwarded.
const HOP_BY_HOP: [&str; 8] = [
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
];

struct Pass {
    password: String,
    hosts: Mutex<Vec<String>>,
    every_host: EveryHost,
    ask: Option<AskHost>,
    /// Held while one host is asked about.
    asking: tokio::sync::Mutex<()>,
    /// The hosts an answer refused.
    declined: Mutex<IndexSet<String>>,
    /// The hosts refused with nobody to ask.
    refused: Mutex<IndexSet<String>>,
    /// The platform's own port it tried, as `host:port`.
    platform: Mutex<IndexSet<String>>,
    /// Ends the listeners the process handed over.
    ended: CancellationToken,
}

type Passes = Arc<Mutex<HashMap<String, Arc<Pass>>>>;

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Pass {
    fn covers(&self, host: &str, port: u16) -> bool {
        allows(&locked(&self.hosts), host, port)
    }

    /// Whether a host its hosts do not cover may be reached: asked once
    /// while the request waits, when the pass can ask.
    async fn admits(&self, host: &str, port: u16) -> bool {
        let Some(ask) = &self.ask else {
            locked(&self.refused).insert(host.to_string());
            return false;
        };
        let _one = self.asking.lock().await;
        if self.covers(host, port) {
            return true;
        }
        if locked(&self.declined).contains(host) {
            return false;
        }
        match ask(host.to_string()).await {
            Some(true) => {
                locked(&self.hosts).push(host.to_string());
                true
            }
            Some(false) => {
                locked(&self.declined).insert(host.to_string());
                false
            }
            None => {
                locked(&self.refused).insert(host.to_string());
                false
            }
        }
    }
}

/// One process's way out: the proxy addresses with its credential in
/// them, the hosts it was refused, the platform's port it tried, and the
/// end of its credential.
pub struct ProxyPass {
    pub http: String,
    pub socks: String,
    user: String,
    #[cfg(unix)]
    ports: Ports,
    pass: Arc<Pass>,
    passes: Passes,
}

impl ProxyPass {
    pub fn refused(&self) -> Vec<String> {
        locked(&self.pass.refused).iter().cloned().collect()
    }

    pub fn platform(&self) -> Vec<String> {
        locked(&self.pass.platform).iter().cloned().collect()
    }

    /// The user name of the credential.
    #[cfg(target_os = "linux")]
    pub(crate) fn user(&self) -> &str {
        &self.user
    }

    /// The proxy's ports the addresses name.
    #[cfg(unix)]
    pub(crate) fn ports(&self) -> Ports {
        self.ports
    }
}

impl Drop for ProxyPass {
    fn drop(&mut self) {
        self.pass.ended.cancel();
        locked(&self.passes).remove(&self.user);
    }
}

/// Why a request does not go through: the fence refused it, or its name
/// did not resolve.
enum Dial {
    Refused(String),
    Failed(String),
}

struct Shared {
    passes: Passes,
    daemon_port: u16,
    closing: watch::Receiver<bool>,
}

impl Shared {
    /// The pass a credential names, when its password matches.
    fn pass(&self, user: &str, password: &str) -> Option<Arc<Pass>> {
        locked(&self.passes)
            .get(user)
            .filter(|p| p.password == password)
            .cloned()
    }

    /// The addresses one request of a pass is dialled at, or its refusal:
    /// a host the pass does not cover, a private address it does not name,
    /// or a port of the platform's own on this computer, each kept for the
    /// process; or a name that does not resolve. An address is looked up
    /// as itself.
    async fn dial(&self, pass: &Pass, host: &str, port: u16) -> Result<Vec<IpAddr>, Dial> {
        let every = (pass.every_host)();
        if !every && !pass.covers(host, port) && !pass.admits(host, port).await {
            return Err(Dial::Refused(format!(
                "{} is not a host this process may reach",
                host_port(host, port)
            )));
        }
        let found = lookup_host(host).await.map_err(Dial::Failed)?;
        let refusal = if every {
            None
        } else {
            private_refusal(host, &found, &locked(&pass.hosts))
        };
        if let Some(refusal) = refusal {
            locked(&pass.refused).insert(host.to_string());
            return Err(Dial::Refused(refusal));
        }
        if platform_port(port, self.daemon_port) && found.iter().any(|&a| on_this_computer(a)) {
            let target = host_port(host, port);
            locked(&pass.platform).insert(target.clone());
            return Err(Dial::Refused(format!(
                "{target} is Hearthscale's own port, which no fenced process reaches"
            )));
        }
        Ok(found)
    }

    /// Resolves once the proxy closes.
    async fn closed(&self) {
        let mut closing = self.closing.clone();
        let _ = closing.wait_for(|c| *c).await;
    }
}

/// The ports the proxies listen on.
#[derive(Debug, Clone, Copy, Default)]
pub struct Ports {
    pub http: u16,
    pub socks: u16,
}

pub struct FenceProxy {
    shared: Arc<Shared>,
    close: watch::Sender<bool>,
    ports: Mutex<Ports>,
    /// The holds on the two ports it listens on.
    served: Mutex<Vec<Served>>,
}

impl FenceProxy {
    /// `daemon_port` is the platform's own port, which no request reaches.
    pub fn new(daemon_port: u16) -> FenceProxy {
        let (close, closing) = watch::channel(false);
        FenceProxy {
            shared: Arc::new(Shared {
                passes: Arc::default(),
                daemon_port,
                closing,
            }),
            close,
            ports: Mutex::default(),
            served: Mutex::default(),
        }
    }

    pub fn ports(&self) -> Ports {
        *locked(&self.ports)
    }

    /// Starts both proxies on the first two free ports of `range`.
    pub async fn start(&self, range: &[u16]) -> Result<(), String> {
        let mut free = range.iter().copied();
        let http = listen_on(&mut free).await?;
        let socks = listen_on(&mut free).await?;
        let ports = Ports {
            http: http.local_addr().map_err(|e| e.to_string())?.port(),
            socks: socks.local_addr().map_err(|e| e.to_string())?.port(),
        };
        *locked(&self.ports) = ports;
        *locked(&self.served) = vec![Served::hold(ports.http), Served::hold(ports.socks)];
        self.serve(http, socks, CancellationToken::new());
        Ok(())
    }

    /// Serves a pair of listeners, the HTTP proxy on the first and SOCKS5
    /// on the second, until `ended` or the proxy closes.
    fn serve(&self, http: TcpListener, socks: TcpListener, ended: CancellationToken) {
        let shared = self.shared.clone();
        tokio::spawn(accept(
            http,
            shared.clone(),
            ended.clone(),
            |stream, shared| async move { serve_http(stream, shared).await },
        ));
        tokio::spawn(accept(socks, shared, ended, |stream, shared| async move {
            let _ = serve_socks(stream, shared).await;
        }));
    }

    /// Serves the pair of listeners a fenced process opened where only it
    /// reaches them, for the credential that names `user`, until that
    /// credential ends.
    #[cfg(target_os = "linux")]
    pub(crate) fn adopt(
        &self,
        user: &str,
        http: std::net::TcpListener,
        socks: std::net::TcpListener,
    ) -> Result<(), String> {
        let ended = locked(&self.shared.passes)
            .get(user)
            .map(|pass| pass.ended.clone())
            .ok_or_else(|| format!("no fenced process holds the credential {user}"))?;
        let adopted = |listener: std::net::TcpListener| {
            listener
                .set_nonblocking(true)
                .and_then(|()| TcpListener::from_std(listener))
                .map_err(|e| e.to_string())
        };
        self.serve(adopted(http)?, adopted(socks)?, ended);
        Ok(())
    }

    /// A credential for one process, bound to the hosts it may reach, to
    /// whether it reaches every address at the moment of each request, and
    /// to the ask about another host.
    pub fn open(&self, hosts: &[String], every_host: EveryHost, ask: Option<AskHost>) -> ProxyPass {
        let user = random_hex(9);
        let password = random_hex(18);
        let pass = Arc::new(Pass {
            password: password.clone(),
            hosts: Mutex::new(hosts.to_vec()),
            every_host,
            ask,
            asking: tokio::sync::Mutex::default(),
            declined: Mutex::default(),
            refused: Mutex::default(),
            platform: Mutex::default(),
            ended: CancellationToken::new(),
        });
        locked(&self.shared.passes).insert(user.clone(), pass.clone());
        let ports = self.ports();
        ProxyPass {
            http: format!("http://{user}:{password}@127.0.0.1:{}", ports.http),
            socks: format!("socks5h://{user}:{password}@127.0.0.1:{}", ports.socks),
            user,
            #[cfg(unix)]
            ports,
            pass,
            passes: self.shared.passes.clone(),
        }
    }

    /// Resolves once the proxy closes.
    #[cfg(target_os = "linux")]
    pub(crate) async fn closed(&self) {
        self.shared.closed().await;
    }

    /// Drops every credential and ends both proxies and their connections.
    pub fn close(&self) {
        locked(&self.shared.passes).clear();
        locked(&self.served).clear();
        let _ = self.close.send(true);
    }
}

/// Listens on the first port of `free` that takes.
async fn listen_on(free: &mut impl Iterator<Item = u16>) -> Result<TcpListener, String> {
    for port in free {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)).await {
            return Ok(listener);
        }
    }
    Err("no port of the fence proxy range is free".into())
}

/// Serves each connection a listener accepts until `ended` or the proxy
/// closes; a connection it accepted lasts until the proxy closes.
async fn accept<F, Fut>(
    listener: TcpListener,
    shared: Arc<Shared>,
    ended: CancellationToken,
    serve: F,
) where
    F: Fn(TcpStream, Arc<Shared>) -> Fut,
    Fut: Future<Output = ()> + Send + 'static,
{
    loop {
        tokio::select! {
            _ = shared.closed() => return,
            () = ended.cancelled() => return,
            accepted = listener.accept() => match accepted {
                Ok((stream, _)) => {
                    let connection = serve(stream, shared.clone());
                    let closing = shared.clone();
                    tokio::spawn(async move {
                        tokio::select! {
                            _ = closing.closed() => {}
                            _ = connection => {}
                        }
                    });
                }
                Err(_) => tokio::time::sleep(ACCEPT_REST).await,
            }
        }
    }
}

type ProxyBody = BoxBody<Bytes, hyper::Error>;

fn body(text: impl Into<Bytes>) -> ProxyBody {
    Full::new(text.into())
        .map_err(|never: Infallible| match never {})
        .boxed()
}

/// A request the proxy answers itself, and closes the connection after.
fn refusal(status: u16, message: &str) -> Response<ProxyBody> {
    let mut answer = Response::new(body(message.to_string()));
    *answer.status_mut() = StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY);
    let headers = answer.headers_mut();
    headers.insert(header::CONNECTION, HeaderValue::from_static("close"));
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/plain; charset=utf-8"),
    );
    if status == 407 {
        headers.insert(header::PROXY_AUTHENTICATE, HeaderValue::from_static(REALM));
    }
    answer
}

/// A failure to reach a target, answered with the status and the words
/// of its kind.
fn upstream_failure(kind: std::io::ErrorKind) -> Response<ProxyBody> {
    use std::io::ErrorKind::{BrokenPipe, ConnectionRefused, ConnectionReset, TimedOut};
    let (status, words): (u16, &'static str) = match kind {
        ConnectionRefused => (594, "Connection Refused"),
        ConnectionReset => (595, "Connection Reset"),
        BrokenPipe => (596, "Broken Pipe"),
        TimedOut => (504, "Gateway Timeout"),
        _ => (599, "Upstream Error"),
    };
    let mut answer = Response::new(body(words));
    *answer.status_mut() = StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY);
    answer
        .extensions_mut()
        .insert(ReasonPhrase::from_static(words.as_bytes()));
    answer.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/plain; charset=utf-8"),
    );
    answer
}

/// The user and password a `Proxy-Authorization` header carries, empty
/// when there is none; the words that refuse one that is not Basic.
fn credential(headers: &HeaderMap) -> Result<(String, String), &'static str> {
    let Some(value) = headers.get(header::PROXY_AUTHORIZATION) else {
        return Ok((String::new(), String::new()));
    };
    let invalid = "Invalid \"Proxy-Authorization\" header";
    let text = value.to_str().map_err(|_| invalid)?;
    let (kind, encoded) = text.trim().split_once(' ').ok_or(invalid)?;
    if !kind.eq_ignore_ascii_case("basic") {
        return Err("The \"Proxy-Authorization\" header must have the \"Basic\" type.");
    }
    let decoded = STANDARD.decode(encoded.trim()).map_err(|_| invalid)?;
    let decoded = String::from_utf8(decoded).map_err(|_| invalid)?;
    Ok(match decoded.split_once(':') {
        Some((user, password)) => (user.to_string(), password.to_string()),
        None => (decoded, String::new()),
    })
}

async fn serve_http(stream: TcpStream, shared: Arc<Shared>) {
    let service = service_fn(move |request| handle(request, shared.clone()));
    let _ = http1::Builder::new()
        .serve_connection(TokioIo::new(stream), service)
        .with_upgrades()
        .await;
}

type Answer = Result<Response<ProxyBody>, Box<dyn std::error::Error + Send + Sync>>;

async fn handle(request: Request<Incoming>, shared: Arc<Shared>) -> Answer {
    let uri = request.uri().clone();
    let connect = request.method() == Method::CONNECT;
    let unparsed = || refusal(400, &format!("Target \"{uri}\" could not be parsed"));
    let (host, port) = if connect {
        match uri.authority() {
            Some(authority) if authority.port_u16().is_some() => (
                bare(authority.host()).to_lowercase(),
                authority.port_u16().unwrap_or(0),
            ),
            _ => return Ok(unparsed()),
        }
    } else {
        match (uri.scheme_str(), uri.host()) {
            (Some("http"), Some(host)) => (bare(host).to_lowercase(), uri.port_u16().unwrap_or(80)),
            (Some(scheme), Some(_)) => {
                return Ok(refusal(
                    400,
                    &format!("Only HTTP protocol is supported (was {scheme}:)"),
                ));
            }
            _ => return Ok(unparsed()),
        }
    };
    let (user, password) = match credential(request.headers()) {
        Ok(found) => found,
        Err(words) => return Ok(refusal(400, words)),
    };
    let Some(pass) = shared.pass(&user, &password) else {
        return Ok(refusal(407, "This proxy serves fenced commands."));
    };
    let found = match shared.dial(&pass, &host, port).await {
        Ok(found) => found,
        Err(Dial::Refused(words)) => return Ok(refusal(403, &words)),
        Err(Dial::Failed(words)) => return Ok(refusal(502, &words)),
    };
    let targets: Vec<SocketAddr> = found.iter().map(|&a| SocketAddr::new(a, port)).collect();
    if connect {
        let mut target = match TcpStream::connect(targets.as_slice()).await {
            Ok(target) => target,
            Err(e) => return Ok(upstream_failure(e.kind())),
        };
        tokio::spawn(async move {
            let Ok(upgraded) = hyper::upgrade::on(request).await else {
                return;
            };
            let mut client = TokioIo::new(upgraded);
            tokio::select! {
                _ = shared.closed() => {}
                _ = copy_bidirectional(&mut client, &mut target) => {}
            }
        });
        return Ok(Response::new(body(Bytes::new())));
    }
    forward(request, &targets).await
}

/// Sends a plain HTTP request on to its target, without the headers of
/// this hop, and answers the target's response.
async fn forward(request: Request<Incoming>, targets: &[SocketAddr]) -> Answer {
    let target = match TcpStream::connect(targets).await {
        Ok(target) => target,
        Err(e) => return Ok(upstream_failure(e.kind())),
    };
    let (mut sender, connection) =
        hyper::client::conn::http1::handshake(TokioIo::new(target)).await?;
    tokio::spawn(connection);
    let (mut parts, incoming) = request.into_parts();
    parts.uri = parts
        .uri
        .path_and_query()
        .map_or("/", |p| p.as_str())
        .parse()?;
    parts.headers = this_hop_removed(&parts.headers);
    let answer = match sender
        .send_request(Request::from_parts(parts, incoming))
        .await
    {
        Ok(answer) => answer,
        Err(_) => return Ok(upstream_failure(std::io::ErrorKind::Other)),
    };
    if answer.status() == StatusCode::PROXY_AUTHENTICATION_REQUIRED {
        let mut refused = refusal(597, "Invalid upstream proxy credentials");
        refused
            .extensions_mut()
            .insert(ReasonPhrase::from_static(b"Auth Failed"));
        return Ok(refused);
    }
    let (mut parts, incoming) = answer.into_parts();
    parts.headers = this_hop_removed(&parts.headers);
    Ok(Response::from_parts(parts, incoming.boxed()))
}

/// Headers without the ones of this hop, and with one `Host`.
fn this_hop_removed(headers: &HeaderMap) -> HeaderMap {
    let mut kept = HeaderMap::new();
    for (name, value) in headers {
        if HOP_BY_HOP.contains(&name.as_str()) || (name == header::HOST && kept.contains_key(name))
        {
            continue;
        }
        kept.append(name.clone(), value.clone());
    }
    kept
}

/// The SOCKS5 reply to a request, with no bound address.
fn socks_reply(status: u8) -> [u8; 10] {
    [5, status, 0, 1, 0, 0, 0, 0, 0, 0]
}

/// One SOCKS5 connection: a user and password, then one CONNECT to a host
/// the pass may reach, piped both ways.
async fn serve_socks(mut socket: TcpStream, shared: Arc<Shared>) -> std::io::Result<()> {
    if socket.read_u8().await? != 5 {
        return Ok(());
    }
    let offered = socket.read_u8().await? as usize;
    if offered == 0 || offered > 128 {
        return Ok(());
    }
    let mut methods = vec![0u8; offered];
    socket.read_exact(&mut methods).await?;
    if !methods.contains(&2) {
        return socket.write_all(&[5, 255]).await;
    }
    socket.write_all(&[5, 2]).await?;
    socket.read_u8().await?;
    let user = read_text(&mut socket).await?;
    let password = read_text(&mut socket).await?;
    let Some(pass) = shared.pass(&user, &password) else {
        return socket.write_all(&[1, 1]).await;
    };
    socket.write_all(&[1, 0]).await?;
    socket.read_u8().await?;
    let command = socket.read_u8().await?;
    if !(1..=3).contains(&command) {
        return Ok(());
    }
    socket.read_u8().await?;
    let host = match socket.read_u8().await? {
        1 => {
            let mut octets = [0u8; 4];
            socket.read_exact(&mut octets).await?;
            octets.map(|o| o.to_string()).join(".")
        }
        3 => read_text(&mut socket).await?.to_lowercase(),
        4 => {
            let mut octets = [0u8; 16];
            socket.read_exact(&mut octets).await?;
            Ipv6Addr::from(octets).to_string()
        }
        _ => return Ok(()),
    };
    let port = socket.read_u16().await?;
    if command != 1 {
        return socket.write_all(&socks_reply(7)).await;
    }
    let Ok(found) = shared.dial(&pass, &host, port).await else {
        return socket.write_all(&socks_reply(2)).await;
    };
    let targets: Vec<SocketAddr> = found.iter().map(|&a| SocketAddr::new(a, port)).collect();
    match TcpStream::connect(targets.as_slice()).await {
        Ok(mut target) => {
            socket.write_all(&socks_reply(0)).await?;
            copy_bidirectional(&mut socket, &mut target).await?;
            Ok(())
        }
        Err(_) => socket.write_all(&socks_reply(4)).await,
    }
}

/// A length-prefixed string of the SOCKS5 exchange.
async fn read_text(socket: &mut TcpStream) -> std::io::Result<String> {
    let length = socket.read_u8().await? as usize;
    let mut text = vec![0u8; length];
    socket.read_exact(&mut text).await?;
    Ok(String::from_utf8_lossy(&text).into_owned())
}
