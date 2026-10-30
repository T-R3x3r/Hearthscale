//! The asset routes a surface reaches: an upload into a session, streamed
//! into the store as it arrives, a new description of one of its
//! pictures, and the bytes of an asset a reference keeps. A surface reads every session, so any asset with a
//! reference answers it; the bytes stream with `Range`.

use std::collections::HashMap;

use authority::Error;
use authority::http::{body_of, media_type_of, ranged_body, upload_asset};
use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::{Path as RouteId, Query, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::surface::ErrorCode;
use ports::CancellationToken;
use serde_json::{Value, json};

use crate::{Answer, Shared, ok};

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/", post(upload))
        .route("/{id}", get(bytes))
        .route("/{id}/describe", post(describe))
}

async fn upload(
    State(s): State<Shared>,
    Query(query): Query<HashMap<String, String>>,
    headers: HeaderMap,
    body: Body,
) -> Answer {
    let Some(session) = query.get("session").filter(|s| !s.is_empty()).cloned() else {
        return Err(Error::refused(ErrorCode::Invalid, "session is required"));
    };
    s.own(&session)?;
    let owner = AssetOwner {
        kind: AssetOwnerKind::Session,
        id: session,
    };
    let name = query.get("name").map(|n| toolkit::js::trim(n).to_string());
    // A body that names no type holds bytes of no known kind, as HTTP reads
    // such a body.
    let media_type =
        media_type_of(&headers).unwrap_or_else(|| "application/octet-stream".to_string());
    let asset = upload_asset(&s.assets, media_type, &headers, body, owner, name).await?;
    Ok((
        StatusCode::CREATED,
        axum::Json(serde_json::to_value(asset).unwrap_or_default()),
    )
        .into_response())
}

async fn describe(State(s): State<Shared>, RouteId(id): RouteId<String>, body: Bytes) -> Answer {
    let body = body_of(&body);
    let Some(session) = body
        .get("session")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
    else {
        return Err(Error::refused(ErrorCode::Invalid, "session is required"));
    };
    s.own(session)?;
    let owner = AssetOwner {
        kind: AssetOwnerKind::Session,
        id: session.to_string(),
    };
    if !s
        .assets
        .held(&id, &owner)
        .map_err(|e| s.fault("POST /assets/describe", e))?
    {
        return Err(Error::refused(
            ErrorCode::NotFound,
            "this session holds no such asset",
        ));
    }
    let signal = CancellationToken::new();
    let _hung_up = signal.clone().drop_guard();
    if let Err(message) = s.harness.redescribe(session, &id, &signal).await {
        let code = if message == "turn-running" {
            ErrorCode::TurnRunning
        } else {
            ErrorCode::Refused
        };
        return Err(Error::refused(code, message));
    }
    ok(json!({ "described": true }))
}

async fn bytes(
    State(s): State<Shared>,
    RouteId(id): RouteId<String>,
    headers: HeaderMap,
) -> Answer {
    let asset = s
        .assets
        .get(&id)
        .map_err(|e| s.fault("GET /assets", e))?
        .filter(|a| !a.references.is_empty())
        .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such asset"))?;
    let path = s.assets.path(&id);
    let Ok(size) = tokio::fs::metadata(&path).await.map(|m| m.len()) else {
        return Err(Error::refused(
            ErrorCode::Unavailable,
            "the asset\u{2019}s bytes are missing",
        ));
    };
    let range = headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map(String::from);
    let mut answer = ranged_body(&path, size, range.as_deref())
        .await
        .map_err(|e| Error::Failed(e.to_string()))?;
    let out = answer.headers_mut();
    if let Ok(value) = asset.media_type.parse() {
        out.insert(header::CONTENT_TYPE, value);
    }
    out.insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("private, max-age=31536000, immutable"),
    );
    Ok(answer)
}
