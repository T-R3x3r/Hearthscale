//! The warm-up: the person writes a message, and the model the composer's
//! next turn runs on starts to load with the context that turn asks for,
//! the roots its message attaches from the shelf included, so the turn
//! finds it loaded. Nothing waits for the load.

use authority::Error;
use axum::Router;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::routing::post;
use contract::session::WarmRequest;
use contract::surface::ErrorCode;

use crate::{Answer, Shared};

pub fn routes() -> Router<Shared> {
    Router::new().route("/warm", post(warm))
}

async fn warm(State(s): State<Shared>, body: Bytes) -> Answer {
    let request: WarmRequest = serde_json::from_slice(&body).map_err(|_| {
        Error::refused(
            ErrorCode::Invalid,
            "session and folders, or app, folders and files, are required",
        )
    })?;
    if let WarmRequest::Session { session, .. } = &request {
        s.own(session)?;
    }
    s.harness
        .warm(&request)
        .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
    Ok(StatusCode::ACCEPTED.into_response())
}
