//! Consent: the cards that ask the person, and their answers.

pub mod asks;

use std::sync::Arc;

use authority::principals::{Caller, Refusal};
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use contract::surface::ErrorCode;
use ports::{Log, LogLevel};
use serde_json::{Value, json};

use crate::asks::{Answer, AnswerError, Asks};

struct Consent {
    asks: Arc<Asks>,
    log: Arc<dyn Log>,
}

/// The routes of the open asks and their answers, for a surface.
pub fn routes(asks: Arc<Asks>, log: Arc<dyn Log>) -> Router {
    Router::new()
        .route("/asks", get(list))
        .route("/asks/{id}", post(answer))
        .with_state(Arc::new(Consent { asks, log }))
}

fn refused(refusal: Refusal) -> Response {
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

async fn list(State(consent): State<Arc<Consent>>) -> Response {
    Json(consent.asks.list()).into_response()
}

/// The text field `name` of a body: absent, or a string.
fn text_field(body: &Value, name: &str) -> Result<Option<String>, Refusal> {
    match body.get(name) {
        None => Ok(None),
        Some(Value::String(text)) => Ok(Some(text.clone())),
        Some(_) => Err(Refusal::new(
            ErrorCode::Invalid,
            format!("{name} is a string"),
        )),
    }
}

async fn answer(
    State(consent): State<Arc<Consent>>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    let body: Value = serde_json::from_slice(&body).unwrap_or_else(|_| json!({}));
    let Some(allow) = body.get("allow").and_then(Value::as_bool) else {
        return refused(Refusal::new(ErrorCode::Invalid, "allow is a boolean"));
    };
    let fields = (
        text_field(&body, "option"),
        text_field(&body, "path"),
        text_field(&body, "text"),
    );
    let (option, path) = match fields {
        (Ok(option), Ok(path), Ok(_)) => (option, path),
        (Err(r), _, _) | (_, Err(r), _) | (_, _, Err(r)) => return refused(r),
    };
    let answer = Answer {
        allow,
        option,
        path,
    };
    match consent.asks.answer(&id, &answer, caller.principal) {
        Ok(true) => Json(json!({ "answered": true })).into_response(),
        Ok(false) => refused(Refusal::new(
            ErrorCode::NotFound,
            "no open ask with this id and option",
        )),
        Err(AnswerError::Refused(refusal)) => refused(refusal),
        Err(AnswerError::Failed(message)) => {
            consent.log.write(
                "http",
                LogLevel::Error,
                &format!("POST /asks/{id}: {message}"),
            );
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": "refused", "message": message })),
            )
                .into_response()
        }
    }
}
