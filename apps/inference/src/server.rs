//! The contract router: control routes answered from supervisor state,
//! generation routes proxied to the engine process of the requested model.
//! The same router serves loopback HTTP and iroh streams.

use axum::body::Body;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::json;

use crate::contract::{
    HealthStatus, HelloRequest, HelloResponse, CONTRACT_VERSION,
};
use crate::state::SharedState;

pub fn router(state: SharedState) -> Router {
    Router::new()
        .route("/hello", post(hello))
        .route("/control/bundle", get(bundle))
        .route("/control/models", get(models))
        .route("/control/downloads", get(downloads))
        .route("/control/health", get(health))
        .route("/control/endpoint", get(endpoint_info))
        .route("/control/load", post(load))
        .route("/control/evict", post(evict))
        .route("/v1/models", get(v1_models))
        .route("/v1/chat/completions", post(chat))
        .with_state(state)
}

async fn hello(Json(req): Json<HelloRequest>) -> Json<HelloResponse> {
    let outdated = (req.contract_version.split('.').next()
        != CONTRACT_VERSION.split('.').next())
    .then(|| {
        format!(
            "contract {} is not {}; update this requester",
            req.contract_version, CONTRACT_VERSION
        )
    });
    Json(HelloResponse {
        contract_version: CONTRACT_VERSION,
        outdated,
    })
}

async fn bundle(State(state): State<SharedState>) -> Response {
    Json(state.manifest.bundle()).into_response()
}

async fn models(State(state): State<SharedState>) -> Response {
    Json(state.statuses().await).into_response()
}

async fn downloads(State(state): State<SharedState>) -> Response {
    Json(state.download_progress()).into_response()
}

async fn health() -> Json<HealthStatus> {
    Json(HealthStatus {
        ok: true,
        detail: Some(format!("hearthd {}", env!("CARGO_PKG_VERSION"))),
    })
}

async fn endpoint_info(State(state): State<SharedState>) -> Response {
    Json(json!({ "endpointId": state.endpoint_id.to_string() })).into_response()
}

#[derive(serde::Deserialize)]
struct ModelRef {
    id: String,
}

async fn load(State(state): State<SharedState>, Json(m): Json<ModelRef>) -> Response {
    match state.ensure_resident(&m.id).await {
        Ok(_) => {
            state.release(&m.id).await;
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => error(StatusCode::CONFLICT, e),
    }
}

async fn evict(State(state): State<SharedState>, Json(m): Json<ModelRef>) -> Response {
    match state.evict(&m.id).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::CONFLICT, e),
    }
}

async fn v1_models(State(state): State<SharedState>) -> Response {
    let data: Vec<_> = state
        .manifest
        .models
        .iter()
        .map(|m| json!({ "id": m.id, "object": "model", "owned_by": "hearthscale" }))
        .collect();
    Json(json!({ "object": "list", "data": data })).into_response()
}

/// Proxy a chat completion to the engine serving the requested model,
/// loading it first if needed. The engine's response streams through
/// untouched; the model's active count drops when the stream ends.
async fn chat(State(state): State<SharedState>, body: axum::body::Bytes) -> Response {
    let Ok(req) = serde_json::from_slice::<serde_json::Value>(&body) else {
        return error(StatusCode::BAD_REQUEST, anyhow::anyhow!("body is not JSON"));
    };
    let Some(model) = req.get("model").and_then(|m| m.as_str()).map(String::from) else {
        return error(StatusCode::BAD_REQUEST, anyhow::anyhow!("missing model field"));
    };

    let port = match state.ensure_resident(&model).await {
        Ok(port) => port,
        Err(e) => return error(StatusCode::CONFLICT, e),
    };

    let upstream = state
        .http
        .post(format!("http://127.0.0.1:{port}/v1/chat/completions"))
        .header("content-type", "application/json")
        .body(body)
        .send()
        .await;

    let resp = match upstream {
        Ok(resp) => resp,
        Err(e) => {
            state.release(&model).await;
            return error(StatusCode::BAD_GATEWAY, e.into());
        }
    };

    let status = resp.status();
    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/json")
        .to_string();

    let guard = ReleaseGuard {
        state: state.clone(),
        model,
    };
    let stream = futures_util::stream::unfold(
        (resp, Some(guard)),
        |(mut resp, guard)| async move {
            match resp.chunk().await {
                Ok(Some(chunk)) => Some((Ok::<_, std::io::Error>(chunk), (resp, guard))),
                _ => {
                    drop(guard);
                    None
                }
            }
        },
    );

    Response::builder()
        .status(status)
        .header("content-type", content_type)
        .body(Body::from_stream(stream))
        .unwrap()
}

/// Drops the model's active count once the proxied stream finishes or the
/// client disconnects.
struct ReleaseGuard {
    state: SharedState,
    model: String,
}

impl Drop for ReleaseGuard {
    fn drop(&mut self) {
        let state = self.state.clone();
        let model = std::mem::take(&mut self.model);
        tokio::spawn(async move { state.release(&model).await });
    }
}

fn error(status: StatusCode, e: anyhow::Error) -> Response {
    (status, Json(json!({ "error": e.to_string() }))).into_response()
}
