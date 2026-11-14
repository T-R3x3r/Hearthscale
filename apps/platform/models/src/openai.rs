//! One streamed chat completion over an OpenAI-shaped endpoint, which is
//! what this device's Server, Ollama, LM Studio and a key-backed endpoint
//! all answer on. Text deltas pass through as they arrive, with the log
//! probabilities of their tokens where the request asks; tool-call
//! fragments accumulate and emerge complete on the final frame, so a
//! consumer never sees a partial call; the runtime's own token counts
//! arrive on the frame that closes the reply.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::future::Future;
use std::path::PathBuf;
use std::pin::pin;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use authority::secrets::KeychainStore;
use base64::Engine as _;
use contract::models::{CompletionDelta, CompletionStop, Priority, TokenAlternative, TokenLogprob};
use contract::schema::{JsNumber, True};
use contract::session::{ToolCall, Usage};
use http_body_util::BodyExt;
use hyper::Method;
use ports::models::{Overflow, PromptProgress};
use ports::{Log, LogLevel};
use serde_json::{Map, Value, json};
use tokio::sync::{mpsc, watch};
use tokio_util::sync::CancellationToken;

use net::http::{Answer, Body, Http, request, transport_words, within};

/// How long a stream may go without a frame before the request aborts: a
/// provider that went to sleep on another machine would otherwise hang a
/// turn forever.
const IDLE_DEADLINE: Duration = Duration::from_secs(60);

/// Every code an error body of the Server states.
const CONTRACT_CODES: [&str; 16] = [
    "contract_version",
    "invalid_request",
    "invalid_config",
    "model_unknown",
    "model_unavailable",
    "context_overflow",
    "no_capacity",
    "engine_failed",
    "upstream_unavailable",
    "disk_full",
    "checksum_mismatch",
    "checksum_unavailable",
    "engine_absent",
    "not_approved",
    "cancelled",
    "plan_unknown",
];

/// A refusal or a failure a provider answered, classified for the caller
/// that keys on the code; the words shown are always the upstream's own.
/// The code is one of the contract's, or one read off the status of a
/// provider that states none of them.
#[derive(Debug, Clone)]
pub struct ModelError {
    pub code: &'static str,
    pub message: String,
    pub provider: String,
    /// Whether a retry before any token could reasonably succeed.
    pub transient: bool,
    /// What the connection met, for a provider that did not answer, whose
    /// `message` names the provider as the person knows it; the provider's
    /// row states it.
    pub cause: Option<String>,
    /// On `context_overflow`, the sizes the provider's words state.
    pub overflow: Option<Overflow>,
}

impl ModelError {
    pub fn new(code: &'static str, message: impl Into<String>, provider: &str) -> ModelError {
        ModelError {
            code,
            message: message.into(),
            provider: provider.to_string(),
            transient: false,
            cause: None,
            overflow: None,
        }
    }

    /// What the provider's row states of the failure: what the connection
    /// met, where it did not answer, else the message.
    pub fn row_words(self) -> String {
        self.cause.unwrap_or(self.message)
    }

    /// A provider that did not answer the connection or broke it off, which
    /// a retry may find back.
    fn unreachable(message: impl Into<String>, provider: &str) -> ModelError {
        ModelError {
            transient: true,
            ..ModelError::new("upstream_unavailable", message, provider)
        }
    }

    fn cancelled(provider: &str) -> ModelError {
        ModelError::new("cancelled", "cancelled", provider)
    }
}

/// Where a record's key comes from.
#[derive(Clone)]
pub enum Key {
    /// A paired Server: the iroh grant is the principal there.
    None,
    /// This device's Server: the install's inference token, read again on
    /// each request until the Server has minted it.
    Inference(PathBuf),
    /// The key the person pasted, under this keychain account.
    Keychain(Arc<KeychainStore>, String),
}

/// One provider's address as its requests reach it.
#[derive(Clone)]
pub struct Endpoint {
    /// The provider record the error names.
    pub provider: String,
    /// The record's own base URL: what a runtime's catalogue routes and the
    /// Server's control routes hang off.
    pub base: String,
    /// What `/chat/completions` hangs off.
    pub openai: String,
    /// Whether the provider is a Hearthscale Server: it reports how far it
    /// has read a prompt when a request asks it to, and hands its engine's
    /// own request fields on.
    pub hearthd: bool,
    http: Http,
    key: Key,
    token: Arc<Mutex<Option<Option<String>>>>,
    /// What a request reads when the provider does not answer, naming it
    /// as the person knows it.
    away: String,
    log: Arc<dyn Log>,
    /// Whether the log holds the cause of the provider not answering since
    /// it last answered, so an outage writes one line.
    logged: Arc<AtomicBool>,
    /// What this provider's models refused of a request, by model.
    refused: Arc<Mutex<HashSet<(String, &'static str)>>>,
}

/// What a provider's model may refuse of a request, as the words of its 400 name
/// it: a field, a structured answer without `strict`, or the reasoning of
/// earlier replies on the messages.
const REFUSABLE: [&str; 5] = [
    "temperature",
    "top_p",
    "reasoning_effort",
    ".strict",
    REASONING,
];
const JSON_SCHEMA: &str = "/response_format/json_schema";
/// The field of a message that carries the reasoning of a reply.
const REASONING: &str = "reasoning_content";

impl Endpoint {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        provider: &str,
        base: &str,
        openai: &str,
        hearthd: bool,
        http: Http,
        key: Key,
        away: String,
        log: Arc<dyn Log>,
    ) -> Endpoint {
        Endpoint {
            provider: provider.to_string(),
            base: base.to_string(),
            openai: openai.to_string(),
            hearthd,
            http,
            key,
            token: Arc::new(Mutex::new(None)),
            away,
            log,
            logged: Arc::new(AtomicBool::new(false)),
            refused: Arc::new(Mutex::new(HashSet::new())),
        }
    }

    /// Keeps what a refusal's words name of the request sent; whether that is
    /// new, which makes the request worth sending again without it.
    fn learn(&self, model: &str, words: &str, wire: &Value) -> bool {
        let named = REFUSABLE.into_iter().find(|name| {
            words.contains(name)
                && match *name {
                    ".strict" => wire.pointer(JSON_SCHEMA).is_some(),
                    REASONING => wire
                        .get("messages")
                        .and_then(Value::as_array)
                        .is_some_and(|m| m.iter().any(|m| m.get(REASONING).is_some())),
                    _ => wire.get(name).is_some(),
                }
        });
        named.is_some_and(|name| {
            self.refused
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert((model.to_string(), name))
        })
    }

    /// A request's wire form within what this provider's model refused.
    fn fit(&self, model: &str, wire: &mut Value) {
        let refused = self.refused.lock().unwrap_or_else(|e| e.into_inner());
        for (_, name) in refused.iter().filter(|(of, _)| of == model) {
            if *name == ".strict" {
                if let Some(format) = wire.pointer_mut(JSON_SCHEMA) {
                    format["strict"] = json!(true);
                }
            } else if *name == REASONING {
                let messages = wire.get_mut("messages").and_then(Value::as_array_mut);
                for message in messages.into_iter().flatten() {
                    if let Some(fields) = message.as_object_mut() {
                        fields.remove(REASONING);
                    }
                }
            } else if let Some(fields) = wire.as_object_mut() {
                fields.remove(*name);
            }
        }
    }

    /// A provider that did not answer the connection or broke it off: the
    /// request reads the words that name the provider as the person knows
    /// it, and the log keeps what the connection met, once until the
    /// provider answers again.
    pub fn away(&self, cause: &str) -> ModelError {
        if !self.logged.swap(true, Ordering::Relaxed) {
            self.log.write(
                "models",
                LogLevel::Warn,
                &format!("{} does not answer: {cause}", self.provider),
            );
        }
        ModelError {
            cause: Some(cause.to_string()),
            ..ModelError::unreachable(self.away.clone(), &self.provider)
        }
    }

    /// The bearer token every request carries, read once; a Server's token
    /// not minted yet is read again on the next request.
    fn token(&self) -> Option<String> {
        let mut held = self.token.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(token) = held.as_ref() {
            return token.clone();
        }
        let read = match &self.key {
            Key::None => Some(None),
            Key::Inference(root) => crate::hearthd::read_inference_token(root).ok().map(Some),
            Key::Keychain(secrets, account) => secrets.get(account).ok(),
        };
        let token = read.clone().flatten();
        if read.is_some() {
            *held = read;
        }
        token
    }

    /// The headers of a request: the token, the media type of a body, and
    /// the version Anthropic's compatible interface wants on its list of
    /// models.
    fn headers(&self, media_type: Option<&str>) -> Vec<(&'static str, String)> {
        let mut headers = Vec::new();
        if let Some(media_type) = media_type {
            headers.push(("content-type", media_type.to_string()));
        }
        if let Some(token) = self.token() {
            headers.push(("authorization", format!("Bearer {token}")));
        }
        if self.base.starts_with("https://api.anthropic.com") {
            headers.push(("anthropic-version", "2023-06-01".to_string()));
        }
        headers
    }
}

/// What a request carries: a JSON document, the first `length` bytes of a
/// file, sent from disk as the connection takes them, or another request's
/// body with its media type, if it names one, sent as it arrives.
pub enum Payload<'a> {
    Json(&'a Value),
    File {
        file: tokio::fs::File,
        length: u64,
        media_type: &'a str,
    },
    Stream {
        body: Body,
        media_type: Option<&'a str>,
    },
}

/// A request under a path of the endpoint's base URL, with the headers it
/// adds to the endpoint's own and what may end it early: the caller's
/// cancel and a deadline over the whole exchange.
pub struct Call<'a> {
    pub method: Method,
    pub path: &'a str,
    pub body: Option<Payload<'a>>,
    pub headers: Vec<(&'static str, String)>,
    pub cancel: Option<&'a CancellationToken>,
    pub deadline: Option<Duration>,
}

impl<'a> Call<'a> {
    pub fn get(path: &'a str) -> Call<'a> {
        Call {
            method: Method::GET,
            path,
            body: None,
            headers: Vec::new(),
            cancel: None,
            deadline: None,
        }
    }

    pub fn post(path: &'a str, body: Option<&'a Value>) -> Call<'a> {
        Call {
            method: Method::POST,
            path,
            body: body.map(Payload::Json),
            headers: Vec::new(),
            cancel: None,
            deadline: None,
        }
    }

    pub fn delete(path: &'a str) -> Call<'a> {
        Call {
            method: Method::DELETE,
            path,
            body: None,
            headers: Vec::new(),
            cancel: None,
            deadline: None,
        }
    }

    pub fn put(path: &'a str, body: &'a Value) -> Call<'a> {
        Call {
            method: Method::PUT,
            path,
            body: Some(Payload::Json(body)),
            headers: Vec::new(),
            cancel: None,
            deadline: None,
        }
    }

    /// A POST of the first `length` bytes of a file, as its media type.
    pub fn post_file(
        path: &'a str,
        file: tokio::fs::File,
        length: u64,
        media_type: &'a str,
    ) -> Call<'a> {
        Call {
            method: Method::POST,
            path,
            body: Some(Payload::File {
                file,
                length,
                media_type,
            }),
            headers: Vec::new(),
            cancel: None,
            deadline: None,
        }
    }

    pub fn header(mut self, name: &'static str, value: &str) -> Call<'a> {
        self.headers.push((name, value.to_string()));
        self
    }

    pub fn cancel(mut self, cancel: &'a CancellationToken) -> Call<'a> {
        self.cancel = Some(cancel);
        self
    }

    pub fn deadline(mut self, deadline: Duration) -> Call<'a> {
        self.deadline = Some(deadline);
        self
    }
}

/// One request to a path under the endpoint's base URL. A connection that
/// never opens is the provider being away; a request its caller or its
/// deadline ended reads as cancelled.
pub async fn send(endpoint: &Endpoint, call: Call<'_>) -> Result<Answer, ModelError> {
    let url = format!("{}{}", endpoint.base, call.path);
    let (mut headers, body) = match call.body {
        None => (endpoint.headers(None), None),
        Some(Payload::Json(value)) => (
            endpoint.headers(Some("application/json")),
            Some(value.to_string().into()),
        ),
        Some(Payload::File {
            file,
            length,
            media_type,
        }) => (
            endpoint.headers(Some(media_type)),
            Some(Body::file(file, length)),
        ),
        Some(Payload::Stream { body, media_type }) => (endpoint.headers(media_type), Some(body)),
    };
    headers.extend(call.headers);
    let deadline = call.deadline.map(|d| tokio::time::Instant::now() + d);
    let sending = request(&endpoint.http, call.method, &url, &headers, body);
    match within(deadline, call.cancel, sending).await {
        Err(_) => Err(ModelError::cancelled(&endpoint.provider)),
        Ok(Err(words)) => Err(endpoint.away(&words)),
        Ok(Ok(answer)) => {
            endpoint.logged.store(false, Ordering::Relaxed);
            Ok(answer.under(deadline))
        }
    }
}

/// The words of a whole recording, from the OpenAI route of the
/// endpoint: the WAV goes up as the `file` of a multipart form.
pub async fn transcribe(
    endpoint: &Endpoint,
    model: &str,
    wav: Vec<u8>,
    cancel: &CancellationToken,
) -> Result<String, ModelError> {
    let boundary = format!("hearthscale-{}", toolkit::ids::random_hex(12));
    let mut form = format!(
        "--{boundary}\r\ncontent-disposition: form-data; name=\"model\"\r\n\r\n{model}\r\n\
         --{boundary}\r\ncontent-disposition: form-data; name=\"file\"; filename=\"dictation.wav\"\r\n\
         content-type: audio/wav\r\n\r\n"
    )
    .into_bytes();
    form.extend_from_slice(&wav);
    form.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    let headers = endpoint.headers(Some(&format!("multipart/form-data; boundary={boundary}")));
    let url = format!("{}/audio/transcriptions", endpoint.openai);
    let sending = request(
        &endpoint.http,
        Method::POST,
        &url,
        &headers,
        Some(form.into()),
    );
    let answer = match within(None, Some(cancel), sending).await {
        Err(_) => return Err(ModelError::cancelled(&endpoint.provider)),
        Ok(Err(words)) => return Err(endpoint.away(&words)),
        Ok(Ok(answer)) => answer,
    };
    if !answer.ok() {
        return Err(refusal_of(answer, &endpoint.provider).await);
    }
    let body = body_json(answer, Some(cancel))
        .await
        .map_err(|words| endpoint.away(&words))?;
    body.get("text")
        .and_then(Value::as_str)
        .map(|text| text.trim().to_string())
        .ok_or_else(|| ModelError::unreachable("the answer holds no text", &endpoint.provider))
}

/// A body read as JSON, or the words of what ended it.
pub async fn body_json(
    answer: Answer,
    cancel: Option<&CancellationToken>,
) -> Result<Value, String> {
    let bytes = answer.bytes(cancel).await?;
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

/// The refusal a non-2xx answer states, in the contract's vocabulary
/// where the body names it and from the status otherwise.
pub async fn refusal_of(answer: Answer, provider: &str) -> ModelError {
    refusal(answer, provider, false).await
}

async fn refusal(answer: Answer, provider: &str, sent_tools: bool) -> ModelError {
    let status = answer.status;
    let text = answer
        .bytes(None)
        .await
        .map(|b| String::from_utf8_lossy(&b).into_owned())
        .unwrap_or_default();
    let parsed: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    let (named, message) = parsed.get("error").map(stated).unwrap_or_default();
    let message = message
        .or_else(|| Some(text.trim().to_string()).filter(|t| !t.is_empty()))
        .unwrap_or_else(|| format!("HTTP {status}"));
    let code = named.unwrap_or(match status {
        401 | 403 => "upstream_auth",
        429 => "upstream_rate_limit",
        404 => "model_unknown",
        400 if sent_tools => "tools_unsupported",
        s if s >= 500 => "upstream_unavailable",
        _ => "engine_failed",
    });
    let size = |key: &str| {
        parsed
            .get("error")
            .and_then(|error| error.get(key))
            .and_then(Value::as_u64)
    };
    ModelError {
        overflow: (code == "context_overflow")
            .then(|| {
                Some(Overflow {
                    request: size("requestTokens")?,
                    window: size("contextTokens")?,
                })
            })
            .flatten(),
        ..failure(code, message, provider)
    }
}

/// What an `error` member states: the contract's code where it names one,
/// and its words, from an object's `message` or the member itself.
fn stated(raw: &Value) -> (Option<&'static str>, Option<String>) {
    let error = Some(raw).filter(|r| r.is_object());
    let message = error
        .and_then(|e| e.get("message"))
        .and_then(Value::as_str)
        .filter(|m| !m.is_empty())
        .or_else(|| raw.as_str().filter(|r| !r.is_empty()))
        .map(String::from);
    let named = error
        .and_then(|e| e.get("code"))
        .and_then(Value::as_str)
        .and_then(|code| CONTRACT_CODES.into_iter().find(|c| *c == code));
    (named, message)
}

/// A failure under a code; one whose code names a passing state is worth a
/// retry before any token.
fn failure(code: &'static str, message: String, provider: &str) -> ModelError {
    ModelError {
        transient: matches!(
            code,
            "upstream_unavailable" | "upstream_rate_limit" | "no_capacity" | "engine_failed"
        ),
        ..ModelError::new(code, message, provider)
    }
}

/// What the idle deadline weighs beside a stream's own frames: a Server
/// that loads a model sends nothing until the load ends, under its own load
/// limit, and a request that waits for the engine behind other requests on
/// the same model sends nothing while they are served.
#[derive(Default)]
pub struct Hold {
    /// The rows the Server reports loading.
    loads: Mutex<HashSet<String>>,
    /// When a stream last received a frame, per model.
    beats: Mutex<HashMap<String, Instant>>,
    moved: watch::Sender<()>,
}

impl Hold {
    /// Whether a load is under way.
    fn held(&self) -> bool {
        !self
            .loads
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .is_empty()
    }

    /// Records whether a row is loading; a change wakes every stream.
    pub fn loading(&self, model: &str, loading: bool) {
        let mut loads = self.loads.lock().unwrap_or_else(|e| e.into_inner());
        let changed = if loading {
            loads.insert(model.to_string())
        } else {
            loads.remove(model)
        };
        drop(loads);
        if changed {
            self.moved.send_replace(());
        }
    }

    /// Forgets every load, as a link that dropped does.
    pub fn clear(&self) {
        self.loads.lock().unwrap_or_else(|e| e.into_inner()).clear();
        self.moved.send_replace(());
    }

    fn beat(&self, model: &str) {
        self.beats
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(model.to_string(), Instant::now());
    }

    fn recent(&self, model: &str) -> bool {
        self.beats
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(model)
            .is_some_and(|at| at.elapsed() < IDLE_DEADLINE)
    }
}

/// Why a stream ended before its answer did.
enum Ended {
    Cancelled,
    Stalled,
}

/// The idle deadline of one stream: off while the hold is held, and
/// waiting on while another stream on the same model receives frames.
struct Idle<'a> {
    hold: &'a Hold,
    model: &'a str,
    at: Option<tokio::time::Instant>,
    moved: watch::Receiver<()>,
}

impl<'a> Idle<'a> {
    fn new(hold: &'a Hold, model: &'a str) -> Idle<'a> {
        let mut idle = Idle {
            hold,
            model,
            at: None,
            moved: hold.moved.subscribe(),
        };
        idle.arm();
        idle
    }

    fn arm(&mut self) {
        self.at = (!self.hold.held()).then(|| tokio::time::Instant::now() + IDLE_DEADLINE);
    }

    /// Runs a step of the stream under the deadline and the cancel.
    async fn run<F: Future>(
        &mut self,
        cancel: &CancellationToken,
        step: F,
    ) -> Result<F::Output, Ended> {
        let mut step = pin!(step);
        loop {
            let at = self.at;
            tokio::select! {
                out = &mut step => return Ok(out),
                () = cancel.cancelled() => return Err(Ended::Cancelled),
                () = async {
                    match at {
                        Some(at) => tokio::time::sleep_until(at).await,
                        None => std::future::pending().await,
                    }
                } => {
                    if self.hold.recent(self.model) {
                        self.arm();
                    } else {
                        return Err(Ended::Stalled);
                    }
                }
                _ = self.moved.changed() => self.arm(),
            }
        }
    }
}

/// A stream that received no frame for the deadline, while no other stream
/// on its model did: the engine does no work for it. Trying again only
/// queues behind the same engine.
fn stalled(provider: &str) -> ModelError {
    ModelError::new(
        "upstream_unavailable",
        "the inference machine stopped responding",
        provider,
    )
}

fn ended(why: Ended, provider: &str) -> ModelError {
    match why {
        Ended::Cancelled => ModelError::cancelled(provider),
        Ended::Stalled => stalled(provider),
    }
}

/// The JSON payloads of a server-sent event stream: split on blank lines,
/// each `data:` line one payload, ending at `[DONE]`. A line ends with
/// CRLF, LF or CR.
#[derive(Default)]
pub struct SseFrames {
    /// The stream so far, each line end as LF.
    buffer: Vec<u8>,
    /// Whether the last byte was a CR, whose LF may come next.
    after_cr: bool,
    done: bool,
}

impl SseFrames {
    /// Adds bytes and answers every payload they complete; `done` is set
    /// once `[DONE]` arrives.
    pub fn feed(&mut self, chunk: &[u8]) -> Result<Vec<Value>, String> {
        for &byte in chunk {
            match byte {
                b'\n' if self.after_cr => {}
                b'\r' => self.buffer.push(b'\n'),
                _ => self.buffer.push(byte),
            }
            self.after_cr = byte == b'\r';
        }
        let mut out = Vec::new();
        while !self.done {
            let Some(cut) = self.buffer.windows(2).position(|w| w == b"\n\n") else {
                break;
            };
            let event: Vec<u8> = self.buffer.drain(..cut + 2).collect();
            let text = String::from_utf8_lossy(&event[..cut]);
            for line in text.split('\n') {
                let Some(data) = line.strip_prefix("data:") else {
                    continue;
                };
                let data = data.trim();
                if data == "[DONE]" {
                    self.done = true;
                    break;
                }
                if !data.is_empty() {
                    out.push(serde_json::from_str(data).map_err(|e| e.to_string())?);
                }
            }
        }
        Ok(out)
    }

    pub fn done(&self) -> bool {
        self.done
    }
}

/// Whether a JSON value is one JavaScript treats as true.
pub fn truthy(value: Option<&Value>) -> bool {
    match value {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|f| f != 0.0),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// A non-empty list, as `value?.length` reads one.
fn listed(value: Option<&Value>) -> Option<&Vec<Value>> {
    value.and_then(Value::as_array).filter(|a| !a.is_empty())
}

/// Copies a field that is present, null included, as JSON keeps it.
fn carry(out: &mut Map<String, Value>, key: &str, value: Option<&Value>) {
    if let Some(value) = value {
        out.insert(key.to_string(), value.clone());
    }
}

/// A picture as a data URL, which is how an image part reaches a runtime
/// that holds no asset.
pub fn data_url(bytes: &[u8], media_type: &str) -> String {
    format!(
        "data:{media_type};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    )
}

/// A message as the runtime reads it: an image part as its URL.
fn wire_message(message: &Value) -> Value {
    let mut out = Map::new();
    carry(&mut out, "role", message.get("role"));
    let content = match message.get("content") {
        Some(Value::Array(parts)) => Value::Array(
            parts
                .iter()
                .map(|part| {
                    if part.get("type").and_then(Value::as_str) == Some("text") {
                        let mut text = Map::new();
                        text.insert("type".into(), json!("text"));
                        carry(&mut text, "text", part.get("text"));
                        Value::Object(text)
                    } else {
                        let mut url = Map::new();
                        carry(&mut url, "url", part.get("url"));
                        json!({ "type": "image_url", "image_url": url })
                    }
                })
                .collect(),
        ),
        other => other.cloned().unwrap_or(Value::Null),
    };
    out.insert("content".into(), content);
    if let Some(calls) = listed(message.get("toolCalls")) {
        let calls: Vec<Value> = calls
            .iter()
            .map(|call| {
                let mut function = Map::new();
                carry(&mut function, "name", call.get("name"));
                carry(&mut function, "arguments", call.get("arguments"));
                let mut wire = Map::new();
                carry(&mut wire, "id", call.get("id"));
                wire.insert("type".into(), json!("function"));
                wire.insert("function".into(), Value::Object(function));
                Value::Object(wire)
            })
            .collect();
        out.insert("tool_calls".into(), Value::Array(calls));
    }
    if truthy(message.get("toolCallId")) {
        carry(&mut out, "tool_call_id", message.get("toolCallId"));
    }
    carry(&mut out, REASONING, message.get("reasoning"));
    Value::Object(out)
}

/// Each completion option by its name on the request and on the wire.
const OPTION_FIELDS: [(&str, &str); 7] = [
    ("logprobs", "logprobs"),
    ("topLogprobs", "top_logprobs"),
    ("topK", "top_k"),
    ("minP", "min_p"),
    ("grammar", "grammar"),
    ("stop", "stop"),
    ("seed", "seed"),
];

/// The body of `/chat/completions` for a checked completion request whose
/// image parts already carry their URLs. A repeatable request takes a
/// fixed seed, the request's own where it names one, and on a Hearthscale
/// Server no prompt cache, since an engine that reads part of a prompt from
/// its cache may compute other numbers. The thinking level goes to a
/// Hearthscale Server by Hearthscale's word, and to any other provider by
/// OpenAI's, which names Max `xhigh`.
fn to_wire(request: &Value, model: &str, hearthd: bool, priority: Priority) -> Value {
    let mut out = Map::new();
    out.insert("model".into(), json!(model));
    out.insert("stream".into(), json!(true));
    out.insert("stream_options".into(), json!({ "include_usage": true }));
    if hearthd {
        out.insert("return_progress".into(), json!(true));
        out.insert("priority".into(), json!(priority.as_str()));
        carry(&mut out, "context_tokens", request.get("context"));
    }
    if truthy(request.get("repeatable")) {
        out.insert("seed".into(), json!(0));
        if hearthd {
            out.insert("cache_prompt".into(), json!(false));
        }
    }
    let options = request.get("options");
    for (field, wire) in OPTION_FIELDS {
        carry(&mut out, wire, options.and_then(|o| o.get(field)));
    }
    let messages: Vec<Value> = request
        .get("messages")
        .and_then(Value::as_array)
        .map(|m| m.iter().map(wire_message).collect())
        .unwrap_or_default();
    out.insert("messages".into(), Value::Array(messages));
    let sampling = request.get("sampling");
    carry(
        &mut out,
        "max_tokens",
        sampling.and_then(|s| s.get("maxTokens")),
    );
    carry(
        &mut out,
        "temperature",
        sampling.and_then(|s| s.get("temperature")),
    );
    carry(&mut out, "top_p", sampling.and_then(|s| s.get("topP")));
    if let Some(level) = request.get("reasoning").and_then(Value::as_str) {
        let word = if !hearthd && level == "max" {
            "xhigh"
        } else {
            level
        };
        out.insert("reasoning_effort".into(), json!(word));
    }
    if let Some(format) = request.get("format").filter(|f| truthy(Some(f))) {
        let name = format
            .get("name")
            .filter(|n| !n.is_null())
            .cloned()
            .unwrap_or_else(|| json!("answer"));
        let mut schema = Map::new();
        schema.insert("name".into(), name);
        carry(&mut schema, "schema", format.get("schema"));
        out.insert(
            "response_format".into(),
            json!({ "type": "json_schema", "json_schema": schema }),
        );
    }
    if let Some(tools) = listed(request.get("tools")) {
        let tools: Vec<Value> = tools
            .iter()
            .map(|tool| {
                let mut function = Map::new();
                carry(&mut function, "name", tool.get("name"));
                carry(&mut function, "description", tool.get("description"));
                carry(&mut function, "parameters", tool.get("parameters"));
                json!({ "type": "function", "function": function })
            })
            .collect();
        out.insert("tools".into(), Value::Array(tools));
    }
    Value::Object(out)
}

/// The text a reasoning delta carries: a think tag a server's parser
/// leaves in the reasoning stream is markup, not reasoning.
fn reasoning_text(delta: &Value) -> Option<String> {
    let stated = delta
        .get("reasoning_content")
        .filter(|r| !r.is_null())
        .or_else(|| delta.get("reasoning").filter(|r| !r.is_null()))?;
    let text = stated
        .as_str()?
        .replace("<think>", "")
        .replace("</think>", "");
    (!text.is_empty()).then_some(text)
}

/// The tokens a choice's `logprobs` states, each with the alternatives it
/// lists; none where it states none.
fn token_logprobs(stated: &Value) -> Option<Vec<TokenLogprob>> {
    let one = |token: &Value| {
        Some((
            token.get("token")?.as_str()?.to_string(),
            JsNumber(token.get("logprob")?.as_f64()?),
        ))
    };
    let tokens: Vec<TokenLogprob> = stated
        .get("content")
        .and_then(Value::as_array)?
        .iter()
        .filter_map(|token| {
            let (text, logprob) = one(token)?;
            let top = token
                .get("top_logprobs")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|other| {
                    let (token, logprob) = one(other)?;
                    Some(TokenAlternative { token, logprob })
                })
                .collect();
            Some(TokenLogprob {
                token: text,
                logprob,
                top,
            })
        })
        .collect();
    (!tokens.is_empty()).then_some(tokens)
}

fn finish_reason(wire: &str) -> CompletionStop {
    match wire {
        "length" => CompletionStop::Length,
        "tool_calls" => CompletionStop::ToolCalls,
        _ => CompletionStop::EndTurn,
    }
}

fn whole(value: Option<&Value>) -> u64 {
    value.and_then(Value::as_f64).map_or(0, |n| n as u64)
}

/// How far the engine has read a request's prompt, as it reports it.
pub type Progress<'a> = &'a (dyn Fn(PromptProgress) + Send + Sync);

/// Streams one completion of a checked request into `out`, ending with
/// the `done` frame, and how far the engine has read its prompt into
/// `progress`. An event that states an `error` ends the stream with that
/// failure, and a stream that ends with neither `[DONE]` nor a choice's
/// `finish_reason` was cut and fails. The idle deadline is off while the
/// hold is held, and waits on while another stream on the same model
/// receives frames. Answers how long after the request the first fragment
/// of the reply came, text, reasoning or a call; none for a reply with none.
#[allow(clippy::too_many_arguments)]
pub async fn stream_chat(
    endpoint: &Endpoint,
    request: &Value,
    model: &str,
    cancel: &CancellationToken,
    hold: &Hold,
    out: &mpsc::Sender<CompletionDelta>,
    progress: Option<Progress<'_>>,
    priority: Priority,
) -> Result<Option<Duration>, ModelError> {
    let provider = endpoint.provider.as_str();
    let sent_tools = listed(request.get("tools")).is_some();
    // A provider may state token probabilities the request did not ask
    // for, such as a Server whose model settings turn them on; they reach
    // only a request that asks.
    let asked_logprobs = request
        .get("options")
        .and_then(|o| o.get("logprobs"))
        .and_then(Value::as_bool)
        == Some(true);
    let mut idle = Idle::new(hold, model);
    let url = format!("{}/chat/completions", endpoint.openai);
    let headers = endpoint.headers(Some("application/json"));
    let (answer, sent) = loop {
        let mut body = to_wire(request, model, endpoint.hearthd, priority);
        endpoint.fit(model, &mut body);
        let sent = Instant::now();
        let sending = net::http::request(
            &endpoint.http,
            Method::POST,
            &url,
            &headers,
            Some(body.to_string().into()),
        );
        let answer = match idle.run(cancel, sending).await {
            Err(why) => return Err(ended(why, provider)),
            Ok(Err(words)) => return Err(endpoint.away(&words)),
            Ok(Ok(answer)) => answer,
        };
        if answer.ok() {
            break (answer, sent);
        }
        let status = answer.status;
        let error = refusal(answer, provider, sent_tools).await;
        if status != 400 || !endpoint.learn(model, &error.message, &body) {
            return Err(error);
        }
    };

    let mut calls: BTreeMap<u64, ToolCall> = BTreeMap::new();
    let mut usage: Option<Usage> = None;
    let mut stop: Option<CompletionStop> = None;
    let mut first: Option<Duration> = None;
    let mut frames = SseFrames::default();
    let mut body = answer.body;
    while !frames.done() {
        let chunk = match idle.run(cancel, body.frame()).await {
            Err(why) => return Err(ended(why, provider)),
            Ok(None) => break,
            Ok(Some(Err(e))) => return Err(endpoint.away(&transport_words(&e))),
            Ok(Some(Ok(frame))) => match frame.into_data() {
                Ok(chunk) => chunk,
                Err(_) => continue,
            },
        };
        let parsed = frames
            .feed(&chunk)
            .map_err(|words| ModelError::new("upstream_unavailable", words, provider))?;
        for frame in parsed {
            if let Some(raw) = frame.get("error").filter(|raw| !raw.is_null()) {
                let (named, message) = stated(raw);
                let message = message.unwrap_or_else(|| raw.to_string());
                return Err(failure(named.unwrap_or("engine_failed"), message, provider));
            }
            hold.beat(model);
            idle.arm();
            if let (Some(progress), Some(read)) = (progress, frame.get("prompt_progress")) {
                progress(PromptProgress {
                    processed: whole(read.get("processed")),
                    total: whole(read.get("total")),
                    cache: whole(read.get("cache")),
                });
            }
            if let Some(stated) = frame.get("usage").filter(|u| truthy(Some(u))) {
                usage = Some(Usage {
                    input: whole(stated.get("prompt_tokens")),
                    output: whole(stated.get("completion_tokens")),
                    reasoning: stated
                        .get("completion_tokens_details")
                        .and_then(|d| d.get("reasoning_tokens"))
                        .and_then(Value::as_f64)
                        .map(|n| n as u64),
                    estimated: None,
                });
            }
            let choice = frame
                .get("choices")
                .and_then(Value::as_array)
                .and_then(|c| c.first());
            let delta = choice.and_then(|c| c.get("delta"));
            let fragments = delta
                .and_then(|d| d.get("tool_calls"))
                .and_then(Value::as_array)
                .filter(|f| !f.is_empty());
            for fragment in fragments.into_iter().flatten() {
                let index = whole(fragment.get("index"));
                let call = calls.entry(index).or_insert_with(|| ToolCall {
                    id: String::new(),
                    name: String::new(),
                    arguments: String::new(),
                });
                if let Some(id) = fragment
                    .get("id")
                    .and_then(Value::as_str)
                    .filter(|i| !i.is_empty())
                {
                    call.id = id.to_string();
                }
                let function = fragment.get("function");
                if let Some(name) = function.and_then(|f| f.get("name")).and_then(Value::as_str) {
                    call.name.push_str(name);
                }
                if let Some(args) = function
                    .and_then(|f| f.get("arguments"))
                    .and_then(Value::as_str)
                {
                    call.arguments.push_str(args);
                }
            }
            let mut tokens = choice
                .filter(|_| asked_logprobs)
                .and_then(|c| c.get("logprobs"))
                .and_then(token_logprobs);
            let content = delta
                .and_then(|d| d.get("content"))
                .and_then(Value::as_str)
                .filter(|t| !t.is_empty());
            let thought = delta.and_then(reasoning_text);
            if first.is_none() && (content.is_some() || thought.is_some() || fragments.is_some()) {
                first = Some(sent.elapsed());
            }
            if let Some(text) = thought {
                let _ = out
                    .send(CompletionDelta::Text {
                        text,
                        reasoning: Some(true),
                        logprobs: content.is_none().then(|| tokens.take()).flatten(),
                    })
                    .await;
            }
            if content.is_some() || tokens.is_some() {
                let _ = out
                    .send(CompletionDelta::Text {
                        text: content.unwrap_or_default().to_string(),
                        reasoning: None,
                        logprobs: tokens,
                    })
                    .await;
            }
            if let Some(reason) = choice
                .and_then(|c| c.get("finish_reason"))
                .and_then(Value::as_str)
                .filter(|r| !r.is_empty())
            {
                stop = Some(finish_reason(reason));
            }
        }
    }
    if !frames.done() && stop.is_none() {
        return Err(ModelError::unreachable(
            "The answer stopped before it finished. Send the request again.",
            provider,
        ));
    }
    let complete: Vec<ToolCall> = calls.into_values().collect();
    let stop = match stop {
        Some(CompletionStop::Length) => CompletionStop::Length,
        _ if !complete.is_empty() => CompletionStop::ToolCalls,
        stated => stated.unwrap_or(CompletionStop::EndTurn),
    };
    let _ = out
        .send(CompletionDelta::Done {
            done: True,
            tool_calls: (!complete.is_empty()).then_some(complete),
            usage,
            stop,
            error: None,
        })
        .await;
    Ok(first)
}
