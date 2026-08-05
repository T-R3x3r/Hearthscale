//! The local inference engine: llama.cpp's `llama-server`, supervised.
//!
//! A sidecar process rather than FFI bindings, decided in
//! `docs/mvp/00-overview.md`: a crash in a 30 GB inference run kills a child
//! process instead of the daemon, llama.cpp upgrades are a file swap, and
//! there are no bindings to maintain against a fast-moving C++ API.
//!
//! Split in two on purpose. [`LlamaClient`] is the HTTP/SSE conversation and
//! can be pointed anywhere, so the streaming and cancellation logic is testable
//! over loopback without a 5 GB model. [`LlamaServer`] owns the child process.

pub mod backend;

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use futures_util::StreamExt;
use serde::Deserialize;
use tokio::process::{Child, Command};
use tokio::sync::oneshot;
use tokio::time::{sleep, timeout, Instant};

use crate::protocol::{ChatMessage, FinishReason, InferenceRequest, ToolSupport, Usage};

#[derive(Debug, thiserror::Error)]
pub enum EngineError {
    #[error("cannot start {binary}: {source}")]
    Spawn { binary: PathBuf, source: std::io::Error },
    #[error("engine binary not found at {0} — run client/core/scripts/fetch-llama-server.sh")]
    BinaryMissing(PathBuf),
    #[error("model weights not found at {0}")]
    ModelMissing(PathBuf),
    #[error("engine did not become healthy within {0:?}")]
    NotHealthy(Duration),
    #[error("engine exited before it was ready")]
    ExitedEarly,
    #[error("engine transport error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("engine answered {status}: {body}")]
    Status { status: u16, body: String },
    #[error("engine sent a response this client cannot read: {0}")]
    Malformed(String),
}

/// How long the engine may produce only invisible output (reasoning, tool-call
/// arguments) before an empty keepalive chunk goes up the wire.
const KEEPALIVE_AFTER: Duration = Duration::from_secs(10);

/// How a generation ended, in the terms the wire protocol uses.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Completion {
    pub finish_reason: FinishReason,
    pub usage: Option<Usage>,
}

/// One tool invocation the model asked for, reassembled from the stream.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    /// Raw JSON text, exactly as the model wrote it — parsing (and refusing
    /// to parse) is the agent loop's job, so a malformed call can be answered
    /// with a message instead of an error.
    pub arguments: String,
}

/// What one streamed completion produced beyond its text.
#[derive(Debug, Clone, PartialEq)]
pub struct StreamOutcome {
    pub finish_reason: FinishReason,
    pub usage: Option<Usage>,
    pub tool_calls: Vec<ToolCall>,
}

/// The OpenAI-compatible half of `llama-server`.
#[derive(Debug, Clone)]
pub struct LlamaClient {
    base_url: String,
    http: reqwest::Client,
}

impl LlamaClient {
    pub fn new(base_url: impl Into<String>) -> Self {
        Self {
            base_url: base_url.into().trim_end_matches('/').to_owned(),
            // No timeout: a long answer on a busy Mac legitimately takes
            // minutes. The broker's 120 s request timeout and the caller's
            // cancel channel are the two bounds that matter, and both are
            // above this layer.
            http: reqwest::Client::new(),
        }
    }

    pub fn base_url(&self) -> &str {
        &self.base_url
    }

    /// True once the model is loaded and the server will accept work.
    pub async fn is_healthy(&self) -> bool {
        match self.http.get(format!("{}/health", self.base_url)).send().await {
            Ok(response) => response.status().is_success(),
            Err(_) => false,
        }
    }

    /// Stream one plain chat completion, forwarding each delta as it arrives.
    pub async fn stream_chat(
        &self,
        request: &InferenceRequest,
        cancel: &mut oneshot::Receiver<()>,
        on_delta: &mut (dyn FnMut(String) + Send),
    ) -> Result<Completion, EngineError> {
        let outcome = self.stream_completion(&build_request(request), cancel, on_delta).await?;
        Ok(Completion { finish_reason: outcome.finish_reason, usage: outcome.usage })
    }

    /// Stream one completion from an already-built request body, reassembling
    /// any tool calls the model streams. The agent loop builds its own bodies
    /// — its transcript carries tool messages that never cross the wire.
    ///
    /// `cancel` firing drops the HTTP response, which closes the connection;
    /// `llama-server` stops generating when its client goes away, so this
    /// actually frees the GPU rather than just abandoning the output. Taken
    /// by `&mut` so the loop can reuse one receiver across iterations.
    pub async fn stream_completion(
        &self,
        body: &serde_json::Value,
        cancel: &mut oneshot::Receiver<()>,
        on_delta: &mut (dyn FnMut(String) + Send),
    ) -> Result<StreamOutcome, EngineError> {
        let response = self
            .http
            .post(format!("{}/v1/chat/completions", self.base_url))
            .json(body)
            .send()
            .await?;

        let status = response.status();
        if !status.is_success() {
            let body = response.text().await.unwrap_or_default();
            return Err(EngineError::Status { status: status.as_u16(), body });
        }

        let mut stream = response.bytes_stream();
        let mut pending = Vec::new();
        let mut finish_reason = FinishReason::Stop;
        let mut usage = None;
        let mut calls = ToolCallAccumulator::default();
        let mut last_visible = tokio::time::Instant::now();

        loop {
            tokio::select! {
                // Biased so a cancel that arrives with a chunk already queued
                // still wins — the user pressed stop, and emitting one more
                // token after that is exactly what they asked not to happen.
                biased;

                _ = &mut *cancel => {
                    return Ok(StreamOutcome {
                        finish_reason: FinishReason::Cancelled,
                        usage,
                        tool_calls: Vec::new(),
                    });
                }

                // The engine can be silent for minutes with the request very
                // much alive: prefilling a long prompt sends no events at
                // all, and a reasoning model's thinking streams invisibly as
                // reasoning_content. The broker's idle deadline reads either
                // silence as a dead device, so pass a heartbeat of visible
                // nothing — an empty delta is legal on the wire and invisible
                // in the transcript. A timer branch rather than a check on
                // arriving events, because the prefill case delivers no
                // events to check on.
                _ = tokio::time::sleep_until(last_visible + KEEPALIVE_AFTER) => {
                    on_delta(String::new());
                    last_visible = tokio::time::Instant::now();
                }

                chunk = stream.next() => {
                    let Some(chunk) = chunk else { break };
                    pending.extend_from_slice(&chunk?);

                    // SSE events are separated by a blank line; a chunk
                    // boundary can fall anywhere, including mid-token.
                    while let Some(split) = find_event_boundary(&pending) {
                        let event: Vec<u8> = pending.drain(..split.end).take(split.len).collect();
                        let event = String::from_utf8_lossy(&event).into_owned();

                        match parse_event(&event)? {
                            Event::Done => {
                                return Ok(StreamOutcome {
                                    finish_reason,
                                    usage,
                                    tool_calls: calls.finish(),
                                });
                            }
                            Event::Delta { content, reason, usage: reported, tool_calls } => {
                                // Only visible content re-arms the keepalive
                                // timer above; invisible deltas (reasoning,
                                // tool-call arguments) leave it running.
                                if let Some(content) = content.filter(|c| !c.is_empty()) {
                                    on_delta(content);
                                    last_visible = tokio::time::Instant::now();
                                }
                                for fragment in tool_calls {
                                    calls.push(fragment);
                                }
                                if let Some(reason) = reason {
                                    finish_reason = reason;
                                }
                                if reported.is_some() {
                                    usage = reported;
                                }
                            }
                            Event::Ignored => {}
                        }
                    }
                }
            }
        }

        // The stream ended without `[DONE]` — llama-server was killed or the
        // connection dropped. Whatever was emitted is still valid output, so
        // report it as finished rather than discarding a whole answer.
        Ok(StreamOutcome { finish_reason, usage, tool_calls: calls.finish() })
    }

    /// Whether the loaded model can drive the agent loop — asked of the
    /// engine, not guessed from the catalog. `/props` reports the chat
    /// template actually in memory; a template that formats tool calls is
    /// ground truth that the model was trained to make them.
    pub async fn tool_support(&self) -> ToolSupport {
        let props = match self.http.get(format!("{}/props", self.base_url)).send().await {
            Ok(response) => response.json::<EngineProps>().await.unwrap_or_default(),
            Err(_) => return ToolSupport::None,
        };
        detect_tool_support(&props)
    }
}

/// The subset of `GET /props` this crate reads.
#[derive(Debug, Default, Deserialize)]
pub struct EngineProps {
    #[serde(default)]
    chat_template: Option<String>,
    /// Present only when the model ships a separate tool-use template.
    #[serde(default)]
    chat_template_tool_use: Option<String>,
}

/// Native means the template itself speaks tool calls; generic means the
/// engine's fallback handler will inject and parse them — it works, but costs
/// more tokens and is less reliable, and the composer reports it as its own
/// state rather than folding it into a boolean.
fn detect_tool_support(props: &EngineProps) -> ToolSupport {
    if props.chat_template_tool_use.is_some() {
        return ToolSupport::Native;
    }
    match props.chat_template.as_deref() {
        Some(template) if template.contains("tool_call") || template.contains("tools") => {
            ToolSupport::Native
        }
        Some(_) => ToolSupport::Generic,
        None => ToolSupport::None,
    }
}

/// Reassembles streamed tool-call fragments, which arrive as deltas keyed by
/// index: the first fragment carries the id and name, later ones append to
/// the arguments text.
#[derive(Default)]
struct ToolCallAccumulator {
    calls: Vec<ToolCall>,
}

impl ToolCallAccumulator {
    fn push(&mut self, fragment: ToolCallDelta) {
        let index = fragment.index.unwrap_or(self.calls.len().saturating_sub(1));
        while self.calls.len() <= index {
            self.calls.push(ToolCall {
                id: String::new(),
                name: String::new(),
                arguments: String::new(),
            });
        }
        let call = &mut self.calls[index];
        if let Some(id) = fragment.id {
            call.id = id;
        }
        if let Some(name) = fragment.function.name {
            call.name = name;
        }
        if let Some(arguments) = fragment.function.arguments {
            call.arguments.push_str(&arguments);
        }
    }

    fn finish(self) -> Vec<ToolCall> {
        self.calls.into_iter().filter(|call| !call.name.is_empty()).collect()
    }
}

fn build_request(request: &InferenceRequest) -> serde_json::Value {
    let messages: Vec<serde_json::Value> = request
        .messages
        .iter()
        .map(|ChatMessage { role, content }| {
            serde_json::json!({
                "role": serde_json::to_value(role).expect("role serialises"),
                "content": content,
            })
        })
        .collect();

    let mut body = serde_json::json!({
        "model": request.model,
        "messages": messages,
        "stream": true,
        // Without this the final chunk carries no token counts, and
        // `inference.done.usage` would always be absent.
        "stream_options": { "include_usage": true },
    });

    if let Some(params) = request.params {
        let map = body.as_object_mut().expect("just built as an object");
        if let Some(temperature) = params.temperature {
            map.insert("temperature".into(), serde_json::json!(temperature));
        }
        if let Some(top_p) = params.top_p {
            map.insert("top_p".into(), serde_json::json!(top_p));
        }
        if let Some(max_tokens) = params.max_tokens {
            map.insert("max_tokens".into(), serde_json::json!(max_tokens));
        }
    }

    body
}

struct Boundary {
    /// Bytes to drain, including the separator.
    end: usize,
    /// Bytes of actual event text, excluding the separator.
    len: usize,
}

/// Accepts both `\n\n` and `\r\n\r\n`; the spec allows either and proxies
/// rewrite line endings.
fn find_event_boundary(buffer: &[u8]) -> Option<Boundary> {
    if let Some(index) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
        return Some(Boundary { end: index + 4, len: index });
    }
    buffer
        .windows(2)
        .position(|w| w == b"\n\n")
        .map(|index| Boundary { end: index + 2, len: index })
}

enum Event {
    Delta {
        content: Option<String>,
        reason: Option<FinishReason>,
        usage: Option<Usage>,
        tool_calls: Vec<ToolCallDelta>,
    },
    Done,
    /// Comments (`: ping`) and anything without a `data:` line.
    Ignored,
}

#[derive(Deserialize)]
struct ChunkBody {
    #[serde(default)]
    choices: Vec<ChunkChoice>,
    #[serde(default)]
    usage: Option<ChunkUsage>,
}

#[derive(Deserialize)]
struct ChunkChoice {
    #[serde(default)]
    delta: ChunkDelta,
    #[serde(default)]
    finish_reason: Option<String>,
}

#[derive(Deserialize, Default)]
struct ChunkDelta {
    #[serde(default)]
    content: Option<String>,
    #[serde(default)]
    tool_calls: Vec<ToolCallDelta>,
}

#[derive(Debug, Deserialize)]
struct ToolCallDelta {
    #[serde(default)]
    index: Option<usize>,
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    function: ToolCallFunctionDelta,
}

#[derive(Debug, Default, Deserialize)]
struct ToolCallFunctionDelta {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    arguments: Option<String>,
}

#[derive(Deserialize)]
struct ChunkUsage {
    prompt_tokens: u32,
    completion_tokens: u32,
}

fn parse_event(event: &str) -> Result<Event, EngineError> {
    let Some(data) = event.lines().find_map(|line| line.strip_prefix("data:")) else {
        return Ok(Event::Ignored);
    };
    let data = data.trim();

    if data == "[DONE]" {
        return Ok(Event::Done);
    }
    if data.is_empty() {
        return Ok(Event::Ignored);
    }

    let body: ChunkBody = serde_json::from_str(data)
        .map_err(|err| EngineError::Malformed(format!("{err}: {data}")))?;

    let choice = body.choices.into_iter().next();
    let reason = choice.as_ref().and_then(|c| c.finish_reason.as_deref()).map(|reason| {
        match reason {
            "length" => FinishReason::Length,
            // llama-server says "stop" for a normal end and "tool_calls" when
            // the model asked for tools — the calls themselves signal that;
            // anything else it invents is closer to "stop" than to an error,
            // and the protocol has no other non-cancelled option.
            _ => FinishReason::Stop,
        }
    });

    let (content, tool_calls) = match choice {
        Some(c) => (c.delta.content, c.delta.tool_calls),
        None => (None, Vec::new()),
    };
    Ok(Event::Delta {
        content,
        reason,
        tool_calls,
        usage: body.usage.map(|u| Usage {
            prompt_tokens: u.prompt_tokens,
            completion_tokens: u.completion_tokens,
        }),
    })
}

/// How to launch the sidecar.
#[derive(Debug, Clone)]
pub struct EngineConfig {
    pub binary: PathBuf,
    pub model_path: PathBuf,
    pub context_length: u32,
    /// `None` picks a free loopback port.
    pub port: Option<u16>,
    /// How long to wait for the model to load. Cold-loading 9 GB of weights
    /// from a spinning-up SSD is slow the first time.
    pub startup_timeout: Duration,
    /// Layers offloaded to the GPU. `Some(n)` passes the number through;
    /// `None` passes `auto`, letting llama.cpp's own fit logic size the
    /// offload against the device's actual free memory. The default,
    /// `Some(999)`, is higher than any real layer count — the documented way
    /// to say "all of them" — and is always right on Apple Silicon's unified
    /// memory. Windows GPU backends use `None`: benchmarked on a 10 GB RTX
    /// 3080 with the 14B model, `auto` holds 769 tok/s of prompt processing
    /// at 9k context where a forced full offload collapses to 84 tok/s in
    /// driver paging (docs/mvp/05-windows-client.md decision 2).
    pub gpu_layers: Option<u32>,
}

impl EngineConfig {
    pub fn new(binary: impl Into<PathBuf>, model_path: impl Into<PathBuf>) -> Self {
        Self {
            binary: binary.into(),
            model_path: model_path.into(),
            context_length: 32_768,
            port: None,
            startup_timeout: Duration::from_secs(180),
            gpu_layers: Some(999),
        }
    }
}

/// A running `llama-server`.
#[derive(Debug)]
pub struct LlamaServer {
    child: Child,
    client: LlamaClient,
    port: u16,
    /// Kernel-enforced backstop: the engine sits in a kill-on-close job
    /// object, so however this process dies — including `taskkill /F`, the
    /// `SIGKILL` analogue no handler sees — the job's last handle closes and
    /// takes the engine with it. §8.19 made structural rather than swept.
    #[cfg(windows)]
    _job: Option<KillOnCloseJob>,
}

impl LlamaServer {
    /// Spawn and wait until the model is loaded.
    pub async fn start(config: &EngineConfig) -> Result<Self, EngineError> {
        if !config.binary.exists() {
            return Err(EngineError::BinaryMissing(config.binary.clone()));
        }
        if !config.model_path.exists() {
            return Err(EngineError::ModelMissing(config.model_path.clone()));
        }

        let port = match config.port {
            Some(port) => port,
            None => free_port()
                .map_err(|source| EngineError::Spawn { binary: config.binary.clone(), source })?,
        };

        let mut command = Command::new(&config.binary);
        command
            .arg("--model")
            .arg(&config.model_path)
            // Loopback only. This is an inference server on a home network;
            // binding 0.0.0.0 would expose it to every device on the LAN, and
            // the whole point of the broker is that nothing needs to be
            // reachable from outside.
            .arg("--host")
            .arg("127.0.0.1")
            .arg("--port")
            .arg(port.to_string())
            .arg("--ctx-size")
            .arg(config.context_length.to_string())
            // See `EngineConfig::gpu_layers` for what the value means per
            // platform.
            .arg("--n-gpu-layers")
            .arg(match config.gpu_layers {
                Some(layers) => layers.to_string(),
                None => "auto".to_owned(),
            })
            // Templating from the model's own GGUF, which is what tool-call
            // conversion rides on. Default-on in current builds; pinned so an
            // engine swap cannot silently turn tool calls into plain text —
            // a failure indistinguishable from "the model is too weak"
            // (docs/mvp/06-agent-harness.md §3).
            .arg("--jinja")
            // KV-cache reuse past an exact prefix match. Each agent iteration
            // appends to the last one's prompt, so this is what makes a loop
            // cost roughly linear prefill instead of quadratic.
            .arg("--cache-reuse")
            .arg("256")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            // A daemon that exits must not leave a multi-gigabyte model
            // resident. This is the backstop for the paths that miss `stop`.
            .kill_on_drop(true);

        // Without this every engine start flashes a console window under the
        // GUI shell.
        #[cfg(windows)]
        command.creation_flags(windows_sys::Win32::System::Threading::CREATE_NO_WINDOW);

        let child = command
            .spawn()
            .map_err(|source| EngineError::Spawn { binary: config.binary.clone(), source })?;

        // Best effort — on failure the pid-file sweep still covers orphans,
        // it just does so at the *next* start instead of immediately.
        #[cfg(windows)]
        let job = KillOnCloseJob::assign(&child);

        let mut server = Self {
            child,
            client: LlamaClient::new(format!("http://127.0.0.1:{port}")),
            port,
            #[cfg(windows)]
            _job: job,
        };

        server.wait_until_healthy(config.startup_timeout).await?;
        Ok(server)
    }

    pub fn client(&self) -> &LlamaClient {
        &self.client
    }

    /// OS pid of the sidecar, once spawned. Used to record it for the
    /// startup sweep — see [`sweep_stale_sidecar`].
    pub fn pid(&self) -> Option<u32> {
        self.child.id()
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    /// Poll `/health` until the model is loaded, giving up at `limit`.
    ///
    /// Checks for an early exit as well: a bad model file makes `llama-server`
    /// die in under a second, and waiting the full three minutes to report
    /// that would be indistinguishable from a slow load.
    async fn wait_until_healthy(&mut self, limit: Duration) -> Result<(), EngineError> {
        let deadline = Instant::now() + limit;

        while Instant::now() < deadline {
            if matches!(self.child.try_wait(), Ok(Some(_))) {
                return Err(EngineError::ExitedEarly);
            }
            if self.client.is_healthy().await {
                return Ok(());
            }
            sleep(Duration::from_millis(250)).await;
        }

        Err(EngineError::NotHealthy(limit))
    }

    /// Still running? Used by the supervisor to decide on a restart.
    pub fn is_running(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    /// Ask it to exit, then make sure it did.
    pub async fn stop(&mut self) {
        let _ = self.child.start_kill();
        // Bounded: a wedged process must not hang daemon shutdown, and
        // `kill_on_drop` still applies once we return.
        let _ = timeout(Duration::from_secs(10), self.child.wait()).await;
    }
}

/// Bind port 0, read what the OS assigned, release it.
///
/// Racy in principle — something else could take the port in the gap — but the
/// alternative is a hard-coded port that collides with whatever the user is
/// already running, which fails far more often in practice.
fn free_port() -> Result<u16, std::io::Error> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0")?;
    let port = listener.local_addr()?.port();
    drop(listener);
    Ok(port)
}

/// `llama-server` with the platform's executable suffix (`.exe` on Windows).
pub fn engine_binary_name() -> String {
    format!("llama-server{}", std::env::consts::EXE_SUFFIX)
}

/// Where the bundled sidecar sits relative to the daemon binary.
pub fn default_binary_path() -> PathBuf {
    // In the Tauri bundle, sidecars live next to the executable in
    // `Contents/MacOS/`. In development, the fetch scripts put it in
    // `client/core/sidecar-bin/`, which the root .gitignore already
    // excludes — the binary is ~30 MB and is never committed.
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf))
        .map(|dir| dir.join(engine_binary_name()))
        .unwrap_or_else(|| PathBuf::from(engine_binary_name()))
}

/// The engine's cage on Windows: a job object with "kill on close" set, whose
/// only handle this daemon holds. Handles close when a process dies — there is
/// no Windows equivalent of an orphan being reparented and living on — so the
/// engine cannot outlive the daemon no matter how the daemon goes.
#[cfg(windows)]
#[derive(Debug)]
struct KillOnCloseJob {
    /// Owned job-object handle, stored as `isize` so the struct is `Send`.
    handle: isize,
}

#[cfg(windows)]
impl KillOnCloseJob {
    /// Put the freshly spawned engine in a kill-on-close job. `None` means the
    /// cage could not be built; the caller logs and relies on the sweep.
    fn assign(child: &Child) -> Option<Self> {
        use windows_sys::Win32::System::JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
            SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        };

        let Some(process) = child.raw_handle() else {
            tracing::warn!("engine already reaped before job assignment");
            return None;
        };

        // SAFETY: plain Win32 calls; `info` outlives the call, and the job
        // handle is owned by the returned struct.
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                tracing::warn!("CreateJobObjectW failed; relying on the pid sweep");
                return None;
            }

            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let set = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const core::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if set == 0 || AssignProcessToJobObject(job, process) == 0 {
                tracing::warn!("job-object setup failed; relying on the pid sweep");
                windows_sys::Win32::Foundation::CloseHandle(job);
                return None;
            }

            Some(Self { handle: job as isize })
        }
    }
}

#[cfg(windows)]
impl Drop for KillOnCloseJob {
    fn drop(&mut self) {
        // Closing the last handle is what pulls the trigger on the job.
        // SAFETY: `handle` is the owned job handle created in `assign`.
        unsafe {
            windows_sys::Win32::Foundation::CloseHandle(
                self.handle as windows_sys::Win32::Foundation::HANDLE,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::{InferenceParams, Role};
    use uuid::Uuid;

    fn request() -> InferenceRequest {
        InferenceRequest {
            request_id: Uuid::nil(),
            model: "qwen3-8b-q4_k_m".into(),
            messages: vec![ChatMessage { role: Role::User, content: "Hi".into() }],
            params: Some(InferenceParams {
                temperature: Some(0.7),
                top_p: Some(0.9),
                max_tokens: Some(64),
            }),
            agent: None,
        }
    }

    #[test]
    fn builds_a_streaming_request_with_usage_enabled() {
        let body = build_request(&request());

        assert_eq!(body["stream"], serde_json::json!(true));
        assert_eq!(body["stream_options"]["include_usage"], serde_json::json!(true));
        assert_eq!(body["messages"][0]["role"], "user");
        assert_eq!(body["temperature"], serde_json::json!(0.7));
        assert_eq!(body["max_tokens"], serde_json::json!(64));
    }

    #[test]
    fn omits_params_that_were_not_asked_for() {
        let mut request = request();
        request.params = None;
        let body = build_request(&request);

        // Sending `"temperature": null` would be llama-server's problem to
        // interpret; sending nothing means "your default", which is correct.
        assert!(body.get("temperature").is_none());
        assert!(body.get("max_tokens").is_none());
    }

    #[test]
    fn parses_a_content_delta() {
        let event = r#"data: {"choices":[{"delta":{"content":"Hel"},"finish_reason":null}]}"#;
        match parse_event(event).unwrap() {
            Event::Delta { content, reason, .. } => {
                assert_eq!(content.as_deref(), Some("Hel"));
                assert!(reason.is_none());
            }
            _ => panic!("expected a delta"),
        }
    }

    #[test]
    fn reads_finish_reason_and_usage_off_the_final_chunks() {
        let event = r#"data: {"choices":[{"delta":{},"finish_reason":"length"}],"usage":{"prompt_tokens":12,"completion_tokens":34}}"#;
        match parse_event(event).unwrap() {
            Event::Delta { reason, usage, .. } => {
                assert_eq!(reason, Some(FinishReason::Length));
                assert_eq!(usage, Some(Usage { prompt_tokens: 12, completion_tokens: 34 }));
            }
            _ => panic!("expected a delta"),
        }
    }

    #[test]
    fn recognises_the_terminator_and_ignores_comments() {
        assert!(matches!(parse_event("data: [DONE]").unwrap(), Event::Done));
        assert!(matches!(parse_event(": keep-alive ping").unwrap(), Event::Ignored));
        assert!(matches!(parse_event("event: message").unwrap(), Event::Ignored));
    }

    #[test]
    fn malformed_json_is_an_error_not_a_panic() {
        assert!(matches!(parse_event("data: {not json"), Err(EngineError::Malformed(_))));
    }

    #[test]
    fn splits_events_on_either_line_ending() {
        let lf = b"data: a\n\ndata: b\n\n";
        let boundary = find_event_boundary(lf).expect("finds the first boundary");
        assert_eq!(&lf[..boundary.len], b"data: a");

        let crlf = b"data: a\r\n\r\ndata: b\r\n\r\n";
        let boundary = find_event_boundary(crlf).expect("finds the first boundary");
        assert_eq!(&crlf[..boundary.len], b"data: a");
    }

    #[test]
    fn a_partial_event_is_not_a_boundary() {
        assert!(find_event_boundary(b"data: {\"choices\":[").is_none());
    }
}

// ---------- Orphan recovery ----------
//
// `kill_on_drop` reaps the sidecar when `LlamaServer` is dropped, and the
// daemon's signal handlers route SIGINT/SIGTERM through `stop()`. Neither can
// help with `SIGKILL`, a panic, or a power cut: the daemon dies without
// unwinding and the child is reparented to launchd, still holding whatever the
// model weighs (`SHORTCUTS.md` §8.19).
//
// So the pid is written down, and the next start cleans up after the last one.

/// Record the running sidecar's pid so a future run can reap it.
pub async fn record_sidecar(path: &Path, pid: u32) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    tokio::fs::write(path, pid.to_string()).await
}

/// Forget the recorded sidecar. Called after a clean stop, so the next start
/// has nothing to sweep.
pub async fn clear_sidecar_record(path: &Path) {
    let _ = tokio::fs::remove_file(path).await;
}

/// Kill a sidecar left behind by a previous run, if there is one.
///
/// Returns the pid it reaped. A recorded pid is **not** trusted on its own:
/// pids are recycled, and killing whatever now happens to hold that number
/// would be far worse than leaking memory. The process is only killed if it
/// still looks like our engine.
pub async fn sweep_stale_sidecar(path: &Path) -> Option<u32> {
    let recorded = tokio::fs::read_to_string(path).await.ok()?;
    let pid: u32 = recorded.trim().parse().ok()?;

    // Never signal ourselves or pid 0/1.
    if pid <= 1 || pid == std::process::id() {
        clear_sidecar_record(path).await;
        return None;
    }

    if !is_llama_server(pid).await {
        clear_sidecar_record(path).await;
        return None;
    }

    let killed = kill_hard(pid);
    clear_sidecar_record(path).await;
    killed.then_some(pid)
}

/// Terminate `pid` without ceremony. Only called after `is_llama_server`
/// confirmed the pid still names our engine.
#[cfg(unix)]
fn kill_hard(pid: u32) -> bool {
    // SAFETY: `pid` has been confirmed to name a live `llama-server`.
    unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) == 0 }
}

#[cfg(windows)]
fn kill_hard(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};

    // SAFETY: plain Win32 calls; the handle is closed on every path.
    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, 0, pid);
        if handle.is_null() {
            return false;
        }
        let ok = TerminateProcess(handle, 1) != 0;
        CloseHandle(handle);
        ok
    }
}

/// Does this pid still name a `llama-server`? Asks `ps` rather than trusting
/// the number, which is the whole point of the check.
#[cfg(unix)]
async fn is_llama_server(pid: u32) -> bool {
    let Ok(output) =
        Command::new("ps").args(["-p", &pid.to_string(), "-o", "args="]).output().await
    else {
        return false;
    };

    if !output.status.success() {
        return false;
    }

    String::from_utf8_lossy(&output.stdout).contains("llama-server")
}

/// The Windows twin asks the kernel for the pid's executable path — stronger
/// than the `ps` args grep, and no subprocess.
#[cfg(windows)]
async fn is_llama_server(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    // SAFETY: plain Win32 calls; the handle is closed on every path and the
    // buffer outlives the query.
    let path = unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return false;
        }
        let mut buffer = [0u16; 1024];
        let mut len = buffer.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut len);
        CloseHandle(handle);
        if ok == 0 {
            return false;
        }
        String::from_utf16_lossy(&buffer[..len as usize])
    };

    std::path::Path::new(&path)
        .file_stem()
        .is_some_and(|stem| stem.to_string_lossy().eq_ignore_ascii_case("llama-server"))
}

#[cfg(test)]
mod sidecar_tests {
    use super::*;

    /// A harmless long-lived process to stand in for "a live pid that is not
    /// our engine". Built from tools present on every install of each OS.
    fn spawn_inert_child() -> std::io::Result<Child> {
        #[cfg(unix)]
        {
            Command::new("sleep").arg("30").stdout(Stdio::null()).spawn()
        }
        #[cfg(windows)]
        {
            // `ping -n 31` ≈ sleep 30 using nothing but built-ins.
            let mut command = Command::new("ping");
            command
                .args(["-n", "31", "127.0.0.1"])
                .stdout(Stdio::null())
                .creation_flags(windows_sys::Win32::System::Threading::CREATE_NO_WINDOW);
            command.spawn()
        }
    }

    #[tokio::test]
    async fn sweeping_nothing_is_harmless() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(sweep_stale_sidecar(&dir.path().join("engine.pid")).await, None);
    }

    #[tokio::test]
    async fn a_recycled_pid_is_not_killed() {
        // The dangerous case: the file names a live process that is not ours.
        // `ps` for our own test binary will not say "llama-server", so the
        // sweep must decline — killing here would take out an innocent process.
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("engine.pid");

        let mut victim = spawn_inert_child().expect("can spawn an inert process");
        let pid = victim.id().expect("spawned process has a pid");
        record_sidecar(&path, pid).await.unwrap();

        assert_eq!(sweep_stale_sidecar(&path).await, None, "must not kill a non-engine process");
        assert!(victim.try_wait().unwrap().is_none(), "the innocent process is still alive");
        assert!(!path.exists(), "the stale record is cleaned up either way");

        let _ = victim.kill().await;
    }

    #[tokio::test]
    async fn refuses_to_signal_itself() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("engine.pid");
        record_sidecar(&path, std::process::id()).await.unwrap();

        assert_eq!(sweep_stale_sidecar(&path).await, None);
    }

    #[tokio::test]
    async fn a_cleared_record_leaves_nothing_to_sweep() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("engine.pid");
        record_sidecar(&path, 12_345).await.unwrap();
        clear_sidecar_record(&path).await;
        assert!(!path.exists());
    }
}
