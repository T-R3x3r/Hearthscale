//! The account routes: the local link state, starting and cancelling a
//! link, unlinking, and the account's device directory. The keychain stays
//! behind the account; a route never sees the token.

use std::sync::Arc;

use authority::principals::Refusal;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use contract::surface::ErrorCode;
use ports::LogLevel;
use serde_json::json;

use crate::{Account, DirectoryError, LinkError, UnlinkError};

type Shared = Arc<Account>;

/// The routes under `/account`, for a window.
pub fn routes(account: Shared) -> Router {
    Router::new()
        .route("/account", get(state))
        .route("/account/link", post(link).delete(cancel))
        .route("/account/unlink", post(unlink))
        .route("/account/directory", get(directory))
        .with_state(account)
}

fn refused(code: ErrorCode, message: impl Into<String>) -> Response {
    let refusal = Refusal::new(code, message);
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

/// A fault of the keychain or the authority log: logged with the route,
/// answered 500.
fn failed(account: &Account, route: &str, message: String) -> Response {
    account
        .log
        .write("http", LogLevel::Error, &format!("{route}: {message}"));
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "error": "refused", "message": message })),
    )
        .into_response()
}

async fn state(State(account): State<Shared>) -> Response {
    match account.state() {
        Ok(state) => Json(state).into_response(),
        Err(e) => failed(&account, "GET /account", e),
    }
}

async fn link(State(account): State<Shared>) -> Response {
    match account.link().await {
        Ok(linking) => (StatusCode::CREATED, Json(json!({ "linking": linking }))).into_response(),
        Err(LinkError::AlreadyLinked) => {
            refused(ErrorCode::Busy, "this computer is already linked")
        }
        Err(LinkError::LinkedElsewhere(api)) => refused(
            ErrorCode::Busy,
            format!("this computer is linked to the account service at {api}; unlink it first"),
        ),
        Err(LinkError::StartFailed(detail)) => refused(
            ErrorCode::Unavailable,
            format!("the account service did not answer: {detail}"),
        ),
        Err(LinkError::NoKeychain) => refused(
            ErrorCode::Unavailable,
            "this computer has no keychain to keep the account token in",
        ),
        Err(LinkError::Failed(e)) => failed(&account, "POST /account/link", e),
    }
}

async fn cancel(State(account): State<Shared>) -> Response {
    if !account.cancel() {
        return refused(ErrorCode::NotFound, "no link is in flight");
    }
    Json(json!({ "cancelled": true })).into_response()
}

async fn unlink(State(account): State<Shared>) -> Response {
    match account.unlink().await {
        Ok(()) => Json(json!({ "unlinked": true })).into_response(),
        Err(UnlinkError::NotLinked) => refused(ErrorCode::NotFound, "this computer is not linked"),
        Err(UnlinkError::RevokeFailed(detail)) => refused(
            ErrorCode::Unavailable,
            format!("the account service refused the unlink: {detail}"),
        ),
        Err(UnlinkError::Failed(e)) => failed(&account, "POST /account/unlink", e),
    }
}

/// 401 says the row was revoked elsewhere and the record is already gone,
/// so the surface reads `GET /account` again.
async fn directory(State(account): State<Shared>) -> Response {
    match account.directory().await {
        Ok(listing) => Json(listing).into_response(),
        Err(DirectoryError::Revoked) => {
            refused(ErrorCode::Unauthorized, "this computer is not linked")
        }
        Err(DirectoryError::Unreachable) => {
            refused(ErrorCode::Unavailable, "the account service did not answer")
        }
        Err(DirectoryError::Failed(e)) => failed(&account, "GET /account/directory", e),
    }
}
