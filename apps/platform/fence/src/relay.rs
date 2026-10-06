//! The per-app relay: every byte an app's backend sends out goes through
//! here, against the hosts its manifest names and the hosts the person
//! added. A target is resolved before it is dialled and refused when it
//! lands on a loopback, link-local or private address, unless the manifest
//! names that host, which is its own consent fact, and always refused on
//! the platform's own port on this computer. `fetch` is one request with
//! the result whole; `connect` is a TCP or TLS stream, `start_tls` an
//! upgrade of the same socket after the app's protocol exchange. No
//! protocol parser lives here. One local log line names each handle by its
//! id, destination and local port.

use std::collections::HashMap;
use std::io;
use std::net::{IpAddr, SocketAddr};
use std::pin::Pin;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, PoisonError};
use std::task::{Context, Poll};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use bytes::Bytes;
use contract::relay::{Conn, ConnState, FetchAnswer, FetchParams, NetEvent};
use http_body_util::{BodyExt, Full};
use hyper::header::{HOST, HeaderName, HeaderValue};
use hyper::{Method, Request};
use hyper_util::rt::TokioIo;
use indexmap::IndexMap;
use ports::{Log, LogLevel};
use rustls::ClientConfig;
use rustls::pki_types::ServerName;
use rustls_platform_verifier::BuilderVerifierExt;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, ReadBuf, ReadHalf, WriteHalf};
use tokio::net::TcpStream;
use tokio::sync::{Notify, oneshot};
use tokio::task::JoinHandle;
use tokio_rustls::TlsConnector;
use tokio_rustls::client::TlsStream;
use url::{Position, Url};

use crate::hosts::{allows, bare, host_port, on_this_computer, resolve_allowed};

/// The most a fetched body may hold.
const FETCH_BODY_MAX: usize = 32 * 1024 * 1024;
/// How many redirects one fetch follows.
const REDIRECTS_MAX: usize = 5;
/// Bytes queued for a host before reads pause.
const QUEUE_MAX: usize = 4 * 1024 * 1024;

/// Where a relayed stream's events go.
pub type Emit = Arc<dyn Fn(NetEvent) + Send + Sync>;

/// The headers whose repeats Node keeps only the first of.
const SINGLE: [&str; 18] = [
    "age",
    "authorization",
    "content-length",
    "content-type",
    "etag",
    "expires",
    "from",
    "host",
    "if-modified-since",
    "if-unmodified-since",
    "last-modified",
    "location",
    "max-forwards",
    "proxy-authorization",
    "referer",
    "retry-after",
    "server",
    "user-agent",
];

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The code Node names a socket error by.
fn error_code(e: &io::Error) -> Option<&'static str> {
    use io::ErrorKind::*;
    Some(match e.kind() {
        ConnectionRefused => "ECONNREFUSED",
        ConnectionReset => "ECONNRESET",
        ConnectionAborted => "ECONNABORTED",
        BrokenPipe => "EPIPE",
        TimedOut => "ETIMEDOUT",
        HostUnreachable => "EHOSTUNREACH",
        NetworkUnreachable => "ENETUNREACH",
        _ => return None,
    })
}

/// A connection that failed, in the words Node gives it.
fn connect_words(e: &io::Error, address: IpAddr, port: u16) -> String {
    match error_code(e) {
        Some(code) => format!("connect {code} {address}:{port}"),
        None => e.to_string(),
    }
}

/// Whether an address names this machine.
fn is_loopback_url(url: &Url) -> bool {
    matches!(
        url.host_str(),
        Some("localhost" | "127.0.0.1" | "[::1]" | "::1")
    )
}

/// The TLS settings every relayed stream verifies its peer with: the
/// system's own trust store.
fn tls() -> Result<TlsConnector, String> {
    static CONFIG: OnceLock<Result<Arc<ClientConfig>, String>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
                .with_safe_default_protocol_versions()
                .and_then(|b| b.with_platform_verifier())
                .map(|b| Arc::new(b.with_no_client_auth()))
                .map_err(|e| e.to_string())
        })
        .clone()
        .map(TlsConnector::from)
}

pub(crate) async fn tls_over(plain: TcpStream, host: &str) -> io::Result<TlsStream<TcpStream>> {
    let name = ServerName::try_from(bare(host).to_string())
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidInput, e))?;
    tls().map_err(io::Error::other)?.connect(name, plain).await
}

/// A relayed stream, plain or under TLS.
enum Stream {
    Plain(TcpStream),
    Tls(Box<TlsStream<TcpStream>>),
}

impl AsyncRead for Stream {
    fn poll_read(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        match self.get_mut() {
            Stream::Plain(s) => Pin::new(s).poll_read(cx, buf),
            Stream::Tls(s) => Pin::new(s).poll_read(cx, buf),
        }
    }
}

impl AsyncWrite for Stream {
    fn poll_write(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<io::Result<usize>> {
        match self.get_mut() {
            Stream::Plain(s) => Pin::new(s).poll_write(cx, buf),
            Stream::Tls(s) => Pin::new(s).poll_write(cx, buf),
        }
    }

    fn poll_flush(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        match self.get_mut() {
            Stream::Plain(s) => Pin::new(s).poll_flush(cx),
            Stream::Tls(s) => Pin::new(s).poll_flush(cx),
        }
    }

    fn poll_shutdown(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        match self.get_mut() {
            Stream::Plain(s) => Pin::new(s).poll_shutdown(cx),
            Stream::Tls(s) => Pin::new(s).poll_shutdown(cx),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    Plain,
    Tls,
    Upgrading,
}

/// The read side of a stream, pumped to the host until it is stopped.
struct Reader {
    stop: oneshot::Sender<()>,
    task: JoinHandle<Option<ReadHalf<Stream>>>,
}

struct Handle {
    id: String,
    app: String,
    instance: String,
    host: String,
    phase: Mutex<Phase>,
    writer: tokio::sync::Mutex<Option<WriteHalf<Stream>>>,
    reader: Mutex<Option<Reader>>,
    queued: Mutex<usize>,
    resume: Notify,
    emit: Emit,
    closed: AtomicBool,
}

type Handles = Arc<Mutex<HashMap<String, Arc<Handle>>>>;

pub struct Relay {
    log: Arc<dyn Log>,
    daemon_port: u16,
    handles: Handles,
    next: AtomicU64,
}

/// One answer of a fetch, before its redirect is followed.
struct Hop {
    status: u16,
    headers: IndexMap<String, String>,
    body: Vec<u8>,
}

impl Relay {
    /// `daemon_port` is the platform's own port, which no app reaches.
    pub fn new(log: Arc<dyn Log>, daemon_port: u16) -> Relay {
        Relay {
            log,
            daemon_port,
            handles: Arc::default(),
            next: AtomicU64::new(1),
        }
    }

    /// The reason a host is refused for an app, or none.
    fn refusal(host: &str, port: u16, allow: &[String]) -> Result<(), String> {
        if allows(allow, host, port) {
            Ok(())
        } else {
            Err(format!(
                "{} is not a host this app may reach",
                host_port(host, port)
            ))
        }
    }

    /// The resolved address of an allowed host, refused when it is the
    /// platform's own port on this computer.
    async fn resolve(&self, host: &str, port: u16, allow: &[String]) -> Result<IpAddr, String> {
        let address = resolve_allowed(host, allow).await?;
        if port == self.daemon_port && on_this_computer(address) {
            return Err(format!(
                "{} is Hearthscale's own port, which no app reaches",
                host_port(host, port)
            ));
        }
        Ok(address)
    }

    /// One HTTP request, executed here with the resolved address pinned,
    /// redirects followed with the same checks, the body whole. With
    /// `secure`, a redirect goes only to https or to http on this computer.
    /// Dropping the future ends the request.
    pub async fn fetch(
        &self,
        app: &str,
        allow: &[String],
        params: &FetchParams,
        secure: bool,
    ) -> Result<FetchAnswer, String> {
        let mut url =
            Url::parse(&params.url).map_err(|_| format!("{} is not a URL", params.url))?;
        let mut method = params.method.as_deref().unwrap_or("GET").to_uppercase();
        let mut body = match &params.body {
            Some(text) => Some(
                STANDARD
                    .decode(text)
                    .map_err(|_| "the body is not base64".to_string())?,
            ),
            None => None,
        };
        let headers = params.headers.clone().unwrap_or_default();
        let mut hop = 0;
        loop {
            if url.scheme() != "http" && url.scheme() != "https" {
                return Err(format!("{} is not an http(s) URL", url.as_str()));
            }
            let port = url.port_or_known_default().unwrap_or(80);
            let host = bare(url.host_str().unwrap_or_default()).to_string();
            Self::refusal(&host, port, allow)?;
            let address = self.resolve(&host, port, allow).await?;
            let answer = request(&url, port, address, &method, &headers, body.as_deref()).await?;
            let redirect = answer.headers.get("location").filter(|_| {
                [301, 302, 303, 307, 308].contains(&answer.status) && hop < REDIRECTS_MAX
            });
            if let Some(location) = redirect {
                url = url
                    .join(location)
                    .map_err(|_| format!("{location} is not a URL"))?;
                if secure && url.scheme() != "https" && !is_loopback_url(&url) {
                    return Err(format!("the redirect to {} is not https", url.as_str()));
                }
                if answer.status == 303
                    || ((answer.status == 301 || answer.status == 302) && method == "POST")
                {
                    method = "GET".into();
                    body = None;
                }
                hop += 1;
                continue;
            }
            self.log.write(
                &format!("app:{app}"),
                LogLevel::Info,
                &format!(
                    "relay fetch {} {}",
                    &url[Position::BeforeHost..Position::AfterPort],
                    answer.status
                ),
            );
            return Ok(FetchAnswer {
                status: answer.status,
                headers: answer.headers,
                body: STANDARD.encode(&answer.body),
            });
        }
    }

    /// A TCP or TLS stream to a host in the allowlist, owned by the
    /// environment instance that opened it.
    pub async fn connect(
        &self,
        app: &str,
        instance: &str,
        allow: &[String],
        target: (&str, u16, bool),
        emit: Emit,
    ) -> Result<Conn, String> {
        let (target_host, port, secure) = target;
        let host = bare(target_host);
        Self::refusal(host, port, allow)?;
        let address = self.resolve(host, port, allow).await?;
        let id = format!("c{}", self.next.fetch_add(1, Ordering::Relaxed));
        let failed = |words: String| format!("{target_host}:{port}: {words}");
        // The plain socket dials the pinned address; a TLS stream wraps it
        // and verifies the certificate against the name the app named.
        let plain = TcpStream::connect(SocketAddr::new(address, port))
            .await
            .map_err(|e| failed(connect_words(&e, address, port)))?;
        let local = plain.local_addr().map(|a| a.port()).unwrap_or_default();
        let (stream, state) = if secure {
            let wrapped = tls_over(plain, target_host)
                .await
                .map_err(|e| failed(e.to_string()))?;
            (Stream::Tls(Box::new(wrapped)), ConnState::Tls)
        } else {
            (Stream::Plain(plain), ConnState::Plain)
        };
        let (read, write) = tokio::io::split(stream);
        let handle = Arc::new(Handle {
            id: id.clone(),
            app: app.to_string(),
            instance: instance.to_string(),
            host: format!("{target_host}:{port}"),
            phase: Mutex::new(if secure { Phase::Tls } else { Phase::Plain }),
            writer: tokio::sync::Mutex::new(Some(write)),
            reader: Mutex::new(None),
            queued: Mutex::new(0),
            resume: Notify::new(),
            emit,
            closed: AtomicBool::new(false),
        });
        locked(&self.handles).insert(id.clone(), handle.clone());
        self.attach(&handle, read);
        self.log.write(
            &format!("app:{app}"),
            LogLevel::Info,
            &format!(
                "relay {id} {} local {local} {}",
                handle.host,
                if secure { "tls" } else { "plain" }
            ),
        );
        Ok(Conn { conn: id, state })
    }

    /// Pumps a stream's reads to the host. Reads pause while the host has
    /// more queued than the bound; a drained answer resumes them.
    fn attach(&self, handle: &Arc<Handle>, mut read: ReadHalf<Stream>) {
        let (stop, mut stopped) = oneshot::channel();
        let pumped = handle.clone();
        let handles = self.handles.clone();
        let log = self.log.clone();
        let task = tokio::spawn(async move {
            let handle = pumped;
            let mut buf = vec![0u8; 64 * 1024];
            loop {
                while *locked(&handle.queued) > QUEUE_MAX {
                    tokio::select! {
                        _ = &mut stopped => return Some(read),
                        _ = handle.resume.notified() => {}
                    }
                }
                tokio::select! {
                    _ = &mut stopped => return Some(read),
                    got = read.read(&mut buf) => match got {
                        Ok(0) => {
                            (handle.emit)(NetEvent::End { conn: handle.id.clone() });
                            ended(&handles, &handle, &*log);
                            return None;
                        }
                        Ok(n) => {
                            *locked(&handle.queued) += n;
                            (handle.emit)(NetEvent::Data {
                                conn: handle.id.clone(),
                                bytes: STANDARD.encode(&buf[..n]),
                            });
                        }
                        Err(e) => {
                            (handle.emit)(NetEvent::Error {
                                conn: handle.id.clone(),
                                code: error_code(&e).unwrap_or("ERROR").into(),
                                message: error_code(&e)
                                    .map_or_else(|| e.to_string(), |code| format!("read {code}")),
                            });
                            ended(&handles, &handle, &*log);
                            return None;
                        }
                    }
                }
            }
        });
        *locked(&handle.reader) = Some(Reader { stop, task });
    }

    fn own(&self, id: &str, instance: &str) -> Result<Arc<Handle>, String> {
        locked(&self.handles)
            .get(id)
            .filter(|h| h.instance == instance)
            .cloned()
            .ok_or_else(|| format!("no connection {id}"))
    }

    /// Stops the pump and answers the read side it held, none when the
    /// stream had already ended.
    async fn stop_reading(handle: &Handle) -> Option<ReadHalf<Stream>> {
        let reader = locked(&handle.reader).take()?;
        let _ = reader.stop.send(());
        reader.task.await.ok().flatten()
    }

    /// Upgrades a plain socket to TLS in place: prior writes drained, plain
    /// delivery stopped, the same socket wrapped, verified against the
    /// original host name. A failure closes the socket.
    pub async fn start_tls(&self, id: &str, instance: &str) -> Result<Conn, String> {
        let handle = self.own(id, instance)?;
        {
            let mut phase = locked(&handle.phase);
            if *phase != Phase::Plain {
                return Err(format!("{id} is not a plain connection"));
            }
            *phase = Phase::Upgrading;
        }
        let read = Self::stop_reading(&handle).await;
        let write = handle.writer.lock().await.take();
        let host = handle
            .host
            .rsplit_once(':')
            .map_or(handle.host.as_str(), |(h, _)| h)
            .to_string();
        let upgraded = match (read, write) {
            (Some(read), Some(write)) => match read.unsplit(write) {
                Stream::Plain(plain) => tls_over(plain, &host).await,
                Stream::Tls(_) => Err(io::Error::other("the stream already speaks TLS")),
            },
            _ => Err(io::Error::other("the connection has ended")),
        };
        match upgraded {
            Ok(secure) => {
                let (read, write) = tokio::io::split(Stream::Tls(Box::new(secure)));
                *handle.writer.lock().await = Some(write);
                *locked(&handle.phase) = Phase::Tls;
                self.attach(&handle, read);
                self.log.write(
                    &format!("app:{}", handle.app),
                    LogLevel::Info,
                    &format!("relay {id} {} upgraded to tls", handle.host),
                );
                Ok(Conn {
                    conn: id.to_string(),
                    state: ConnState::Tls,
                })
            }
            Err(e) => {
                let message = e.to_string();
                (handle.emit)(NetEvent::Error {
                    conn: id.to_string(),
                    code: "TLS".into(),
                    message: message.clone(),
                });
                ended(&self.handles, &handle, &*self.log);
                Err(format!("the TLS upgrade of {id} failed: {message}"))
            }
        }
    }

    /// One write, answered once the socket took the bytes.
    pub async fn write(&self, id: &str, instance: &str, bytes: &[u8]) -> Result<(), String> {
        let handle = self.own(id, instance)?;
        if *locked(&handle.phase) == Phase::Upgrading {
            return Err(format!("{id} is upgrading to TLS"));
        }
        let mut writer = handle.writer.lock().await;
        let writer = writer
            .as_mut()
            .ok_or_else(|| format!("no connection {id}"))?;
        writer.write_all(bytes).await.map_err(|e| e.to_string())?;
        writer.flush().await.map_err(|e| e.to_string())
    }

    /// The host took the queued bytes; reads resume.
    pub fn drained(&self, id: &str, instance: &str, bytes: usize) {
        let Ok(handle) = self.own(id, instance) else {
            return;
        };
        let mut queued = locked(&handle.queued);
        *queued = queued.saturating_sub(bytes);
        if *queued <= QUEUE_MAX / 2 {
            handle.resume.notify_one();
        }
    }

    pub async fn close(&self, id: &str, instance: &str) {
        if let Ok(handle) = self.own(id, instance) {
            self.end(&handle).await;
        }
    }

    /// Every handle an environment instance holds ends with it.
    pub async fn close_all(&self, instance: &str) {
        let held: Vec<Arc<Handle>> = locked(&self.handles)
            .values()
            .filter(|h| h.instance == instance)
            .cloned()
            .collect();
        for handle in held {
            self.end(&handle).await;
        }
    }

    async fn end(&self, handle: &Arc<Handle>) {
        drop(Self::stop_reading(handle).await);
        drop(handle.writer.lock().await.take());
        ended(&self.handles, handle, &*self.log);
    }
}

/// A stream ended: it leaves the relay and the host hears it closed.
fn ended(handles: &Handles, handle: &Handle, log: &dyn Log) {
    if handle.closed.swap(true, Ordering::SeqCst) {
        return;
    }
    locked(handles).remove(&handle.id);
    (handle.emit)(NetEvent::Closed {
        conn: handle.id.clone(),
    });
    log.write(
        &format!("app:{}", handle.app),
        LogLevel::Info,
        &format!("relay {} closed", handle.id),
    );
}

/// One HTTP request at a pinned address, its answer whole.
async fn request(
    url: &Url,
    port: u16,
    address: IpAddr,
    method: &str,
    headers: &IndexMap<String, String>,
    body: Option<&[u8]>,
) -> Result<Hop, String> {
    let plain = TcpStream::connect(SocketAddr::new(address, port))
        .await
        .map_err(|e| connect_words(&e, address, port))?;
    let host = url.host_str().unwrap_or_default();
    if url.scheme() == "https" {
        let secure = tls_over(plain, host).await.map_err(|e| e.to_string())?;
        exchange(secure, url, method, headers, body).await
    } else {
        exchange(plain, url, method, headers, body).await
    }
}

async fn exchange<S>(
    io: S,
    url: &Url,
    method: &str,
    headers: &IndexMap<String, String>,
    body: Option<&[u8]>,
) -> Result<Hop, String>
where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    let (mut sender, connection) = hyper::client::conn::http1::handshake(TokioIo::new(io))
        .await
        .map_err(|e| e.to_string())?;
    tokio::spawn(connection);
    let method = Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
    let mut request = Request::builder()
        .method(method)
        .uri(&url[Position::BeforePath..Position::AfterQuery])
        .body(Full::new(Bytes::copy_from_slice(body.unwrap_or_default())))
        .map_err(|e| e.to_string())?;
    let sent = request.headers_mut();
    for (name, value) in headers {
        let name = HeaderName::from_bytes(name.as_bytes()).map_err(|e| e.to_string())?;
        let value = HeaderValue::from_str(value).map_err(|e| e.to_string())?;
        sent.append(name, value);
    }
    if !sent.contains_key(HOST) {
        let host = url[Position::BeforeHost..Position::AfterPort].to_string();
        sent.insert(
            HOST,
            HeaderValue::from_str(&host).map_err(|e| e.to_string())?,
        );
    }
    let answer = sender
        .send_request(request)
        .await
        .map_err(|e| e.to_string())?;
    let status = answer.status().as_u16();
    let mut flat: IndexMap<String, String> = IndexMap::new();
    for (name, value) in answer.headers() {
        let value = String::from_utf8_lossy(value.as_bytes()).into_owned();
        let name = name.as_str();
        match flat.get_mut(name) {
            None => {
                flat.insert(name.to_string(), value);
            }
            Some(_) if SINGLE.contains(&name) => {}
            Some(held) => {
                held.push_str(if name == "cookie" { "; " } else { ", " });
                held.push_str(&value);
            }
        }
    }
    let mut incoming = answer.into_body();
    let mut collected = Vec::new();
    while let Some(frame) = incoming.frame().await {
        let frame = frame.map_err(|e| e.to_string())?;
        if let Ok(data) = frame.into_data() {
            collected.extend_from_slice(&data);
            if collected.len() > FETCH_BODY_MAX {
                return Err(format!(
                    "the response is larger than {FETCH_BODY_MAX} bytes"
                ));
            }
        }
    }
    Ok(Hop {
        status,
        headers: flat,
        body: collected,
    })
}
