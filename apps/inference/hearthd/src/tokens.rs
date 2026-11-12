//! The count of the tokens a text takes on a language model, by its
//! runtime's own tokenizer, so a requester sizes what it sends to the
//! model's window.

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use serde_json::json;

use crate::contract::{TokenCount, TokenizeRequest};
use crate::fail::fail;
use crate::server::{error, refuse};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new().route("/v1/tokenize", post(tokenize))
}

/// The runtime's answer to a count.
#[derive(serde::Deserialize)]
struct Tokens {
    tokens: Vec<u32>,
}

/// Counts a text on a model its language runtime holds loaded; a model
/// that is not loaded is refused, not loaded for the count.
async fn tokenize(
    State(state): State<SharedState>,
    Json(request): Json<TokenizeRequest>,
) -> Response {
    let Some(model) = state.model(&request.model) else {
        return refuse(fail(
            "model_unknown",
            format!("no model named {}", request.model),
        ));
    };
    if !matches!(model.role.as_str(), "chat" | "utility" | "vision") {
        return refuse(fail(
            "invalid_request",
            format!("{} does not read text", request.model),
        ));
    }
    let lease = match state.lease_resident(&model.id).await {
        Ok(lease) => lease,
        Err(reason) => return refuse(reason),
    };
    let (url, bearer) = match state.router_target(&model.engine, "/tokenize").await {
        Ok(target) => target,
        Err(reason) => return refuse(reason),
    };
    let upstream = state
        .loopback
        .post(url)
        .header("authorization", bearer)
        .json(&json!({ "model": model.id, "content": request.text, "add_special": false }))
        .send()
        .await;
    let response = match upstream {
        Ok(response) => response,
        Err(reason) => return error(StatusCode::BAD_GATEWAY, crate::router::stopped(reason)),
    };
    if !response.status().is_success() {
        let message = response.text().await.unwrap_or_default();
        return refuse(fail("engine_failed", message));
    }
    let answer = response.json::<Tokens>().await;
    drop(lease);
    match answer {
        Ok(answer) => Json(TokenCount {
            tokens: answer.tokens.len() as u64,
        })
        .into_response(),
        Err(_) => refuse(fail(
            "engine_failed",
            "The runtime answered no tokens for the text",
        )),
    }
}
