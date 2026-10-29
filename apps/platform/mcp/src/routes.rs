//! The connector routes: the list with each connector's attachments, an
//! install by configuration or from a folder that holds a connector's
//! `app.json`, the attach, the detach and the switch per app, the tool
//! switches, the connection controls, the secrets its server names, and
//! the OAuth relay's two halves for the surface that owns the browser.
//! Beside them, an app's sign-ins: the window's half of a loopback grant,
//! the services an app is signed in to, and the sign-out; and an app's own
//! MCP servers: their states, their sign-in, the decision on their changed
//! tools, and the secrets the bundled ones name. And the person's
//! accounts: the list, the attach and the detach per app, the removal.

use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

use authority::http::{body_of, fault, refused};
use authority::principals::Caller;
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
use jshost::logins::LoginCaller;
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
        .route(
            "/connectors/{id}/secrets",
            get(connector_secrets).put(set_connector_secrets),
        )
        .route("/connectors/login/{login}/callback", post(login_callback))
        .route("/apps/login/{login}/start", post(app_login_start))
        .route("/apps/login/{login}/callback", post(app_login_callback))
        .route("/apps/{id}/logins", get(app_logins))
        .route("/apps/{id}/servers", get(app_servers))
        .route("/apps/{id}/servers/login", post(app_servers_login))
        .route("/apps/{id}/servers/review", post(app_servers_review))
        .route("/apps/{id}/logout", post(app_logout))
        .route("/apps/{id}/secrets", get(app_secrets).put(set_app_secrets))
        .route("/accounts", get(accounts))
        .route("/accounts/{id}", axum::routing::delete(remove_account))
        .route("/accounts/{id}/attach", post(attach_account))
        .route("/accounts/{id}/detach", post(detach_account))
        .with_state(Arc::new(Routes { mcp, hosts }))
}

fn unknown(mcp: &Mcp, id: &str) -> Option<Response> {
    (!mcp.connectors.has(id)).then(|| refused(ErrorCode::NotFound, format!("no connector {id}")))
}

async fn accounts(State(mcp): State<Shared>) -> Response {
    match mcp.accounts.list() {
        Ok(accounts) => Json(accounts).into_response(),
        Err(e) => fault(e),
    }
}

/// The installed app a body names.
fn app_named(mcp: &Mcp, body: &Bytes) -> Option<String> {
    body_of(body)
        .get("app")
        .and_then(Value::as_str)
        .filter(|app| mcp.catalogue.record(app).is_some())
        .map(str::to_string)
}

/// An answer that names what the service may still hold.
fn unrevoked_answer(mut answer: Value, unrevoked: Option<String>) -> Response {
    if let Some(words) = unrevoked {
        answer["unrevoked"] = Value::String(words);
    }
    Json(answer).into_response()
}

/// Attaches an account to an app; an OAuth account answers once the
/// person has signed in for the app on a card. The attach runs in a task of
/// its own, so a caller that hangs up leaves it to finish.
async fn attach_account(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
    body: Bytes,
) -> Response {
    let Some(app) = app_named(&mcp, &body) else {
        return refused(ErrorCode::Invalid, "app names an installed app");
    };
    let accounts = mcp.accounts.clone();
    let attaching = tokio::spawn(async move {
        accounts
            .attach_from_window(&app, &id, caller.principal)
            .await
    });
    match attaching.await.unwrap_or_else(|e| Err(e.to_string())) {
        Ok(()) => Json(json!({ "attached": true })).into_response(),
        Err(e) => refused(ErrorCode::Refused, e),
    }
}

async fn detach_account(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
    body: Bytes,
) -> Response {
    let Some(app) = app_named(&mcp, &body) else {
        return refused(ErrorCode::Invalid, "app names an installed app");
    };
    match mcp.accounts.detach(&app, &id, caller.principal).await {
        Ok(unrevoked) => unrevoked_answer(json!({ "attached": false }), unrevoked),
        Err(e) => refused(ErrorCode::NotFound, e),
    }
}

async fn remove_account(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
) -> Response {
    match mcp.accounts.remove(&id, caller.principal).await {
        Ok(unrevoked) => unrevoked_answer(json!({ "removed": true }), unrevoked),
        Err(no) => no.into_response(),
    }
}

fn created(mcp: &Mcp, id: &str) -> Response {
    (StatusCode::CREATED, Json(mcp.connectors.info(id))).into_response()
}

async fn list(State(mcp): State<Shared>) -> Response {
    Json(mcp.connectors.list()).into_response()
}

/// An http connector by configuration.
async fn configure(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let config = body.get("config").filter(|c| c.is_object());
    let id = config.and_then(|c| c.get("id")).and_then(Value::as_str);
    if !id.is_some_and(is_app_id) {
        return refused(ErrorCode::Invalid, "config.id is a lower-case id");
    }
    let Some(mut config) = config.cloned() else {
        return refused(ErrorCode::Invalid, "config.id is a lower-case id");
    };
    let named = config
        .get("name")
        .and_then(Value::as_str)
        .is_some_and(|n| !n.trim().is_empty());
    if !named {
        return refused(ErrorCode::Invalid, "config.name is the name people see");
    }
    let transport = config.get("transport");
    let url = transport
        .filter(|t| t.get("kind").and_then(Value::as_str) == Some("http"))
        .and_then(|t| t.get("url"))
        .and_then(Value::as_str);
    let Some(url) = url else {
        return refused(
            ErrorCode::Invalid,
            "a connector installed by configuration is an http server by url",
        );
    };
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return refused(ErrorCode::Invalid, "the url is http or https");
    }
    config["enabled"] = Value::Bool(true);
    let config: ConnectorConfig = match serde_json::from_value(config) {
        Ok(config) => config,
        Err(e) => return refused(ErrorCode::Invalid, e.to_string()),
    };
    let id = config.id.clone();
    match mcp.connectors.upsert(config, caller.principal).await {
        Ok(()) => created(&mcp, &id),
        Err(e) => refused(ErrorCode::Invalid, e),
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
/// copied into the connectors folder and run from there.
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
        return refused(ErrorCode::Invalid, "path is required");
    };
    let source: PathBuf = std::path::absolute(path).unwrap_or_else(|_| PathBuf::from(path));
    if !source.is_dir() {
        return refused(
            ErrorCode::Invalid,
            format!("{} is not a folder", source.display()),
        );
    }
    let manifest = match apps::read_manifest(&source) {
        Ok(manifest) => manifest,
        Err(e) => return refused(ErrorCode::Invalid, e),
    };
    if apps::manifest_kind(&manifest) != ManifestKind::Connector {
        return refused(
            ErrorCode::Invalid,
            format!(
                "{} is not a connector: its app.json holds more than MCP servers",
                manifest.name
            ),
        );
    }
    let config = match connector_config(&manifest) {
        Ok(config) => config,
        Err(e) => return refused(ErrorCode::Invalid, e),
    };
    let target = mcp.connectors.folder_of(&manifest.id);
    let same = dunce::canonicalize(&target).ok() == dunce::canonicalize(&source).ok();
    if !same && let Err(e) = copy_folder(&source, &target) {
        return refused(ErrorCode::Invalid, e.to_string());
    }
    match mcp.connectors.upsert(config, caller.principal).await {
        Ok(()) => created(&mcp, &manifest.id),
        Err(e) => refused(ErrorCode::Invalid, e),
    }
}

/// The `secrets` of a body: each name's value, as text; the refusal of a
/// value that is not, in words.
fn secret_values(body: &Value) -> Result<Vec<(String, String)>, String> {
    body.get("secrets")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(name, value)| match value.as_str() {
            Some(value) => Ok((name.clone(), value.to_string())),
            None => Err(format!("the secret {name} is text")),
        })
        .collect()
}

/// The secrets a connector's server names, each with whether the keychain
/// holds it.
async fn connector_secrets(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    match mcp.connectors.secret_slots(&id) {
        Some(slots) => Json(slots).into_response(),
        None => refused(ErrorCode::NotFound, format!("no connector {id}")),
    }
}

/// Keeps values for secrets a connector's server names; the connector
/// connects again with them.
async fn set_connector_secrets(
    State(mcp): State<Shared>,
    Param(id): Param<String>,
    body: Bytes,
) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    let values = match secret_values(&body_of(&body)) {
        Ok(values) => values,
        Err(words) => return refused(ErrorCode::Invalid, words),
    };
    if let Err(e) = mcp.connectors.set_secrets(&id, &values).await {
        return refused(ErrorCode::Invalid, e);
    }
    connector_secrets(State(mcp), Param(id)).await
}

/// The secrets an app's bundled servers name, each with whether the
/// keychain holds it.
async fn app_secrets(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    match mcp.servers.secret_slots(&id) {
        Some(slots) => Json(slots).into_response(),
        None => refused(ErrorCode::NotFound, format!("no app \"{id}\"")),
    }
}

/// Keeps values for secrets an app's bundled servers name; its servers
/// start again with them.
async fn set_app_secrets(
    State(mcp): State<Shared>,
    Param(id): Param<String>,
    body: Bytes,
) -> Response {
    if mcp.catalogue.record(&id).is_none() {
        return refused(ErrorCode::NotFound, format!("no app \"{id}\""));
    }
    let values = match secret_values(&body_of(&body)) {
        Ok(values) => values,
        Err(words) => return refused(ErrorCode::Invalid, words),
    };
    if let Err(e) = mcp.servers.set_secrets(&id, &values).await {
        return refused(ErrorCode::Invalid, e);
    }
    app_secrets(State(mcp), Param(id)).await
}

async fn remove(
    State(mcp): State<Shared>,
    Extension(caller): Extension<Caller>,
    Param(id): Param<String>,
) -> Response {
    if let Some(refused) = unknown(&mcp, &id) {
        return refused;
    }
    let unrevoked = match mcp.connectors.remove(&id, caller.principal).await {
        Ok(unrevoked) => unrevoked,
        Err(words) => return refused(ErrorCode::Unavailable, words),
    };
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
        return refused(ErrorCode::Invalid, "app names an installed app");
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
        return refused(ErrorCode::Invalid, "app is required");
    };
    let disabled = body.get("disabled").and_then(Value::as_bool);
    let loaded = body.get("loaded").and_then(Value::as_bool);
    let (attached, answer) = match (disabled, loaded) {
        (Some(disabled), None) => (
            mcp.connectors.set_disabled(app, &id, disabled),
            json!({ "disabled": disabled }),
        ),
        (None, Some(loaded)) => (
            mcp.connectors.set_loaded(app, &id, loaded),
            json!({ "loaded": loaded }),
        ),
        _ => return refused(ErrorCode::Invalid, "disabled or loaded is a boolean"),
    };
    if !attached {
        return refused(
            ErrorCode::NotFound,
            format!("the connector {id} is not attached to {app}"),
        );
    }
    Json(answer).into_response()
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
        return refused(ErrorCode::Invalid, "on is a boolean");
    };
    if !mcp.connectors.set_tool_on(&id, &name, on, caller.principal) {
        return refused(ErrorCode::NotFound, "the connector serves no such tool");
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
        return refused(ErrorCode::NotFound, format!("no connector {id}"));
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
            refused(ErrorCode::Refused, message)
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
        Err(message) => refused(ErrorCode::Invalid, message),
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
        return refused(ErrorCode::Invalid, "redirectUri is required");
    };
    match mcp.logins.start(&login, redirect, caller.principal).await {
        Ok(address) => Json(json!({ "authorizationUrl": address })).into_response(),
        Err(refusal) => refusal.into_response(),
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
        Err(refusal) => refusal.into_response(),
    }
}

/// The MCP servers an app's manifest names, with their states and the
/// tools the app waits to take.
async fn app_servers(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    match mcp.servers.info(&id) {
        Some(servers) => Json(servers).into_response(),
        None => refused(ErrorCode::NotFound, format!("no app \"{id}\"")),
    }
}

/// Signs the app in at the issuer of each remote server that waits for a
/// sign-in; the answer comes once each card closed. The sign-in runs in a
/// task of its own, so a caller that hangs up before the answer leaves it
/// to record the issuer and connect the server again.
async fn app_servers_login(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    let servers = mcp.servers.clone();
    let signing = tokio::spawn(async move { servers.sign_in(&id).await });
    match signing.await.unwrap_or_else(|e| Err(e.to_string())) {
        Ok(signed_in) => Json(json!({ "signedIn": signed_in })).into_response(),
        Err(words) => refused(ErrorCode::Refused, words),
    }
}

/// The app decides again on the tools its servers changed.
async fn app_servers_review(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    if mcp.catalogue.record(&id).is_none() {
        return refused(ErrorCode::NotFound, format!("no app \"{id}\""));
    }
    let servers = mcp.servers.clone();
    tokio::spawn(async move { servers.decide(&id).await });
    StatusCode::ACCEPTED.into_response()
}

async fn app_logins(State(mcp): State<Shared>, Param(id): Param<String>) -> Response {
    if mcp.catalogue.record(&id).is_none() {
        return refused(ErrorCode::NotFound, format!("no app \"{id}\""));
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
        return refused(ErrorCode::NotFound, format!("no app \"{id}\""));
    };
    let Some(issuer) = body_of(&body)
        .get("issuer")
        .and_then(Value::as_str)
        .map(str::to_string)
    else {
        return refused(ErrorCode::Invalid, "issuer is required");
    };
    let login = LoginCaller {
        app: id.clone(),
        name: record.manifest.name,
        hosts: mcp.hosts.network_of(&id),
    };
    let unrevoked = mcp.logins.sign_out(&login, &issuer, caller.principal).await;
    let mut answer = json!({ "loggedOut": true });
    if let Some(words) = unrevoked {
        answer["unrevoked"] = Value::String(words);
    }
    Json(answer).into_response()
}
