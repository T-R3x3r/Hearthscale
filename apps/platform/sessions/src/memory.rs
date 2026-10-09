//! The memory routes: the switch, the user-wide stores per app, and the
//! files of every store for the person to read, edit, delete and undo.

use std::collections::HashMap;

use authority::Error;
use authority::http::body_of;
use authority::principals::Caller;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::routing::{get, post};
use axum::{Extension, Router};
use contract::authority::AuthorityAct;
use contract::harness::MemoryState;
use contract::surface::ErrorCode;
use serde_json::{Value, json};
use toolkit::js;

use crate::{Answer, Shared, ok};

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/", get(state).put(set))
        .route("/{app}/{scope}/file", get(read).put(write).delete(delete))
        .route("/{app}/{scope}/undo", post(undo))
}

/// A note's name, as a route names it.
fn named(value: Option<&str>) -> Result<String, crate::Error> {
    value
        .filter(|v| !js::trim(v).is_empty())
        .map(String::from)
        .ok_or_else(|| Error::refused(ErrorCode::Invalid, "name is required"))
}

async fn state(State(s): State<Shared>) -> Answer {
    let memory = s.harness.memory();
    ok(serde_json::to_value(MemoryState {
        enabled: memory.enabled(),
        user_wide: memory.user_wide(),
        stores: memory.stores(),
    })
    .unwrap_or_default())
}

async fn set(State(s): State<Shared>, Extension(caller): Extension<Caller>, body: Bytes) -> Answer {
    let memory = s.harness.memory();
    let body = body_of(&body);
    let by = caller.principal;
    if let Some(enabled) = body.get("enabled") {
        let Some(enabled) = enabled.as_bool() else {
            return Err(Error::refused(ErrorCode::Invalid, "enabled is a boolean"));
        };
        memory
            .set_enabled(enabled)
            .map_err(|e| s.fault("PUT /memory", e))?;
        s.authority
            .append(by.clone(), AuthorityAct::MemorySwitched { enabled })
            .map_err(|e| s.fault("PUT /memory", e))?;
    }
    if let Some(user_wide) = body.get("userWide") {
        let app = user_wide.get("app").and_then(Value::as_str);
        let on = user_wide.get("on").and_then(Value::as_bool);
        let (Some(app), Some(on)) = (app, on) else {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "userWide is { app, on }",
            ));
        };
        memory
            .set_user_wide(app, on)
            .map_err(|e| Error::refused(ErrorCode::Invalid, e))?;
        s.authority
            .append(
                by,
                AuthorityAct::MemoryUserWide {
                    app: app.to_string(),
                    on,
                },
            )
            .map_err(|e| s.fault("PUT /memory", e))?;
    }
    ok(json!({ "enabled": memory.enabled(), "userWide": memory.user_wide() }))
}

async fn read(
    State(s): State<Shared>,
    Path((app, scope)): Path<(String, String)>,
    Query(query): Query<HashMap<String, String>>,
) -> Answer {
    let name = named(query.get("name").map(String::as_str))?;
    let text = s
        .harness
        .memory()
        .read(&app, &scope, &name)
        .map_err(|e| Error::refused(ErrorCode::Invalid, e))?;
    ok(json!({ "text": text }))
}

async fn write(
    State(s): State<Shared>,
    Path((app, scope)): Path<(String, String)>,
    body: Bytes,
) -> Answer {
    let body = body_of(&body);
    let Some(text) = body.get("text").and_then(Value::as_str) else {
        return Err(Error::refused(ErrorCode::Invalid, "text is a string"));
    };
    let name = named(body.get("name").and_then(Value::as_str))?;
    s.harness
        .memory()
        .write(&app, &scope, &name, text)
        .map_err(|e| Error::refused(ErrorCode::Invalid, e))?;
    ok(json!({ "written": true }))
}

async fn delete(
    State(s): State<Shared>,
    Path((app, scope)): Path<(String, String)>,
    Query(query): Query<HashMap<String, String>>,
) -> Answer {
    let name = named(query.get("name").map(String::as_str))?;
    s.harness
        .memory()
        .delete(&app, &scope, &name)
        .map_err(|e| Error::refused(ErrorCode::Invalid, e))?;
    ok(json!({ "deleted": true }))
}

async fn undo(
    State(s): State<Shared>,
    Path((app, scope)): Path<(String, String)>,
    body: Bytes,
) -> Answer {
    let body = body_of(&body);
    let name = named(body.get("name").and_then(Value::as_str))?;
    s.harness
        .memory()
        .undo(&app, &scope, &name)
        .map_err(|e| Error::refused(ErrorCode::Invalid, e))?;
    ok(json!({ "restored": true }))
}
