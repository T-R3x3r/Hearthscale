//! Transcription, speech synthesis and diarization as jobs on the render
//! queue: the speech, transcription and diarization adapters' inputs, and
//! the whisper.cpp, sherpa-onnx or nemo-speech process of each job, which
//! reads the recording from its upload and writes in a folder that goes
//! with the job. A recording of any length is heard whole where the engine
//! holds it whole, and otherwise in parts the Server cuts at pauses. The
//! OpenAI routes queue a job and answer its output once it ends; a music
//! model answers the speech route too.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, Result};
use axum::extract::{DefaultBodyLimit, Multipart, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use futures_util::future::BoxFuture;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use crate::adapters::{asset, defaults, object, typed, Published};
use crate::engines::{self, EngineSpec};
use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::memory::probe::Peak;
use crate::model_settings::{AudioConfig, ModelSettings};
use crate::render::{Input, Job, Made, Output, Priority, TEXT};
use crate::server::{principal_of, refuse};
use crate::state::SharedState;
use crate::uploads::Asset;

/// The largest WAV the OpenAI transcription route takes, OpenAI's own
/// limit for it; a job reads an upload of any size.
pub const MAX_AUDIO_BYTES: usize = 25 * 1024 * 1024;

/// The longest text a speech request may carry, in bytes.
pub const LONGEST_TEXT_BYTES: usize = 16000;

/// How long speech of the longest text may take. A process that reads a
/// recording runs with no deadline, since a recording has any length.
const SPEECH_DEADLINE: Duration = Duration::from_secs(600);

/// The lowest sample rate a WAV may have.
const LOWEST_RATE: u32 = 8000;

/// The recording a card's plan weighs a transcription or a diarization
/// for: an hour, a long meeting.
pub const PLANNED_SECONDS: u64 = 3600;

/// The longest part sherpa-onnx's Whisper models hear: they read the first
/// 29.5 seconds of a recording and drop the rest.
const SHERPA_PART_SECONDS: f64 = 29.0;

/// The most audio one sherpa-onnx run hears, its parts together: an hour.
const SHERPA_RUN_SECONDS: f64 = 3600.0;

/// The most bytes a text field of a transcription form holds.
const FIELD_BYTES: usize = 1024;

/// The most bytes hint words take as whisper-cli's prompt. Whisper's text
/// context holds 448 tokens, and whisper-cli conditions on at most half of
/// it less one, keeping only the last tokens of a longer prompt; its
/// tokenizer makes no more tokens of a text than the text has bytes.
const WHISPER_PROMPT_BYTES: usize = 448 / 2 - 1;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/v1/audio/transcriptions", post(transcriptions))
        .route("/v1/audio/speech", post(speech))
        .layer(DefaultBodyLimit::max(MAX_AUDIO_BYTES + 65536))
}

/// A request the caller got wrong, as the code says.
fn invalid(message: impl Into<String>) -> anyhow::Error {
    fail("invalid_request", message)
}

/// The model a job names, once it is known to provide the role, to be
/// downloaded and to have a runtime build this machine can run.
fn usable(state: &SharedState, id: &str, role: &str) -> Result<ModelRecord> {
    let model = state
        .model(id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {id}")))?;
    if model.role != role {
        return Err(invalid(format!("{id} does not provide {role}")));
    }
    if !library::present(&model) {
        return Err(fail("model_unavailable", format!("{id} is not downloaded")));
    }
    state
        .engines
        .lock()
        .unwrap()
        .selected_binary(&model.engine)?;
    Ok(model)
}

/// The input of a speech job on a model sherpa-onnx speaks with, each
/// field's default the model's saved settings.
pub fn speech_input(model: &ModelRecord, settings: &ModelSettings, _: &Published) -> Option<Value> {
    if model.role != "speech" || model.engine != "sherpa-onnx" {
        return None;
    }
    let mut properties = Map::new();
    properties.insert(
        "text".into(),
        json!({ "type": "string", "minLength": 1, "maxLength": LONGEST_TEXT_BYTES }),
    );
    properties.insert(
        "voice".into(),
        json!({
            "type": "integer",
            "minimum": 0,
            "maximum": voices(model).map_or(i64::from(i32::MAX), |voices| voices - 1),
            "description": "The number of the speaker.",
        }),
    );
    properties.insert(
        "speed".into(),
        json!({ "type": "number", "minimum": 0.25, "maximum": 4, "description": "How fast the voice speaks, 1 being its own pace." }),
    );
    let mut schema = object(properties, &["text"], Map::new());
    defaults(
        &mut schema,
        [
            ("voice", settings.audio.speaker.map(|v| json!(v))),
            ("speed", settings.audio.speed.map(|v| json!(v))),
        ],
    );
    Some(schema)
}

/// How many speakers a Kokoro model has: its voices file holds one style
/// of 510 by 256 32-bit floats for each.
fn voices(model: &ModelRecord) -> Option<i64> {
    const STYLE_BYTES: u64 = 510 * 256 * 4;
    let bytes = model
        .files
        .iter()
        .find(|file| file.part == "voices")?
        .size_bytes;
    (bytes > 0 && bytes.is_multiple_of(STYLE_BYTES)).then_some((bytes / STYLE_BYTES) as i64)
}

/// A speech job's input, as the adapter's schema states it.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SpeechJob {
    text: String,
    voice: Option<u32>,
    speed: Option<f32>,
}

pub fn speech_queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(async move {
        let job: SpeechJob = typed(input)?;
        submit_speech(
            state, requester, model, priority, job.text, job.voice, job.speed,
        )
        .await
    })
}

/// Queues a speech job under the model's saved settings, with the voice
/// and the speed the request names over them.
pub async fn submit_speech(
    state: &SharedState,
    requester: &str,
    model_id: &str,
    priority: Priority,
    text: String,
    voice: Option<u32>,
    speed: Option<f32>,
) -> Result<String> {
    if text.trim().is_empty() || text.len() > LONGEST_TEXT_BYTES {
        return Err(invalid("speech input must contain 1–16000 bytes of text"));
    }
    let _plan = state.residency.lock().await;
    let model = usable(state, model_id, "speech")?;
    if model.engine != "sherpa-onnx" {
        return Err(fail(
            "engine_absent",
            format!("{} has no speech synthesis adapter", model.engine),
        ));
    }
    let mut config = state.resolved_settings(&model).audio;
    if let Some(voice) = voice {
        config.speaker = Some(voice);
    }
    if let Some(speed) = speed {
        config.speed = Some(speed);
    }
    config.validate()?;
    state.renders.submit(Job::new(
        requester,
        model.id,
        text,
        Input::Speech { config },
        priority,
    ))
}

/// The runtimes a transcription model runs on.
const TRANSCRIBERS: [&str; 4] = [
    "whisper.cpp",
    "sherpa-onnx",
    "nemo-speech",
    crate::transcribe_host::ENGINE,
];

/// The input of a transcription job, its language's default the model's
/// saved language. Weights that transcribe English only take no language,
/// and a model whose engine takes no hints takes no words.
pub fn transcription_input(
    model: &ModelRecord,
    settings: &ModelSettings,
    _: &Published,
) -> Option<Value> {
    if model.role != "transcription" || !TRANSCRIBERS.contains(&model.engine.as_str()) {
        return None;
    }
    let mut properties = Map::new();
    properties.insert(
        "audio".into(),
        asset(
            "audio/wav",
            "A mono, 16-bit PCM WAV recording of any length.",
        ),
    );
    if !english_only(model) {
        properties.insert(
            "language".into(),
            json!({ "type": "string", "pattern": "^[A-Za-z-]{1,16}$", "description": "The code of the spoken language, such as en, or auto." }),
        );
    }
    properties.insert("words".into(), words_schema(words_bound(model)));
    properties.insert(
        "aliases".into(),
        json!({
            "type": "object",
            "description": "For a term, what the model may write for it, which the transcript then spells as the term.",
            "additionalProperties": { "type": "array", "items": { "type": "string", "minLength": 1 } },
        }),
    );
    if translates(model) {
        properties.insert(
            "translate".into(),
            json!({ "type": "boolean", "description": "Writes English from the spoken language." }),
        );
    }
    let mut schema = object(properties, &["audio"], Map::new());
    defaults(
        &mut schema,
        [("language", settings.audio.language.clone().map(Value::from))],
    );
    Some(schema)
}

/// The most bytes a model's hint words take, with a comma and a space
/// between them: whisper.cpp takes them as its prompt.
pub fn words_bound(model: &ModelRecord) -> usize {
    if model.engine == "whisper.cpp" {
        WHISPER_PROMPT_BYTES
    } else {
        FIELD_BYTES
    }
}

/// Whether a model's engine hears hint words: whisper.cpp as its prompt,
/// nemo-speech as phrases to favour where the weights state a decoder that
/// favours phrases, and `transcribe.cpp`, whose host passes them to a model
/// that takes them.
pub fn takes_hints(model: &ModelRecord) -> bool {
    match model.engine.as_str() {
        "whisper.cpp" | crate::transcribe_host::ENGINE => true,
        "nemo-speech" => library::asset_path(model, "weights")
            .and_then(|weights| crate::gguf::inspect(&weights).ok())
            .is_some_and(|info| info.boosts),
        _ => false,
    }
}

/// The schema of hint words within a bound. `n` words take at least
/// `3n - 2` bytes, which bounds their count.
fn words_schema(bound: usize) -> Value {
    json!({
        "type": "array",
        "items": { "type": "string", "minLength": 1, "maxLength": bound, "pattern": "^[^\\x00-\\x1f\\x7f-\\x9f]+$" },
        "minItems": 1,
        "maxItems": bound.div_ceil(3),
        "description": format!("Names and terms the recording holds, such as people, companies and jargon, as the transcript spells them. With a comma and a space between them, they take at most {bound} bytes."),
    })
}

/// Whether nemo-speech reads a phrase as a class of words, such as `$NAME`.
fn class_of_words(word: &str) -> bool {
    word.strip_prefix('$').is_some_and(|rest| {
        !rest.is_empty() && rest.chars().all(|c| c.is_ascii_uppercase() || c == '_')
    })
}

/// Whether a word is blank or holds a control character.
fn unwritable(word: &str) -> bool {
    word.trim().is_empty() || word.chars().any(char::is_control)
}

pub fn check_aliases(aliases: &BTreeMap<String, Vec<String>>) -> Result<()> {
    for (term, others) in aliases {
        for word in others.iter().chain(std::iter::once(term)) {
            if unwritable(word) {
                return Err(invalid(format!(
                    "the term or alias {word:?} is blank or holds a control character"
                )));
            }
        }
    }
    Ok(())
}

/// Refuses a word that is blank or holds a control character, a word
/// nemo-speech reads as a class of words, and words past the model's bound.
pub fn check_words(state: &SharedState, model: &ModelRecord, words: &[String]) -> Result<()> {
    let label = state.label(model);
    let bound = words_bound(model);
    if words.is_empty() {
        return Err(invalid("words must name at least one word"));
    }
    for word in words {
        if unwritable(word) {
            return Err(invalid(format!(
                "the hint word {word:?} is blank or holds a control character"
            )));
        }
        if model.engine == "nemo-speech" && class_of_words(word) {
            return Err(invalid(format!(
                "{label} reads {word} as a class of words, not as a word to hear"
            )));
        }
    }
    let bytes = words.join(", ").len();
    if bytes > bound {
        return Err(invalid(format!(
            "the hint words take {bytes} bytes with a comma and a space between them, and {label} takes at most {bound}"
        )));
    }
    Ok(())
}

/// What a transcription asks of a model beside its sound: a job's input without
/// its `audio`, as the adapter's schema states it.
#[derive(Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Asked {
    pub language: Option<String>,
    pub translate: Option<bool>,
    pub words: Option<Vec<String>>,
    pub aliases: Option<BTreeMap<String, Vec<String>>>,
}

pub fn transcription_queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(async move {
        let mut fields: Map<String, Value> = typed(input)?;
        let audio = typed(fields.remove("audio").unwrap_or_default())?;
        let asked = typed(Value::Object(fields))?;
        submit_transcription(state, requester, model, priority, audio, asked).await
    })
}

/// A model that transcribes and can run here.
pub fn transcriber(state: &SharedState, model_id: &str) -> Result<ModelRecord> {
    let model = usable(state, model_id, "transcription")?;
    if !TRANSCRIBERS.contains(&model.engine.as_str()) {
        return Err(fail(
            "engine_absent",
            format!("{} has no transcription adapter", model.engine),
        ));
    }
    Ok(model)
}

/// Queues a transcription of WAV bytes a route holds, stored as an upload
/// of the requester's that the job takes.
pub async fn submit_transcription_of(
    state: &SharedState,
    requester: &str,
    model_id: &str,
    priority: Priority,
    wav: &[u8],
    asked: Asked,
) -> Result<String> {
    let (taken, audio) = state.renders.uploads.store(requester, "audio/wav", wav)?;
    let id = submit_transcription(state, requester, model_id, priority, audio, asked).await?;
    state.renders.bind(&id, taken);
    Ok(id)
}

/// Whether a model writes English from another language: its file or its
/// card says so, or its engine is whisper.cpp with weights for many languages.
pub fn translates(model: &ModelRecord) -> bool {
    let stated = model
        .capabilities
        .speech
        .as_ref()
        .and_then(|speech| speech.translates);
    stated.unwrap_or(model.engine == "whisper.cpp" && !english_only(model))
}

/// Queues a transcription job under the model's saved settings, with the
/// language and the translation the request names over them, and the hint words
/// it names. A model that does not translate writes what it hears.
pub async fn submit_transcription(
    state: &SharedState,
    requester: &str,
    model_id: &str,
    priority: Priority,
    audio: Asset,
    asked: Asked,
) -> Result<String> {
    let Asked {
        language,
        translate,
        words,
        aliases,
    } = asked;
    let seconds = validate_wav(&audio.path).map_err(|e| invalid(e.to_string()))?;
    let _plan = state.residency.lock().await;
    let model = transcriber(state, model_id)?;
    if let Some(words) = &words {
        check_words(state, &model, words)?;
    }
    if let Some(aliases) = &aliases {
        check_aliases(aliases)?;
    }
    let mut config = state.resolved_settings(&model).audio;
    if let Some(language) = language {
        config.language = Some(language);
    }
    if let Some(translate) = translate {
        config.translate = Some(translate && translates(&model));
    }
    config.validate()?;
    let held = if model.engine == "sherpa-onnx" {
        seconds.min(SHERPA_RUN_SECONDS)
    } else {
        seconds
    };
    let seconds = seconds.round() as u64;
    let on_engine = crate::resident::serves(&state.engines.lock().unwrap(), &model);
    let job = Job::new(
        requester,
        model.id,
        format!("{}:{:02} of audio", seconds / 60, seconds % 60),
        Input::Transcription {
            audio,
            seconds,
            held: held.round() as u64,
            config,
            words,
            aliases,
        },
        priority,
    );
    state
        .renders
        .submit(if on_engine { job.on_engine() } else { job })
}

/// The input of a diarization job on a model nemo-speech diarizes with,
/// with the speakers its weights tell apart.
pub fn diarization_input(model: &ModelRecord, _: &ModelSettings, _: &Published) -> Option<Value> {
    if model.role != "diarization" || model.engine != "nemo-speech" {
        return None;
    }
    let speakers = library::asset_path(model, "weights")
        .and_then(|weights| crate::gguf::inspect(&weights).ok())
        .and_then(|info| info.speakers);
    let description = match speakers {
        Some(speakers) => format!(
            "A mono, 16-bit PCM WAV recording of any length, in which the model tells up to {speakers} speakers apart."
        ),
        None => "A mono, 16-bit PCM WAV recording of any length.".to_owned(),
    };
    let mut properties = Map::new();
    properties.insert("audio".into(), asset("audio/wav", &description));
    Some(object(properties, &["audio"], Map::new()))
}

/// A diarization job's input, as the adapter's schema states it.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DiarizationJob {
    audio: Asset,
}

pub fn diarization_queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(async move {
        let job: DiarizationJob = typed(input)?;
        let seconds = validate_wav(&job.audio.path).map_err(|e| invalid(e.to_string()))?;
        let _plan = state.residency.lock().await;
        let model = usable(state, model, "diarization")?;
        let seconds = seconds.round() as u64;
        state.renders.submit(Job::new(
            requester,
            model.id,
            format!("{}:{:02} of audio", seconds / 60, seconds % 60),
            Input::Diarization {
                audio: job.audio,
                seconds,
            },
            priority,
        ))
    })
}

/// One stretch of a recording in which one speaker talks, from `start` to
/// `end` in seconds from its start; speakers are numbered from 1.
#[derive(Serialize, Deserialize)]
pub struct Turn {
    start: f64,
    end: f64,
    speaker: u32,
}

/// The options `diarize` always puts on `nemo-speech diarize`.
pub const DIARIZE: crate::engines::Required = crate::engines::Required {
    program: None,
    help: &["diarize", "--help"],
    options: &["--model", "--format", "--device", "--output"],
};

/// Runs a diarization job: one `nemo-speech diarize` of the whole
/// recording on the CPU, its speaker turns the job's data, with the most
/// memory it held. The engine's streaming pass, its default, keeps each
/// speaker's identity across a recording of any length.
pub async fn diarize(
    state: &SharedState,
    id: &str,
    model_id: &str,
    audio: Asset,
    ceiling: crate::job::Ceiling,
) -> Result<(Made, Peak)> {
    let (model, spec) = runtime(state, model_id)?;
    let dir = tempfile::Builder::new()
        .prefix("hearthscale-diarization-")
        .tempdir()?;
    let written = dir.path().join("turns.json");
    let mut command = audio_command(&engines::binary(&spec));
    command
        .arg("diarize")
        .arg(&audio.path)
        .arg("--model")
        .arg(required_asset(&model, "weights")?)
        .args(["--format", "json", "--device", "cpu", "--output"])
        .arg(&written);
    let output = execute(state, id, &model.engine, command, None, ceiling, |_| None).await?;
    #[derive(Deserialize)]
    struct Written {
        segments: Vec<Turn>,
    }
    let text = std::fs::read_to_string(&written).map_err(|e| {
        fail(
            "engine_failed",
            format!(
                "nemo-speech wrote no speaker turns ({e}): {}",
                crate::diagnostics::reason(&output.stderr)
            ),
        )
    })?;
    let turns: Written = serde_json::from_str(&text).map_err(|e| {
        fail(
            "engine_failed",
            format!("nemo-speech wrote unreadable speaker turns: {e}"),
        )
    })?;
    Ok((
        Made {
            outputs: Vec::new(),
            data: Some(json!({ "turns": turns.segments })),
        },
        output.peak,
    ))
}

async fn transcriptions(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<crate::server::Peer>>,
    multipart: Multipart,
) -> Response {
    match transcription(&state, peer, multipart).await {
        Ok(text) => Json(json!({ "text": text })).into_response(),
        Err(error) => refuse(error),
    }
}

async fn transcription(
    state: &SharedState,
    peer: Option<axum::Extension<crate::server::Peer>>,
    mut multipart: Multipart,
) -> Result<String> {
    let mut model_id = None;
    let mut audio = None;
    let mut language = None;
    let mut fields = std::collections::BTreeSet::new();
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| invalid(e.to_string()))?
    {
        let name = field
            .name()
            .ok_or_else(|| invalid("multipart field has no name"))?
            .to_owned();
        if !fields.insert(name.clone()) {
            return Err(invalid(format!("duplicate audio field {name}")));
        }
        if name == "file" {
            let bytes = field.bytes().await.map_err(|e| invalid(e.to_string()))?;
            if bytes.len() > MAX_AUDIO_BYTES {
                return Err(invalid("audio exceeds 25 MB"));
            }
            audio = Some(bytes);
        } else {
            let value = field.text().await.map_err(|e| invalid(e.to_string()))?;
            if value.len() > FIELD_BYTES {
                return Err(invalid(format!("audio field {name} is too long")));
            }
            match name.as_str() {
                "model" => model_id = Some(value),
                "language" => language = Some(value),
                "response_format" if value == "json" => (),
                "response_format" => {
                    return Err(invalid("transcriptions support response_format=json"))
                }
                _ => return Err(invalid(format!("unsupported transcription field {name}"))),
            }
        }
    }
    let audio = audio.ok_or_else(|| invalid("a WAV file is required"))?;
    let model_id = model_id.ok_or_else(|| invalid("model is required"))?;
    let (principal, kind) = principal_of(&peer);
    let id = submit_transcription_of(
        state,
        principal,
        &model_id,
        Priority::Interactive,
        &audio,
        Asked {
            language,
            ..Default::default()
        },
    )
    .await?;
    state.note_surface(principal, kind, &model_id);
    String::from_utf8(crate::render::output(state, id).await?)
        .context("the transcript is not UTF-8 text")
}

/// `POST /v1/audio/speech`: speech, or music for a music model; the answer
/// is WAV audio. Its fields go beyond the OpenAI shape of the route.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct AudioSpeechRequest {
    model: String,
    input: String,
    voice: Option<String>,
    speed: Option<f32>,
    response_format: Option<String>,
    instructions: Option<String>,
    duration: Option<f64>,
    seed: Option<u32>,
    steps: Option<u32>,
    guidance_scale: Option<f64>,
}

async fn speech(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<crate::server::Peer>>,
    Json(request): Json<AudioSpeechRequest>,
) -> Response {
    match synthesize(&state, peer, request).await {
        Ok(wav) => (
            [
                (header::CONTENT_TYPE, "audio/wav"),
                (header::CACHE_CONTROL, "no-store"),
            ],
            wav,
        )
            .into_response(),
        Err(error) => refuse(error),
    }
}

async fn synthesize(
    state: &SharedState,
    peer: Option<axum::Extension<crate::server::Peer>>,
    request: AudioSpeechRequest,
) -> Result<Vec<u8>> {
    let (principal, kind) = principal_of(&peer);
    if request
        .response_format
        .as_deref()
        .is_some_and(|format| format != "wav")
    {
        return Err(invalid("speech and music answer response_format=wav"));
    }
    let Some(model) = state.model(&request.model) else {
        return Err(fail(
            "model_unknown",
            format!("no model named {}", request.model),
        ));
    };
    let id = if model.role == "music" {
        if request.voice.is_some() || request.speed.is_some() {
            return Err(invalid(
                "Music uses instructions for vocals and tempo; voice and speed are speech settings",
            ));
        }
        crate::music::submit(
            state,
            principal,
            &request.model,
            Priority::Interactive,
            request.input,
            request
                .instructions
                .ok_or_else(|| invalid("Music requires instructions describing the song"))?,
            crate::music::MusicConfig {
                duration_seconds: request.duration,
                seed: request.seed,
                steps: request.steps,
                guidance_scale: request.guidance_scale,
                offload: None,
            },
        )
        .await?
    } else {
        if request.instructions.is_some()
            || request.duration.is_some()
            || request.seed.is_some()
            || request.steps.is_some()
            || request.guidance_scale.is_some()
        {
            return Err(invalid("Music parameters require a music model"));
        }
        let voice = request
            .voice
            .map(|voice| {
                voice
                    .parse()
                    .map_err(|_| invalid("voice must be a numeric speaker ID"))
            })
            .transpose()?;
        submit_speech(
            state,
            principal,
            &request.model,
            Priority::Interactive,
            request.input,
            voice,
            request.speed,
        )
        .await?
    };
    state.note_surface(principal, kind, &request.model);
    crate::render::output(state, id).await
}

/// The model's record and its runtime family's selected build, as a job
/// starts.
fn runtime(state: &SharedState, id: &str) -> Result<(ModelRecord, EngineSpec)> {
    let model = state
        .model(id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {id}")))?;
    let engines = state.engines.lock().unwrap();
    engines.selected_binary(&model.engine)?;
    let spec = engines
        .selected_row(&model.engine)
        .context("selected audio runtime is missing")?
        .spec
        .clone();
    Ok((model, spec))
}

/// One stretch of a transcript, from `start` to `end` in seconds from the
/// start of the audio.
#[derive(Serialize)]
pub struct Segment {
    start: f64,
    end: f64,
    text: String,
}

/// A transcript as a job's output, with its timed segments.
pub fn transcript(text: &str, segments: Vec<Segment>) -> Result<Made> {
    Ok(Made {
        data: Some(json!({ "segments": segments })),
        ..Made::one(Output::written("transcript.txt", TEXT, text.as_bytes())?)
    })
}

/// A stretch of a recording one engine hears at once, in samples from the
/// recording's start, and whether it starts inside the part before it,
/// which is then the part kept just before it.
#[derive(Clone, Copy)]
pub struct Part {
    start: u64,
    end: u64,
    overlaps: bool,
}

impl Part {
    /// Whether the part is the whole recording, which the engine then hears
    /// from its upload.
    pub fn whole(&self, wav: &Wav) -> bool {
        self.start == 0 && self.end == wav.data / 2
    }
}

/// How far before a part's longest end its cut looks for a pause, in
/// seconds.
const PAUSE_SEEK_SECONDS: f64 = 10.0;

/// The frames of 20 ms a pause a part is cut in spans: 200 ms.
const PAUSE_FRAMES: usize = 10;

/// What a part repeats of the part before it where its cut finds no
/// pause, in seconds.
const OVERLAP_SECONDS: f64 = 1.0;

/// How much louder than the quietest 20 ms of the ten seconds a cut looks
/// in a pause may be, in decibels: the recording's own noise, a hum or a
/// room, is no voice.
const NOISE_DB: f64 = 6.0;

/// The loudness of each stretch of `frame` samples of a mono 16-bit
/// recording, read from its file.
fn levels(path: &Path, wav: &Wav, frame: u64) -> Result<Vec<f32>> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = std::io::BufReader::new(std::fs::File::open(path)?);
    file.seek(SeekFrom::Start(wav.offset))?;
    let mut left = wav.data;
    let mut bytes = vec![0u8; usize::try_from(frame * 2)?];
    let mut samples = Vec::with_capacity(bytes.len() / 2);
    let mut levels = Vec::with_capacity(usize::try_from(wav.data / (frame * 2) + 1)?);
    while left > 0 {
        let take = usize::try_from((frame * 2).min(left))?;
        file.read_exact(&mut bytes[..take])?;
        left -= take as u64;
        samples.clear();
        samples.extend(
            bytes[..take]
                .as_chunks()
                .0
                .iter()
                .copied()
                .map(i16::from_le_bytes),
        );
        levels.push(crate::streams::loudness(&samples) as f32);
    }
    Ok(levels)
}

/// Cuts a mono 16-bit recording into parts of at most `longest` seconds,
/// the whole recording where it is no longer. A part ends in the middle of
/// the quietest 200 ms of the ten seconds before its longest end. That
/// stretch is a pause where it holds no voice, or is at most 6 dB louder
/// than the quietest 20 ms of those ten seconds; where it is not a pause,
/// the next part starts a second before the cut, so a word cut in two is
/// heard whole in one of them. A part with no voice in it is left out.
pub fn cut(path: &Path, wav: &Wav, longest: f64) -> Result<Vec<Part>> {
    let samples = wav.data / 2;
    if wav.seconds() <= longest {
        return Ok(vec![Part {
            start: 0,
            end: samples,
            overlaps: false,
        }]);
    }
    let frame = u64::from(wav.rate / 50).max(1);
    let levels = levels(path, wav, frame)?;
    let per_second = f64::from(wav.rate) / frame as f64;
    let frames = |seconds: f64| (seconds * per_second) as usize;
    let (longest, seek, overlap) = (
        frames(longest),
        frames(PAUSE_SEEK_SECONDS),
        frames(OVERLAP_SECONDS),
    );
    let voiced = |from: usize, to: usize| {
        levels[from..to]
            .iter()
            .any(|level| f64::from(*level) > crate::streams::VOICE_DBFS)
    };
    let loudest = |at: usize| {
        levels[at..at + PAUSE_FRAMES]
            .iter()
            .copied()
            .fold(f32::MIN, f32::max)
    };
    let mut parts = Vec::new();
    let mut start = 0;
    let mut overlaps = false;
    while start < levels.len() {
        let limit = start + longest;
        if limit >= levels.len() {
            if voiced(start, levels.len()) {
                parts.push(Part {
                    start: start as u64 * frame,
                    end: samples,
                    overlaps,
                });
            }
            break;
        }
        let from = limit.saturating_sub(seek).max(start + PAUSE_FRAMES);
        let (at, level) = (from..=limit - PAUSE_FRAMES)
            .map(|at| (at, loudest(at)))
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .expect("the stretch before a part's end holds a pause's length");
        let floor = levels[from..limit].iter().copied().fold(f32::MAX, f32::min);
        let end = at + PAUSE_FRAMES / 2;
        let kept = voiced(start, end);
        if kept {
            parts.push(Part {
                start: start as u64 * frame,
                end: end as u64 * frame,
                overlaps,
            });
        }
        let paused =
            f64::from(level) <= crate::streams::VOICE_DBFS.max(f64::from(floor) + NOISE_DB);
        overlaps = kept && !paused;
        start = if paused { end } else { end - overlap };
    }
    Ok(parts)
}

/// Writes a part of a mono 16-bit recording as a WAV file of its own.
pub fn write_part(path: &Path, wav: &Wav, part: &Part, to: &Path) -> Result<()> {
    use std::io::{Read, Seek, SeekFrom, Write};
    let mut from = std::fs::File::open(path)?;
    from.seek(SeekFrom::Start(wav.offset + part.start * 2))?;
    let bytes = (part.end - part.start) * 2;
    let mut out = std::io::BufWriter::new(std::fs::File::create(to)?);
    out.write_all(&wav_header(wav.rate, u32::try_from(bytes)?))?;
    std::io::copy(&mut from.take(bytes), &mut out)?;
    out.flush()?;
    Ok(())
}

/// A word as two parts' texts are matched on: its letters and digits, in
/// lower case.
fn plain(word: &str) -> String {
    word.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// The most words a part's text makes of the second it shares with the
/// part before it: what one second of speech holds, with room.
const SEAM_WORDS: usize = 8;

/// The most words a part's text may start with before one word alone it
/// hears again: what it makes of the piece of a word the cut went through.
const SEAM_PIECES: usize = 2;

/// Where the text of a part that starts inside the part before it meets
/// that part's text: the words to drop from the end of the earlier text,
/// a piece of the word the cut went through, and from the start of the
/// later one, the words it hears again and those it made of the sound
/// before them, all among its first `SEAM_WORDS`. The earlier text's last
/// word matches a whole word as its start where the words before it match
/// too; one word alone matches only whole, after at most `SEAM_PIECES`
/// others. The cut can also make another word of the piece it leaves, which two
/// or more matching words before it give away.
fn seam(before: &[&str], after: &[&str]) -> (usize, usize) {
    let last: Vec<String> = before.iter().map(|word| plain(word)).collect();
    let first: Vec<String> = after.iter().map(|word| plain(word)).collect();
    for n in (1..=SEAM_WORDS.min(last.len()).min(first.len())).rev() {
        let furthest = (SEAM_WORDS - n).min(first.len() - n);
        for skip in 0..=furthest {
            let anchored = n >= 2;
            if !anchored && skip > SEAM_PIECES {
                break;
            }
            let (tail, head) = (&last[last.len() - n..], &first[skip..skip + n]);
            if tail[..n - 1] != head[..n - 1] {
                continue;
            }
            let (cut, whole) = (&tail[n - 1], &head[n - 1]);
            if cut == whole {
                return (0, skip + n);
            }
            if anchored && !cut.is_empty() && whole.starts_with(cut.as_str()) {
                return (1, skip + n - 1);
            }
        }
        if n >= 3 {
            let words = &last[last.len() - n..last.len() - 1];
            let found = (0..=furthest).find(|&skip| *words == first[skip..skip + n - 1]);
            if let Some(skip) = found {
                return (1, skip + n - 1);
            }
        }
    }
    (0, 0)
}

/// The transcript of a recording heard in parts: the parts' texts one
/// after another, each part a segment. A part that starts inside the one
/// before it keeps the words both heard once, and its segment starts where
/// the one before it ends.
pub fn transcript_of(wav: &Wav, parts: &[Part], texts: Vec<String>) -> Result<Made> {
    let seconds = |sample: u64| sample as f64 / f64::from(wav.rate);
    let mut segments: Vec<Segment> = Vec::with_capacity(parts.len());
    for (part, text) in parts.iter().zip(texts) {
        let mut words: Vec<&str> = text.split_whitespace().collect();
        let mut start = seconds(part.start);
        if let Some(before) = segments.last_mut().filter(|_| part.overlaps) {
            let earlier: Vec<&str> = before.text.split_whitespace().collect();
            let (cut, repeated) = seam(&earlier, &words);
            let kept = earlier[..earlier.len() - cut].join(" ");
            before.text = kept;
            words.drain(..repeated);
            start = before.end;
        }
        segments.push(Segment {
            start,
            end: seconds(part.end),
            text: words.join(" "),
        });
    }
    let text = segments
        .iter()
        .map(|segment| segment.text.as_str())
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    transcript(&text, segments)
}

/// Runs file work on a blocking thread.
pub(crate) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tokio::task::spawn_blocking(work)
        .await
        .context("audio worker failed")?
}

/// The most of each memory either of two runs held.
fn most(a: Peak, b: Peak) -> Peak {
    Peak {
        graphics_mib: a.graphics_mib.max(b.graphics_mib),
        resident_mib: a.resident_mib.max(b.resident_mib),
        commit_mib: a.commit_mib.max(b.commit_mib),
    }
}

/// The segments whisper-cli writes with `-oj`, each with its span in
/// milliseconds.
fn whisper_segments(path: &Path) -> Result<Vec<Segment>> {
    #[derive(Deserialize)]
    struct Written {
        transcription: Vec<Timed>,
    }
    #[derive(Deserialize)]
    struct Timed {
        offsets: Span,
        text: String,
    }
    #[derive(Deserialize)]
    struct Span {
        from: u64,
        to: u64,
    }
    let bytes = std::fs::read(path).map_err(|e| {
        fail(
            "engine_failed",
            format!("whisper.cpp wrote no segments: {e}"),
        )
    })?;
    let written: Written = serde_json::from_str(&String::from_utf8_lossy(&bytes)).map_err(|e| {
        fail(
            "engine_failed",
            format!("whisper.cpp wrote unreadable segments: {e}"),
        )
    })?;
    Ok(written
        .transcription
        .into_iter()
        .map(|timed| Segment {
            start: timed.offsets.from as f64 / 1000.0,
            end: timed.offsets.to as f64 / 1000.0,
            text: timed.text.trim().to_owned(),
        })
        .collect())
}

/// The options `transcribe` always puts on sherpa-onnx's
/// `sherpa-onnx-offline`. whisper.cpp's `whisper-cli` takes short options
/// alone, so it names none.
pub const SHERPA_TRANSCRIBE: crate::engines::Required = crate::engines::Required {
    program: Some("sherpa-onnx-offline"),
    help: &["--help"],
    options: &[
        "--whisper-encoder",
        "--whisper-decoder",
        "--tokens",
        "--provider",
        "--whisper-task",
    ],
};

/// Runs a transcription job and answers the transcript, with the most
/// memory the runtime held. whisper.cpp hears the whole recording, reports
/// the share of it it has passed and times its segments. sherpa-onnx's
/// Whisper models hear at most 29.5 seconds, so the recording reaches them
/// in parts cut at pauses, an hour of parts to a run, each part a segment,
/// and the share of the runs done is the job's progress. Hint words reach
/// whisper.cpp, the one job engine that takes them.
#[allow(clippy::too_many_arguments)]
pub async fn transcribe(
    state: &SharedState,
    id: &str,
    model_id: &str,
    audio: Asset,
    config: AudioConfig,
    words: Option<Vec<String>>,
    aliases: Option<BTreeMap<String, Vec<String>>>,
    ceiling: crate::job::Ceiling,
) -> Result<(Made, Peak)> {
    let (model, spec) = runtime(state, model_id)?;
    let spelling =
        crate::spelling::Spelling::new(words.as_deref(), aliases.as_ref(), !takes_hints(&model));
    let dir = tempfile::Builder::new()
        .prefix("hearthscale-audio-")
        .tempdir()?;
    match model.engine.as_str() {
        "whisper.cpp" => {
            let output_path = dir.path().join("transcript");
            let mut arguments = vec![
                "-m".to_owned(),
                required_asset(&model, "weights")?.display().to_string(),
                "-f".to_owned(),
                audio.path.display().to_string(),
            ];
            arguments
                .extend(["-otxt", "-oj", "-of", "transcript", "-ng", "-pp"].map(str::to_owned));
            if let Some(threads) = config.threads {
                arguments.extend(["-t".to_owned(), threads.to_string()]);
            }
            arguments.extend([
                "-l".to_owned(),
                config.language.clone().unwrap_or_else(|| "auto".into()),
            ]);
            if config.translate == Some(true) {
                arguments.push("-tr".into());
            }
            if let Some(words) = words {
                // Whisper reads its prompt as what was said before the
                // recording: the words as a list with commas give their
                // spelling with no sentence for the transcript to copy the
                // style of, and the carried prompt goes before every
                // 30-second window, not only the first.
                arguments.extend([
                    "--prompt".to_owned(),
                    words.join(", "),
                    "--carry-initial-prompt".to_owned(),
                ]);
            }
            let mut command = audio_command(&engines::companion_binary(&spec, "whisper-cli"));
            command.current_dir(dir.path()).args(&arguments);
            let output = execute(
                state,
                id,
                &model.engine,
                command,
                None,
                ceiling,
                whisper_progress,
            )
            .await?;
            // whisper-cli exits 0 with no transcript when it refuses an
            // argument, and says why in one stderr line among its usage text.
            let Ok(text) = std::fs::read_to_string(output_path.with_extension("txt")) else {
                return Err(fail(
                    "engine_failed",
                    format!(
                        "whisper.cpp wrote no transcript: {}",
                        crate::diagnostics::reason(&output.stderr)
                    ),
                ));
            };
            let segments = whisper_segments(&output_path.with_extension("json"))?
                .into_iter()
                .map(|segment| Segment {
                    text: spelling.correct(&segment.text),
                    ..segment
                })
                .collect();
            Ok((
                transcript(&spelling.correct(text.trim()), segments)?,
                output.peak,
            ))
        }
        "sherpa-onnx" => {
            let wav = wav(&audio.path)?;
            let source = audio.path.clone();
            let parts = blocking(move || cut(&source, &wav, SHERPA_PART_SECONDS)).await?;
            let mut runs: Vec<&[Part]> = Vec::new();
            let mut first = 0;
            let mut heard = 0.0;
            for (at, part) in parts.iter().enumerate() {
                let length = (part.end - part.start) as f64 / f64::from(wav.rate);
                if at > first && heard + length > SHERPA_RUN_SECONDS {
                    runs.push(&parts[first..at]);
                    first = at;
                    heard = 0.0;
                }
                heard += length;
            }
            if first < parts.len() {
                runs.push(&parts[first..]);
            }
            let mut texts = Vec::with_capacity(parts.len());
            let mut peak = Peak::default();
            for (done, run) in runs.iter().enumerate() {
                let mut command =
                    audio_command(&engines::companion_binary(&spec, "sherpa-onnx-offline"));
                for (part, flag) in [
                    ("encoder", "--whisper-encoder"),
                    ("decoder", "--whisper-decoder"),
                    ("tokens", "--tokens"),
                ] {
                    command.arg(format!(
                        "{flag}={}",
                        required_asset(&model, part)?.display()
                    ));
                }
                command.arg("--provider=cpu");
                if let Some(threads) = config.threads {
                    command.arg(format!("--num-threads={threads}"));
                }
                if let Some(language) = &config.language {
                    if language != "auto" {
                        command.arg(format!("--whisper-language={language}"));
                    }
                }
                command.arg(format!(
                    "--whisper-task={}",
                    if config.translate == Some(true) {
                        "translate"
                    } else {
                        "transcribe"
                    }
                ));
                let written: Vec<PathBuf> = (0..run.len())
                    .map(|index| dir.path().join(format!("part-{index:04}.wav")))
                    .collect();
                command.arg("--").args(&written);
                let (source, pieces, files) = (audio.path.clone(), run.to_vec(), written.clone());
                blocking(move || {
                    for (part, file) in pieces.iter().zip(&files) {
                        write_part(&source, &wav, part, file)?;
                    }
                    Ok(())
                })
                .await?;
                // Each part's result is one JSON line on stdout, and an
                // hour of parts writes more of them than the kept tail of
                // the output holds, so the lines are kept as they come.
                let lines = Arc::new(Mutex::new(Vec::new()));
                let kept = lines.clone();
                let output = execute(
                    state,
                    id,
                    &model.engine,
                    command,
                    None,
                    ceiling.clone(),
                    move |line| {
                        if line.trim_start().starts_with('{') {
                            kept.lock().unwrap().push(line.to_owned());
                        }
                        None
                    },
                )
                .await?;
                for file in written {
                    std::fs::remove_file(file)?;
                }
                let lines = std::mem::take(&mut *lines.lock().unwrap());
                let results: Vec<Value> = lines
                    .iter()
                    .map(|line| serde_json::from_str(line))
                    .collect::<std::result::Result<_, _>>()
                    .context("transcription runtime did not return JSON")?;
                anyhow::ensure!(
                    results.len() == run.len(),
                    "sherpa-onnx answered {} of {} parts",
                    results.len(),
                    run.len()
                );
                for result in results {
                    texts.push(
                        spelling.correct(
                            result["text"]
                                .as_str()
                                .context("transcription runtime returned no text")?,
                        ),
                    );
                }
                peak = most(peak, output.peak);
                if runs.len() > 1 {
                    state
                        .renders
                        .progress(state, id, (done + 1) as f64 / runs.len() as f64);
                }
            }
            Ok((transcript_of(&wav, &parts, texts)?, peak))
        }
        engine => Err(fail(
            "engine_absent",
            format!("{engine} has no transcription adapter"),
        )),
    }
}

/// The options `speak` puts on sherpa-onnx's text-to-speech program for a
/// VITS voice or a Kokoro voice, whichever the model is.
pub const SPEAK: crate::engines::Required = crate::engines::Required {
    program: None,
    help: &["--help"],
    options: &[
        "--vits-model",
        "--vits-tokens",
        "--vits-data-dir",
        "--kokoro-model",
        "--kokoro-tokens",
        "--kokoro-data-dir",
        "--kokoro-voices",
        "--provider",
        "--output-filename",
    ],
};

/// The part that a voice's network fills, by the model type its ONNX file
/// states: `speak` runs VITS and Kokoro networks.
pub fn voice_part(model_type: &str) -> Result<&'static str> {
    match model_type {
        "vits" => Ok("vits"),
        "kokoro" => Ok("kokoro"),
        other => anyhow::bail!(
            "This voice is a {other} network, which the Server's speech jobs do not run"
        ),
    }
}

/// Runs a speech job and answers the WAV with the most memory the runtime
/// held. sherpa-onnx synthesizes the text one sentence at a time and
/// reports the share of sentences done.
pub async fn speak(
    state: &SharedState,
    id: &str,
    model_id: &str,
    text: String,
    config: AudioConfig,
    ceiling: crate::job::Ceiling,
) -> Result<(Made, Peak)> {
    let (model, spec) = runtime(state, model_id)?;
    let dir = crate::render::scratch("hearthscale-speech-")?;
    let output_path = dir.path().join("speech.wav");
    let mut command = audio_command(&engines::binary(&spec));
    let (kind, weights) = if let Some(weights) = library::asset_path(&model, "kokoro") {
        ("kokoro", weights)
    } else {
        ("vits", required_asset(&model, "vits")?)
    };
    command.arg(format!("--{kind}-model={}", weights.display()));
    command.arg(format!(
        "--{kind}-tokens={}",
        required_asset(&model, "tokens")?.display()
    ));
    let phoneme = model
        .files
        .iter()
        .find(|file| file.part == "phonemes")
        .context("speech model has no phoneme data")?;
    let (prefix, _) = phoneme
        .path
        .split_once("espeak-ng-data/")
        .context("speech phoneme data must be under espeak-ng-data")?;
    command.arg(format!(
        "--{kind}-data-dir={}",
        library::dir(&model.id)
            .join(prefix)
            .join("espeak-ng-data")
            .display()
    ));
    if kind == "kokoro" {
        command.arg(format!(
            "--kokoro-voices={}",
            required_asset(&model, "voices")?.display()
        ));
        let lexicons: Vec<_> = model
            .files
            .iter()
            .filter(|file| file.part == "lexicon")
            .map(|file| {
                library::file_path(&model.id, file)
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();
        if !lexicons.is_empty() {
            command.arg(format!("--kokoro-lexicon={}", lexicons.join(",")));
        }
        if let Some(language) = config
            .language
            .as_ref()
            .filter(|language| language.as_str() != "auto")
        {
            command.arg(format!("--kokoro-lang={language}"));
        }
    }
    command.arg("--provider=cpu");
    if let Some(threads) = config.threads {
        command.arg(format!("--num-threads={threads}"));
    }
    if let Some(speaker) = config.speaker {
        command.arg(format!("--sid={speaker}"));
    }
    if let Some(speed) = config.speed {
        command.arg(format!("--speed={speed}"));
    }
    command
        .arg(format!("--output-filename={}", output_path.display()))
        .arg("--")
        .arg(text);
    let output = execute(
        state,
        id,
        &model.engine,
        command,
        Some(SPEECH_DEADLINE),
        ceiling,
        speech_progress,
    )
    .await?;
    wav(&output_path).context("speech runtime produced no valid WAV")?;
    let speech = Output::kept("speech.wav", "audio/wav", &output_path)?;
    Ok((Made::one(speech), output.peak))
}

/// whisper-cli's `--print-progress` line on stderr: `…: progress =  35%`.
fn whisper_progress(line: &str) -> Option<f64> {
    let (_, rest) = line.split_once("progress =")?;
    let percent: f64 = rest.trim().strip_suffix('%')?.trim().parse().ok()?;
    Some(percent / 100.0).filter(|fraction| (0.0..=1.0).contains(fraction))
}

/// The line sherpa-onnx's speech program prints on stdout as each sentence
/// is done: `sample=N, progress=F`, where F is the share of sentences done.
fn speech_progress(line: &str) -> Option<f64> {
    let (_, rest) = line.split_once("progress=")?;
    let fraction: f64 = rest.trim().parse().ok()?;
    (0.0..=1.0).contains(&fraction).then_some(fraction)
}

/// Whether whisper.cpp weights transcribe English only, which the `.en`
/// in their name says; the engine ignores a language or a translation
/// setting for them.
pub fn english_only(model: &ModelRecord) -> bool {
    model.engine == "whisper.cpp"
        && model.files.iter().any(|file| {
            let name = file.path.rsplit('/').next().unwrap_or(&file.path);
            file.part == "weights" && (name.contains(".en.") || name.contains(".en-"))
        })
}

fn required_asset(model: &ModelRecord, part: &str) -> Result<PathBuf> {
    library::asset_path(model, part)
        .with_context(|| format!("{} requires a {part} asset", model.id))
}

/// What a WAV file's format chunk states, and where its audio lies.
#[derive(Clone, Copy)]
pub struct Wav {
    pub format: u16,
    pub channels: u16,
    pub bits: u16,
    pub rate: u32,
    byte_rate: u32,
    block_align: u16,
    /// Where the audio chunk's bytes start in the file.
    offset: u64,
    /// The audio chunk's bytes.
    data: u64,
}

impl Wav {
    /// The length of the audio.
    pub fn seconds(&self) -> f64 {
        self.data as f64 / f64::from(self.byte_rate)
    }
}

/// Reads a RIFF WAVE file's one format chunk and one audio chunk from their
/// headers, leaving its audio on disk.
pub fn wav(path: &Path) -> Result<Wav> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = std::fs::File::open(path)?;
    let length = file.metadata()?.len();
    let mut head = [0u8; 12];
    anyhow::ensure!(
        length >= 44
            && file.read_exact(&mut head).is_ok()
            && &head[..4] == b"RIFF"
            && &head[8..12] == b"WAVE",
        "upload a WAV file"
    );
    let mut offset = 12u64;
    let mut format = None;
    let mut data = None;
    while offset + 8 <= length {
        let mut chunk = [0u8; 8];
        file.seek(SeekFrom::Start(offset))?;
        file.read_exact(&mut chunk)?;
        let size = u64::from(u32::from_le_bytes([chunk[4], chunk[5], chunk[6], chunk[7]]));
        let start = offset + 8;
        let end = start + size;
        anyhow::ensure!(end <= length, "truncated WAV file");
        if &chunk[..4] == b"fmt " {
            anyhow::ensure!(format.is_none(), "WAV file has multiple format chunks");
            anyhow::ensure!(size >= 16, "invalid WAV format");
            let mut fields = [0u8; 16];
            file.read_exact(&mut fields)?;
            let field = |at: usize| u16::from_le_bytes([fields[at], fields[at + 1]]);
            let wide = |at: usize| {
                u32::from_le_bytes([fields[at], fields[at + 1], fields[at + 2], fields[at + 3]])
            };
            let found = Wav {
                format: field(0),
                channels: field(2),
                rate: wide(4),
                byte_rate: wide(8),
                block_align: field(12),
                bits: field(14),
                offset: 0,
                data: 0,
            };
            anyhow::ensure!(
                found.channels > 0
                    && found.block_align > 0
                    && found.rate.checked_mul(u32::from(found.block_align))
                        == Some(found.byte_rate),
                "WAV file has an invalid sample rate or block alignment"
            );
            format = Some(found);
        }
        if &chunk[..4] == b"data" {
            anyhow::ensure!(
                data.is_none() && size > 0,
                "WAV file has an invalid audio data chunk"
            );
            data = Some((start, size));
        }
        offset = end + (size % 2);
    }
    let (Some(format), Some((offset, data))) = (format, data) else {
        anyhow::bail!("WAV file has no audio");
    };
    anyhow::ensure!(
        data.is_multiple_of(u64::from(format.block_align)),
        "WAV file has an invalid audio data chunk"
    );
    Ok(Wav {
        offset,
        data,
        ..format
    })
}

/// Checks a mono, 16-bit PCM WAV file and answers its length in seconds.
fn validate_wav(path: &Path) -> Result<f64> {
    let wav = wav(path)?;
    anyhow::ensure!(
        wav.format == 1 && wav.channels == 1 && wav.bits == 16,
        "upload a mono, 16-bit PCM WAV file"
    );
    anyhow::ensure!(
        (LOWEST_RATE..=384000).contains(&wav.rate) && wav.block_align == 2,
        "WAV file has an invalid sample rate or block alignment"
    );
    Ok(wav.seconds())
}

/// The header of a mono, 16-bit PCM WAV file of `bytes` of audio.
pub fn wav_header(rate: u32, bytes: u32) -> [u8; 44] {
    let mut header = [0u8; 44];
    header[..4].copy_from_slice(b"RIFF");
    header[4..8].copy_from_slice(&(36 + bytes).to_le_bytes());
    header[8..16].copy_from_slice(b"WAVEfmt ");
    header[16..20].copy_from_slice(&16u32.to_le_bytes());
    header[20..22].copy_from_slice(&1u16.to_le_bytes());
    header[22..24].copy_from_slice(&1u16.to_le_bytes());
    header[24..28].copy_from_slice(&rate.to_le_bytes());
    header[28..32].copy_from_slice(&(rate * 2).to_le_bytes());
    header[32..34].copy_from_slice(&2u16.to_le_bytes());
    header[34..36].copy_from_slice(&16u16.to_le_bytes());
    header[36..40].copy_from_slice(b"data");
    header[40..44].copy_from_slice(&bytes.to_le_bytes());
    header
}

fn audio_command(binary: &Path) -> Command {
    let mut command = Command::new(binary);
    if let Some(directory) = binary.parent() {
        command.current_dir(directory);
    }
    command
}

/// Runs the job's process to its end on a blocking thread, under the job's
/// cancel, the deadline where one is given and its memory ceiling, and
/// reports each fraction `progress` reads off a line of its output, which
/// sees every line.
async fn execute(
    state: &SharedState,
    id: &str,
    engine: &str,
    command: Command,
    deadline: Option<Duration>,
    ceiling: crate::job::Ceiling,
    progress: impl Fn(&str) -> Option<f64> + Send + Sync + 'static,
) -> Result<crate::job::Output> {
    let state = state.clone();
    let id = id.to_owned();
    let engine = engine.to_owned();
    tokio::task::spawn_blocking(move || {
        crate::job::run(
            &engine,
            command,
            deadline,
            ceiling,
            || state.renders.cancelled(&id),
            |line| {
                if let Some(fraction) = progress(line) {
                    state.renders.progress(&state, &id, fraction);
                }
            },
        )
    })
    .await
    .context("audio worker failed")?
}
