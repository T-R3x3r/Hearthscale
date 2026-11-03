//! The one HTTP client every provider is reached through: HTTP/1.1 with
//! keep-alive, TLS on the platform's own verifier, no proxy, no redirect.
//! A name resolves to every address, each tried in turn, and on Windows a
//! connect to a loopback address fails at the first refusal instead of
//! retrying for two seconds. A failure reads as one short line, such as
//! `connect ECONNREFUSED 127.0.0.1:7283`, which a provider row's message
//! shows. The same client runs over an iroh connection instead, each of
//! its connections one bi-stream, so a command reaches a paired computer
//! with no listener on this one. A request's body is bytes in memory, a
//! file read from disk as the connection takes it, or another body's
//! frames as they arrive.

use std::convert::Infallible;
use std::error::Error;
use std::fmt;
use std::future::Future;
use std::io;
use std::net::SocketAddr;
use std::pin::Pin;
use std::task::{Context, Poll};

use bytes::Bytes;
use http_body_util::combinators::UnsyncBoxBody;
use http_body_util::{BodyExt, Full};
use hyper::body::{Body as HttpBody, Frame, Incoming, SizeHint};
use hyper::header::HeaderValue;
use hyper::{Method, Request, Uri};
use hyper_rustls::{HttpsConnector, HttpsConnectorBuilder};
use hyper_util::client::legacy::Client;
use hyper_util::client::legacy::connect::{Connected, Connection};
use hyper_util::rt::{TokioExecutor, TokioIo};
use iroh::endpoint::{Connection as PeerConnection, RecvStream, SendStream};
use tokio::io::{AsyncRead, AsyncWrite, Join, ReadBuf};
use tokio::net::{TcpSocket, TcpStream};
use tokio::time::Instant;
use tokio_util::either::Either;
use tokio_util::sync::CancellationToken;

/// The words a request ended by its own deadline reads in: the words fetch
/// gives a request an `AbortSignal.timeout` ended.
pub const DEADLINE_WORDS: &str = "The operation was aborted due to timeout";

/// The words a body read its caller ended reads in.
const ABORTED_WORDS: &str = "This operation was aborted";

pub type Http = Client<HttpsConnector<Dialer>, Body>;

/// The bytes of one read of a file body.
const FILE_PART: usize = 256 * 1024;

/// A request's body: bytes held in memory, the bytes of a file, or
/// another body's frames as they arrive.
pub struct Body(UnsyncBoxBody<Bytes, io::Error>);

impl Body {
    /// The first `length` bytes of an open file, read in parts as the
    /// connection sends them, the length stated as the body's own.
    pub fn file(file: tokio::fs::File, length: u64) -> Body {
        Body(
            FileBody {
                file,
                left: length,
                part: vec![0; FILE_PART].into_boxed_slice(),
            }
            .boxed_unsync(),
        )
    }

    /// Another body's frames, sent as they arrive.
    pub fn streamed<B>(body: B) -> Body
    where
        B: HttpBody<Data = Bytes> + Send + 'static,
        B::Error: Into<Box<dyn Error + Send + Sync>>,
    {
        Body(body.map_err(io::Error::other).boxed_unsync())
    }
}

impl From<Bytes> for Body {
    fn from(bytes: Bytes) -> Body {
        Body(
            Full::new(bytes)
                .map_err(|never: Infallible| -> io::Error { match never {} })
                .boxed_unsync(),
        )
    }
}

impl From<Vec<u8>> for Body {
    fn from(bytes: Vec<u8>) -> Body {
        Body::from(Bytes::from(bytes))
    }
}

impl From<String> for Body {
    fn from(text: String) -> Body {
        Body::from(Bytes::from(text))
    }
}

impl HttpBody for Body {
    type Data = Bytes;
    type Error = io::Error;

    fn poll_frame(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
    ) -> Poll<Option<Result<Frame<Bytes>, io::Error>>> {
        Pin::new(&mut self.0).poll_frame(cx)
    }

    fn is_end_stream(&self) -> bool {
        self.0.is_end_stream()
    }

    fn size_hint(&self) -> SizeHint {
        self.0.size_hint()
    }
}

/// A file's bytes as a body: `left` of them still to send, read into
/// `part` one read at a time.
struct FileBody {
    file: tokio::fs::File,
    left: u64,
    part: Box<[u8]>,
}

impl HttpBody for FileBody {
    type Data = Bytes;
    type Error = io::Error;

    fn poll_frame(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
    ) -> Poll<Option<Result<Frame<Bytes>, io::Error>>> {
        let this = self.get_mut();
        if this.left == 0 {
            return Poll::Ready(None);
        }
        let room =
            usize::try_from(this.left).map_or(this.part.len(), |left| left.min(this.part.len()));
        let mut read = ReadBuf::new(&mut this.part[..room]);
        match Pin::new(&mut this.file).poll_read(cx, &mut read) {
            Poll::Pending => Poll::Pending,
            Poll::Ready(Err(e)) => Poll::Ready(Some(Err(e))),
            Poll::Ready(Ok(())) if read.filled().is_empty() => {
                Poll::Ready(Some(Err(io::Error::new(
                    io::ErrorKind::UnexpectedEof,
                    "the file is shorter than its length",
                ))))
            }
            Poll::Ready(Ok(())) => {
                let filled = read.filled();
                this.left -= filled.len() as u64;
                Poll::Ready(Some(Ok(Frame::data(Bytes::copy_from_slice(filled)))))
            }
        }
    }

    fn is_end_stream(&self) -> bool {
        self.left == 0
    }

    fn size_hint(&self) -> SizeHint {
        SizeHint::with_exact(self.left)
    }
}

pub fn client() -> Result<Http, String> {
    built(Dialer::Tcp)
}

/// The client whose every connection is a bi-stream of `connection`,
/// whatever host its URLs name.
pub fn client_over(connection: PeerConnection) -> Result<Http, String> {
    built(Dialer::Peer(connection))
}

fn built(dialer: Dialer) -> Result<Http, String> {
    let tls = HttpsConnectorBuilder::new()
        .with_provider_and_platform_verifier(rustls::crypto::ring::default_provider())
        .map_err(|e| e.to_string())?
        .https_or_http()
        .enable_http1()
        .wrap_connector(dialer);
    Ok(Client::builder(TokioExecutor::new()).build(tls))
}

/// A connection that did not open, in the client's words.
#[derive(Debug)]
pub struct Unopened(String);

impl fmt::Display for Unopened {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl Error for Unopened {}

/// Opens the connection under every request.
#[derive(Clone)]
pub enum Dialer {
    /// A TCP connection to the address the URL names.
    Tcp,
    /// A bi-stream of one iroh connection.
    Peer(PeerConnection),
}

impl tower_service::Service<Uri> for Dialer {
    type Response = TokioIo<Stream>;
    type Error = Unopened;
    type Future = Pin<Box<dyn Future<Output = Result<Self::Response, Unopened>> + Send>>;

    fn poll_ready(&mut self, _: &mut Context<'_>) -> Poll<Result<(), Unopened>> {
        Poll::Ready(Ok(()))
    }

    fn call(&mut self, uri: Uri) -> Self::Future {
        match self {
            Dialer::Tcp => Box::pin(async move {
                let tcp = open(uri).await?;
                Ok(TokioIo::new(Stream(Either::Left(tcp))))
            }),
            Dialer::Peer(connection) => {
                let connection = connection.clone();
                Box::pin(async move {
                    let (send, recv) = connection
                        .open_bi()
                        .await
                        .map_err(|e| Unopened(e.to_string()))?;
                    let joined = tokio::io::join(recv, send);
                    Ok(TokioIo::new(Stream(Either::Right(joined))))
                })
            }
        }
    }
}

/// The bytes under one HTTP connection: a TCP socket, or an iroh
/// bi-stream.
pub struct Stream(Either<TcpStream, Join<RecvStream, SendStream>>);

impl AsyncRead for Stream {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        Pin::new(&mut self.0).poll_read(cx, buf)
    }
}

impl AsyncWrite for Stream {
    fn poll_write(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<io::Result<usize>> {
        Pin::new(&mut self.0).poll_write(cx, buf)
    }

    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.0).poll_flush(cx)
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.0).poll_shutdown(cx)
    }
}

impl Connection for Stream {
    fn connected(&self) -> Connected {
        match &self.0 {
            Either::Left(tcp) => tcp.connected(),
            Either::Right(_) => Connected::new(),
        }
    }
}

async fn open(uri: Uri) -> Result<TcpStream, Unopened> {
    let host = uri
        .host()
        .unwrap_or("")
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_string();
    let port = uri
        .port_u16()
        .unwrap_or(if uri.scheme_str() == Some("https") {
            443
        } else {
            80
        });
    let unresolved = || Unopened(format!("getaddrinfo ENOTFOUND {host}"));
    let addresses: Vec<SocketAddr> = tokio::net::lookup_host((host.as_str(), port))
        .await
        .map_err(|_| unresolved())?
        .collect();
    let mut failed = unresolved();
    for address in addresses {
        match connect(address).await {
            Ok(stream) => return Ok(stream),
            Err(e) => failed = Unopened(connect_words(&e, address)),
        }
    }
    Err(failed)
}

fn connect_words(e: &io::Error, address: SocketAddr) -> String {
    let at = format!("{}:{}", address.ip(), address.port());
    match e.kind() {
        io::ErrorKind::ConnectionRefused => format!("connect ECONNREFUSED {at}"),
        io::ErrorKind::TimedOut => format!("connect ETIMEDOUT {at}"),
        _ => e.to_string(),
    }
}

async fn connect(address: SocketAddr) -> io::Result<TcpStream> {
    let socket = if address.is_ipv4() {
        TcpSocket::new_v4()?
    } else {
        TcpSocket::new_v6()?
    };
    if address.ip().is_loopback() {
        refuse_at_once(&socket);
    }
    let stream = socket.connect(address).await?;
    stream.set_nodelay(true)?;
    Ok(stream)
}

/// Windows answers a refused SYN by sending it again twice, which holds a
/// connect to a closed loopback port for two seconds; this socket gives up
/// at the first refusal. A system too old for the option keeps the wait.
#[cfg(windows)]
fn refuse_at_once(socket: &TcpSocket) {
    use std::os::windows::io::AsRawSocket;
    use windows_sys::Win32::Networking::WinSock::{
        SIO_TCP_INITIAL_RTO, TCP_INITIAL_RTO_NO_SYN_RETRANSMISSIONS, TCP_INITIAL_RTO_PARAMETERS,
        WSAIoctl,
    };
    let parameters = TCP_INITIAL_RTO_PARAMETERS {
        Rtt: TCP_INITIAL_RTO_NO_SYN_RETRANSMISSIONS,
        MaxSynRetransmissions: TCP_INITIAL_RTO_NO_SYN_RETRANSMISSIONS as u8,
    };
    let mut returned = 0u32;
    // SAFETY: the socket is open for the call, and the input buffer is a
    // live value of the size passed; no output buffer and no overlapped
    // operation are given.
    unsafe {
        WSAIoctl(
            socket.as_raw_socket() as usize,
            SIO_TCP_INITIAL_RTO,
            (&parameters as *const TCP_INITIAL_RTO_PARAMETERS).cast(),
            size_of::<TCP_INITIAL_RTO_PARAMETERS>() as u32,
            std::ptr::null_mut(),
            0,
            &mut returned,
            std::ptr::null_mut(),
            None,
        );
    }
}

#[cfg(not(windows))]
fn refuse_at_once(_: &TcpSocket) {}

/// Why a step ended before its end: the caller's cancel, or the request's
/// own deadline.
pub enum Stop {
    Cancelled,
    Deadline,
}

/// Runs a step unless the cancel or the deadline comes first.
pub async fn within<F: Future>(
    deadline: Option<Instant>,
    cancel: Option<&CancellationToken>,
    step: F,
) -> Result<F::Output, Stop> {
    tokio::select! {
        out = step => Ok(out),
        () = async {
            match cancel {
                Some(cancel) => cancel.cancelled().await,
                None => std::future::pending().await,
            }
        } => Err(Stop::Cancelled),
        () = async {
            match deadline {
                Some(at) => tokio::time::sleep_until(at).await,
                None => std::future::pending().await,
            }
        } => Err(Stop::Deadline),
    }
}

/// One answer as it arrived: its status and media type, and its body,
/// read under the request's own deadline.
pub struct Answer {
    pub status: u16,
    pub content_type: Option<HeaderValue>,
    pub headers: hyper::HeaderMap,
    pub body: Incoming,
    deadline: Option<Instant>,
}

impl Answer {
    /// The answer with its body read under a deadline.
    pub fn under(mut self, deadline: Option<Instant>) -> Answer {
        self.deadline = deadline;
        self
    }

    pub fn ok(&self) -> bool {
        (200..300).contains(&self.status)
    }

    /// The body read to its end, or the words of what ended it.
    pub async fn bytes(self, cancel: Option<&CancellationToken>) -> Result<Bytes, String> {
        match within(self.deadline, cancel, self.body.collect()).await {
            Ok(Ok(collected)) => Ok(collected.to_bytes()),
            Ok(Err(e)) => Err(transport_words(&e)),
            Err(Stop::Cancelled) => Err(ABORTED_WORDS.into()),
            Err(Stop::Deadline) => Err(DEADLINE_WORDS.into()),
        }
    }
}

/// One request, with the headers given and an optional body; a failure
/// is in words.
pub async fn request(
    http: &Http,
    method: Method,
    url: &str,
    headers: &[(&str, String)],
    body: Option<Body>,
) -> Result<Answer, String> {
    let mut builder = Request::builder().method(method).uri(url);
    for (name, value) in headers {
        builder = builder.header(*name, value);
    }
    let request = builder
        .body(body.unwrap_or_else(|| Body::from(Bytes::new())))
        .map_err(|_| "Invalid URL".to_string())?;
    let res = http
        .request(request)
        .await
        .map_err(|e| transport_words(&e))?;
    Ok(Answer {
        status: res.status().as_u16(),
        content_type: res.headers().get(hyper::header::CONTENT_TYPE).cloned(),
        headers: res.headers().clone(),
        body: res.into_body(),
        deadline: None,
    })
}

/// The words of a connection the far side ended before it answered. Whether
/// that end arrives as a close, a reset, an abort or a broken pipe depends
/// only on whether the request reached the far side before it closed, so
/// every one of them reads the same.
const CLOSED_WORDS: &str = "other side closed";

/// What a transport failure says: the dialer's own words for a connection
/// that did not open, and one set of words for a connection the far side
/// ended.
pub fn transport_words(e: &(dyn Error + 'static)) -> String {
    use std::io::ErrorKind::{BrokenPipe, ConnectionAborted, ConnectionReset};
    let mut innermost = e.to_string();
    let mut cause: Option<&(dyn Error + 'static)> = Some(e);
    while let Some(at) = cause {
        if let Some(unopened) = at.downcast_ref::<Unopened>() {
            return unopened.0.clone();
        }
        if let Some(io) = at.downcast_ref::<std::io::Error>()
            && matches!(io.kind(), ConnectionReset | ConnectionAborted | BrokenPipe)
        {
            return CLOSED_WORDS.into();
        }
        if let Some(hyper) = at.downcast_ref::<hyper::Error>()
            && (hyper.is_incomplete_message() || hyper.is_closed() || hyper.is_canceled())
        {
            return CLOSED_WORDS.into();
        }
        innermost = at.to_string();
        cause = at.source();
    }
    innermost
}
