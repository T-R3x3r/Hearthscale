//! The warm-up: the person writes a message, and the model the composer
//! target's next turn runs on starts to load with the context that turn
//! asks for, so the turn finds it loaded. Nothing waits for the load.

use authority::Error;
use axum::Router;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::routing::post;
use contract::session::ComposerTarget;
use contract::surface::ErrorCode;

use crate::{Answer, Shared};

pub fn routes() -> Router<Shared> {
    Router::new().route("/warm", post(warm))
}

/// The body names the composer's target: a session, or before a
/// conversation's first message, its app and an optional project.
async fn warm(State(s): State<Shared>, body: Bytes) -> Answer {
    let target: ComposerTarget = serde_json::from_slice(&body)
        .map_err(|_| Error::refused(ErrorCode::Invalid, "session, or app, is required"))?;
    if let ComposerTarget::Session { session } = &target {
        s.own(session)?;
    }
    s.harness
        .warm(&target)
        .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
    Ok(StatusCode::ACCEPTED.into_response())
}
