//! The HTTP layer on a loopback listener: the attachment routes, the
//! authority log, the grants, the event stream and the shutdown. Every
//! request passes the `Host` allowlist first, so a page in a browser on
//! this machine cannot reach the daemon through a name it controls; CORS is
//! answered before authentication because every surface is a browser
//! context on another origin, and the token is the boundary that matters
//! on a loopback listener.

use std::collections::HashSet;
use std::convert::Infallible;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use authority::grants::{GrantKey, GrantStore};
use authority::log::AuthorityLog;
use authority::principals::{Caller, Refusal, bearer_of};
use authority::tokens::Attachments;
use axum::body::{Body, Bytes};
use axum::extract::{Path as UrlPath, Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Extension, Json, Router};
use contract::PLATFORM_API;
use contract::authority::{AuthorityAct, DetachReason, Right};
use contract::principal::PrincipalRef;
use contract::surface::{ErrorCode, Hello, SurfaceAttachment};
use hmac::{Hmac, KeyInit, Mac};
use ports::{Log, LogLevel};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::Sha256;
use store::sessions::SessionStore;
use tokio::sync::{broadcast, mpsc, watch};

use crate::events::Frame;
use crate::log::LocalLog;

/// How often a quiet stream is pinged, which also notices an ended token.
const PING: Duration = Duration::from_secs(15);

pub struct Platform {
    pub instance_id: String,
    pub bootstrap: String,
    pub log: Arc<LocalLog>,
    pub authority: Arc<AuthorityLog>,
    pub attachments: Arc<Attachments>,
    pub grants: Arc<GrantStore>,
    pub store: Arc<SessionStore>,
    pub bus: broadcast::Sender<Frame>,
    /// Set once the daemon closes: every open stream ends.
    pub closing: watch::Receiver<bool>,
    /// Asks the daemon to close, as `POST /shutdown` does.
    pub shutdown: mpsc::Sender<()>,
    /// The tokens refused so far, so each is logged once.
    pub refused: Mutex<HashSet<String>>,
}

type Shared = Arc<Platform>;

/// One error body, the same shape on every route.
fn refuse(code: ErrorCode, message: impl Into<String>) -> Response {
    let refusal = Refusal::new(code, message);
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

/// A fault no route foresaw, answered in words.
fn failed(platform: &Platform, method: &Method, path: &str, message: String) -> Response {
    platform.log.write(
        "http",
        LogLevel::Error,
        &format!("{method} {path}: {message}"),
    );
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "error": "refused", "message": message })),
    )
        .into_response()
}

/// The body of a request as JSON, or an empty object when it is none.
fn body_of(bytes: &Bytes) -> Value {
    serde_json::from_slice(bytes).unwrap_or_else(|_| json!({}))
}

/// A query value read as JavaScript's `Number` reads it.
fn js_number(text: &str) -> f64 {
    let text = text.trim();
    if text.is_empty() {
        0.0
    } else {
        text.parse().unwrap_or(f64::NAN)
    }
}

fn query_value(query: Option<&str>, name: &str) -> Option<String> {
    query?.split('&').find_map(|pair| {
        let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
        (key == name).then(|| percent_decode(value))
    })
}

fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let escaped = (bytes[i] == b'%')
            .then(|| text.get(i + 1..i + 3))
            .flatten()
            .and_then(|hex| u8::from_str_radix(hex, 16).ok());
        match (escaped, bytes[i]) {
            (Some(byte), _) => {
                out.push(byte);
                i += 3;
            }
            (None, b'+') => {
                out.push(b' ');
                i += 1;
            }
            (None, byte) => {
                out.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The daemon's routes with the routes of its modules, every one behind
/// the host check, CORS and authentication.
pub fn router(platform: Shared, modules: Router) -> Router {
    Router::new()
        .route("/hello", get(hello))
        .route("/surfaces", post(register))
        .route("/surfaces/{id}", delete(detach))
        .route("/authority", get(authority_log))
        .route("/shutdown", post(shutdown))
        .route("/events", get(events))
        .route("/grants", get(grants))
        .route("/grants/revoke", post(revoke))
        .with_state(platform.clone())
        .merge(modules)
        .fallback(not_found)
        .method_not_allowed_fallback(not_found)
        .layer(middleware::from_fn_with_state(platform, authenticate))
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
        return refuse(
            ErrorCode::Refused,
            format!("the daemon does not answer to the host {host}"),
        );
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

fn bearer(headers: &HeaderMap) -> Option<String> {
    bearer_of(
        headers
            .get(header::AUTHORIZATION)
            .and_then(|h| h.to_str().ok()),
    )
    .map(String::from)
}

/// Derives the caller from the token. `GET /hello` and `POST /surfaces`
/// answer before any token; the rest need a live attachment, and a refused
/// token is one log line.
async fn authenticate(
    State(platform): State<Shared>,
    mut request: Request,
    next: Next,
) -> Response {
    let open = matches!(
        (request.method(), request.uri().path()),
        (&Method::GET, "/hello") | (&Method::POST, "/surfaces")
    );
    if open {
        return next.run(request).await;
    }
    let token = bearer(request.headers());
    let resolved = token
        .as_deref()
        .and_then(|t| platform.attachments.resolve(t));
    let Some(attachment) = resolved else {
        if let Some(token) = token {
            let first = platform
                .refused
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert(token.clone());
            if first {
                let shown: String = token.chars().take(8).collect();
                platform.log.write(
                    "auth",
                    LogLevel::Warn,
                    &format!("unauthorized: token {shown}… names no live attachment"),
                );
            }
        }
        return refuse(
            ErrorCode::Unauthorized,
            "no live attachment holds this token",
        );
    };
    request.extensions_mut().insert(Caller::of(attachment));
    next.run(request).await
}

async fn not_found(method: Method, request: Request) -> Response {
    refuse(
        ErrorCode::NotFound,
        format!("{method} {}", request.uri().path()),
    )
}

/// The attached view of `/hello`: what an attached client reads at boot.
#[derive(Serialize)]
struct Attached {
    #[serde(flatten)]
    hello: Hello,
    seq: u64,
    attachments: Vec<SurfaceAttachment>,
}

/// `/hello` answers before any token, with the proof of the daemon's
/// identity when the client sent a nonce; with an attachment token it adds
/// what an attached client reads at boot.
async fn hello(State(platform): State<Shared>, headers: HeaderMap, request: Request) -> Response {
    let nonce = query_value(request.uri().query(), "nonce").filter(|n| !n.is_empty());
    let proof = nonce.map(|nonce| {
        let mut mac = Hmac::<Sha256>::new_from_slice(platform.bootstrap.as_bytes())
            .expect("an HMAC takes a key of any length");
        mac.update(nonce.as_bytes());
        mac.finalize()
            .into_bytes()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>()
    });
    let hello = Hello {
        api: PLATFORM_API,
        instance_id: platform.instance_id.clone(),
        proof,
    };
    let attached = bearer(&headers).and_then(|t| platform.attachments.resolve(&t));
    match attached {
        None => Json(hello).into_response(),
        Some(_) => Json(Attached {
            hello,
            seq: platform.store.current_seq(),
            attachments: platform.attachments.list(),
        })
        .into_response(),
    }
}

/// The one exchange that mints authority on this machine: the bootstrap
/// token from the keychain for one attachment and its token.
async fn register(State(platform): State<Shared>, headers: HeaderMap, body: Bytes) -> Response {
    if bearer(&headers).as_deref() != Some(platform.bootstrap.as_str()) {
        return refuse(
            ErrorCode::Unauthorized,
            "registering an attachment needs the bootstrap token",
        );
    }
    let Some(commands) = body_of(&body).get("commands").and_then(Value::as_bool) else {
        return refuse(ErrorCode::Invalid, "commands is true or false");
    };
    let (surface, token) = platform.attachments.register(commands);
    let by = PrincipalRef::Surface {
        id: surface.id.clone(),
    };
    let act = AuthorityAct::SurfaceRegistered {
        id: surface.id.clone(),
        commands,
    };
    if let Err(e) = platform.authority.append(by, act) {
        return failed(&platform, &Method::POST, "/surfaces", e.to_string());
    }
    (
        StatusCode::CREATED,
        Json(json!({ "surface": surface, "token": token })),
    )
        .into_response()
}

async fn detach(
    State(platform): State<Shared>,
    Extension(caller): Extension<Caller>,
    UrlPath(id): UrlPath<String>,
) -> Response {
    if caller.attachment.id != id {
        return refuse(ErrorCode::Scope, "an attachment detaches only itself");
    }
    platform.attachments.end(&id, DetachReason::Detached);
    Json(json!({ "detached": true })).into_response()
}

async fn authority_log(State(platform): State<Shared>, request: Request) -> Response {
    let after = query_value(request.uri().query(), "after").map_or(0.0, |a| js_number(&a));
    let after = if after.is_finite() {
        after.max(0.0) as u64
    } else {
        0
    };
    Json(platform.authority.after(after, 500)).into_response()
}

async fn shutdown(State(platform): State<Shared>) -> Response {
    let _ = platform.shutdown.try_send(());
    Json(json!({ "closing": true })).into_response()
}

async fn grants(State(platform): State<Shared>) -> Response {
    Json(platform.grants.list()).into_response()
}

async fn revoke(
    State(platform): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let principal = body.get("principal");
    let app = principal
        .filter(|p| p.get("kind").and_then(Value::as_str) == Some("app"))
        .and_then(|p| p.get("id"))
        .and_then(Value::as_str)
        .filter(|id| !id.is_empty());
    let Some(app) = app else {
        return refuse(ErrorCode::Invalid, "principal is { kind: \"app\", id }");
    };
    let (Some(right), Some(subject)) = (
        body.get("right").and_then(Value::as_str),
        body.get("subject").and_then(Value::as_str),
    ) else {
        return refuse(ErrorCode::Invalid, "right and subject are required");
    };
    let principal = PrincipalRef::App {
        id: app.to_string(),
    };
    let removed = match serde_json::from_value::<Right>(Value::String(right.to_string())) {
        Ok(right) => platform.grants.revoke(&GrantKey {
            principal: &principal,
            right,
            subject,
            session: body.get("session").and_then(Value::as_str),
        }),
        Err(_) => Ok(None),
    };
    let grant = match removed {
        Ok(Some(grant)) => grant,
        Ok(None) => return refuse(ErrorCode::NotFound, "no such grant"),
        Err(authority::Error::Refused(refusal)) => return refuse(refusal.code, refusal.message),
        Err(authority::Error::Failed(message)) => {
            return failed(&platform, &Method::POST, "/grants/revoke", message);
        }
    };
    if let Err(e) = platform
        .authority
        .append(caller.principal, AuthorityAct::GrantRevoked { grant })
    {
        return failed(&platform, &Method::POST, "/grants/revoke", e.to_string());
    }
    let _ = platform.bus.send(Frame::GrantChanged);
    Json(json!({ "revoked": true })).into_response()
}

fn sse(frame: &Frame) -> Bytes {
    let data = serde_json::to_string(frame).expect("a frame serializes");
    Bytes::from(format!("data: {data}\n\n"))
}

/// The stream: replay from the index after `after`, then follow the
/// frames as they happen. No frame is ever dropped silently, so a stream
/// that falls behind is told to resync. A stream lives as long as its
/// token: an attachment that ended hears nothing more.
async fn events(
    State(platform): State<Shared>,
    Extension(caller): Extension<Caller>,
    headers: HeaderMap,
    request: Request,
) -> Response {
    let after = query_value(request.uri().query(), "after").map(|a| js_number(&a));
    let token = bearer(&headers).unwrap_or_default();
    let (tx, rx) = mpsc::channel::<Bytes>(crate::events::STREAM_QUEUE_MAX);
    let open = platform.attachments.stream_opened(&caller.attachment.id);
    let mut frames = platform.bus.subscribe();
    let mut closing = platform.closing.clone();
    tokio::spawn(async move {
        let _open = open;
        let live = || platform.attachments.resolve(&token).is_some();
        if let Some(after) = after.filter(|a| a.is_finite()) {
            if after > platform.store.current_seq() as f64 {
                let _ = tx.send(sse(&Frame::Resync)).await;
                return;
            }
            let mut cursor = after.max(0.0) as u64;
            loop {
                let Ok(places) = platform.store.replay_after(cursor, 500) else {
                    break;
                };
                if places.is_empty() {
                    break;
                }
                for place in places {
                    // A deleted session's rows vanish between scan and read.
                    if let Ok(entry) = platform.store.read_replay_entry(&place)
                        && tx.send(sse(&Frame::Entry { entry })).await.is_err()
                    {
                        return;
                    }
                    cursor = place.seq;
                }
            }
        }
        let mut ping = tokio::time::interval_at(tokio::time::Instant::now() + PING, PING);
        loop {
            tokio::select! {
                frame = frames.recv() => {
                    let frame = match frame {
                        Ok(frame) => frame,
                        Err(broadcast::error::RecvError::Lagged(_)) => Frame::Resync,
                        Err(broadcast::error::RecvError::Closed) => return,
                    };
                    if !live() || tx.send(sse(&frame)).await.is_err() {
                        return;
                    }
                    if matches!(frame, Frame::Resync) {
                        return;
                    }
                }
                _ = ping.tick() => {
                    if !live() || tx.send(Bytes::from_static(b": ping\n\n")).await.is_err() {
                        return;
                    }
                }
                _ = closing.changed() => return,
                () = tx.closed() => return,
            }
        }
    });
    let body = futures_util::stream::unfold(rx, |mut rx| async move {
        rx.recv()
            .await
            .map(|bytes| (Ok::<_, Infallible>(bytes), rx))
    });
    Response::builder()
        .header(header::CONTENT_TYPE, "text/event-stream")
        .header(header::CACHE_CONTROL, "no-cache")
        .header(header::CONNECTION, "keep-alive")
        .body(Body::from_stream(body))
        .expect("a stream answer builds")
}
