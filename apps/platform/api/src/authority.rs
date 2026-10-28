//! The authority routes this daemon answers: the grants, and their
//! revoke.

use authority::Error;
use authority::grants::GrantKey;
use authority::http::body_of;
use authority::principals::Caller;
use axum::body::Bytes;
use axum::extract::State;
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use contract::authority::{AuthorityAct, Grant, Right};
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use contract::surface::ErrorCode;
use serde_json::{Value, json};

use crate::Shared;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/grants", get(grants))
        .route("/grants/revoke", post(revoke))
}

async fn grants(State(platform): State<Shared>) -> Json<Vec<Grant>> {
    Json(platform.grants.list())
}

/// The route of a revoke, as its faults are logged.
const ROUTE: &str = "POST /grants/revoke";

async fn revoke(
    State(platform): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Result<Json<Value>, Error> {
    let body = body_of(&body);
    let app = body
        .get("principal")
        .filter(|p| p.get("kind").and_then(Value::as_str) == Some("app"))
        .and_then(|p| p.get("id"))
        .and_then(Value::as_str)
        .filter(|id| !id.is_empty());
    let Some(app) = app else {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "principal is { kind: \"app\", id }",
        ));
    };
    let (Some(right), Some(subject)) = (
        body.get("right").and_then(Value::as_str),
        body.get("subject").and_then(Value::as_str),
    ) else {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "right and subject are required",
        ));
    };
    let principal = PrincipalRef::App {
        id: app.to_string(),
    };
    // A right the contract does not name matches no grant; an account is
    // taken off an app through its own route, which ends its sign-in.
    let removed = match serde_json::from_value::<Right>(Value::String(right.to_string())) {
        Ok(Right::Account) => {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "an account is taken off an app through POST /accounts/:id/detach",
            ));
        }
        Ok(right) => platform
            .grants
            .revoke(&GrantKey {
                principal: &principal,
                right,
                subject,
                session: body.get("session").and_then(Value::as_str),
            })
            .map_err(|e| platform.logged(ROUTE, e))?,
        Err(_) => None,
    };
    let Some(grant) = removed else {
        return Err(Error::refused(ErrorCode::NotFound, "no such grant"));
    };
    platform
        .authority
        .append(caller.principal, AuthorityAct::GrantRevoked { grant })
        .map_err(|e| platform.logged(ROUTE, Error::Failed(e.to_string())))?;
    platform.events.emit(PlatformEvent::GrantChanged);
    Ok(Json(json!({ "revoked": true })))
}
