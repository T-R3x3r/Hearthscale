//! `transcribe.cpp` as a resident engine. Its releases hold libraries and no
//! program, so the Server starts itself as the program, one child per model
//! as with any resident engine: `transcribe-host` loads the library of the
//! selected build and serves the routes `resident.rs` and `streams.rs` already
//! speak: `/ready`, `/v1/audio/transcriptions`, and the realtime socket. A
//! crash in the library or a graphics driver ends only the child.
//!
//! The structs below mirror `include/transcribe.h` of one version of the
//! library. A build states the hash of its header in `contract.json`, and a
//! build of another hash is refused in words by `--check`, which the survey
//! runs.

use std::collections::HashMap;
use std::ffi::{c_char, c_int, c_void, CStr, CString};
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use anyhow::{bail, Context, Result};
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{DefaultBodyLimit, Multipart, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Json;
use libloading::Library;
use serde_json::{json, Value};

use crate::engines::{Compat, EngineSpec, Status, Survey};

/// The family's name in the engine set.
pub const ENGINE: &str = "transcribe.cpp";
/// The first argument that makes the Server this program.
pub const COMMAND: &str = "transcribe-host";
/// The variable that carries the key a request must show.
pub const KEY_VARIABLE: &str = "HEARTHSCALE_ENGINE_KEY";

/// The header of the library the structs below mirror.
const HEADER_HASH: &str = "f99ad4169374b8f3";
const RATE: u32 = 16_000;
/// 20 ms of samples, the stretch an end of speech is measured in.
const FRAME: usize = 320;
const OK: u32 = 0;
const BACKEND_CPU: u32 = 1;
/// How long a build may take to load in the survey.
const CHECK_MOST: std::time::Duration = std::time::Duration::from_secs(60);
const BUSY: &str = "This speech model hears one stream at a time. Try again when the other ends.";

/// The library's file in a build's folder.
pub fn library_file() -> &'static str {
    if cfg!(windows) {
        "transcribe.dll"
    } else if cfg!(target_os = "macos") {
        "libtranscribe.dylib"
    } else {
        "libtranscribe.so"
    }
}

#[repr(C)]
struct LoadParams {
    struct_size: u64,
    backend: u32,
    device: *mut c_void,
    no_mmap: bool,
}

#[repr(C)]
struct RunParams {
    struct_size: u64,
    task: u32,
    timestamps: u32,
    pnc: u32,
    itn: u32,
    diarize: u32,
    language: *const c_char,
    target_language: *const c_char,
    keep_special_tags: bool,
    family: *const c_void,
    spec_k_drafts: i32,
    vocabulary: *const *const c_char,
    n_vocabulary: i32,
    prompt: *const c_char,
    prefix: *const c_char,
}

#[repr(C)]
#[derive(Default)]
struct Update {
    struct_size: u64,
    result_changed: bool,
    is_final: bool,
    revision: i32,
    input_received_ms: i64,
    audio_committed_ms: i64,
    buffered_ms: i64,
    committed_changed: bool,
    tentative_changed: bool,
}

#[repr(C)]
struct Text {
    struct_size: u64,
    full_text: *const c_char,
    full_text_bytes: u64,
    committed_text: *const c_char,
    committed_text_bytes: u64,
    tentative_text: *const c_char,
    tentative_text_bytes: u64,
    raw_tentative_start_bytes: u64,
}

/// The calls of the library, read from it once.
struct Api {
    _library: Library,
    status_string: unsafe extern "C" fn(c_int) -> *const c_char,
    init_backends: unsafe extern "C" fn(*const c_char) -> u32,
    load_params_init: unsafe extern "C" fn(*mut LoadParams),
    model_load_file:
        unsafe extern "C" fn(*const c_char, *const LoadParams, *mut *mut c_void) -> u32,
    session_init: unsafe extern "C" fn(*mut c_void, *const c_void, *mut *mut c_void) -> u32,
    session_free: unsafe extern "C" fn(*mut c_void),
    run_params_init: unsafe extern "C" fn(*mut RunParams),
    run: unsafe extern "C" fn(*mut c_void, *const f32, c_int, *const RunParams) -> u32,
    full_text: unsafe extern "C" fn(*const c_void) -> *const c_char,
    stream_begin: unsafe extern "C" fn(*mut c_void, *const RunParams, *const c_void) -> u32,
    stream_feed: unsafe extern "C" fn(*mut c_void, *const f32, c_int, *mut Update) -> u32,
    stream_finalize: unsafe extern "C" fn(*mut c_void, *mut Update) -> u32,
    stream_update_init: unsafe extern "C" fn(*mut Update),
    stream_text_init: unsafe extern "C" fn(*mut Text),
    stream_get_text: unsafe extern "C" fn(*const c_void, *mut Text) -> u32,
}

impl Api {
    fn load(runtime: &Path) -> Result<Api> {
        let file = runtime.join(library_file());
        // The library's own libraries lie beside it.
        #[cfg(windows)]
        let library = unsafe {
            libloading::os::windows::Library::load_with_flags(
                &file,
                libloading::os::windows::LOAD_WITH_ALTERED_SEARCH_PATH,
            )
        }
        .map(Library::from);
        #[cfg(not(windows))]
        let library = unsafe { Library::new(&file) };
        let library = library.with_context(|| format!("loading {}", file.display()))?;
        macro_rules! call {
            ($name:literal) => {
                *unsafe { library.get($name) }
                    .with_context(|| format!("the library lacks {}", stringify!($name)))?
            };
        }
        Ok(Api {
            status_string: call!(b"transcribe_status_string\0"),
            init_backends: call!(b"transcribe_init_backends\0"),
            load_params_init: call!(b"transcribe_model_load_params_init\0"),
            model_load_file: call!(b"transcribe_model_load_file\0"),
            session_init: call!(b"transcribe_session_init\0"),
            session_free: call!(b"transcribe_session_free\0"),
            run_params_init: call!(b"transcribe_run_params_init\0"),
            run: call!(b"transcribe_run\0"),
            full_text: call!(b"transcribe_full_text\0"),
            stream_begin: call!(b"transcribe_stream_begin\0"),
            stream_feed: call!(b"transcribe_stream_feed\0"),
            stream_finalize: call!(b"transcribe_stream_finalize\0"),
            stream_update_init: call!(b"transcribe_stream_update_init\0"),
            stream_text_init: call!(b"transcribe_stream_text_init\0"),
            stream_get_text: call!(b"transcribe_stream_get_text\0"),
            _library: library,
        })
    }

    fn check(&self, status: u32, what: &str) -> Result<()> {
        if status == OK {
            return Ok(());
        }
        let words = unsafe { CStr::from_ptr((self.status_string)(status as c_int)) };
        bail!("{what}: {}", words.to_string_lossy())
    }
}

/// A model in memory. The library takes one run or one active stream at a time
/// on a model, across its sessions: `compute` keeps the calls apart, and
/// `streaming` keeps out what would overlap a stream between its calls.
struct Engine {
    api: Api,
    model: *mut c_void,
    key: String,
    compute: Mutex<()>,
    streaming: AtomicBool,
}

/// A socket's hold on the model's one active stream.
struct StreamTurn(Arc<Engine>);

impl StreamTurn {
    fn take(engine: &Arc<Engine>) -> Option<StreamTurn> {
        (!engine.streaming.swap(true, Ordering::SeqCst)).then(|| StreamTurn(engine.clone()))
    }
}

impl Drop for StreamTurn {
    fn drop(&mut self) {
        self.0.streaming.store(false, Ordering::SeqCst);
    }
}

// The library's model and sessions are used under `compute`, from any thread.
unsafe impl Send for Engine {}
unsafe impl Sync for Engine {}

/// One session on the model.
struct Session {
    engine: Arc<Engine>,
    raw: *mut c_void,
}

unsafe impl Send for Session {}
unsafe impl Sync for Session {}

impl Session {
    fn open(engine: &Arc<Engine>) -> Result<Session> {
        let mut raw = null_mut();
        let opened = unsafe { (engine.api.session_init)(engine.model, null(), &mut raw) };
        engine.api.check(opened, "the session did not open")?;
        Ok(Session {
            engine: engine.clone(),
            raw,
        })
    }

    fn params(&self, language: Option<&CString>) -> RunParams {
        let mut params: RunParams = unsafe { std::mem::zeroed() };
        unsafe { (self.engine.api.run_params_init)(&mut params) };
        params.language = language.map_or(null(), |language| language.as_ptr());
        params
    }

    fn whole(&self, pcm: &[f32], language: Option<&CString>) -> Result<String> {
        let params = self.params(language);
        let _one = self
            .engine
            .compute
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        anyhow::ensure!(!self.engine.streaming.load(Ordering::SeqCst), BUSY);
        let api = &self.engine.api;
        let run = unsafe { (api.run)(self.raw, pcm.as_ptr(), pcm.len() as c_int, &params) };
        api.check(run, "the transcription failed")?;
        let text = unsafe { (api.full_text)(self.raw) };
        Ok(if text.is_null() {
            String::new()
        } else {
            unsafe { CStr::from_ptr(text) }
                .to_string_lossy()
                .into_owned()
        })
    }

    fn begin(&self, language: Option<&CString>) -> Result<()> {
        let params = self.params(language);
        let _one = self
            .engine
            .compute
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let api = &self.engine.api;
        api.check(
            unsafe { (api.stream_begin)(self.raw, &params, null()) },
            "the stream did not begin",
        )
    }

    /// The stream's words: all of them, and the part that no longer changes.
    fn words(&self) -> Result<(String, String)> {
        let api = &self.engine.api;
        let mut text: Text = unsafe { std::mem::zeroed() };
        unsafe { (api.stream_text_init)(&mut text) };
        api.check(
            unsafe { (api.stream_get_text)(self.raw, &mut text) },
            "the stream's words could not be read",
        )?;
        let read = |at: *const c_char, bytes: u64| {
            if at.is_null() {
                String::new()
            } else {
                let bytes = unsafe { std::slice::from_raw_parts(at.cast::<u8>(), bytes as usize) };
                String::from_utf8_lossy(bytes).into_owned()
            }
        };
        Ok((
            read(text.full_text, text.full_text_bytes),
            read(text.committed_text, text.committed_text_bytes),
        ))
    }

    fn feed(&self, pcm: &[f32]) -> Result<String> {
        let _one = self
            .engine
            .compute
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let api = &self.engine.api;
        let mut update = Update::default();
        unsafe { (api.stream_update_init)(&mut update) };
        api.check(
            unsafe { (api.stream_feed)(self.raw, pcm.as_ptr(), pcm.len() as c_int, &mut update) },
            "the stream did not take the sound",
        )?;
        Ok(self.words()?.1)
    }

    fn finish(&self) -> Result<String> {
        let _one = self
            .engine
            .compute
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let api = &self.engine.api;
        let mut update = Update::default();
        unsafe { (api.stream_update_init)(&mut update) };
        api.check(
            unsafe { (api.stream_finalize)(self.raw, &mut update) },
            "the stream did not end",
        )?;
        Ok(self.words()?.0)
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _one = self
            .engine
            .compute
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        unsafe { (self.engine.api.session_free)(self.raw) };
    }
}

/// Reads the build's stated header hash; a build of another one is refused.
fn check_build(runtime: &Path) -> Result<()> {
    let contract = std::fs::read(runtime.join("contract.json"))
        .context("this build states no contract.json")?;
    let contract: Value = serde_json::from_slice(&contract).context("reading contract.json")?;
    let stated = contract["header_hash"].as_str().unwrap_or_default();
    if stated != HEADER_HASH {
        let version = contract["version"].as_str().unwrap_or("this version");
        bail!("This Server does not read transcribe.cpp {version}. Update the Server, or select another build on the Runtime page.");
    }
    Ok(())
}

/// A build as the engine set's survey reads it: the same check in a child of
/// its own, so a library that crashes as it loads marks only the build.
pub async fn survey(spec: &EngineSpec) -> Survey {
    let unusable = |state, reason: String| Survey {
        status: Status {
            state,
            reason: Some(reason),
        },
        ..Default::default()
    };
    let exe = match std::env::current_exe() {
        Ok(exe) => exe,
        Err(e) => return unusable(Compat::ErrorSurveyingHardware, e.to_string()),
    };
    let runtime = crate::engines::dir(spec);
    if !runtime.join(library_file()).is_file() {
        return Survey::default();
    }
    let mut command = tokio::process::Command::new(exe);
    command
        .args([COMMAND, "--check"])
        .arg(&runtime)
        .current_dir(&runtime);
    crate::supervise::hidden(&mut command);
    command.kill_on_drop(true);
    let checked = tokio::time::timeout(CHECK_MOST, command.output()).await;
    let Ok(checked) = checked else {
        return unusable(
            Compat::MissingLibraries,
            "This build of transcribe.cpp did not load.".to_owned(),
        );
    };
    match checked {
        Ok(output) if output.status.success() => Survey {
            status: Status {
                state: Compat::Compatible,
                reason: None,
            },
            ..Default::default()
        },
        Ok(output) => unusable(
            Compat::MissingLibraries,
            String::from_utf8_lossy(&output.stderr).trim().to_owned(),
        ),
        Err(e) => unusable(Compat::ErrorSurveyingHardware, e.to_string()),
    }
}

/// The samples of a mono 16-bit PCM WAV file at `RATE`.
fn samples_of(wav: &[u8]) -> Result<Vec<f32>> {
    anyhow::ensure!(
        wav.len() > 12 && &wav[..4] == b"RIFF",
        "the sound is not a WAV file"
    );
    let mut at = 12;
    let (mut rate, mut channels, mut bits) = (0u32, 0u16, 0u16);
    while at + 8 <= wav.len() {
        let size = u32::from_le_bytes(wav[at + 4..at + 8].try_into()?) as usize;
        let body = at + 8;
        if &wav[at..at + 4] == b"fmt " && body + 16 <= wav.len() {
            channels = u16::from_le_bytes(wav[body + 2..body + 4].try_into()?);
            rate = u32::from_le_bytes(wav[body + 4..body + 8].try_into()?);
            bits = u16::from_le_bytes(wav[body + 14..body + 16].try_into()?);
        } else if &wav[at..at + 4] == b"data" {
            anyhow::ensure!(
                channels == 1 && bits == 16,
                "the sound is not mono 16-bit PCM"
            );
            let read = pcm_of(&wav[body..(body + size).min(wav.len())]);
            if rate == RATE {
                return Ok(read);
            }
            let step = f64::from(rate) / f64::from(RATE);
            let length = (read.len() as f64 / step) as usize;
            return Ok((0..length)
                .map(|i| {
                    let place = i as f64 * step;
                    let low = place as usize;
                    let high = (low + 1).min(read.len() - 1);
                    let mix = (place - low as f64) as f32;
                    read[low] * (1.0 - mix) + read[high] * mix
                })
                .collect());
        }
        at = body + size + (size & 1);
    }
    bail!("the WAV file holds no sound")
}

fn pcm_of(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(2)
        .map(|pair| f32::from(i16::from_le_bytes([pair[0], pair[1]])) / 32768.0)
        .collect()
}

fn language_of(language: Option<&str>) -> Option<CString> {
    language.and_then(|language| CString::new(language).ok())
}

fn refuse(words: impl std::fmt::Display) -> Response {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "error": { "message": words.to_string() } })),
    )
        .into_response()
}

async fn transcriptions(
    State(engine): State<Arc<Engine>>,
    headers: HeaderMap,
    mut form: Multipart,
) -> Response {
    let shown = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok());
    if shown != Some(&format!("Bearer {}", engine.key)) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let (mut sound, mut language) = (None, None);
    loop {
        let field = match form.next_field().await {
            Ok(Some(field)) => field,
            Ok(None) => break,
            Err(e) => return refuse(e),
        };
        match field.name() {
            Some("file") => match field.bytes().await {
                Ok(bytes) => sound = Some(bytes),
                Err(e) => return refuse(e),
            },
            Some("language") => match field.text().await {
                Ok(text) => language = Some(text),
                Err(e) => return refuse(e),
            },
            _ => {}
        }
    }
    let Some(sound) = sound else {
        return refuse("the request holds no sound");
    };
    let done = tokio::task::spawn_blocking(move || {
        let pcm = samples_of(&sound)?;
        let language = language_of(language.as_deref());
        Session::open(&engine)?.whole(&pcm, language.as_ref())
    })
    .await;
    match done {
        Ok(Ok(text)) => Json(json!({ "text": text })).into_response(),
        Ok(Err(e)) => refuse(format!("{e:#}")),
        Err(e) => refuse(e),
    }
}

async fn send(socket: &mut WebSocket, event: Value) -> bool {
    socket.send(Message::text(event.to_string())).await.is_ok()
}

/// What a stream's speech is measured with.
#[derive(Default)]
struct Hearing {
    /// The quiet that ends a segment, in samples; none where only the end of
    /// the stream ends one.
    pause: Option<usize>,
    quiet: usize,
    /// A frame of this segment held a voice.
    voice: bool,
}

impl Hearing {
    /// Hears sound; answers whether a pause ended the segment.
    fn hear(&mut self, bytes: &[u8]) -> bool {
        let samples: Vec<i16> = bytes
            .chunks_exact(2)
            .map(|pair| i16::from_le_bytes([pair[0], pair[1]]))
            .collect();
        for frame in samples.chunks(FRAME) {
            if crate::streams::loudness(frame) > crate::streams::VOICE_DBFS {
                self.voice = true;
                self.quiet = 0;
            } else {
                self.quiet += frame.len();
            }
        }
        self.voice && self.pause.is_some_and(|pause| self.quiet >= pause)
    }

    /// Starts the next segment; answers whether the last held a voice.
    fn next(&mut self) -> bool {
        self.quiet = 0;
        std::mem::take(&mut self.voice)
    }
}

/// Serves one realtime socket: `session.update` first, then sound, and
/// `input_audio_buffer.commit` at its end.
async fn realtime(engine: Arc<Engine>, mut socket: WebSocket) {
    let session = match Session::open(&engine) {
        Ok(session) => Arc::new(session),
        Err(e) => {
            let event = json!({ "type": "error", "error": { "message": format!("{e:#}") } });
            let _ = send(&mut socket, event).await;
            return;
        }
    };
    let mut language = None;
    let mut hearing = Hearing::default();
    let mut turn = None;
    let mut begun = false;
    let mut told = 0;
    while let Some(Ok(message)) = socket.recv().await {
        let (pcm, commit) = match message {
            Message::Binary(bytes) => (Some(bytes), false),
            Message::Text(text) => {
                let event: Value = serde_json::from_str(&text).unwrap_or_default();
                match event["type"].as_str() {
                    Some("session.update") => {
                        let asked = &event["session"];
                        language = language_of(asked["language"].as_str());
                        hearing.pause = asked["endpointing_ms"]
                            .as_u64()
                            .filter(|quiet| *quiet < 3_600_000)
                            .map(|quiet| quiet as usize * RATE as usize / 1000);
                        continue;
                    }
                    Some("input_audio_buffer.commit") => (None, true),
                    _ => continue,
                }
            }
            Message::Close(_) => break,
            _ => continue,
        };
        let mut end_segment = commit && begun;
        if !begun && pcm.is_some() {
            if turn.is_none() {
                turn = StreamTurn::take(&engine);
            }
            if turn.is_none() {
                let event = json!({ "type": "error", "error": { "message": BUSY } });
                let _ = send(&mut socket, event).await;
                return;
            }
            let (opened, asked) = (session.clone(), language.clone());
            let began = tokio::task::spawn_blocking(move || opened.begin(asked.as_ref())).await;
            if let Ok(Err(e)) = began {
                let event = json!({ "type": "error", "error": { "message": format!("{e:#}") } });
                let _ = send(&mut socket, event).await;
                return;
            }
            begun = true;
        }
        if let Some(bytes) = pcm {
            end_segment = hearing.hear(&bytes);
            let fed = session.clone();
            let samples = pcm_of(&bytes);
            let words = tokio::task::spawn_blocking(move || fed.feed(&samples)).await;
            match words {
                Ok(Ok(words)) => {
                    if hearing.voice && words.len() > told && words.is_char_boundary(told) {
                        let delta = &words[told..];
                        let event = json!({
                            "type": "conversation.item.input_audio_transcription.delta",
                            "delta": delta,
                        });
                        if !send(&mut socket, event).await {
                            return;
                        }
                        told = words.len();
                    }
                }
                Ok(Err(e)) => {
                    let event =
                        json!({ "type": "error", "error": { "message": format!("{e:#}") } });
                    let _ = send(&mut socket, event).await;
                    return;
                }
                Err(_) => return,
            }
        }
        if end_segment {
            let ended = session.clone();
            let words = tokio::task::spawn_blocking(move || ended.finish()).await;
            let Ok(Ok(words)) = words else { return };
            // Models make words of quiet, so a segment with no voice has none.
            let heard = if hearing.next() { words } else { String::new() };
            let event = json!({
                "type": "conversation.item.input_audio_transcription.completed",
                "transcript": heard,
            });
            if !send(&mut socket, event).await {
                return;
            }
            begun = false;
            told = 0;
        }
        if commit
            && !send(
                &mut socket,
                json!({ "type": "input_audio_buffer.committed" }),
            )
            .await
        {
            return;
        }
    }
}

async fn socket(
    State(engine): State<Arc<Engine>>,
    Query(query): Query<HashMap<String, String>>,
    upgrade: WebSocketUpgrade,
) -> Response {
    if query.get("api_key") != Some(&engine.key) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    upgrade.on_upgrade(move |socket| realtime(engine, socket))
}

#[derive(Default)]
struct Arguments {
    runtime: Option<PathBuf>,
    model: Option<PathBuf>,
    port: Option<u16>,
    device: Option<String>,
    check: Option<PathBuf>,
}

fn arguments() -> Result<Arguments> {
    let mut read = Arguments::default();
    let mut args = std::env::args_os().skip(2);
    while let Some(name) = args.next() {
        let value = args.next().context("an option has no value")?;
        match name.to_str() {
            Some("--runtime") => read.runtime = Some(value.into()),
            Some("--model") => read.model = Some(value.into()),
            Some("--port") => read.port = value.to_str().and_then(|p| p.parse().ok()),
            Some("--device") => read.device = value.into_string().ok(),
            Some("--check") => read.check = Some(value.into()),
            _ => bail!("{} is not an option", name.to_string_lossy()),
        }
    }
    Ok(read)
}

fn serve(asked: Arguments) -> Result<()> {
    let runtime = asked.runtime.context("--runtime names the build")?;
    let model = asked.model.context("--model names the weights")?;
    let port = asked.port.context("--port names the port")?;
    let key = std::env::var(KEY_VARIABLE).context("the engine's key is missing")?;
    check_build(&runtime)?;
    let api = Api::load(&runtime)?;
    let folder = CString::new(runtime.to_string_lossy().as_bytes())?;
    api.check(
        unsafe { (api.init_backends)(folder.as_ptr()) },
        "no backend loaded",
    )?;
    let mut params: LoadParams = unsafe { std::mem::zeroed() };
    unsafe { (api.load_params_init)(&mut params) };
    if asked.device.as_deref() == Some("cpu") {
        params.backend = BACKEND_CPU;
    }
    let path = CString::new(model.to_string_lossy().as_bytes())?;
    let mut loaded = null_mut();
    let opened = unsafe { (api.model_load_file)(path.as_ptr(), &params, &mut loaded) };
    api.check(opened, "the model did not load")?;
    let engine = Arc::new(Engine {
        api,
        model: loaded,
        key,
        compute: Mutex::new(()),
        streaming: AtomicBool::new(false),
    });
    let routes = axum::Router::new()
        .route("/ready", get(|| async { Json(json!({ "ready": true })) }))
        .route("/v1/audio/transcriptions", post(transcriptions))
        .route("/v1/audio/transcriptions/realtime", get(socket))
        .layer(DefaultBodyLimit::disable())
        .with_state(engine);
    tokio::runtime::Runtime::new()?.block_on(async move {
        let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
        axum::serve(listener, routes).await?;
        Ok(())
    })
}

/// The program's entry; answers its exit code.
pub fn main() -> i32 {
    let done = arguments().and_then(|asked| match asked.check {
        Some(runtime) => check_build(&runtime).and_then(|()| Api::load(&runtime).map(drop)),
        None => serve(asked),
    });
    match done {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("{e:#}");
            1
        }
    }
}
