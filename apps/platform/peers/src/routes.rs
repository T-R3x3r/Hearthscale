//! The routes of an app's rooms, which a window reaches for any app and a
//! view for its own: the rooms it is in, a new room or the one a ticket
//! opens, a message to a room, and leaving one. Each refuses an app that
//! cannot run or does not name `peers` in `uses`.

use std::sync::Arc;

use apps::catalogue::Catalogue;
use authority::principals::{Caller, Refusal};
use axum::body::Bytes;
use axum::extract::{Path as RouteParams, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Extension, Json, Router};
use contract::app::Uses;
use contract::surface::ErrorCode;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::Peers;

struct Shared {
    peers: Arc<Peers>,
    catalogue: Arc<Catalogue>,
}

pub fn routes(peers: Arc<Peers>, catalogue: Arc<Catalogue>) -> Router {
    Router::new()
        .route("/apps/{id}/rooms", get(list).post(enter))
        .route("/apps/{id}/rooms/{room}", delete(leave))
        .route("/apps/{id}/rooms/{room}/messages", post(send))
        .with_state(Arc::new(Shared { peers, catalogue }))
}

/// The app a route names; the routes also answer under a view's prefix,
/// whose own parameter is beside it.
#[derive(Deserialize)]
struct Named {
    id: String,
}

#[derive(Deserialize)]
struct InRoom {
    id: String,
    room: String,
}

fn refused(code: ErrorCode, message: impl Into<String>) -> Response {
    let refusal = Refusal::new(code, message);
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

impl Shared {
    /// A refusal when the caller may not act for the app in a room.
    fn refusal(&self, caller: &Caller, app: &str) -> Option<Response> {
        if let Err(refusal) = caller.own_app(app) {
            return Some(refused(refusal.code, refusal.message));
        }
        if let Some(words) = self.catalogue.runnable(app) {
            return Some(refused(ErrorCode::Refused, words));
        }
        let named = self
            .catalogue
            .manifest(app)
            .and_then(|m| m.uses)
            .is_some_and(|all| all.contains(&Uses::Peers));
        (!named).then(|| {
            refused(
                ErrorCode::Refused,
                "the app does not name \"peers\" in \"uses\"",
            )
        })
    }
}

async fn list(
    State(s): State<Arc<Shared>>,
    Extension(caller): Extension<Caller>,
    RouteParams(Named { id }): RouteParams<Named>,
) -> Response {
    if let Some(no) = s.refusal(&caller, &id) {
        return no;
    }
    Json(s.peers.rooms_of(&id)).into_response()
}

/// A new room of the app, or with `ticket` the room it opens.
async fn enter(
    State(s): State<Arc<Shared>>,
    Extension(caller): Extension<Caller>,
    RouteParams(Named { id }): RouteParams<Named>,
    body: Bytes,
) -> Response {
    if let Some(no) = s.refusal(&caller, &id) {
        return no;
    }
    let body: Value = serde_json::from_slice(&body).unwrap_or_else(|_| json!({}));
    let entered = match body.get("ticket") {
        None | Some(Value::Null) => s.peers.open(&id).await,
        Some(Value::String(ticket)) => s.peers.join(&id, ticket).await,
        Some(_) => return refused(ErrorCode::Invalid, "ticket is the text of a room's ticket"),
    };
    match entered {
        Ok(room) => (StatusCode::CREATED, Json(room)).into_response(),
        Err(words) => refused(ErrorCode::Refused, words),
    }
}

async fn send(
    State(s): State<Arc<Shared>>,
    Extension(caller): Extension<Caller>,
    RouteParams(InRoom { id, room }): RouteParams<InRoom>,
    body: Bytes,
) -> Response {
    if let Some(no) = s.refusal(&caller, &id) {
        return no;
    }
    let body: Value = serde_json::from_slice(&body).unwrap_or_else(|_| json!({}));
    let Some(data) = body.get("data") else {
        return refused(ErrorCode::Invalid, "data is the message");
    };
    match s.peers.send(&id, &room, data.clone()) {
        Ok(()) => Json(json!({ "sent": true })).into_response(),
        Err(words) => refused(ErrorCode::Refused, words),
    }
}

async fn leave(
    State(s): State<Arc<Shared>>,
    Extension(caller): Extension<Caller>,
    RouteParams(InRoom { id, room }): RouteParams<InRoom>,
) -> Response {
    if let Some(no) = s.refusal(&caller, &id) {
        return no;
    }
    match s.peers.leave(&id, &room).await {
        Ok(()) => Json(json!({ "left": true })).into_response(),
        Err(words) => refused(ErrorCode::NotFound, words),
    }
}
