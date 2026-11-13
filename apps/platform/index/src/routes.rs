//! The routes under `/index`, for a window: the places, adding a folder or
//! the device and removing a place, the status, the files of a place the
//! index could not read, asking for the pages with no text of a place to
//! be read by the vision model, and a search of every place with the
//! person's reach.

use std::sync::Arc;

use authority::http::{fault, refused};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use contract::index::{IndexPlaceAdd, IndexSearchRequest};
use contract::surface::ErrorCode;
use ports::CancellationToken;
use serde_json::json;

use crate::{Asker, Index};

type Shared = Arc<Index>;

/// The hits a search answers when it names no limit.
const LIMIT: u32 = 10;

pub fn routes(index: Shared) -> Router {
    Router::new()
        .route("/index/places", get(places).post(add))
        .route("/index/places/{id}", delete(remove))
        .route("/index/places/{id}/unread", get(unread))
        .route("/index/places/{id}/pages", post(read_pages))
        .route("/index/status", get(status))
        .route("/index/search", post(search))
        .with_state(index)
}

async fn places(State(index): State<Shared>) -> Response {
    Json(index.places()).into_response()
}

async fn add(
    State(index): State<Shared>,
    body: Result<Json<IndexPlaceAdd>, axum::extract::rejection::JsonRejection>,
) -> Response {
    let Json(add) = match body {
        Ok(body) => body,
        Err(e) => return refused(ErrorCode::Invalid, e.body_text()),
    };
    match index.add_place(&add) {
        Ok(place) => (StatusCode::CREATED, Json(place)).into_response(),
        Err(e) => refused(ErrorCode::Invalid, e),
    }
}

async fn remove(State(index): State<Shared>, Path(id): Path<String>) -> Response {
    match index.remove_place(&id) {
        Ok(true) => Json(json!({ "removed": true })).into_response(),
        Ok(false) => refused(
            ErrorCode::NotFound,
            format!("no place \"{id}\" is in the index"),
        ),
        Err(e) => fault(e),
    }
}

async fn unread(State(index): State<Shared>, Path(id): Path<String>) -> Response {
    match index.unread(&id) {
        Ok(Some(files)) => Json(files).into_response(),
        Ok(None) => refused(
            ErrorCode::NotFound,
            format!("no place \"{id}\" is in the index"),
        ),
        Err(e) => fault(e),
    }
}

async fn read_pages(State(index): State<Shared>, Path(id): Path<String>) -> Response {
    match index.read_pages(&id) {
        Ok(true) => (StatusCode::ACCEPTED, Json(json!({ "asked": true }))).into_response(),
        Ok(false) => refused(
            ErrorCode::NotFound,
            format!("no place \"{id}\" is in the index"),
        ),
        Err(e) => fault(e),
    }
}

async fn status(State(index): State<Shared>) -> Response {
    match index.status() {
        Ok(status) => Json(status).into_response(),
        Err(e) => fault(e),
    }
}

async fn search(
    State(index): State<Shared>,
    body: Result<Json<IndexSearchRequest>, axum::extract::rejection::JsonRejection>,
) -> Response {
    let Json(request) = match body {
        Ok(body) => body,
        Err(e) => return refused(ErrorCode::Invalid, e.body_text()),
    };
    let limit = request.limit.unwrap_or(LIMIT);
    if !(1..=100).contains(&limit) {
        return refused(ErrorCode::Invalid, "\"limit\" is from 1 to 100");
    }
    let found = index
        .search(
            &Asker::person(),
            &request.query,
            limit as usize,
            request.legs.unwrap_or_default(),
            &CancellationToken::new(),
        )
        .await;
    Json(found).into_response()
}
