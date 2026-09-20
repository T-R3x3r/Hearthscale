//! Embedding and document-ranking requests use the managed llama router,
//! sharing its load policy, residency limit and active-request accounting.

use anyhow::{Context, Result};
use axum::body::Body;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::fail::fail;
use crate::load::LoadConfig;
use crate::server::{error, Peer};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/v1/embeddings", post(embeddings))
        .route("/v1/rerank", post(rerank))
}

struct Lease {
    state: SharedState,
    model: String,
}

impl Drop for Lease {
    fn drop(&mut self) {
        self.state.release(&self.model);
    }
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct EmbeddingRequest {
    model: String,
    input: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    encoding_format: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    dimensions: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    user: Option<String>,
}

fn valid_input(value: &Value) -> bool {
    let text = |value: &Value| value.as_str().is_some_and(|text| !text.is_empty());
    let token = |value: &Value| value.as_u64().is_some_and(|token| token <= i32::MAX as u64);
    let tokens = |value: &Value| {
        value
            .as_array()
            .is_some_and(|items| !items.is_empty() && items.iter().all(token))
    };
    text(value)
        || value.as_array().is_some_and(|items| {
            !items.is_empty()
                && (items.iter().all(text) || items.iter().all(token) || items.iter().all(tokens))
        })
}

async fn embeddings(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(request): Json<EmbeddingRequest>,
) -> Response {
    if !valid_input(&request.input)
        || request.dimensions == Some(0)
        || request
            .encoding_format
            .as_deref()
            .is_some_and(|value| !matches!(value, "float" | "base64"))
    {
        return error(StatusCode::BAD_REQUEST, fail("invalid_request", "Embedding input must be nonempty text, texts, tokens or token arrays; dimensions must be positive and encoding_format float or base64"));
    }
    let body = match serde_json::to_value(&request) {
        Ok(body) => body,
        Err(reason) => return error(StatusCode::BAD_REQUEST, reason.into()),
    };
    let (response, lease) = match upstream(
        &state,
        &peer,
        &request.model,
        "embedding",
        "/v1/embeddings",
        body,
    )
    .await
    {
        Ok(response) => response,
        Err(reason) => return refusal(reason),
    };
    let stream =
        futures_util::stream::unfold((response, lease), |(mut response, lease)| async move {
            match response.chunk().await {
                Ok(Some(bytes)) => Some((Ok::<_, std::io::Error>(bytes), (response, lease))),
                Ok(None) => None,
                Err(reason) => Some((Err(std::io::Error::other(reason)), (response, lease))),
            }
        });
    Response::builder()
        .header("content-type", "application/json")
        .body(Body::from_stream(stream))
        .expect("fixed embedding response headers")
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RerankRequest {
    model: String,
    query: String,
    documents: Vec<String>,
    top_n: Option<usize>,
    #[serde(default)]
    return_documents: bool,
}

async fn rerank(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(request): Json<RerankRequest>,
) -> Response {
    if request.query.trim().is_empty()
        || request.documents.is_empty()
        || request.documents.iter().any(|text| text.is_empty())
        || request
            .top_n
            .is_some_and(|count| count == 0 || count > request.documents.len())
    {
        return error(StatusCode::BAD_REQUEST, fail("invalid_request", "Reranking requires a query and nonempty documents; top_n must be between one and the document count"));
    }
    let mut body =
        json!({"model":request.model,"query":request.query,"documents":request.documents});
    if let Some(count) = request.top_n {
        body["top_n"] = json!(count);
    }
    let (response, _lease) =
        match upstream(&state, &peer, &request.model, "rerank", "/v1/rerank", body).await {
            Ok(response) => response,
            Err(reason) => return refusal(reason),
        };
    let mut response: Value = match response.json().await {
        Ok(body) => body,
        Err(reason) => return error(StatusCode::BAD_GATEWAY, reason.into()),
    };
    let Some(results) = response.get_mut("results").and_then(Value::as_array_mut) else {
        return error(
            StatusCode::BAD_GATEWAY,
            fail("engine_failed", "The runtime returned no ranking results"),
        );
    };
    for result in results {
        let Some(index) = result
            .get("index")
            .and_then(Value::as_u64)
            .and_then(|index| usize::try_from(index).ok())
        else {
            return error(
                StatusCode::BAD_GATEWAY,
                fail(
                    "engine_failed",
                    "The runtime returned an invalid ranking index",
                ),
            );
        };
        let Some(document) = request.documents.get(index) else {
            return error(
                StatusCode::BAD_GATEWAY,
                fail(
                    "engine_failed",
                    "The runtime returned an unknown ranking document",
                ),
            );
        };
        if request.return_documents {
            result["document"] = json!({"text":document});
        }
    }
    Json(response).into_response()
}

async fn upstream(
    state: &SharedState,
    peer: &Option<axum::Extension<Peer>>,
    id: &str,
    role: &str,
    path: &str,
    body: Value,
) -> Result<(reqwest::Response, Lease)> {
    let model = state
        .model(id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {id}")))?;
    if model.engine != "llama.cpp" || model.role != role {
        return Err(fail(
            "invalid_request",
            format!("{id} does not provide {role}"),
        ));
    }
    if !state.settings.read().unwrap().jit
        && !state
            .router
            .lock()
            .await
            .as_ref()
            .is_some_and(|router| router.loaded_ids().contains(&id.to_owned()))
    {
        return Err(fail(
            "model_unavailable",
            format!("{id} is not loaded, and this host does not load on demand"),
        ));
    }
    state.ensure_loaded(id, &LoadConfig::default()).await?;
    let lease = Lease {
        state: state.clone(),
        model: id.to_owned(),
    };
    let (principal, kind) = match peer {
        Some(axum::Extension(peer)) => (peer.0.as_str(), "peer"),
        None => ("loopback", "platform"),
    };
    state.note_surface(principal, kind, id);
    let (url, bearer) = {
        let router = state.router.lock().await;
        let router = router
            .as_ref()
            .context("the language runtime is unavailable")?;
        (router.url(path), router.bearer())
    };
    let response = state
        .http
        .post(url)
        .header("authorization", bearer)
        .json(&body)
        .send()
        .await?;
    if !response.status().is_success() {
        let message = response.text().await?;
        return Err(fail("engine_failed", message));
    }
    Ok((response, lease))
}

fn refusal(reason: anyhow::Error) -> Response {
    let status = match reason
        .downcast_ref::<crate::fail::Fail>()
        .map(|reason| reason.code)
    {
        Some("model_unknown") => StatusCode::NOT_FOUND,
        Some("invalid_request" | "invalid_config") => StatusCode::BAD_REQUEST,
        Some("engine_failed") => StatusCode::BAD_GATEWAY,
        _ => StatusCode::CONFLICT,
    };
    error(status, reason)
}
