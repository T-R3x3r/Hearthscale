//! A view's store and database: the key-value store and the SQLite
//! database of its app's backend, kept in the app's data folder, which a
//! view reaches as its app and a window does not reach at all.

use authority::http::{body_of, fault, refused};
use authority::principals::{Caller, Refusal};
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Path, State};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use contract::app::Uses;
use contract::surface::ErrorCode;
use ports::CancellationToken;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{BODY_BYTES, Shared};

/// The most bytes one write of a view carries, its value as JSON in the
/// body. A larger body, up to the body limit of a view's requests, is read
/// whole and refused in words, so the request ends with an answer rather
/// than a closed connection.
const WRITE_BYTES: usize = 2 * 1024 * 1024;

/// The key of a value a route names, and its app; the routes also answer
/// under a view's prefix, whose own parameter is beside them.
#[derive(Deserialize)]
struct Keyed {
    id: String,
    key: String,
}

pub(crate) fn routes() -> Router<Shared> {
    Router::new()
        .route(
            "/apps/{id}/store/{key}",
            get(read).put(write).delete(remove),
        )
        .route("/apps/{id}/db/{op}", post(database))
        .layer(DefaultBodyLimit::max(BODY_BYTES))
}

/// Bytes in MiB, to one decimal.
fn mebibytes(bytes: usize) -> String {
    format!("{:.1} MiB", bytes as f64 / (1024.0 * 1024.0))
}

/// The app's data folder a view of its app reaches, once the caller and
/// the key are checked.
fn reached(shared: &Shared, caller: &Caller, keyed: &Keyed) -> Result<std::path::PathBuf, Refusal> {
    if caller.view.is_none() {
        return Err(Refusal::new(
            ErrorCode::Scope,
            "this route is not open to the surface scope",
        ));
    }
    caller.own_app(&keyed.id)?;
    let plain = (1..=128).contains(&keyed.key.chars().count())
        && keyed
            .key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "_.:-".contains(c));
    if !plain {
        return Err(Refusal::new(
            ErrorCode::Invalid,
            "the key is one to 128 plain characters",
        ));
    }
    Ok(shared.app_data_dir.join(&keyed.id))
}

async fn read(
    State(shared): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(keyed): Path<Keyed>,
) -> Response {
    let data = match reached(&shared, &caller, &keyed) {
        Ok(data) => data,
        Err(no) => return no.into_response(),
    };
    match jshost::channel::read_store(&data) {
        Ok(values) => {
            let value = values.get(&keyed.key).cloned().unwrap_or(Value::Null);
            Json(json!({ "value": value })).into_response()
        }
        Err(words) => fault(words),
    }
}

async fn write(
    State(shared): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(keyed): Path<Keyed>,
    body: Bytes,
) -> Response {
    let data = match reached(&shared, &caller, &keyed) {
        Ok(data) => data,
        Err(no) => return no.into_response(),
    };
    if body.len() > WRITE_BYTES {
        return refused(
            ErrorCode::Invalid,
            format!(
                "the value is not stored: one write takes at most {} as JSON, and this one takes {}",
                mebibytes(WRITE_BYTES),
                mebibytes(body.len())
            ),
        );
    }
    let value = body_of(&body).get("value").cloned().unwrap_or(Value::Null);
    let stored = jshost::channel::change_store(&data, |values| {
        values.insert(keyed.key.clone(), value);
    });
    match stored {
        Ok(()) => Json(json!({ "stored": true })).into_response(),
        Err(words) => fault(words),
    }
}

async fn remove(
    State(shared): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(keyed): Path<Keyed>,
) -> Response {
    let data = match reached(&shared, &caller, &keyed) {
        Ok(data) => data,
        Err(no) => return no.into_response(),
    };
    let removed = jshost::channel::change_store(&data, |values| {
        values.shift_remove(&keyed.key);
    });
    match removed {
        Ok(()) => Json(json!({ "deleted": true })).into_response(),
        Err(words) => fault(words),
    }
}

/// The request a route of the database names, and its app.
#[derive(Deserialize)]
struct Operation {
    id: String,
    op: String,
}

/// One request of a view on its app's database: `query`, `exec` or
/// `batch`, with the arguments of the backend's call of the same name. It
/// stops when the view's request ends.
async fn database(
    State(shared): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(operation): Path<Operation>,
    body: Bytes,
) -> Response {
    if caller.view.is_none() {
        return Refusal::new(
            ErrorCode::Scope,
            "this route is not open to the surface scope",
        )
        .into_response();
    }
    if let Err(no) = caller.own_app(&operation.id) {
        return no.into_response();
    }
    let named = shared
        .catalogue
        .manifest(&operation.id)
        .is_some_and(|m| m.uses.iter().flatten().any(|u| *u == Uses::Db));
    if !named {
        return refused(
            ErrorCode::Scope,
            "the app's manifest does not name db in uses",
        );
    }
    let data = shared.app_data_dir.join(&operation.id);
    let request = body_of(&body);
    let signal = CancellationToken::new();
    let _ended = signal.clone().drop_guard();
    let op = operation.op.clone();
    let answered = tokio::task::spawn_blocking(move || {
        jshost::db::request(&data, &op, &request, &signal).map(|answer| match op.as_str() {
            "query" => json!({ "rows": answer }),
            "batch" => json!({ "results": answer }),
            _ => answer,
        })
    })
    .await;
    match answered {
        Ok(Ok(answer)) => Json(answer).into_response(),
        Ok(Err(words)) => refused(ErrorCode::Invalid, words),
        Err(e) => fault(e.to_string()),
    }
}
