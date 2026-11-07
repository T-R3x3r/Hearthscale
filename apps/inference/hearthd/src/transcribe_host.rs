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
use axum::extract::{DefaultBodyLimit, Multipart, Path as AxumPath, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Json;
use libloading::Library;
use serde_json::{json, Value};

use crate::engines::{Compat, EngineSpec, Status, Survey};

/// The family's name in the engine set.
pub const ENGINE: &str = "transcribe.cpp";
/// The name the voice detector's process runs under.
pub const DETECTOR: &str = "voice detector";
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
/// The sound does not fit the model's window.
const INPUT_TOO_LONG: u32 = 17;
/// The words do not fit the model's output.
const OUTPUT_TRUNCATED: u32 = 18;
const TASK_TRANSLATE: u32 = 1;
const FEATURE_LONG_FORM: c_int = 2;
const FEATURE_VOCABULARY: c_int = 7;
/// The longest stretch a model with no way of its own to hear a long recording
/// takes at once, in milliseconds, and the share of its window it takes.
const LONGEST_RUN_MS: i64 = 40_000;
/// The shortest stretch that still runs in two halves when it is too long:
/// 250 ms.
const SHORTEST_HALVED: usize = 4_000;
/// How long a build may take to load in the survey.
const CHECK_MOST: std::time::Duration = std::time::Duration::from_secs(60);
const BUSY: &str = "This speech model hears one stream at a time. Try again when the other ends.";
/// The code of a refusal of an engine that works and hears something else.
pub const BUSY_CODE: &str = "no_capacity";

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

#[repr(C)]
struct DeviceInfo {
    struct_size: u64,
    name: *const c_char,
    description: *const c_char,
    kind: *const c_char,
    device_id: *const c_char,
    memory_total: u64,
    memory_free: u64,
    device_type: c_int,
}

#[repr(C)]
struct Capabilities {
    struct_size: u64,
    native_sample_rate: i32,
    n_languages: c_int,
    languages: *const *const c_char,
    max_timestamp_kind: c_int,
    supports_language_detect: bool,
    supports_translate: bool,
    supports_streaming: bool,
    supports_spec_decode: bool,
    max_audio_ms: i64,
    n_translate_target_languages: c_int,
    translate_target_languages: *const *const c_char,
}

#[repr(C)]
struct VadResult {
    struct_size: u64,
    n_probs: i32,
    first_frame: i64,
    n_segments: i32,
}

/// The calls of the library, read from it once.
struct Api {
    _library: Library,
    vad_session_init: unsafe extern "C" fn(*mut c_void, *const c_void, *mut *mut c_void) -> u32,
    vad_session_free: unsafe extern "C" fn(*mut c_void),
    vad_stream_feed: unsafe extern "C" fn(*mut c_void, *const f32, c_int) -> u32,
    vad_stream_flush: unsafe extern "C" fn(*mut c_void) -> u32,
    vad_result_init: unsafe extern "C" fn(*mut VadResult),
    vad_get_result: unsafe extern "C" fn(*const c_void, *mut VadResult) -> u32,
    vad_probs: unsafe extern "C" fn(*const c_void) -> *const f32,
    device_count: unsafe extern "C" fn() -> c_int,
    device_get: unsafe extern "C" fn(c_int) -> *mut c_void,
    device_info_init: unsafe extern "C" fn(*mut DeviceInfo),
    device_get_info: unsafe extern "C" fn(*mut c_void, *mut DeviceInfo) -> u32,
    capabilities_init: unsafe extern "C" fn(*mut Capabilities),
    model_get_capabilities: unsafe extern "C" fn(*const c_void, *mut Capabilities) -> u32,
    model_supports: unsafe extern "C" fn(*const c_void, c_int) -> bool,
    model_backend: unsafe extern "C" fn(*const c_void) -> *const c_char,
    was_truncated: unsafe extern "C" fn(*const c_void) -> bool,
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
            vad_session_init: call!(b"transcribe_vad_session_init\0"),
            vad_session_free: call!(b"transcribe_vad_session_free\0"),
            vad_stream_feed: call!(b"transcribe_vad_stream_feed\0"),
            vad_stream_flush: call!(b"transcribe_vad_stream_flush\0"),
            vad_result_init: call!(b"transcribe_vad_result_init\0"),
            vad_get_result: call!(b"transcribe_vad_get_result\0"),
            vad_probs: call!(b"transcribe_vad_probs\0"),
            device_count: call!(b"transcribe_device_count\0"),
            device_get: call!(b"transcribe_device_get\0"),
            device_info_init: call!(b"transcribe_device_info_init\0"),
            device_get_info: call!(b"transcribe_device_get_info\0"),
            capabilities_init: call!(b"transcribe_capabilities_init\0"),
            model_get_capabilities: call!(b"transcribe_model_get_capabilities\0"),
            model_supports: call!(b"transcribe_model_supports\0"),
            model_backend: call!(b"transcribe_model_backend\0"),
            was_truncated: call!(b"transcribe_was_truncated\0"),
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
    /// The run favours the words a request names.
    hints: bool,
}

/// What a request asks of the model beside its sound.
#[derive(Clone, Default)]
struct Asked {
    language: Option<CString>,
    translate: bool,
    words: Vec<CString>,
}

impl Asked {
    /// The pointers of the words, which the run's params hold while it runs.
    fn word_pointers(&self) -> Vec<*const c_char> {
        self.words.iter().map(|word| word.as_ptr()).collect()
    }
}

/// The words a stream has heard: all of them, those that no longer change, and
/// those that still may.
struct Heard {
    full: String,
    settled: String,
    tentative: String,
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

    fn params(&self, asked: &Asked, words: &[*const c_char]) -> RunParams {
        let mut params: RunParams = unsafe { std::mem::zeroed() };
        unsafe { (self.engine.api.run_params_init)(&mut params) };
        params.language = asked
            .language
            .as_ref()
            .map_or(null(), |language| language.as_ptr());
        if asked.translate {
            params.task = TASK_TRANSLATE;
            params.target_language = c"en".as_ptr();
        }
        if self.engine.hints && !asked.translate && !words.is_empty() {
            params.vocabulary = words.as_ptr();
            params.n_vocabulary = words.len() as c_int;
        }
        params
    }

    /// The words of a whole clip. One the model cannot take at once, or whose
    /// words it cannot write at once, runs in two halves.
    fn whole(&self, pcm: &[f32], asked: &Asked) -> Result<String> {
        let words = asked.word_pointers();
        let params = self.params(asked, &words);
        let (run, text) = {
            let _one = self
                .engine
                .compute
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            if self.engine.streaming.load(Ordering::SeqCst) {
                return Err(crate::fail::fail(BUSY_CODE, BUSY));
            }
            let api = &self.engine.api;
            let run = unsafe { (api.run)(self.raw, pcm.as_ptr(), pcm.len() as c_int, &params) };
            let cut_short = run == OK && unsafe { (api.was_truncated)(self.raw) };
            let run = if cut_short { OUTPUT_TRUNCATED } else { run };
            let text = (run == OK).then(|| unsafe { (api.full_text)(self.raw) });
            (run, text.filter(|text| !text.is_null()))
        };
        if matches!(run, INPUT_TOO_LONG | OUTPUT_TRUNCATED) && pcm.len() > SHORTEST_HALVED {
            let (first, second) = pcm.split_at(pcm.len() / 2);
            let (first, second) = (self.whole(first, asked)?, self.whole(second, asked)?);
            return Ok(format!("{} {}", first.trim_end(), second.trim_start()));
        }
        self.engine.api.check(run, "the transcription failed")?;
        Ok(text.map_or_else(String::new, |text| {
            unsafe { CStr::from_ptr(text) }
                .to_string_lossy()
                .into_owned()
        }))
    }

    fn begin(&self, asked: &Asked) -> Result<()> {
        let words = asked.word_pointers();
        let params = self.params(asked, &words);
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

    fn words(&self) -> Result<Heard> {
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
        Ok(Heard {
            full: read(text.full_text, text.full_text_bytes),
            settled: read(text.committed_text, text.committed_text_bytes),
            tentative: read(text.tentative_text, text.tentative_text_bytes),
        })
    }

    fn feed(&self, pcm: &[f32]) -> Result<Heard> {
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
        self.words()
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
        Ok(self.words()?.full)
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

/// The graphics devices the selected build can place a model on, read once per
/// build from a child of its own; none for a model on another runtime.
pub async fn devices_of(
    state: &crate::state::SharedState,
    model: &crate::library::ModelRecord,
) -> Vec<crate::engines::NamedDevice> {
    static KNOWN: Mutex<Option<HashMap<PathBuf, Vec<crate::engines::NamedDevice>>>> =
        Mutex::new(None);
    if model.engine != ENGINE {
        return Vec::new();
    }
    let Ok(binary) = state.engines.lock().unwrap().selected_binary(ENGINE) else {
        return Vec::new();
    };
    let folder = binary.parent().unwrap_or(Path::new(".")).to_owned();
    if let Some(devices) = KNOWN
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get_or_insert_default()
        .get(&folder)
    {
        return devices.clone();
    }
    let Ok(exe) = std::env::current_exe() else {
        return Vec::new();
    };
    let mut command = tokio::process::Command::new(exe);
    command
        .args([COMMAND, "--devices"])
        .arg(&folder)
        .current_dir(&folder);
    crate::supervise::hidden(&mut command);
    command.kill_on_drop(true);
    let listed = tokio::time::timeout(CHECK_MOST, command.output()).await;
    let devices: Vec<crate::engines::NamedDevice> = match listed {
        Ok(Ok(output)) if output.status.success() => {
            serde_json::from_slice(&output.stdout).unwrap_or_default()
        }
        _ => return Vec::new(),
    };
    KNOWN
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get_or_insert_default()
        .insert(folder, devices.clone());
    devices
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
        .as_chunks()
        .0
        .iter()
        .map(|pair| f32::from(i16::from_le_bytes(*pair)) / 32768.0)
        .collect()
}

fn language_of(language: Option<&str>) -> Option<CString> {
    language.and_then(|language| CString::new(language).ok())
}

/// The words of the engine's `speech_contexts`: one context of them all.
fn words_of(contexts: &Value) -> Vec<CString> {
    contexts[0]["phrases"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|word| CString::new(word.as_str()?).ok())
        .collect()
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
    let mut sound = None;
    let mut asked = Asked::default();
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
                Ok(text) => asked.language = language_of(Some(&text)),
                Err(e) => return refuse(e),
            },
            Some("translate") => match field.text().await {
                Ok(text) => asked.translate = text == "true",
                Err(e) => return refuse(e),
            },
            Some("speech_contexts") => match field.text().await {
                Ok(text) => {
                    asked.words = words_of(&serde_json::from_str(&text).unwrap_or_default());
                }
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
        Session::open(&engine)?.whole(&pcm, &asked)
    })
    .await;
    match done {
        Ok(Ok(text)) => Json(json!({ "text": text })).into_response(),
        Ok(Err(e)) if crate::fail::code(&e) == BUSY_CODE => (
            StatusCode::CONFLICT,
            Json(json!({ "error": { "message": BUSY } })),
        )
            .into_response(),
        Ok(Err(e)) => refuse(format!("{e:#}")),
        Err(e) => refuse(e),
    }
}

async fn send(socket: &mut WebSocket, event: Value) -> bool {
    socket.send(Message::text(event.to_string())).await.is_ok()
}

/// The voice detector in memory, with one session per stream it scores.
struct Detecting {
    api: Api,
    model: *mut c_void,
    key: String,
    sessions: Mutex<HashMap<String, usize>>,
}

// The library's model and sessions are used under `sessions`, from any thread.
unsafe impl Send for Detecting {}
unsafe impl Sync for Detecting {}

impl Detecting {
    /// The scores of the frames the last call finished.
    fn scores(&self, session: *mut c_void) -> Result<Vec<f32>> {
        let mut result: VadResult = unsafe { std::mem::zeroed() };
        unsafe { (self.api.vad_result_init)(&mut result) };
        self.api.check(
            unsafe { (self.api.vad_get_result)(session, &mut result) },
            "the voice detector's result could not be read",
        )?;
        let scores = unsafe { (self.api.vad_probs)(session) };
        Ok(if scores.is_null() || result.n_probs <= 0 {
            Vec::new()
        } else {
            unsafe { std::slice::from_raw_parts(scores, result.n_probs as usize) }.to_vec()
        })
    }

    fn feed(&self, stream: &str, pcm: &[f32]) -> Result<Vec<f32>> {
        let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        let session = match sessions.get(stream) {
            Some(session) => *session as *mut c_void,
            None => {
                let mut raw = null_mut();
                self.api.check(
                    unsafe { (self.api.vad_session_init)(self.model, null(), &mut raw) },
                    "the voice detector's session did not open",
                )?;
                sessions.insert(stream.to_owned(), raw as usize);
                raw
            }
        };
        self.api.check(
            unsafe { (self.api.vad_stream_feed)(session, pcm.as_ptr(), pcm.len() as c_int) },
            "the voice detector did not take the sound",
        )?;
        self.scores(session)
    }

    fn flush(&self, stream: &str) -> Result<Vec<f32>> {
        let sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        let Some(session) = sessions.get(stream).map(|session| *session as *mut c_void) else {
            return Ok(Vec::new());
        };
        self.api.check(
            unsafe { (self.api.vad_stream_flush)(session) },
            "the voice detector did not end the sound",
        )?;
        self.scores(session)
    }

    fn close(&self, stream: &str) {
        let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(session) = sessions.remove(stream) {
            unsafe { (self.api.vad_session_free)(session as *mut c_void) };
        }
    }

    fn allows(&self, headers: &HeaderMap) -> bool {
        headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            == Some(&format!("Bearer {}", self.key))
    }
}

async fn detected(
    detecting: Arc<Detecting>,
    work: impl FnOnce(&Detecting) -> Result<Vec<f32>> + Send + 'static,
) -> Response {
    let done = tokio::task::spawn_blocking(move || work(&detecting)).await;
    match done {
        Ok(Ok(scores)) => Json(json!({ "probs": scores })).into_response(),
        Ok(Err(e)) => refuse(format!("{e:#}")),
        Err(e) => refuse(e),
    }
}

async fn detect_feed(
    State(detecting): State<Arc<Detecting>>,
    headers: HeaderMap,
    AxumPath(stream): AxumPath<String>,
    body: axum::body::Bytes,
) -> Response {
    if !detecting.allows(&headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    detected(detecting, move |detecting| {
        detecting.feed(&stream, &pcm_of(&body))
    })
    .await
}

async fn detect_flush(
    State(detecting): State<Arc<Detecting>>,
    headers: HeaderMap,
    AxumPath(stream): AxumPath<String>,
) -> Response {
    if !detecting.allows(&headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    detected(detecting, move |detecting| detecting.flush(&stream)).await
}

async fn detect_close(
    State(detecting): State<Arc<Detecting>>,
    headers: HeaderMap,
    AxumPath(stream): AxumPath<String>,
) -> Response {
    if !detecting.allows(&headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    detecting.close(&stream);
    StatusCode::NO_CONTENT.into_response()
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
            .as_chunks()
            .0
            .iter()
            .copied()
            .map(i16::from_le_bytes)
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
    let mut asked = Asked::default();
    let mut hearing = Hearing::default();
    let mut turn = None;
    let mut begun = false;
    let mut told = 0;
    let mut tentative = String::new();
    while let Some(Ok(message)) = socket.recv().await {
        let (pcm, commit) = match message {
            Message::Binary(bytes) => (Some(bytes), false),
            Message::Text(text) => {
                let event: Value = serde_json::from_str(&text).unwrap_or_default();
                match event["type"].as_str() {
                    Some("session.update") => {
                        let session = &event["session"];
                        asked.language = language_of(session["language"].as_str());
                        asked.translate = session["translate"].as_bool().unwrap_or(false);
                        asked.words = words_of(&session["speech_contexts"]);
                        hearing.pause = session["endpointing_ms"]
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
                let event =
                    json!({ "type": "error", "error": { "code": BUSY_CODE, "message": BUSY } });
                let _ = send(&mut socket, event).await;
                return;
            }
            let (opened, asked) = (session.clone(), asked.clone());
            let began = tokio::task::spawn_blocking(move || opened.begin(&asked)).await;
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
                    let settled = &words.settled;
                    if hearing.voice && settled.len() > told && settled.is_char_boundary(told) {
                        let delta = &settled[told..];
                        let event = json!({
                            "type": "conversation.item.input_audio_transcription.delta",
                            "delta": delta,
                        });
                        if !send(&mut socket, event).await {
                            return;
                        }
                        told = settled.len();
                    }
                    if hearing.voice && words.tentative != tentative {
                        let event = json!({
                            "type": "conversation.item.input_audio_transcription.tentative",
                            "text": words.tentative,
                        });
                        if !send(&mut socket, event).await {
                            return;
                        }
                        tentative = words.tentative;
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
            let words = match tokio::task::spawn_blocking(move || ended.finish()).await {
                Ok(Ok(words)) => words,
                Ok(Err(e)) => {
                    let event =
                        json!({ "type": "error", "error": { "message": format!("{e:#}") } });
                    let _ = send(&mut socket, event).await;
                    return;
                }
                Err(_) => return,
            };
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
            tentative.clear();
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
    devices: Option<PathBuf>,
    vad: Option<PathBuf>,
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
            Some("--devices") => read.devices = Some(value.into()),
            Some("--vad") => read.vad = Some(value.into()),
            _ => bail!("{} is not an option", name.to_string_lossy()),
        }
    }
    Ok(read)
}

/// A library's graphics devices, each with the id `--device` takes and its name.
fn graphics(api: &Api) -> Vec<(String, String, *mut c_void)> {
    let text = |at: *const c_char| {
        (!at.is_null()).then(|| unsafe { CStr::from_ptr(at) }.to_string_lossy().into_owned())
    };
    (0..unsafe { (api.device_count)() })
        .filter_map(|index| {
            let device = unsafe { (api.device_get)(index) };
            let mut info: DeviceInfo = unsafe { std::mem::zeroed() };
            unsafe { (api.device_info_init)(&mut info) };
            let read = unsafe { (api.device_get_info)(device, &mut info) };
            // 1 is a graphics card and 2 one built into the processor.
            if device.is_null() || read != OK || !matches!(info.device_type, 1 | 2) {
                return None;
            }
            let name = text(info.name).unwrap_or_default();
            let kind = text(info.kind).unwrap_or_default();
            let id = text(info.device_id).unwrap_or_else(|| name.clone());
            Some((
                format!("{kind}:{id}"),
                text(info.description)
                    .filter(|d| !d.is_empty())
                    .unwrap_or(name),
                device,
            ))
        })
        .collect()
}

/// Prints the graphics devices a build can place a model on, as JSON.
fn list_devices(runtime: &Path) -> Result<()> {
    check_build(runtime)?;
    let api = Api::load(runtime)?;
    let folder = CString::new(runtime.to_string_lossy().as_bytes())?;
    api.check(
        unsafe { (api.init_backends)(folder.as_ptr()) },
        "no backend loaded",
    )?;
    let devices: Vec<Value> = graphics(&api)
        .into_iter()
        .map(|(id, name, _)| json!({ "id": id, "name": name }))
        .collect();
    println!("{}", Value::Array(devices));
    Ok(())
}

/// The longest sound a model takes at once, where it has a limit: a model that
/// streams or has its own way of hearing a long recording has none, and the
/// others leave half of a window for the words.
fn longest_of(api: &Api, model: *const c_void) -> Result<Option<i64>> {
    let mut capabilities: Capabilities = unsafe { std::mem::zeroed() };
    unsafe { (api.capabilities_init)(&mut capabilities) };
    api.check(
        unsafe { (api.model_get_capabilities)(model, &mut capabilities) },
        "the model's capabilities could not be read",
    )?;
    let long_form = unsafe { (api.model_supports)(model, FEATURE_LONG_FORM) };
    if capabilities.supports_streaming || long_form {
        return Ok(None);
    }
    let window = capabilities.max_audio_ms;
    Ok(Some(if window > 0 {
        LONGEST_RUN_MS.min((window / 2).max(1))
    } else {
        LONGEST_RUN_MS
    }))
}

/// Serves the voice detector, on the processor.
fn serve_detector(asked: Arguments, file: PathBuf) -> Result<()> {
    let runtime = asked.runtime.context("--runtime names the build")?;
    let port = asked.port.context("--port names the port")?;
    let key = std::env::var(KEY_VARIABLE).context("the detector's key is missing")?;
    check_build(&runtime)?;
    let api = Api::load(&runtime)?;
    let folder = CString::new(runtime.to_string_lossy().as_bytes())?;
    api.check(
        unsafe { (api.init_backends)(folder.as_ptr()) },
        "no backend loaded",
    )?;
    let mut params: LoadParams = unsafe { std::mem::zeroed() };
    unsafe { (api.load_params_init)(&mut params) };
    params.backend = BACKEND_CPU;
    let path = CString::new(file.to_string_lossy().as_bytes())?;
    let mut loaded = null_mut();
    let opened = unsafe { (api.model_load_file)(path.as_ptr(), &params, &mut loaded) };
    api.check(opened, "the voice detector did not load")?;
    let detecting = Arc::new(Detecting {
        api,
        model: loaded,
        key,
        sessions: Mutex::new(HashMap::new()),
    });
    let routes = axum::Router::new()
        .route("/ready", get(|| async { Json(json!({ "ready": true })) }))
        .route("/v1/vad/{stream}", post(detect_feed).delete(detect_close))
        .route("/v1/vad/{stream}/flush", post(detect_flush))
        .layer(DefaultBodyLimit::disable())
        .with_state(detecting);
    tokio::runtime::Runtime::new()?.block_on(async move {
        let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
        axum::serve(listener, routes).await?;
        Ok(())
    })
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
    match asked.device.as_deref() {
        None => {}
        Some("cpu") => params.backend = BACKEND_CPU,
        Some(named) => {
            params.device = graphics(&api)
                .into_iter()
                .find(|(id, ..)| id == named)
                .map(|(.., device)| device)
                .with_context(|| format!("the device {named} is not on this computer"))?;
        }
    }
    let path = CString::new(model.to_string_lossy().as_bytes())?;
    let mut loaded = null_mut();
    let opened = unsafe { (api.model_load_file)(path.as_ptr(), &params, &mut loaded) };
    api.check(opened, "the model did not load")?;
    let backend = unsafe { (api.model_backend)(loaded) };
    if !backend.is_null() {
        println!(
            "on {}",
            unsafe { CStr::from_ptr(backend) }.to_string_lossy()
        );
    }
    let hints = unsafe { (api.model_supports)(loaded, FEATURE_VOCABULARY) };
    let longest_ms = longest_of(&api, loaded)?;
    let engine = Arc::new(Engine {
        api,
        model: loaded,
        key,
        compute: Mutex::new(()),
        streaming: AtomicBool::new(false),
        hints,
    });
    let ready = Json(json!({ "ready": true, "hints": hints, "longestMs": longest_ms }));
    let routes = axum::Router::new()
        .route("/ready", get(move || async move { ready }))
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
    let done = arguments().and_then(|asked| match (&asked.check, &asked.devices) {
        (Some(runtime), _) => check_build(runtime).and_then(|()| Api::load(runtime).map(drop)),
        (_, Some(runtime)) => list_devices(runtime),
        _ => match asked.vad.clone() {
            Some(file) => serve_detector(asked, file),
            None => serve(asked),
        },
    });
    match done {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("{e:#}");
            1
        }
    }
}
