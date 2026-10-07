//! The connector routes: the list with each connector's attachments, an
//! install by configuration or from a folder that holds a connector's
//! `app.json`, the attach, the detach and the switch per app, the tool
//! switches, the connection controls, and the OAuth relay's two halves for
//! the surface that owns the browser. Beside them, an app's sign-ins: the
//! window's half of a loopback grant, the services an app is signed in to,
//! and the sign-out.

use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

use authority::principals::{Caller, Refusal};
use axum::body::Bytes;
use axum::extract::{Path as Param, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use contract::app::APP_ID;
use contract::catalogue::ManifestKind;
use contract::connectors::ConnectorConfig;
use contract::surface::ErrorCode;
use jshost::hosts::Hosts;
use jshost::logins::{LoginCaller, Logins};
use regex::Regex;
use serde_json::{Value, json};

use crate::Mcp;
use crate::connectors::connector_config;
use crate::oauth::steps::Callback;

/// What the routes reach: the MCP side, and the backends' hosts, which
/// know the hosts an app reaches now.
struct Routes {
    mcp: Arc<Mcp>,
    hosts: Arc<Hosts>,
}

impl std::ops::Deref for Routes {
    type Target = Mcp;

    fn deref(&self) -> &Mcp {
        &self.mcp
    }
}

type Shared = Arc<Routes>;

fn refused(refusal: Refusal) -> Response {
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

fn refusal(code: ErrorCode, message: impl Into<String>) -> Response {
    refused(Refusal::new(code, message))
}

/// A request's JSON body; one that does not parse reads as `{}`.
fn body_of(body: &Bytes) -> Value {
    serde_json::from_slice(body).unwrap_or_else(|_| json!({}))
}

fn is_app_id(id: &str) -> bool {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN
        .get_or_init(|| Regex::new(APP_ID).expect("a fixed pattern"))
        .is_match(id)
}

pub fn routes(mcp: Arc<Mcp>, hosts: Arc<Hosts>) -> Router {
    Router::new()
        .route("/connectors", get(list).post(configure))
        .route("/connectors/folder", post(folder))
        .route("/connectors/{id}", axum::routing::delete(remove))
        .route("/connectors/{id}/attach", post(attach).patch(switch))
        .route("/connectors/{id}/detach", post(detach))
        .route("/connectors/{id}/tools/{name}", post(tool_switch))
        .route("/connectors/{id}/reconnect", post(reconnect))
        .route("/connectors/{id}/review", post(review))
        .route("/connectors/{id}/disconnect", post(disconnect))
        .route("/connectors/{id}/logout", post(logout))
        .route("/connectors/{id}/login", post(login))
        .route("/connectors/login/{login}/callback", post(login_callback))
        .route("/apps/login/{login}/start", post(app_login_start))
        .route("/apps/login/{login}/callback", post(app_login_callback))
        .route("/apps/{id}/logins", get(app_logins))
        .route("/apps/{id}/logout", post(app_logout))
        .with_state(Arc::new(Routes { mcp, hosts }))
}

fn unknown(mcp: &Mcp, id: &str) -> Option<Response> {
    (!mcp.connectors.has(id)).then(|| refusal(ErrorCode::NotFound, format!("no connector {id}")))
}

fn created(mcp: &Mcp, id: &str) -> Response {
    (StatusCode::CREATED, Json(mcp.connectors.info(id))).into_response()
}

async fn list(State(mcp): State<Shared>) -> Response {
    Json(mcp.connectors.list()).into_response()
}

/// An http connector by configuration, with its secrets riding once.
async fn configure(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let config = body.get("config").filter(|c| c.is_object());
    let id = config.and_then(|c| c.get("id")).and_then(Value::as_str);
    if !id.is_some_and(is_app_id) {
        return refusal(ErrorCode::Invalid, "config.id is a lower-case id");
    }
    let Some(mut config) = config.cloned() else {
        return refusal(ErrorCode::Invalid, "config.id is a lower-case id");
    };
    let named = config
        .get("name")
        .and_then(Value::as_str)
        .is_some_and(|n| !n.trim().is_empty());
    if !named {
        return refusal(ErrorCode::Invalid, "config.name is the name people see");
    }
    let transport = config.get("transport");
    let url = transport
        .filter(|t| t.get("kind").and_then(Value::as_str) == Some("http"))
        .and_then(|t| t.get("url"))
        .and_then(Value::as_str);
    let Some(url) = url else {
        return refusal(
            ErrorCode::Invalid,
            "a connector installed by configuration is an http server by url",
        );
    };
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return refusal(ErrorCode::Invalid, "the url is http or https");
    }
    config["enabled"] = Value::Bool(true);
    let config: ConnectorConfig = match serde_json::from_value(config) {
        Ok(config) => config,
        Err(e) => return refusal(ErrorCode::Invalid, e.to_string()),
    };
    let secrets: Vec<(String, String)> = body
        .get("secrets")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter_map(|(k, v)| v.as_str().map(|v| (k.clone(), v.to_string())))
        .collect();
    let id = config.id.clone();
    match mcp
        .connectors
        .upsert(config, caller.principal, &secrets)
        .await
    {
        Ok(()) => created(&mcp, &id),
        Err(e) => refusal(ErrorCode::Invalid, e),
    }
}

fn copy_folder(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let path = entry.path();
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_folder(&path, &target)?;
        } else {
            std::fs::copy(&path, &target)?;
        }
    }
    Ok(())
}

/// A connector from a folder on this machine that holds its `app.json`:
/// copied into the connectors folder and run from there. Its secrets ride
/// once, keyed by the variable names its MCP server declares in `env`.
async fn folder(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let Some(path) = body
        .get("path")
        .and_then(Value::as_str)
        .filter(|p| !p.trim().is_empty())
    else {
        return refusal(ErrorCode::Invalid, "path is required");
    };
    let source: PathBuf = std::path::absolute(path).unwrap_or_else(|_| PathBuf::from(path));
    if !source.is_dir() {
        return refusal(
            ErrorCode::Invalid,
            format!("{} is not a folder", source.display()),
        );
    }
    let manifest = match apps::read_manifest(&source) {
        Ok(manifest) => manifest,
        Err(e) => return refusal(ErrorCode::Invalid, e),
    };
    if apps::manifest_kind(&manifest) != ManifestKind::Connector {
        return refusal(
            ErrorCode::Invalid,
            format!(
                "{} is not a connector: its app.json holds more than MCP servers",
                manifest.name
            ),
        );
    }
    let config = match connector_config(&manifest) {
        Ok(config) => config,
        Err(e) => return refusal(ErrorCode::Invalid, e),
    };
    let env: Vec<String> = config
        .env_secrets
        .iter()
        .flat_map(|s| s.keys().cloned())
        .collect();
    let mut secrets = Vec::new();
    for (name, value) in body
        .get("secrets")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        if !env.contains(name) {
            return refusal(
                ErrorCode::Invalid,
                if env.is_empty() {
                    format!("{} asks for no secret", manifest.name)
                } else {
                    format!(
                        "{} asks for no secret named {name}; it asks for {}",
                        manifest.name,
                        env.join(", ")
                    )
                },
            );
        }
        let Some(value) = value.as_str() else {
            return refusal(ErrorCode::Invalid, format!("the secret {name} is text"));
        };
        secrets.push((
            format!("connector:{}/{name}", manifest.id),
            value.to_string(),
        ));
    }
    let target = mcp.connectors.folder_of(&manifest.id);
    let same = dunce::canonicalize(&target).ok() == dunce::canonicalize(&source).ok();
    if !same && let Err(e) = copy_folder(&source, &target) {
        return refusal(ErrorCode::Invalid, e.to_string());
    }
    match mcp
        .connectors
        .upsert(config, caller.principal, &secrets)
        .await
    {
        Ok(()) => created(&mcp, &manifest.id),
        Err(e) => refusal(ErrorCode::Invalid, e),
    }
}

async fn remove(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    let unrevoked = mcp.connectors.remove(&id, caller.principal).await;
    let mut answer = json!({ "removed": true });
    if let Some(words) = unrevoked {
        answer["unrevoked"] = Value::String(words);
    }
    Json(answer).into_response()
}

async fn attached(mcp: Shared, caller: Caller, id: String, body: Bytes, attach: bool) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    let body = body_of(&body);
    let Some(app) = body
        .get("app")
        .and_then(Value::as_str)
        .filter(|app| mcp.catalogue.record(app).is_some())
    else {
        return refusal(ErrorCode::Invalid, "app names an installed app");
    };
    mcp.connectors
        .set_attached(app, &id, attach, caller.principal);
    Json(json!({ "attached": attach })).into_response()
}

async fn attach(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
    body: Bytes,
) -> Response {
    attached(mcp, caller, id, body, true).await
}

async fn detach(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
    body: Bytes,
) -> Response {
    attached(mcp, caller, id, body, false).await
}

/// Switches the connector off for one app it is attached to, or on again;
/// the attachment stays either way.
async fn switch(State(mcp): State<Shared>, Param(id): Param<String>, body: Bytes) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    let body = body_of(&body);
    let Some(app) = body
        .get("app")
        .and_then(Value::as_str)
        .filter(|a| !a.is_empty())
    else {
        return refusal(ErrorCode::Invalid, "app is required");
    };
    let Some(disabled) = body.get("disabled").and_then(Value::as_bool) else {
        return refusal(ErrorCode::Invalid, "disabled is a boolean");
    };
    if !mcp.connectors.set_disabled(app, &id, disabled) {
        return refusal(
            ErrorCode::NotFound,
            format!("the connector {id} is not attached to {app}"),
        );
    }
    Json(json!({ "disabled": disabled })).into_response()
}

async fn tool_switch(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param((id, name)): Param<(String, String)>,
    body: Bytes,
) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    let Some(on) = body_of(&body).get("on").and_then(Value::as_bool) else {
        return refusal(ErrorCode::Invalid, "on is a boolean");
    };
    if !mcp.connectors.set_tool_on(&id, &name, on, caller.principal) {
        return refusal(ErrorCode::NotFound, "the connector serves no such tool");
    }
    Json(json!({ "on": on })).into_response()
}

async fn reconnect(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    mcp.connectors.reconnect(&id).await;
    Json(json!({ "reconnecting": true })).into_response()
}

async fn review(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    mcp.connectors.review(&id);
    let pending: Vec<String> = mcp
        .connectors
        .pending(&id)
        .into_iter()
        .map(|t| t.name)
        .collect();
    Json(json!({ "pending": pending })).into_response()
}

async fn disconnect(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    mcp.connectors.disconnect(&id).await;
    Json(json!({ "disconnected": true })).into_response()
}

async fn logout(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    let unrevoked = mcp.connectors.logout(&id, caller.principal).await;
    let mut answer = json!({ "loggedOut": true });
    if let Some(words) = unrevoked {
        answer["unrevoked"] = Value::String(words);
    }
    Json(answer).into_response()
}

/// The surface's half of a sign-in: with a loopback redirect address the
/// daemon answers an address to open; a server that offers the device
/// grant answers a code instead and finishes on its own.
async fn login(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
    body: Bytes,
) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    let body = body_of(&body);
    let redirect = body.get("redirectUri").and_then(Value::as_str);
    let Some(config) = mcp.connectors.config_of(&id) else {
        return refusal(ErrorCode::NotFound, format!("no connector {id}"));
    };
    match mcp
        .connectors
        .oauth
        .start_login(&config, redirect, caller.principal)
        .await
    {
        Ok(started) => Json(started).into_response(),
        Err(message) => {
            if message == "needs_client_registration" {
                mcp.connectors.mark_needs_client_registration(&id);
            }
            refusal(ErrorCode::Refused, message)
        }
    }
}

async fn login_callback(
    State(mcp): State<Shared>,
    Param(login): Param<String>,
    body: Bytes,
) -> Response {
    let callback = Callback::of(&body_of(&body));
    match mcp.connectors.oauth.finish_login(&login, &callback).await {
        Ok(connector) => Json(json!({ "connector": connector })).into_response(),
        Err(message) => refusal(ErrorCode::Invalid, message),
    }
}

/// The window's half of an app's sign-in, once the person pressed Sign in
/// on its card: the window's loopback address in, the address its browser
/// opens out.
async fn app_login_start(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(login): Param<String>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let Some(redirect) = body.get("redirectUri").and_then(Value::as_str) else {
        return refusal(ErrorCode::Invalid, "redirectUri is required");
    };
    match mcp.logins.start(&login, redirect, caller.principal).await {
        Ok(address) => Json(json!({ "authorizationUrl": address })).into_response(),
        Err(refusal) => refused(refusal),
    }
}

/// What the browser brought back to the window's listener.
async fn app_login_callback(
    State(mcp): State<Shared>,
    Param(login): Param<String>,
    body: Bytes,
) -> Response {
    let callback = Callback::of(&body_of(&body));
    match mcp.logins.finish(&login, &callback).await {
        Ok(()) => Json(json!({ "signedIn": true })).into_response(),
        Err(refusal) => refused(refusal),
    }
}

async fn app_logins(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    if mcp.catalogue.record(&id).is_none() {
        return refusal(ErrorCode::NotFound, format!("no app \"{id}\""));
    }
    Json(mcp.logins.list(&id)).into_response()
}

async fn app_logout(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
    body: Bytes,
) -> Response {
    let Some(record) = mcp.catalogue.record(&id) else {
        return refusal(ErrorCode::NotFound, format!("no app \"{id}\""));
    };
    let Some(issuer) = body_of(&body)
        .get("issuer")
        .and_then(Value::as_str)
        .map(str::to_string)
    else {
        return refusal(ErrorCode::Invalid, "issuer is required");
    };
    let login = LoginCaller {
        app: id.clone(),
        name: record.manifest.name,
        hosts: mcp.hosts.network_of(&id),
    };
    let unrevoked = mcp.logins.logout(&login, &issuer, caller.principal).await;
    let mut answer = json!({ "loggedOut": true });
    if let Some(words) = unrevoked {
        answer["unrevoked"] = Value::String(words);
    }
    Json(answer).into_response()
}
