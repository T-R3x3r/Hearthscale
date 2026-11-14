//! Embedding and document-ranking requests use their family's router,
//! sharing its load policy, residency limit and active-request accounting.
//! A request takes at most `BATCH_LIMIT` texts. One whose priority header
//! names `batch`, an index's own work, runs once no request a person waits
//! on runs on the Server, one at a time on its model.

use anyhow::Result;
use axum::body::Body;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::contract::PRIORITY_HEADER;
use crate::fail::fail;
use crate::server::{error, principal_of, refuse, Peer};
use crate::state::{Lease, SharedState};
use crate::turns::{Turn, Yield};

/// The most texts one embedding request embeds, and the most documents one
/// ranking request ranks.
const BATCH_LIMIT: usize = 64;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/v1/embeddings", post(embeddings))
        .route("/v1/rerank", post(rerank))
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

/// The texts an embedding input holds: one for a text or a token array, one
/// for each item of an array of texts or of token arrays.
fn texts(value: &Value) -> usize {
    match value.as_array() {
        Some(items) if items.iter().all(|item| item.is_string() || item.is_array()) => items.len(),
        _ => 1,
    }
}

/// What a request yields to by the priority its header names.
fn yields(headers: &HeaderMap) -> Option<Yield> {
    let priority = headers
        .get(PRIORITY_HEADER)
        .and_then(|value| value.to_str().ok());
    (priority == Some("batch")).then_some(Yield::Server)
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
    headers: HeaderMap,
    Json(mut request): Json<EmbeddingRequest>,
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
    if texts(&request.input) > BATCH_LIMIT {
        return error(
            StatusCode::BAD_REQUEST,
            fail(
                "invalid_request",
                format!("One embedding request takes at most {BATCH_LIMIT} texts"),
            ),
        );
    }
    // The runtime answers each embedding at the model's full length; one
    // shortened to `dimensions` is read back as numbers, cut and scaled
    // again to length one here.
    let dimensions = request.dimensions.take();
    let encoding = request.encoding_format.clone();
    if dimensions.is_some() {
        request.encoding_format = None;
    }
    let body = match serde_json::to_value(&request) {
        Ok(body) => body,
        Err(reason) => return error(StatusCode::BAD_REQUEST, reason.into()),
    };
    let (response, held) = match upstream(
        &state,
        &peer,
        &request.model,
        "embedding",
        "/v1/embeddings",
        body,
        yields(&headers),
    )
    .await
    {
        Ok(response) => response,
        Err(reason) => return refuse(reason),
    };
    if let Some(dimensions) = dimensions {
        let answer = match response.json::<Value>().await {
            Ok(answer) => answer,
            Err(reason) => return error(StatusCode::BAD_GATEWAY, reason.into()),
        };
        drop(held);
        return match shortened(answer, dimensions as usize, encoding.as_deref()) {
            Ok(answer) => Json(answer).into_response(),
            Err(reason) => refuse(reason),
        };
    }
    let stream =
        futures_util::stream::unfold((response, held), |(mut response, held)| async move {
            match response.chunk().await {
                Ok(Some(bytes)) => Some((Ok::<_, std::io::Error>(bytes), (response, held))),
                Ok(None) => None,
                Err(reason) => Some((Err(std::io::Error::other(reason)), (response, held))),
            }
        });
    Response::builder()
        .header("content-type", "application/json")
        .body(Body::from_stream(stream))
        .expect("fixed embedding response headers")
}

/// The runtime's embeddings answer with each embedding cut to its first
/// `dimensions` values and scaled to length one, as numbers, or for
/// `base64` as the base64 of its little-endian 32-bit floats.
fn shortened(mut answer: Value, dimensions: usize, encoding: Option<&str>) -> Result<Value> {
    use base64::Engine;
    let unreadable = || {
        fail(
            "engine_failed",
            "The runtime returned unreadable embeddings",
        )
    };
    let items = answer
        .get_mut("data")
        .and_then(Value::as_array_mut)
        .ok_or_else(unreadable)?;
    for item in items {
        let values = item
            .get("embedding")
            .and_then(Value::as_array)
            .ok_or_else(unreadable)?;
        if dimensions > values.len() {
            return Err(fail(
                "invalid_request",
                format!(
                    "dimensions must be at most {}, the length of this model's embeddings",
                    values.len()
                ),
            ));
        }
        let mut cut: Vec<f32> = values[..dimensions]
            .iter()
            .map(|value| value.as_f64().map(|value| value as f32))
            .collect::<Option<_>>()
            .ok_or_else(unreadable)?;
        let length = cut.iter().map(|value| value * value).sum::<f32>().sqrt();
        if length > 0.0 {
            for value in &mut cut {
                *value /= length;
            }
        }
        item["embedding"] = if encoding == Some("base64") {
            let bytes: Vec<u8> = cut.iter().flat_map(|value| value.to_le_bytes()).collect();
            json!(base64::engine::general_purpose::STANDARD.encode(bytes))
        } else {
            json!(cut)
        };
    }
    Ok(answer)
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
    headers: HeaderMap,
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
    if request.documents.len() > BATCH_LIMIT {
        return error(
            StatusCode::BAD_REQUEST,
            fail(
                "invalid_request",
                format!("One ranking request takes at most {BATCH_LIMIT} documents"),
            ),
        );
    }
    let mut body =
        json!({"model":request.model,"query":request.query,"documents":request.documents});
    if let Some(count) = request.top_n {
        body["top_n"] = json!(count);
    }
    let (response, _held) = match upstream(
        &state,
        &peer,
        &request.model,
        "rerank",
        "/v1/rerank",
        body,
        yields(&headers),
    )
    .await
    {
        Ok(response) => response,
        Err(reason) => return refuse(reason),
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

/// Sends a request to the runtime of a model of the role once its turn
/// comes, and answers the runtime's answer with the lease and the turn it
/// holds until the answer is read.
async fn upstream(
    state: &SharedState,
    peer: &Option<axum::Extension<Peer>>,
    id: &str,
    role: &str,
    path: &str,
    body: Value,
    batch: Option<Yield>,
) -> Result<(reqwest::Response, (Lease, Turn))> {
    let model = state
        .model(id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {id}")))?;
    if model.role != role {
        return Err(fail(
            "invalid_request",
            format!("{id} does not provide {role}"),
        ));
    }
    let turn = state.turns.begin(id, batch).await;
    let lease = state.serve(id, None).await?;
    let (principal, kind) = principal_of(peer);
    state.note_surface(principal, kind, id);
    let (url, bearer) = state.router_target(&model.engine, path).await?;
    let response = state
        .loopback
        .post(url)
        .header("authorization", bearer)
        .json(&body)
        .send()
        .await
        .map_err(crate::router::stopped)?;
    if !response.status().is_success() {
        let message = response.text().await?;
        return Err(fail("engine_failed", message));
    }
    Ok((response, (lease, turn)))
}
