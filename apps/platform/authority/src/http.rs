//! How a route answers and reads: a refusal answers the one error body
//! with the status its code names, a fault answers 500 in words, a
//! request's body that is not JSON reads as `{}`, an upload's body
//! streams into the asset store as it arrives, and a file's bytes stream
//! out whole or by one `Range`.

use std::io::SeekFrom;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use axum::Json;
use axum::body::{Body, Bytes, HttpBody};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use contract::asset::{Asset, AssetOwner};
use contract::surface::{ErrorBody, ErrorCode};
use serde_json::{Value, json};
use store::assets::AssetStore;
use tokio::io::{AsyncReadExt, AsyncSeekExt};

use crate::Error;
use crate::principals::Refusal;

impl IntoResponse for Refusal {
    fn into_response(self) -> Response {
        let status = match self.code {
            ErrorCode::Unauthorized => StatusCode::UNAUTHORIZED,
            ErrorCode::Scope | ErrorCode::Refused | ErrorCode::CapabilityDenied => {
                StatusCode::FORBIDDEN
            }
            ErrorCode::NotFound => StatusCode::NOT_FOUND,
            ErrorCode::Invalid => StatusCode::BAD_REQUEST,
            ErrorCode::Busy
            | ErrorCode::StorageFull
            | ErrorCode::StaleLeaf
            | ErrorCode::TurnRunning
            | ErrorCode::CallSettled
            | ErrorCode::TerminalBound => StatusCode::CONFLICT,
            ErrorCode::Unavailable => StatusCode::SERVICE_UNAVAILABLE,
        };
        let body = ErrorBody {
            error: self.code,
            message: self.message,
        };
        (status, Json(body)).into_response()
    }
}

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        match self {
            Error::Refused(refusal) => refusal.into_response(),
            Error::Failed(message) => {
                let body = ErrorBody {
                    error: ErrorCode::Refused,
                    message,
                };
                (StatusCode::INTERNAL_SERVER_ERROR, Json(body)).into_response()
            }
        }
    }
}

/// A refusal with its code and words, answered.
pub fn refused(code: ErrorCode, message: impl Into<String>) -> Response {
    Refusal::new(code, message).into_response()
}

/// A fault no refusal foresaw, answered.
pub fn fault(message: impl std::fmt::Display) -> Response {
    Error::Failed(message.to_string()).into_response()
}

/// The `Host` a request names when it is not a loopback name, so a page
/// in a browser on this machine cannot reach a loopback listener through
/// a name it controls; none for `127.0.0.1`, `localhost` and `[::1]`,
/// with or without a port.
pub fn foreign_host(headers: &HeaderMap) -> Option<String> {
    let host = headers
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .unwrap_or("");
    let name = match host.rfind(':') {
        Some(at)
            if !host[at + 1..].is_empty() && host[at + 1..].bytes().all(|b| b.is_ascii_digit()) =>
        {
            &host[..at]
        }
        _ => host,
    };
    (!matches!(name, "127.0.0.1" | "localhost" | "[::1]")).then(|| host.to_string())
}

/// A request's body as JSON; one that does not parse reads as `{}`.
pub fn body_of(bytes: &[u8]) -> Value {
    serde_json::from_slice(bytes).unwrap_or_else(|_| json!({}))
}

/// How long a refused upload's body is still read.
const LINGER: Duration = Duration::from_secs(2);

/// How long an upload may send nothing before it is refused.
const IDLE: Duration = Duration::from_secs(60);

/// The media type a request's `Content-Type` names, without its
/// parameters.
pub fn media_type_of(headers: &HeaderMap) -> Option<String> {
    headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').next())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
}

/// Keeps a request's body as a new asset of an owner, of `media_type`, as
/// it arrives: of the size `Content-Length` states, which the disk and the
/// owner's share of the assets' room must hold before any byte is kept.
/// An upload that sends nothing for a minute is refused, and its room let
/// go.
pub async fn upload_asset(
    assets: &Arc<AssetStore>,
    media_type: String,
    headers: &HeaderMap,
    mut body: Body,
    owner: AssetOwner,
    name: Option<String>,
) -> Result<Asset, Refusal> {
    let kept = keep(assets, media_type, headers, &mut body, owner, name).await;
    if kept.is_err() {
        // A sender still sending when the refusal comes would see the
        // connection reset, and lose the refusal, if the body went unread;
        // reading it a while longer lets the refusal arrive.
        tokio::spawn(async move {
            let rest = async {
                while let Some(Ok(_)) =
                    std::future::poll_fn(|cx| std::pin::Pin::new(&mut body).poll_frame(cx)).await
                {
                }
            };
            let _ = tokio::time::timeout(LINGER, rest).await;
        });
    }
    kept
}

async fn keep(
    assets: &Arc<AssetStore>,
    media_type: String,
    headers: &HeaderMap,
    body: &mut Body,
    owner: AssetOwner,
    name: Option<String>,
) -> Result<Asset, Refusal> {
    let length = headers
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<u64>().ok())
        .ok_or_else(|| {
            Refusal::new(
                ErrorCode::Invalid,
                "an upload states its size in Content-Length",
            )
        })?;
    if length == 0 {
        return Err(Refusal::new(ErrorCode::Invalid, "the upload is empty"));
    }
    let full = |e: store::Error| Refusal::new(ErrorCode::StorageFull, e.to_string());
    let mut arriving = assets.arrive(length, &owner).map_err(full)?;
    loop {
        let next = std::future::poll_fn(|cx| std::pin::Pin::new(&mut *body).poll_frame(cx));
        let Some(frame) = tokio::time::timeout(IDLE, next).await.map_err(|_| {
            Refusal::new(
                ErrorCode::Invalid,
                format!("the upload sent nothing for {} seconds", IDLE.as_secs()),
            )
        })?
        else {
            break;
        };
        let frame = frame
            .map_err(|e| Refusal::new(ErrorCode::Invalid, format!("the upload broke off: {e}")))?;
        if let Ok(data) = frame.into_data() {
            arriving
                .write(&data)
                .map_err(|e| Refusal::new(ErrorCode::Invalid, e.to_string()))?;
        }
    }
    let assets = assets.clone();
    tokio::task::spawn_blocking(move || {
        assets
            .publish_arrived(arriving, &media_type, &owner, name.as_deref())
            .map_err(full)
    })
    .await
    .map_err(|e| Refusal::new(ErrorCode::StorageFull, e.to_string()))?
}

/// The bytes one read of a streamed range takes.
const CHUNK: usize = 64 * 1024;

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
