//! The HTTP layer on a loopback listener: the attachment routes, the
//! authority log, the grants, the event stream and the shutdown, and the
//! routes every other module brings. Every request passes the `Host`
//! allowlist first, so a page in a browser on this machine cannot reach
//! the daemon through a name it controls; CORS is answered before
//! authentication because every surface is a browser context on another
//! origin, and the token is the boundary that matters on a loopback
//! listener.
//!
//! `/hello`, `POST /surfaces` and the open routes a module brings answer
//! before any token. Every other route, a module's included, answers only
//! a live attachment: the
//! authentication puts its `Caller` in the request's extensions, and an
//! unknown path or method answers `unauthorized` before `not-found`.

mod authority;
pub mod events;
mod request;
mod surfaces;

pub use surfaces::proof;

use std::collections::HashSet;
use std::sync::{Arc, Mutex};

use ::authority::grants::GrantStore;
use ::authority::log::AuthorityLog;
use ::authority::principals::{Caller, Refusal, bearer_of};
use ::authority::tokens::Attachments;
use axum::extract::{OriginalUri, Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use contract::surface::ErrorCode;
use ports::{Log, LogLevel};
use serde_json::json;
use sha2::{Digest, Sha256};
use store::sessions::SessionStore;
use tokio::sync::{mpsc, watch};

use crate::events::EventBus;

/// What the routes reach: the daemon's identity, its stores and its
/// stream of events.
pub struct Platform {
    pub instance_id: String,
    pub bootstrap: String,
    pub log: Arc<dyn Log>,
    pub authority: Arc<AuthorityLog>,
    pub attachments: Arc<Attachments>,
    pub grants: Arc<GrantStore>,
    pub store: Arc<SessionStore>,
    pub events: Arc<EventBus>,
    /// The fence: what its probe proved, and what the process
    /// environment enforces through it.
    pub fence: Arc<fence::Fence>,
    /// The sessions with a turn running now.
    pub running: Box<dyn Fn() -> Vec<String> + Send + Sync>,
    /// Set once the daemon closes: every open stream ends.
    pub closing: watch::Receiver<bool>,
    /// Asks the daemon to close, as `POST /shutdown` does.
    pub shutdown: mpsc::Sender<()>,
}

type Shared = Arc<Platform>;

/// A route's refusal or fault. A refusal answers its code's status; a
/// fault answers 500 in words and is logged with the request it failed.
#[derive(Debug)]
enum Failure {
    Refused(Refusal),
    Failed(String),
}

/// A refusal with its code and words.
fn refused(code: ErrorCode, message: impl Into<String>) -> Failure {
    Failure::Refused(Refusal::new(code, message))
}

/// The words of a fault, carried on its answer to the log.
#[derive(Clone)]
struct Fault(String);

fn refusal_answer(refusal: &Refusal) -> Response {
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        match self {
            Failure::Refused(refusal) => refusal_answer(&refusal),
            Failure::Failed(message) => {
                let mut answer = (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": "refused", "message": message })),
                )
                    .into_response();
                answer.extensions_mut().insert(Fault(message));
                answer
            }
        }
    }
}

impl From<Refusal> for Failure {
    fn from(refusal: Refusal) -> Self {
        Failure::Refused(refusal)
    }
}

impl From<::authority::Error> for Failure {
    fn from(e: ::authority::Error) -> Self {
        match e {
            ::authority::Error::Refused(refusal) => Failure::Refused(refusal),
            ::authority::Error::Failed(message) => Failure::Failed(message),
        }
    }
}

impl From<std::io::Error> for Failure {
    fn from(e: std::io::Error) -> Self {
        Failure::Failed(e.to_string())
    }
}

impl From<store::Error> for Failure {
    fn from(e: store::Error) -> Self {
        Failure::Failed(e.to_string())
    }
}

/// The most refused tokens the gate remembers; past it, it starts again.
const REFUSED_KEPT: usize = 1024;

/// Who may pass: the live attachments, and the hashes of the tokens
/// refused so far, so each is logged once.
struct Gate {
    attachments: Arc<Attachments>,
    log: Arc<dyn Log>,
    refused: Mutex<HashSet<[u8; 32]>>,
}

impl Gate {
    /// The caller a request's token names. A surface whose attachment
    /// ended retries with the same token from every call it has in flight,
    /// so a refused token is one log line, which names the start of the
    /// token's SHA-256 and no part of the token.
    fn admit(&self, headers: &HeaderMap) -> Result<Caller, Failure> {
        let token = bearer(headers);
        if let Some(attachment) = token.as_deref().and_then(|t| self.attachments.resolve(t)) {
            return Ok(Caller::of(attachment));
        }
        if let Some(token) = token {
            let hash: [u8; 32] = Sha256::digest(token.as_bytes()).into();
            let first = {
                let mut refused = self.refused.lock().unwrap_or_else(|e| e.into_inner());
                if refused.len() >= REFUSED_KEPT {
                    refused.clear();
                }
                refused.insert(hash)
            };
            if first {
                let shown: String = hash[..4].iter().map(|b| format!("{b:02x}")).collect();
                self.log.write(
                    "auth",
                    LogLevel::Warn,
                    &format!(
                        "unauthorized: a token with the hash {shown}… names no live attachment"
                    ),
                );
            }
        }
        Err(refused(
            ErrorCode::Unauthorized,
            "no live attachment holds this token",
        ))
    }
}

/// The bearer token of a request, or none.
fn bearer(headers: &HeaderMap) -> Option<String> {
    bearer_of(
        headers
            .get(header::AUTHORIZATION)
            .and_then(|h| h.to_str().ok()),
    )
    .map(String::from)
}

/// The router: the open routes, ours and the `open` ones the binary
/// brings, then every route that needs a live attachment, ours and the
/// `modules` the binary brings, each module's router with its own state
/// and no fallback.
pub fn router(platform: Shared, open: Router, modules: Router) -> Router {
    let gate = Arc::new(Gate {
        attachments: platform.attachments.clone(),
        log: platform.log.clone(),
        refused: Mutex::new(HashSet::new()),
    });
    let kept = events::KeptNotices::watch(&platform);
    let open = Router::new()
        .route("/hello", get(surfaces::hello))
        .route("/surfaces", post(surfaces::register))
        .with_state(platform.clone())
        .merge(open);
    let attached = surfaces::routes()
        .merge(authority::routes())
        .with_state(platform.clone())
        .merge(events::routes(platform, kept))
        .merge(modules)
        .route_layer(middleware::from_fn_with_state(gate.clone(), authenticate));
    let unknown = {
        let gate = gate.clone();
        move |method: Method, OriginalUri(uri): OriginalUri, headers: HeaderMap| async move {
            not_found(&gate, &method, &headers, uri.path())
        }
    };
    open.merge(attached)
        .fallback(unknown.clone())
        .method_not_allowed_fallback(unknown)
        .layer(middleware::from_fn_with_state(gate, faults))
        .layer(middleware::from_fn(cors))
        .layer(middleware::from_fn(loopback_host))
}

/// A request under a `Host` that is not loopback is refused before
/// anything else.
async fn loopback_host(request: Request, next: Next) -> Response {
    let host = request
        .headers()
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .unwrap_or("")
        .to_string();
    let name = match host.rfind(':') {
        Some(at)
            if !host[at + 1..].is_empty() && host[at + 1..].bytes().all(|b| b.is_ascii_digit()) =>
        {
            &host[..at]
        }
        _ => host.as_str(),
    };
    if !matches!(name, "127.0.0.1" | "localhost" | "[::1]") {
        return refusal_answer(&Refusal::new(
            ErrorCode::Refused,
            format!("the daemon does not answer to the host {host}"),
        ));
    }
    next.run(request).await
}

/// Every answer may be read by any origin; a preflight is answered here.
async fn cors(request: Request, next: Next) -> Response {
    let any = HeaderValue::from_static("*");
    if request.method() == Method::OPTIONS {
        let mut response = StatusCode::NO_CONTENT.into_response();
        let headers = response.headers_mut();
        headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, any);
        headers.insert(
            header::ACCESS_CONTROL_ALLOW_METHODS,
            HeaderValue::from_static("GET,HEAD,PUT,POST,DELETE,PATCH"),
        );
        headers.insert(
            header::ACCESS_CONTROL_ALLOW_HEADERS,
            HeaderValue::from_static("authorization,content-type"),
        );
        return response;
    }
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, any);
    response
}

/// Logs a fault no route foresaw with the request it failed.
async fn faults(State(gate): State<Arc<Gate>>, request: Request, next: Next) -> Response {
    let method = request.method().clone();
    let path = request.uri().path().to_string();
    let response = next.run(request).await;
    if let Some(Fault(message)) = response.extensions().get::<Fault>() {
        gate.log.write(
            "http",
            LogLevel::Error,
            &format!("{method} {path}: {message}"),
        );
    }
    response
}

/// Derives the caller from the token for a route that needs one.
async fn authenticate(State(gate): State<Arc<Gate>>, mut request: Request, next: Next) -> Response {
    match gate.admit(request.headers()) {
        Ok(caller) => {
            request.extensions_mut().insert(caller);
            next.run(request).await
        }
        Err(refusal) => refusal.into_response(),
    }
}

/// An unknown path or method: refused without a live token, else
/// `not-found` with what was asked.
fn not_found(gate: &Gate, method: &Method, headers: &HeaderMap, path: &str) -> Failure {
    match gate.admit(headers) {
        Ok(_) => refused(ErrorCode::NotFound, format!("{method} {path}")),
        Err(refusal) => refusal,
    }
}
