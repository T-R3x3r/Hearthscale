//! The asset routes a surface reaches: an upload into a session, a new
//! description of one of its pictures, and the bytes of an asset a
//! reference keeps. A surface reads every session, so any asset with a
//! reference answers it; the bytes stream with `Range`.

use std::collections::HashMap;
use std::io::SeekFrom;
use std::path::Path;

use authority::Error;
use authority::http::body_of;
use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::{DefaultBodyLimit, Path as RouteId, Query, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::surface::ErrorCode;
use ports::CancellationToken;
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncSeekExt};

use crate::{Answer, Shared, ok};

/// The most one upload may carry.
const UPLOAD_MAX: usize = 256 * 1024 * 1024;

/// The bytes one read of a streamed range takes.
const CHUNK: usize = 64 * 1024;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/", post(upload).layer(DefaultBodyLimit::max(UPLOAD_MAX)))
        .route("/{id}", get(bytes))
        .route("/{id}/describe", post(describe))
}

async fn upload(
    State(s): State<Shared>,
    Query(query): Query<HashMap<String, String>>,
    headers: HeaderMap,
    body: Bytes,
) -> Answer {
    let Some(session) = query.get("session").filter(|s| !s.is_empty()).cloned() else {
        return Err(Error::refused(ErrorCode::Invalid, "session is required"));
    };
    s.own(&session)?;
    let owner = AssetOwner {
        kind: AssetOwnerKind::Session,
        id: session,
    };
    let name = query.get("name").map(|n| toolkit::js::trim(n));
    let media_type = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').next())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .unwrap_or("application/octet-stream");
    let length = headers
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0);
    if length > UPLOAD_MAX as u64 {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "an upload carries at most 256 MB",
        ));
    }
    if body.is_empty() {
        return Err(Error::refused(ErrorCode::Invalid, "the upload is empty"));
    }
    let asset = s
        .assets
        .publish(&body, media_type, &owner, name)
        .map_err(|e| Error::refused(ErrorCode::StorageFull, e.to_string()))?;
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

/// The one range a `Range` header names, as first and last byte, or the
/// whole file when it names none; `None` for a range that starts past the
/// end. A last byte past the end is the file's last.
fn range_of(header: Option<&str>, size: u64) -> Option<(u64, u64, bool)> {
    let whole = Some((0, size - 1, false));
    let Some(spec) = header.and_then(|h| h.strip_prefix("bytes=")) else {
        return whole;
    };
    let Some((from, to)) = spec.split_once('-') else {
        return whole;
    };
    let digits = |s: &str| s.bytes().all(|b| b.is_ascii_digit());
    if !digits(from) || !digits(to) {
        return whole;
    }
    let number = |s: &str| s.parse::<u64>().unwrap_or(u64::MAX);
    let (start, end) = match (from.is_empty(), to.is_empty()) {
        (true, false) => (size.saturating_sub(number(to)), size - 1),
        (false, true) => (number(from), size - 1),
        (false, false) => (number(from), number(to).min(size - 1)),
        (true, true) => (0, size - 1),
    };
    (start <= end && end < size).then_some((start, end, true))
}

/// The whole file, or the one range a `Range` header names, as the
/// answer's body; the caller sets the type. A range that starts past the
/// end answers 416 with the size.
pub async fn ranged_body(path: &Path, size: u64, range: Option<&str>) -> std::io::Result<Response> {
    let builder = Response::builder().header(header::ACCEPT_RANGES, "bytes");
    let failed = std::io::Error::other;
    if size == 0 {
        return builder
            .header(header::CONTENT_LENGTH, "0")
            .body(Body::empty())
            .map_err(failed);
    }
    let Some((start, end, partial)) = range_of(range, size) else {
        return builder
            .status(StatusCode::RANGE_NOT_SATISFIABLE)
            .header(header::CONTENT_RANGE, format!("bytes */{size}"))
            .body(Body::empty())
            .map_err(failed);
    };
    let mut file = tokio::fs::File::open(path).await?;
    file.seek(SeekFrom::Start(start)).await?;
    let length = end - start + 1;
    let stream = futures_util::stream::unfold((file, length), |(mut file, left)| async move {
        if left == 0 {
            return None;
        }
        let mut chunk = vec![0; CHUNK.min(left as usize)];
        match file.read(&mut chunk).await {
            Ok(0) => None,
            Ok(read) => {
                chunk.truncate(read);
                Some((
                    Ok::<_, std::io::Error>(Bytes::from(chunk)),
                    (file, left - read as u64),
                ))
            }
            Err(e) => Some((Err(e), (file, 0))),
        }
    });
    let builder = builder.header(header::CONTENT_LENGTH, length.to_string());
    let builder = if partial {
        builder
            .status(StatusCode::PARTIAL_CONTENT)
            .header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{size}"))
    } else {
        builder
    };
    builder.body(Body::from_stream(stream)).map_err(failed)
}
