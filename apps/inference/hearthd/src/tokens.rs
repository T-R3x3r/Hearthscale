//! The count of the tokens a text takes on a language model, by its
//! runtime's own tokenizer, so a requester sizes what it sends to the
//! model's window.

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use serde_json::{json, Value};

use crate::contract::{TokenCount, TokenizeRequest};
use crate::fail::fail;
use crate::server::{error, refuse};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new().route("/v1/tokenize", post(tokenize))
}

/// Counts a text on a model its language runtime serves, loading the
/// model first where it is not loaded, as a chat request does.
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
    let lease = match state.serve(&model.id, None).await {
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
    let answer = response.json::<Value>().await;
    drop(lease);
    match answer
        .ok()
        .as_ref()
        .and_then(|a| a.get("tokens"))
        .and_then(Value::as_array)
    {
        Some(tokens) => Json(TokenCount {
            tokens: tokens.len() as u64,
        })
        .into_response(),
        None => refuse(fail(
            "engine_failed",
            "The runtime answered no tokens for the text",
        )),
    }
}
