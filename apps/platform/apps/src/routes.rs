//! The app routes under `/apps`: the catalogue, one record, and the
//! dev-link with its card. A dev-link is a person's act from the CLI: the
//! first link of a path raises the `app.dev` card, answered on any window
//! or by the command itself; a path linked before links again without one.

use std::sync::Arc;

use authority::principals::{Caller, Refusal};
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Extension, Json, Router};
use consent::asks::Asks;
use contract::principal::PrincipalRef;
use contract::session::{AskFacts, AskKind, AskOption, CoreAskKind};
use contract::surface::ErrorCode;
use ports::CancellationToken;
use ports::policy::OutsideCard;
use serde_json::{Value, json};

use crate::catalogue::Catalogue;

struct AppRoutes {
    catalogue: Arc<Catalogue>,
    asks: Arc<Asks>,
}

type Shared = Arc<AppRoutes>;

/// The routes of the catalogue, to be nested under `/apps`.
pub fn routes(catalogue: Arc<Catalogue>, asks: Arc<Asks>) -> Router {
    Router::new()
        .route("/", get(list))
        .route("/dev", get(dev_record).post(dev))
        .route("/{id}", get(one))
        .with_state(Arc::new(AppRoutes { catalogue, asks }))
}

fn refused(code: ErrorCode, message: impl Into<String>) -> Response {
    let refusal = Refusal::new(code, message);
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

async fn list(State(routes): State<Shared>) -> Response {
    Json(routes.catalogue.records()).into_response()
}

fn record(routes: &AppRoutes, id: &str) -> Response {
    match routes.catalogue.record(id) {
        Some(record) => Json(record).into_response(),
        None => refused(ErrorCode::NotFound, format!("no app \"{id}\"")),
    }
}

async fn one(State(routes): State<Shared>, Path(id): Path<String>) -> Response {
    record(&routes, &id)
}

/// The record of an app whose id is `dev`.
async fn dev_record(State(routes): State<Shared>) -> Response {
    record(&routes, "dev")
}

/// Whether a string holds nothing but white space, as JavaScript's `trim`
/// counts it.
fn blank(text: &str) -> bool {
    text.chars().all(|c| c.is_whitespace() || c == '\u{feff}')
}

async fn dev(
    State(routes): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let path = match body.get("path") {
        Some(Value::String(path)) if !blank(path) => path.clone(),
        _ => return refused(ErrorCode::Invalid, "path is required"),
    };
    if let Some(refusal) = routes.catalogue.dev_refusal(&path) {
        return refused(ErrorCode::Refused, refusal);
    }
    if !routes.catalogue.dev_linked(&path) {
        let allowed = routes
            .asks
            .ask_outside(OutsideCard {
                kind: AskKind::Core(CoreAskKind::AppDev),
                principal: PrincipalRef::Core,
                chain: Vec::new(),
                facts: serde_json::from_value::<AskFacts>(json!({ "path": path }))
                    .expect("a path is a card's facts"),
                options: vec![AskOption {
                    id: "yes".into(),
                    label: "Link it".into(),
                    pick: None,
                    grant: None,
                }],
                deadline: None,
                signal: CancellationToken::new(),
            })
            .await
            .allow;
        if !allowed {
            return refused(ErrorCode::Refused, "the dev-link was not allowed");
        }
    }
    match routes.catalogue.dev_link(&path, caller.principal) {
        Ok(record) => (StatusCode::CREATED, Json(record)).into_response(),
        Err(message) => refused(ErrorCode::Refused, message),
    }
}
