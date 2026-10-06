//! A view's store: the key-value store of its app's backend, kept in the
//! app's data folder, which a view reaches as its app and a window does
//! not reach at all.

use authority::principals::{Caller, Refusal};
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Extension, Json, Router};
use contract::surface::ErrorCode;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{Shared, body_of, failed, refusal};

/// The key of a value a route names, and its app; the routes also answer
/// under a view's prefix, whose own parameter is beside them.
#[derive(Deserialize)]
struct Keyed {
    id: String,
    key: String,
}

pub(crate) fn routes() -> Router<Shared> {
    Router::new().route(
        "/apps/{id}/store/{key}",
        get(read).put(write).delete(remove),
    )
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
        Err(no) => return refusal(no),
    };
    match jshost::channel::read_store(&data) {
        Ok(values) => {
            let value = values.get(&keyed.key).cloned().unwrap_or(Value::Null);
            Json(json!({ "value": value })).into_response()
        }
        Err(words) => failed(words),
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
        Err(no) => return refusal(no),
    };
    let value = body_of(&body).get("value").cloned().unwrap_or(Value::Null);
    let stored = jshost::channel::read_store(&data).and_then(|mut values| {
        values.insert(keyed.key.clone(), value);
        jshost::channel::write_store(&data, &values)
    });
    match stored {
        Ok(()) => Json(json!({ "stored": true })).into_response(),
        Err(words) => failed(words),
    }
}

async fn remove(
    State(shared): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(keyed): Path<Keyed>,
) -> Response {
    let data = match reached(&shared, &caller, &keyed) {
        Ok(data) => data,
        Err(no) => return refusal(no),
    };
    let removed = jshost::channel::read_store(&data).and_then(|mut values| {
        values.shift_remove(&keyed.key);
        jshost::channel::write_store(&data, &values)
    });
    match removed {
        Ok(()) => Json(json!({ "deleted": true })).into_response(),
        Err(words) => failed(words),
    }
}
