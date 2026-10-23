//! The attachment routes: `/hello`, the one exchange of the bootstrap
//! token for an attachment, which a paired computer makes over iroh
//! without it, the detach, the authority log and the shutdown.

use authority::Error;
use authority::http::body_of;
use authority::principals::{Caller, Peer};
use axum::body::Bytes;
use axum::extract::{Path, RawQuery, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Extension, Json, Router};
use contract::PLATFORM_API;
use contract::app::EnvironmentKind;
use contract::authority::{AuthorityAct, DetachReason};
use contract::events::{AttachedHello, EnvironmentReport};
use contract::principal::PrincipalRef;
use contract::surface::{ErrorCode, Hello};
use hmac::{Hmac, KeyInit, Mac};
use serde_json::{Value, json};
use sha2::Sha256;
use toolkit::ids::hex;
use toolkit::js;

use crate::request::query_value;
use crate::{Shared, bearer};

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/surfaces/{id}", delete(detach))
        .route("/authority", get(authority_log))
        .route("/shutdown", post(shutdown))
}

/// The HMAC-SHA256 of a nonce keyed by the bootstrap token, as lowercase
/// hex: what `/hello` answers a nonce with, and what a client checks.
pub fn proof(bootstrap: &str, nonce: &str) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(bootstrap.as_bytes())
        .expect("an HMAC takes a key of any length");
    mac.update(nonce.as_bytes());
    hex(&mac.finalize().into_bytes())
}

/// Whether a token is the bootstrap token. The two are compared as MACs
/// of a fixed key, in a time that does not depend on where they differ.
fn is_bootstrap(bootstrap: &str, token: Option<&str>) -> bool {
    let mac_of = |value: &str| {
        let mut mac = Hmac::<Sha256>::new_from_slice(b"hearthscale bootstrap")
            .expect("an HMAC takes a key of any length");
        mac.update(value.as_bytes());
        mac
    };
    token.is_some_and(|token| {
        mac_of(token)
            .verify_slice(&mac_of(bootstrap).finalize().into_bytes())
            .is_ok()
    })
}

/// `/hello` answers before any token, with the proof of the daemon's
/// identity when the client sent a nonce; with an attachment token it adds
/// what an attached client reads at boot.
pub async fn hello(
    State(platform): State<Shared>,
    headers: HeaderMap,
    RawQuery(query): RawQuery,
) -> Response {
    let nonce = query_value(query.as_deref(), "nonce").filter(|n| !n.is_empty());
    let proof = nonce.map(|nonce| proof(&platform.bootstrap, &nonce));
    let hello = Hello {
        api: PLATFORM_API,
        instance_id: platform.instance_id.clone(),
        proof,
    };
    if bearer(&headers)
        .and_then(|t| platform.attachments.resolve(&t))
        .is_none()
    {
        return Json(hello).into_response();
    }
    Json(AttachedHello {
        hello,
        seq: platform.store.current_seq(),
        attachments: platform.attachments.list(),
        running: (platform.running)(),
        sandbox: platform.fence.status(),
        environments: vec![EnvironmentReport {
            kind: EnvironmentKind::Process,
            enforces: platform.fence.enforcement(),
        }],
    })
    .into_response()
}

/// The one exchange that mints authority on this machine: the bootstrap
/// token from the keychain for one attachment and its token.
pub async fn register(
    State(platform): State<Shared>,
    peer: Option<Extension<Peer>>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, Error> {
    let peer = peer.map(|Extension(Peer(id))| id);
    if peer.is_none() && !is_bootstrap(&platform.bootstrap, bearer(&headers).as_deref()) {
        return Err(Error::refused(
            ErrorCode::Unauthorized,
            "registering an attachment needs the bootstrap token",
        ));
    }
    let Some(commands) = body_of(&body).get("commands").and_then(Value::as_bool) else {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "commands is true or false",
        ));
    };
    let (surface, token) = platform.attachments.register(commands, peer.clone());
    platform
        .authority
        .append(
            PrincipalRef::Surface {
                id: surface.id.clone(),
            },
            AuthorityAct::SurfaceRegistered {
                id: surface.id.clone(),
                commands,
                peer,
            },
        )
        .map_err(|e| platform.logged("POST /surfaces", Error::Failed(e.to_string())))?;
    Ok((
        StatusCode::CREATED,
        Json(json!({ "surface": surface, "token": token })),
    )
        .into_response())
}

async fn detach(
    State(platform): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
) -> Result<Json<Value>, Error> {
    if caller.attachment.id != id {
        return Err(Error::refused(
            ErrorCode::Scope,
            "an attachment detaches only itself",
        ));
    }
    platform.attachments.end(&id, DetachReason::Detached);
    Ok(Json(json!({ "detached": true })))
}

async fn authority_log(
    State(platform): State<Shared>,
    RawQuery(query): RawQuery,
) -> Json<Vec<Value>> {
    let after = query_value(query.as_deref(), "after").map_or(0.0, |a| js::number(&a));
    let after = if after.is_finite() {
        after.max(0.0) as u64
    } else {
        0
    };
    Json(platform.authority.after(after, 500))
}

async fn shutdown(State(platform): State<Shared>) -> Json<Value> {
    let _ = platform.shutdown.try_send(());
    Json(json!({ "closing": true }))
}
