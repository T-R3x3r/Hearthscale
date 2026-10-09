//! The two ways the platform reaches an MCP server: a bundled server's
//! standard streams in its isolate of the JS host, one JSON-RPC message per
//! line, and a remote server over Streamable HTTP, each request carrying
//! the configured headers and the access token the sign-in holds now.

use std::collections::HashMap;
use std::future::Future;
use std::sync::{Arc, OnceLock};

use futures_util::stream::BoxStream;
use jshost::servers::{Server, ServerSpec, Servers};
use regex::Regex;
use reqwest::header::{HeaderName, HeaderValue};
use rmcp::RoleClient;
use rmcp::model::{ClientJsonRpcMessage, ServerJsonRpcMessage};
use rmcp::service::{RxJsonRpcMessage, TxJsonRpcMessage};
use rmcp::transport::StreamableHttpClientTransport;
use rmcp::transport::Transport;
use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;
use rmcp::transport::streamable_http_client::{
    SseError, StreamableHttpClient, StreamableHttpError, StreamableHttpPostResponse,
};
use rustls::ClientConfig;
use rustls_platform_verifier::BuilderVerifierExt;
use sse_stream::Sse;
use tokio::sync::mpsc::UnboundedReceiver;

use crate::server::{BoxFuture, CONNECT_TIMEOUT, start_words};

/// A transport the server's connection opened.
pub enum Opened {
    Isolate(IsolateTransport),
    Http(Box<StreamableHttpClientTransport<HttpClient>>),
}

impl Opened {
    /// The words the transport ended with, for a transport that ends on its
    /// own; an HTTP connection has no end of its own.
    pub fn ended(&self) -> Option<BoxFuture<'static, String>> {
        match self {
            Opened::Isolate(transport) => Some(Box::pin(transport.server.ended())),
            Opened::Http(_) => None,
        }
    }

    /// Lets go of a transport the connection does not use.
    pub fn close(self) {
        if let Opened::Isolate(transport) = self {
            transport.server.close();
        }
    }
}

/// The transport to a remote server at its address, over Streamable HTTP
/// with no sign-in.
pub fn open_remote(url: &str) -> Result<Opened, String> {
    let client = HttpClient::new(Arc::new(|| Box::pin(async { None })), Arc::new(|_| {}))?;
    Ok(Opened::Http(Box::new(
        StreamableHttpClientTransport::with_client(
            client,
            StreamableHttpClientTransportConfig::with_uri(url),
        ),
    )))
}

/// Starts a bundled server in its isolate and opens its standard streams;
/// an entry that does not finish evaluating in time fails in words.
pub async fn open_bundled(servers: &Servers, spec: ServerSpec) -> Result<Opened, String> {
    let server = tokio::time::timeout(CONNECT_TIMEOUT, servers.start(spec))
        .await
        .map_err(|_| start_words())??;
    Ok(Opened::Isolate(IsolateTransport::new(server)?))
}

/// A bundled server's standard streams.
pub struct IsolateTransport {
    server: Arc<Server>,
    output: UnboundedReceiver<String>,
}

impl IsolateTransport {
    pub fn new(server: Server) -> Result<IsolateTransport, String> {
        let output = server
            .take_output()
            .ok_or_else(|| "the server's output was taken".to_string())?;
        Ok(IsolateTransport {
            server: Arc::new(server),
            output,
        })
    }
}

#[derive(Debug)]
pub struct Closed;

impl std::fmt::Display for Closed {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("the server ended")
    }
}

impl std::error::Error for Closed {}

impl Transport<RoleClient> for IsolateTransport {
    type Error = Closed;

    fn send(
        &mut self,
        item: TxJsonRpcMessage<RoleClient>,
    ) -> impl Future<Output = Result<(), Self::Error>> + Send + 'static {
        let line = serde_json::to_string::<ClientJsonRpcMessage>(&item);
        let server = self.server.clone();
        async move {
            server.send(line.map_err(|_| Closed)?);
            Ok(())
        }
    }

    async fn receive(&mut self) -> Option<RxJsonRpcMessage<RoleClient>> {
        loop {
            let line = self.output.recv().await?;
            if let Ok(message) = serde_json::from_str::<ServerJsonRpcMessage>(&line) {
                return Some(message);
            }
        }
    }

    async fn close(&mut self) -> Result<(), Self::Error> {
        self.server.close();
        Ok(())
    }
}

/// What a remote server's refusal of a request means for its connector.
pub enum Refused {
    /// A 401: the server wants a sign-in.
    Unauthorized,
    /// A 403 `insufficient_scope`, in the words the card shows.
    Scope(String),
}

pub type TokenSource = Arc<dyn Fn() -> BoxFuture<'static, Option<String>> + Send + Sync>;
pub type OnRefused = Arc<dyn Fn(Refused) + Send + Sync>;

/// The HTTP client of one remote server: every request carries the access
/// token the source answers then, and a refusal is reported.
#[derive(Clone)]
pub struct HttpClient {
    client: reqwest::Client,
    token: TokenSource,
    refused: OnRefused,
}

/// RFC 9110 auth-params out of one `WWW-Authenticate` challenge: the
/// resource metadata address, the scope and the error.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Challenge {
    pub resource_metadata: Option<String>,
    pub scope: Option<String>,
    pub error: Option<String>,
}

pub fn parse_challenge(header: Option<&str>) -> Challenge {
    static PARAM: OnceLock<Regex> = OnceLock::new();
    let param = PARAM.get_or_init(|| {
        Regex::new(r#"([A-Za-z_-]+)\s*=\s*(?:"([^"]*)"|([^\s,]+))"#).expect("a fixed pattern")
    });
    let mut challenge = Challenge::default();
    for found in param.captures_iter(header.unwrap_or_default()) {
        let Some(value) = found.get(2).or_else(|| found.get(3)) else {
            continue;
        };
        let value = Some(value.as_str().to_string());
        match &found[1] {
            "resource_metadata" => challenge.resource_metadata = value,
            "scope" => challenge.scope = value,
            "error" => challenge.error = value,
            _ => {}
        }
    }
    challenge
}

/// The card line a `403 insufficient_scope` earns: the scope the server
/// asked for is named to the person and never added to a request.
pub fn insufficient_scope(header: Option<&str>) -> Option<String> {
    let challenge = parse_challenge(header);
    if challenge.error.as_deref() != Some("insufficient_scope") {
        return None;
    }
    Some(match challenge.scope {
        Some(scope) => format!("the server refused a call and asked for the scope {scope}"),
        None => "the server refused a call as outside the scope its token carries".into(),
    })
}

/// The TLS settings every request verifies its peer with: the system's own
/// trust store.
pub fn tls() -> Result<ClientConfig, String> {
    static CONFIG: OnceLock<Result<ClientConfig, String>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
                .with_safe_default_protocol_versions()
                .and_then(|b| b.with_platform_verifier())
                .map(|b| b.with_no_client_auth())
                .map_err(|e| e.to_string())
        })
        .clone()
}

impl HttpClient {
    pub fn new(token: TokenSource, refused: OnRefused) -> Result<HttpClient, String> {
        let client = reqwest::Client::builder()
            .tls_backend_preconfigured(tls()?)
            .build()
            .map_err(|e| e.to_string())?;
        Ok(HttpClient {
            client,
            token,
            refused,
        })
    }

    fn check<T>(&self, answer: &Result<T, StreamableHttpError<reqwest::Error>>) {
        match answer {
            Err(StreamableHttpError::AuthRequired(_)) => (self.refused)(Refused::Unauthorized),
            Err(StreamableHttpError::UnexpectedServerResponse(words))
                if words.starts_with("HTTP 401") =>
            {
                (self.refused)(Refused::Unauthorized);
            }
            Err(StreamableHttpError::InsufficientScope(scope)) => {
                if let Some(words) = insufficient_scope(Some(&scope.www_authenticate_header)) {
                    (self.refused)(Refused::Scope(words));
                }
            }
            _ => {}
        }
    }
}

impl StreamableHttpClient for HttpClient {
    type Error = reqwest::Error;

    async fn post_message(
        &self,
        uri: Arc<str>,
        message: ClientJsonRpcMessage,
        session_id: Option<Arc<str>>,
        _auth_header: Option<String>,
        custom_headers: HashMap<HeaderName, HeaderValue>,
    ) -> Result<StreamableHttpPostResponse, StreamableHttpError<Self::Error>> {
        let token = (self.token)().await;
        let answer = self
            .client
            .post_message(uri, message, session_id, token, custom_headers)
            .await;
        self.check(&answer);
        answer
    }

    async fn delete_session(
        &self,
        uri: Arc<str>,
        session_id: Arc<str>,
        _auth_header: Option<String>,
        custom_headers: HashMap<HeaderName, HeaderValue>,
    ) -> Result<(), StreamableHttpError<Self::Error>> {
        let token = (self.token)().await;
        self.client
            .delete_session(uri, session_id, token, custom_headers)
            .await
    }

    async fn get_stream(
        &self,
        uri: Arc<str>,
        session_id: Option<Arc<str>>,
        last_event_id: Option<String>,
        _auth_header: Option<String>,
        custom_headers: HashMap<HeaderName, HeaderValue>,
    ) -> Result<BoxStream<'static, Result<Sse, SseError>>, StreamableHttpError<Self::Error>> {
        let token = (self.token)().await;
        let answer = self
            .client
            .get_stream(uri, session_id, last_event_id, token, custom_headers)
            .await;
        self.check(&answer);
        answer
    }
}
