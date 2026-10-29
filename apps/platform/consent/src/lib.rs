//! Consent: the ladder every call of a turn climbs, the cards that ask the
//! person and their answers, the lasting grants a yes mints, the levels,
//! the Auto review's judge and reviewer, and the fence's one elevated
//! set-up step.

pub mod asks;
pub mod judge;
pub mod ladder;
pub mod levels;
pub mod reviewer;

use std::sync::Arc;

use authority::grants::GrantStore;
use authority::http::{body_of, fault, refused};
use authority::principals::Caller;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use chrono::{SecondsFormat, Utc};
use contract::authority::{Grant, PermissionLevel, Right};
use contract::principal::PrincipalRef;
use contract::session::{AskAnswer, AskKind, CoreAskKind};
use contract::surface::ErrorCode;
use ports::{Log, LogLevel};
use serde_json::{Value, json};
use toolkit::js;

use crate::asks::{AnswerError, Asks};
use crate::levels::Levels;

/// What the consent routes reach.
pub struct Consent {
    pub asks: Arc<Asks>,
    pub levels: Arc<Levels>,
    pub grants: Arc<GrantStore>,
    pub log: Arc<dyn Log>,
}

/// The words of the rights a surface may grant; an account is attached
/// through its own route, and a device is an app's through the person's
/// pick for its view.
const RIGHTS: &str =
    "fs.read, fs.write, net.host, connector, capability, sessions.create, terminal, reader";

/// The routes of the open asks and their answers, the grants a surface
/// adds, the levels and the sandbox's set-up, for a surface.
pub fn routes(consent: Consent) -> Router {
    Router::new()
        .route("/asks", get(list))
        .route("/asks/{id}", post(answer))
        .route("/grants", post(add_grant))
        .route("/levels", get(levels).put(set_level))
        .route("/sandbox/setup", post(sandbox_setup))
        .with_state(Arc::new(consent))
}

/// `POST /sandbox/setup`: the one elevated step, behind the system's
/// administrator prompt. A dismissed prompt is a choice, not a fault.
async fn sandbox_setup(State(consent): State<Shared>) -> Response {
    match fence::setup().await {
        Ok((cancelled, status)) => {
            Json(json!({ "cancelled": cancelled, "status": status })).into_response()
        }
        Err(message) => failed(&consent, "POST /sandbox/setup", message),
    }
}

type Shared = Arc<Consent>;

fn invalid(message: impl Into<String>) -> Response {
    refused(ErrorCode::Invalid, message)
}

/// A fault no refusal foresaw: logged with the route, answered 500.
fn failed(consent: &Consent, route: &str, message: String) -> Response {
    consent
        .log
        .write("http", LogLevel::Error, &format!("{route}: {message}"));
    fault(message)
}

fn authority_failure(consent: &Consent, route: &str, e: authority::Error) -> Response {
    match e {
        authority::Error::Refused(refusal) => refusal.into_response(),
        authority::Error::Failed(message) => failed(consent, route, message),
    }
}

async fn list(State(consent): State<Shared>) -> Response {
    Json(consent.asks.list()).into_response()
}

/// The text field `name` of a body: absent, or a string; else the
/// refusal's words.
fn text_field(body: &Value, name: &str) -> Result<Option<String>, String> {
    match body.get(name) {
        None => Ok(None),
        Some(Value::String(text)) => Ok(Some(text.clone())),
        Some(_) => Err(format!("{name} is a string")),
    }
}

async fn answer(
    State(consent): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let Some(allow) = body.get("allow").and_then(Value::as_bool) else {
        return invalid("allow is a boolean");
    };
    let read = || -> Result<AskAnswer, String> {
        let option = text_field(&body, "option")?;
        let path = text_field(&body, "path")?;
        let text = text_field(&body, "text")?;
        let content = match body.get("content") {
            None => None,
            Some(Value::Object(content)) => Some(content.clone()),
            Some(_) => return Err("content is an object".into()),
        };
        Ok(AskAnswer {
            allow,
            option,
            path,
            text,
            content,
        })
    };
    let answer = match read() {
        Ok(answer) => answer,
        Err(words) => return invalid(words),
    };
    let pairing = consent
        .asks
        .list()
        .iter()
        .any(|ask| ask.id == id && ask.kind == AskKind::Core(CoreAskKind::Pair));
    if pairing && (caller.attachment.peer.is_some() || !caller.attachment.commands) {
        return refused(
            ErrorCode::Refused,
            "a pairing is confirmed in a Hearthscale window on this computer",
        );
    }
    match consent.asks.answer(&id, answer, caller.principal) {
        Ok(true) => Json(json!({ "answered": true })).into_response(),
        Ok(false) => refused(ErrorCode::NotFound, "no open ask with this id and option"),
        Err(AnswerError::Refused(refusal)) => refusal.into_response(),
        Err(AnswerError::Failed(message)) => failed(&consent, &format!("POST /asks/{id}"), message),
    }
}

/// A grant a surface adds by hand.
async fn add_grant(
    State(consent): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let app = body
        .get("principal")
        .filter(|p| p.get("kind").and_then(Value::as_str) == Some("app"))
        .and_then(|p| p.get("id"))
        .and_then(Value::as_str)
        .filter(|id| !id.is_empty());
    let Some(app) = app else {
        return invalid("principal is { kind: \"app\", id }");
    };
    let principal = PrincipalRef::App { id: app.into() };
    let right = body
        .get("right")
        .filter(|r| r.is_string())
        .and_then(|r| serde_json::from_value::<Right>(r.clone()).ok());
    let Some(right) = right.filter(|r| !matches!(r, Right::Account | Right::Device)) else {
        return invalid(format!("right is one of {RIGHTS}"));
    };
    let subject = match body.get("subject") {
        Some(Value::String(subject)) if !js::trim(subject).is_empty() => subject.clone(),
        _ => return invalid("subject is required"),
    };
    if matches!(right, Right::FsRead | Right::FsWrite)
        && let Some(refusal) = consent.grants.file_refusal(&subject)
    {
        return refused(ErrorCode::Refused, refusal);
    }
    let named = body
        .get("label")
        .and_then(Value::as_str)
        .map(js::trim)
        .filter(|label| !label.is_empty());
    let right_words = serde_json::to_value(right)
        .ok()
        .and_then(|r| r.as_str().map(String::from))
        .unwrap_or_default();
    let grant = Grant {
        label: named.map_or_else(
            || format!("{} {right_words} {subject}", principal.words()),
            String::from,
        ),
        principal,
        right,
        subject,
        created_at: Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true),
        pin: None,
        session: None,
    };
    match consent.asks.mint(grant.clone(), caller.principal) {
        Ok(_) => (StatusCode::CREATED, Json(grant)).into_response(),
        Err(e) => authority_failure(&consent, "POST /grants", e),
    }
}

async fn levels(State(consent): State<Shared>) -> Response {
    Json(consent.levels.state()).into_response()
}

async fn set_level(
    State(consent): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let app = match body.get("app") {
        None => None,
        Some(Value::String(app)) if !app.is_empty() => Some(app.clone()),
        Some(_) => return invalid("app is a string"),
    };
    let level = match body.get("level") {
        Some(Value::Null) => None,
        Some(level) => match serde_json::from_value::<PermissionLevel>(level.clone()) {
            Ok(level) => Some(level),
            Err(_) => return invalid("level is manual, auto, skip, bypass, or null for an app"),
        },
        None => return invalid("level is manual, auto, skip, bypass, or null for an app"),
    };
    match consent.levels.set(app.as_deref(), level, caller.principal) {
        Ok(state) => Json(state).into_response(),
        Err(e) => authority_failure(&consent, "PUT /levels", e),
    }
}
