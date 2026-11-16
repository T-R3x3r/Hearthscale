//! The Server log's live view: a bounded ring of the daemon's own tracing
//! events, the request lifecycle records every generation route writes,
//! and the redaction and verbosity switches the settings drive.

use std::collections::{BTreeMap, VecDeque};
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Mutex, OnceLock,
};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use axum::{body::Body, extract::Request, middleware::Next, response::Response};
use futures_util::StreamExt;
use http_body_util::BodyExt;
use serde::{Deserialize, Serialize};
use tracing::Instrument;
use tracing_subscriber::{layer::Context, registry::LookupSpan, Layer};

static VERBOSE: AtomicBool = AtomicBool::new(false);
static REDACT: AtomicBool = AtomicBool::new(true);
static SEQUENCE: AtomicU64 = AtomicU64::new(0);
static ENTRIES: OnceLock<Mutex<VecDeque<Entry>>> = OnceLock::new();

/// How many entries the ring holds.
pub const KEPT: usize = 1000;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub sequence: u64,
    /// Unix milliseconds.
    pub time: u64,
    pub level: String,
    pub target: String,
    pub fields: BTreeMap<String, String>,
}

/// The entries after a cursor, and the cursor to read on from.
#[derive(Serialize, Deserialize)]
pub struct Page {
    pub cursor: u64,
    pub entries: Vec<Entry>,
}

pub fn configure(verbose: bool, redact: bool) {
    VERBOSE.store(verbose, Ordering::Release);
    REDACT.store(redact, Ordering::Release);
    tracing::callsite::rebuild_interest_cache();
}

pub fn enabled(metadata: &tracing::Metadata<'_>) -> bool {
    (metadata.target().starts_with("hearthd")
        || metadata.target().starts_with("hearthscale_server"))
        && (*metadata.level() <= tracing::Level::INFO || VERBOSE.load(Ordering::Acquire))
}

pub fn read(after: u64) -> Page {
    let entries = ENTRIES.get_or_init(Default::default).lock().unwrap();
    Page {
        cursor: SEQUENCE.load(Ordering::Acquire),
        entries: entries
            .iter()
            .filter(|entry| entry.sequence > after)
            .cloned()
            .collect(),
    }
}

pub fn clear() {
    ENTRIES
        .get_or_init(Default::default)
        .lock()
        .unwrap()
        .clear();
}

#[derive(Default)]
struct Fields(BTreeMap<String, String>);
impl tracing::field::Visit for Fields {
    fn record_debug(&mut self, field: &tracing::field::Field, value: &dyn std::fmt::Debug) {
        self.0.insert(
            field.name().into(),
            format!("{value:?}").chars().take(8192).collect(),
        );
    }
    fn record_str(&mut self, field: &tracing::field::Field, value: &str) {
        self.0
            .insert(field.name().into(), value.chars().take(8192).collect());
    }
}

pub struct Capture;
impl<S: tracing::Subscriber + for<'a> LookupSpan<'a>> Layer<S> for Capture {
    fn on_new_span(
        &self,
        attrs: &tracing::span::Attributes<'_>,
        id: &tracing::Id,
        ctx: Context<'_, S>,
    ) {
        if let Some(span) = ctx.span(id) {
            let mut fields = Fields::default();
            attrs.record(&mut fields);
            span.extensions_mut().insert(fields);
        }
    }
    fn on_event(&self, event: &tracing::Event<'_>, ctx: Context<'_, S>) {
        let mut fields = Fields::default();
        if let Some(scope) = ctx.event_scope(event) {
            for span in scope.from_root() {
                if let Some(parent) = span.extensions().get::<Fields>() {
                    fields.0.extend(parent.0.clone());
                }
            }
        }
        event.record(&mut fields);
        let mut entries = ENTRIES.get_or_init(Default::default).lock().unwrap();
        if entries.len() == KEPT {
            entries.pop_front();
        }
        entries.push_back(Entry {
            sequence: SEQUENCE.fetch_add(1, Ordering::AcqRel) + 1,
            time: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            level: event.metadata().level().to_string(),
            target: event.metadata().target().to_owned(),
            fields: fields.0,
        });
    }
}

/// Reads an engine's stream to its end: every line goes to the Server log
/// as the engine's output and to `each`, and the last 64 KiB come back as
/// the account of how the process ended.
pub fn relay(engine: &str, mut reader: impl std::io::Read, mut each: impl FnMut(&str)) -> String {
    let mut tail = Vec::new();
    let mut line = Vec::new();
    let mut buffer = [0u8; 4096];
    let mut emit = |line: &mut Vec<u8>| {
        if !line.is_empty() {
            let text = String::from_utf8_lossy(line);
            runtime(engine, &text);
            each(&text);
            line.clear();
        }
    };
    while let Ok(count) = reader.read(&mut buffer) {
        if count == 0 {
            break;
        }
        for &byte in &buffer[..count] {
            if byte == b'\n' || byte == b'\r' {
                emit(&mut line);
            } else {
                line.push(byte);
            }
        }
        tail.extend_from_slice(&buffer[..count]);
        if tail.len() > 65536 {
            tail.drain(..tail.len() - 65536);
        }
    }
    emit(&mut line);
    String::from_utf8_lossy(&tail).into_owned()
}

/// The line of a process's output that says why it failed: the last one
/// naming an error or a failure, in any case, else the last one with any
/// text.
pub fn reason(output: &str) -> &str {
    let lines = || {
        output
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
    };
    lines()
        .rfind(|line| {
            let lower = line.to_ascii_lowercase();
            lower.contains("error") || lower.contains("fail")
        })
        .or_else(|| lines().next_back())
        .unwrap_or_default()
}

/// The source file and line a runtime's log line names, as `main.cpp:975`,
/// without the folders before it or a column after it: the last word of
/// the line that names a file of C, C++, CUDA or Objective-C source and a
/// line in it, as `main.cpp:975` or `main.cpp:975:12`.
pub fn place(line: &str) -> Option<String> {
    let numbered = |text: &str| {
        (1..=6).contains(&text.len()) && text.bytes().all(|byte| byte.is_ascii_digit())
    };
    line.split_whitespace().rev().find_map(|word| {
        let name = word
            .trim_end_matches([':', ',', ')', ']'])
            .rsplit(['/', '\\'])
            .next()?;
        let mut parts = name.split(':');
        let (file, number, column) = (parts.next()?, parts.next()?, parts.next());
        if parts.next().is_some() || !column.is_none_or(numbered) {
            return None;
        }
        let (_, extension) = file.rsplit_once('.')?;
        let source = matches!(
            extension,
            "c" | "cc" | "cpp" | "cu" | "h" | "hpp" | "m" | "mm"
        );
        let named = file.len() <= 64
            && file
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte));
        (source && named && numbered(number)).then(|| format!("{file}:{number}"))
    })
}

/// Unstructured runtime output may echo prompts; it is available only with content logging enabled.
pub fn runtime(runtime: &str, line: &str) {
    if VERBOSE.load(Ordering::Acquire) && !REDACT.load(Ordering::Acquire) {
        let lower = line.to_ascii_lowercase();
        if [
            "api-key",
            "api_key",
            "authorization",
            "bearer",
            "access_token",
        ]
        .iter()
        .any(|key| lower.contains(key))
        {
            return;
        }
        let output: String = line.chars().take(4096).collect();
        tracing::debug!(runtime, output, "Runtime output");
    }
}

fn payload(value: &serde_json::Value) -> serde_json::Value {
    match value {
        serde_json::Value::Object(map) => serde_json::Value::Object(
            map.iter()
                .map(|(key, value)| {
                    let lower = key.to_ascii_lowercase();
                    // A credential is named `token` or `…_token`; token
                    // counts such as `max_tokens` are plain numbers.
                    let sensitive = lower == "token"
                        || lower.ends_with("_token")
                        || [
                            "key",
                            "secret",
                            "password",
                            "authorization",
                            "image",
                            "audio",
                            "b64",
                        ]
                        .iter()
                        .any(|word| lower.contains(word));
                    (
                        key.clone(),
                        if sensitive {
                            serde_json::json!("[redacted]")
                        } else {
                            payload(value)
                        },
                    )
                })
                .collect(),
        ),
        serde_json::Value::Array(values) => values.iter().take(32).map(payload).collect(),
        serde_json::Value::String(text) => serde_json::json!(if text.starts_with("data:") {
            "[binary content]".into()
        } else {
            text.chars().take(4096).collect::<String>()
        }),
        other => other.clone(),
    }
}

struct RequestLifetime {
    id: String,
    start: Instant,
    complete: bool,
    failed: bool,
    bytes: u64,
}
impl Drop for RequestLifetime {
    fn drop(&mut self) {
        tracing::info!(
            request_id = self.id,
            elapsed_ms = self.start.elapsed().as_millis() as u64,
            response_bytes = self.bytes,
            outcome = if self.failed {
                "failed"
            } else if self.complete {
                "completed"
            } else {
                "disconnected"
            },
            "Request ended"
        );
    }
}

/// Records a generation request's lifecycle under one request id: its
/// arrival, the model it names, the status it got and how its stream
/// ended. Request content is logged only with redaction off.
pub async fn audit(mut req: Request, next: Next) -> Response {
    if req.method() != axum::http::Method::POST
        || !(req.uri().path().starts_with("/v1/") || req.uri().path() == "/control/renders")
    {
        return next.run(req).await;
    }
    let id = req
        .headers()
        .get("x-hearthscale-request-id")
        .and_then(|value| value.to_str().ok())
        .filter(|value| {
            !value.is_empty()
                && value.len() <= 64
                && value
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
        .map(str::to_owned)
        .unwrap_or_else(|| hex::encode(rand::random::<[u8; 12]>()));
    let transport = if req.extensions().get::<crate::server::Peer>().is_some() {
        "iroh"
    } else {
        "loopback"
    };
    let span = tracing::info_span!(
        "request",
        request_id = id,
        transport,
        path = req.uri().path()
    );
    let lifetime = RequestLifetime {
        id: id.clone(),
        start: Instant::now(),
        complete: false,
        failed: false,
        bytes: 0,
    };
    async {
        tracing::info!("Request accepted");
        let json = req
            .headers()
            .get("content-type")
            .is_some_and(|v| v.to_str().unwrap_or("").starts_with("application/json"));
        if json {
            let mut body = std::mem::replace(req.body_mut(), Body::empty());
            let path = req.uri().path().to_owned();
            let (limit, words) = crate::server::body_limit(&path);
            let mut read = Vec::new();
            let larger = loop {
                match body.frame().await {
                    None => break false,
                    Some(Err(e)) => {
                        let refused = crate::server::error(
                            axum::http::StatusCode::BAD_REQUEST,
                            anyhow::anyhow!("the request's body could not be read: {e}"),
                        );
                        return crate::server::shaped(&path, refused).await;
                    }
                    Some(Ok(frame)) => {
                        let Ok(data) = frame.into_data() else {
                            continue;
                        };
                        if read.len() + data.len() > limit {
                            break true;
                        }
                        read.extend_from_slice(&data);
                    }
                }
            };
            if larger {
                crate::uploads::linger(body);
                let refused = crate::server::error(
                    axum::http::StatusCode::PAYLOAD_TOO_LARGE,
                    crate::fail::fail("invalid_request", words),
                );
                return crate::server::shaped(&path, refused).await;
            }
            let bytes = axum::body::Bytes::from(read);
            if let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) {
                if let Some(model) = value["model"]
                    .as_str()
                    .filter(|v| v.len() < 200 && v.split('/').all(crate::library::safe_segment))
                {
                    tracing::info!(model, "Resolving model and loading required weights");
                }
                if !REDACT.load(Ordering::Acquire) {
                    tracing::info!(payload = %payload(&value), "Request content");
                }
            }
            *req.body_mut() = Body::from(bytes);
        }
        let mut response = next.run(req).await;
        tracing::info!(status = response.status().as_u16(), "Response started");
        response.headers_mut().insert(
            "x-hearthscale-request-id",
            id.parse().expect("validated request id"),
        );
        let body = std::mem::replace(response.body_mut(), Body::empty());
        let stream = futures_util::stream::unfold(
            (body.into_data_stream(), lifetime),
            |(mut body, mut guard)| async move {
                match body.next().await {
                    Some(data) => {
                        if let Ok(bytes) = &data {
                            guard.bytes += bytes.len() as u64;
                        } else {
                            guard.failed = true;
                        }
                        Some((data, (body, guard)))
                    }
                    None => {
                        guard.complete = true;
                        drop(guard);
                        None
                    }
                }
            },
        );
        *response.body_mut() = Body::from_stream(stream);
        response
    }
    .instrument(span)
    .await
}
