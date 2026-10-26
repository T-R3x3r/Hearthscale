//! The routes of the sensors: the state and the log every window reads,
//! the switch a window sets, and what the window that serves sends: its
//! computer's report, its answers, the parts of its captures and the
//! changes of the desktop. A view reaches none of them.

use std::sync::Arc;

use authority::http::refused;
use authority::principals::Caller;
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Path, State};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Extension, Json, Router};
use contract::sensors::{CaptureChunk, ComputerReport, DesktopContext, SensorAnswer};
use contract::surface::ErrorCode;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::Sensors;

/// The most a part of a capture carries: a picture of a large high-DPI
/// screen, as JPEG in base64.
const CHUNK_BYTES: usize = 32 * 1024 * 1024;

/// The refusal a view's call earns; none for the window's own call.
fn view_refusal(caller: &Caller) -> Option<Response> {
    caller
        .view
        .as_ref()
        .map(|_| refused(ErrorCode::Scope, "a view cannot reach the sensors"))
}

/// The refusal a call earns unless it comes from a window that may serve:
/// one that draws cards and holds its stream.
fn serving_refusal(sensors: &Sensors, caller: &Caller) -> Option<Response> {
    view_refusal(caller).or_else(|| {
        (!sensors.can_serve(&caller.attachment.id)).then(|| {
            refused(
                ErrorCode::Scope,
                "only a window that draws cards and reads the event stream serves the sensors",
            )
        })
    })
}

fn parsed<T: DeserializeOwned>(body: &Bytes) -> Result<T, String> {
    serde_json::from_slice(body).map_err(|e| e.to_string())
}

async fn state(
    State(sensors): State<Arc<Sensors>>,
    Extension(caller): Extension<Caller>,
) -> Response {
    view_refusal(&caller).unwrap_or_else(|| Json(sensors.state()).into_response())
}

async fn log(
    State(sensors): State<Arc<Sensors>>,
    Extension(caller): Extension<Caller>,
) -> Response {
    view_refusal(&caller).unwrap_or_else(|| Json(sensors.log.newest()).into_response())
}

async fn switch(
    State(sensors): State<Arc<Sensors>>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    if let Some(refusal) = view_refusal(&caller) {
        return refusal;
    }
    let Ok(Value::Bool(stopped)) =
        parsed::<Value>(&body).map(|v| v.get("stopped").cloned().unwrap_or(Value::Null))
    else {
        return refused(ErrorCode::Invalid, "\"stopped\" is true or false");
    };
    match sensors.set_stopped(stopped) {
        Ok(()) => Json(sensors.state()).into_response(),
        Err(words) => authority::http::fault(words),
    }
}

async fn computer(
    State(sensors): State<Arc<Sensors>>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    if let Some(refusal) = serving_refusal(&sensors, &caller) {
        return refusal;
    }
    match parsed::<ComputerReport>(&body) {
        Ok(report) => {
            sensors.report(&caller.attachment.id, report);
            Json(sensors.state()).into_response()
        }
        Err(words) => refused(ErrorCode::Invalid, words),
    }
}

async fn answer(
    State(sensors): State<Arc<Sensors>>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    if let Some(refusal) = view_refusal(&caller) {
        return refusal;
    }
    let answer = match parsed::<SensorAnswer>(&body) {
        Ok(SensorAnswer {
            error: Some(error), ..
        }) => Err(error),
        Ok(SensorAnswer { value, .. }) => Ok(value.unwrap_or(Value::Null)),
        Err(words) => return refused(ErrorCode::Invalid, words),
    };
    match sensors.answer(&id, &caller.attachment.id, answer) {
        Ok(true) => Json(json!({ "answered": true })).into_response(),
        Ok(false) => refused(ErrorCode::NotFound, "no such request is open"),
        Err(words) => refused(ErrorCode::Scope, words),
    }
}

async fn chunk(
    State(sensors): State<Arc<Sensors>>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    if let Some(refusal) = view_refusal(&caller) {
        return refusal;
    }
    let part = match parsed::<CaptureChunk>(&body) {
        Ok(part) => part,
        Err(words) => return refused(ErrorCode::Invalid, words),
    };
    match sensors.chunk(&caller.attachment.id, &id, part) {
        Ok(()) => Json(json!({ "taken": true })).into_response(),
        Err(words) => refused(ErrorCode::NotFound, words),
    }
}

async fn context(
    State(sensors): State<Arc<Sensors>>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    if let Some(refusal) = view_refusal(&caller) {
        return refusal;
    }
    match parsed::<DesktopContext>(&body) {
        Ok(context) if sensors.context_changed(&caller.attachment.id, &context) => {
            Json(json!({ "taken": true })).into_response()
        }
        Ok(_) => refused(
            ErrorCode::NotFound,
            "no app watches the desktop on this window",
        ),
        Err(words) => refused(ErrorCode::Invalid, words),
    }
}

pub fn routes(sensors: Arc<Sensors>) -> Router {
    Router::new()
        .route("/sensors", get(state))
        .route("/sensors/log", get(log))
        .route("/sensors/stopped", put(switch))
        .route("/sensors/computer", put(computer))
        .route("/sensors/requests/{id}", post(answer))
        .route(
            "/sensors/captures/{id}",
            post(chunk).layer(DefaultBodyLimit::max(CHUNK_BYTES)),
        )
        .route("/sensors/context", post(context))
        .with_state(sensors)
}
