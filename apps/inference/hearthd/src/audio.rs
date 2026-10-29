//! Transcription, speech synthesis and diarization as jobs on the render
//! queue: the speech, transcription and diarization adapters' inputs, and
//! one whisper.cpp, sherpa-onnx or nemo-speech process per job, with the
//! WAV in and out on disk in a folder that goes with the job. The OpenAI routes queue a job and answer
//! its output once it ends; a music model answers the speech route too.

use std::path::{Path, PathBuf};
use std::process::Command;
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

use crate::adapters::{asset, object, typed, Published};
use crate::contract::Asset;
use crate::engines::{self, EngineSpec};
use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::memory::probe::Peak;
use crate::model_settings::AudioConfig;
use crate::render::{Input, Job, Made, Priority, TEXT};
use crate::server::{principal_of, refuse};
use crate::state::SharedState;

pub const MAX_AUDIO_BYTES: usize = 25 * 1024 * 1024;

/// The longest text a speech request may carry, in bytes.
pub const LONGEST_TEXT_BYTES: usize = 16000;

/// The lowest sample rate a WAV may have.
const LOWEST_RATE: u32 = 8000;

/// The most bytes a text field of a transcription form holds.
const FIELD_BYTES: usize = 1024;

/// The most bytes hint words take as whisper-cli's prompt. Whisper's text
/// context holds 448 tokens, and whisper-cli conditions on at most half of
/// it less one, keeping only the last tokens of a longer prompt; its
/// tokenizer makes no more tokens of a text than the text has bytes.
const WHISPER_PROMPT_BYTES: usize = 448 / 2 - 1;

/// The longest audio a transcription request may carry, in seconds: the
/// largest WAV at the lowest sample rate.
pub fn longest_seconds() -> u64 {
    (MAX_AUDIO_BYTES as u64) / 2 / u64::from(LOWEST_RATE)
}

/// The longest recording a separation request may carry, in seconds: the
/// largest mono 16-bit WAV at the rate separation reads.
pub fn longest_separation_seconds() -> u64 {
    (MAX_AUDIO_BYTES as u64) / 2 / u64::from(crate::audiocpp::SEPARATION_RATE)
}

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

/// The input of a speech job on a model sherpa-onnx speaks with.
pub fn speech_input(model: &ModelRecord, _: &Published) -> Option<Value> {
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
    Some(object(properties, &["text"], Map::new()))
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
const TRANSCRIBERS: [&str; 3] = ["whisper.cpp", "sherpa-onnx", "nemo-speech"];

/// The input of a transcription job. Weights that transcribe English only
/// take no language, and a model whose engine takes no hints takes no
/// words.
pub fn transcription_input(model: &ModelRecord, _: &Published) -> Option<Value> {
    if model.role != "transcription" || !TRANSCRIBERS.contains(&model.engine.as_str()) {
        return None;
    }
    let mut properties = Map::new();
    properties.insert(
        "audio".into(),
        asset("audio/wav", "A mono, 16-bit PCM WAV recording."),
    );
    if !english_only(model) {
        properties.insert(
            "language".into(),
            json!({ "type": "string", "pattern": "^[A-Za-z-]{1,16}$", "description": "The code of the spoken language, such as en, or auto." }),
        );
    }
    if let Some(bound) = words_bound(model) {
        properties.insert("words".into(), words_schema(bound));
    }
    Some(object(properties, &["audio"], Map::new()))
}

/// The most bytes a model's hint words take, with a comma and a space
/// between them; none where its engine takes no hints. whisper.cpp takes
/// them as its prompt, and nemo-speech as phrases to favour where the
/// weights state a decoder that favours phrases.
pub fn words_bound(model: &ModelRecord) -> Option<usize> {
    match model.engine.as_str() {
        "whisper.cpp" => Some(WHISPER_PROMPT_BYTES),
        "nemo-speech" => library::asset_path(model, "weights")
            .and_then(|weights| crate::gguf::inspect(&weights).ok())
            .filter(|info| info.boosts)
            .map(|_| FIELD_BYTES),
        _ => None,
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

/// Refuses hint words on a model whose engine takes none, a word that is
/// blank or holds a control character, a word nemo-speech reads as a class
/// of words, and words past the model's bound.
pub fn check_words(state: &SharedState, model: &ModelRecord, words: &[String]) -> Result<()> {
    let label = state.label(model);
    let Some(bound) = words_bound(model) else {
        return Err(invalid(format!("{label} takes no hint words")));
    };
    if words.is_empty() {
        return Err(invalid("words must name at least one word"));
    }
    for word in words {
        if word.trim().is_empty() || word.chars().any(char::is_control) {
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

/// A transcription job's input, as the adapter's schema states it.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TranscriptionJob {
    audio: Asset,
    language: Option<String>,
    words: Option<Vec<String>>,
}

pub fn transcription_queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(async move {
        let job: TranscriptionJob = typed(input)?;
        submit_transcription(
            state,
            requester,
            model,
            priority,
            job.audio.bytes()?,
            job.language,
            job.words,
        )
        .await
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

/// Queues a transcription job under the model's saved settings, with the
/// language the request names over them, and the hint words it names.
pub async fn submit_transcription(
    state: &SharedState,
    requester: &str,
    model_id: &str,
    priority: Priority,
    wav: Vec<u8>,
    language: Option<String>,
    words: Option<Vec<String>>,
) -> Result<String> {
    let seconds = validate_wav(&wav).map_err(|e| invalid(e.to_string()))?;
    let _plan = state.residency.lock().await;
    let model = transcriber(state, model_id)?;
    if let Some(words) = &words {
        check_words(state, &model, words)?;
    }
    let mut config = state.resolved_settings(&model).audio;
    if let Some(language) = language {
        config.language = Some(language);
    }
    config.validate()?;
    let seconds = seconds.round() as u64;
    state.renders.submit(Job::new(
        requester,
        model.id,
        format!("{}:{:02} of audio", seconds / 60, seconds % 60),
        Input::Transcription {
            wav,
            seconds,
            config,
            words,
        },
        priority,
    ))
}

/// The input of a diarization job on a model nemo-speech diarizes with.
pub fn diarization_input(model: &ModelRecord, _: &Published) -> Option<Value> {
    if model.role != "diarization" || model.engine != "nemo-speech" {
        return None;
    }
    let mut properties = Map::new();
    properties.insert(
        "audio".into(),
        asset("audio/wav", "A mono, 16-bit PCM WAV recording."),
    );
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
        let wav = job.audio.bytes()?;
        let seconds = validate_wav(&wav).map_err(|e| invalid(e.to_string()))?;
        let _plan = state.residency.lock().await;
        let model = usable(state, model, "diarization")?;
        let seconds = seconds.round() as u64;
        state.renders.submit(Job::new(
            requester,
            model.id,
            format!("{}:{:02} of audio", seconds / 60, seconds % 60),
            Input::Diarization { wav, seconds },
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

/// Runs a diarization job: one `nemo-speech diarize` of the recording on
/// the CPU, its speaker turns the job's data, with the most memory it
/// held.
pub async fn diarize(
    state: &SharedState,
    id: &str,
    model_id: &str,
    wav: Vec<u8>,
    ceiling: crate::job::Ceiling,
) -> Result<(Made, Peak)> {
    let (model, spec) = runtime(state, model_id)?;
    let dir = tempfile::Builder::new()
        .prefix("hearthscale-diarization-")
        .tempdir()?;
    let input = dir.path().join("input.wav");
    std::fs::write(&input, wav)?;
    let written = dir.path().join("turns.json");
    let mut command = audio_command(&engines::binary(&spec));
    command
        .arg("diarize")
        .arg(&input)
        .arg("--model")
        .arg(required_asset(&model, "weights")?)
        .args(["--format", "json", "--device", "cpu", "--output"])
        .arg(&written);
    let output = execute(state, id, &model.engine, command, ceiling, |_| None).await?;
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
    let id = submit_transcription(
        state,
        principal,
        &model_id,
        Priority::Interactive,
        audio.to_vec(),
        language,
        None,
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

/// A transcript as a job's output, with its timed segments where the
/// runtime gives them.
pub fn transcript(text: &str, segments: Option<Vec<Segment>>) -> Made {
    Made {
        data: segments.map(|segments| json!({ "segments": segments })),
        ..Made::one("transcript.txt", TEXT, text.as_bytes().to_vec())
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
/// memory the runtime held. whisper.cpp reports the share of the audio it
/// has passed and times its segments; sherpa-onnx reports nothing before
/// it ends. Hint words reach whisper.cpp, the one job engine that takes
/// them.
pub async fn transcribe(
    state: &SharedState,
    id: &str,
    model_id: &str,
    wav: Vec<u8>,
    config: AudioConfig,
    words: Option<Vec<String>>,
    ceiling: crate::job::Ceiling,
) -> Result<(Made, Peak)> {
    let (model, spec) = runtime(state, model_id)?;
    let dir = tempfile::Builder::new()
        .prefix("hearthscale-audio-")
        .tempdir()?;
    let input = dir.path().join("input.wav");
    std::fs::write(&input, wav)?;
    let output_path = dir.path().join("transcript");
    let mut command;
    let progress: fn(&str) -> Option<f64>;
    match model.engine.as_str() {
        "whisper.cpp" => {
            let mut arguments = vec![
                "-m".to_owned(),
                required_asset(&model, "weights")?.display().to_string(),
            ];
            arguments.extend(
                [
                    "-f",
                    "input.wav",
                    "-otxt",
                    "-oj",
                    "-of",
                    "transcript",
                    "-ng",
                    "-pp",
                ]
                .map(str::to_owned),
            );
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
            // whisper-cli reads its command line in the system's code page
            // on Windows and its own strings as UTF-8, so its arguments go
            // in a response file of UTF-8 lines, read from the job's folder.
            std::fs::write(dir.path().join("arguments.txt"), arguments.join("\n"))?;
            command = audio_command(&engines::companion_binary(&spec, "whisper-cli"));
            command.current_dir(dir.path()).arg("@arguments.txt");
            progress = whisper_progress;
        }
        "sherpa-onnx" => {
            command = audio_command(&engines::companion_binary(&spec, "sherpa-onnx-offline"));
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
            command.arg("--").arg(&input);
            progress = |_| None;
        }
        engine => {
            return Err(fail(
                "engine_absent",
                format!("{engine} has no transcription adapter"),
            ))
        }
    }
    let output = execute(state, id, &model.engine, command, ceiling, progress).await?;
    if model.engine == "whisper.cpp" {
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
        let segments = whisper_segments(&output_path.with_extension("json"))?;
        return Ok((transcript(text.trim(), Some(segments)), output.peak));
    }
    let result: serde_json::Value = serde_json::from_str(output.stdout.trim())
        .context("transcription runtime did not return JSON")?;
    let text = result["text"]
        .as_str()
        .context("transcription runtime returned no text")?;
    Ok((transcript(text, None), output.peak))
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
    let dir = tempfile::Builder::new()
        .prefix("hearthscale-speech-")
        .tempdir()?;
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
    let output = execute(state, id, &model.engine, command, ceiling, speech_progress).await?;
    let wav = std::fs::read(&output_path).context("speech runtime produced no WAV")?;
    anyhow::ensure!(
        wav.len() >= 44 && wav.starts_with(b"RIFF"),
        "speech runtime produced an invalid WAV"
    );
    Ok((Made::one("speech.wav", "audio/wav", wav), output.peak))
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

/// What a WAV file's format chunk states, and the bytes of its audio.
pub struct Wav {
    pub format: u16,
    pub channels: u16,
    pub bits: u16,
    pub rate: u32,
    byte_rate: u32,
    block_align: u16,
    data: usize,
}

impl Wav {
    /// The length of the audio.
    pub fn seconds(&self) -> f64 {
        self.data as f64 / f64::from(self.byte_rate)
    }
}

/// Reads a RIFF WAVE file's one format chunk and one audio chunk.
pub fn wav(bytes: &[u8]) -> Result<Wav> {
    anyhow::ensure!(
        bytes.len() >= 44 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WAVE",
        "upload a WAV file"
    );
    let mut offset = 12;
    let mut format = None;
    let mut data = None;
    while offset + 8 <= bytes.len() {
        let size = u32::from_le_bytes(bytes[offset + 4..offset + 8].try_into()?) as usize;
        let start = offset + 8;
        let end = start.checked_add(size).context("invalid WAV chunk size")?;
        anyhow::ensure!(end <= bytes.len(), "truncated WAV file");
        if &bytes[offset..offset + 4] == b"fmt " {
            anyhow::ensure!(format.is_none(), "WAV file has multiple format chunks");
            anyhow::ensure!(size >= 16, "invalid WAV format");
            let field = |at: usize| u16::from_le_bytes([bytes[start + at], bytes[start + at + 1]]);
            let wide = |at: usize| {
                u32::from_le_bytes([
                    bytes[start + at],
                    bytes[start + at + 1],
                    bytes[start + at + 2],
                    bytes[start + at + 3],
                ])
            };
            let found = Wav {
                format: field(0),
                channels: field(2),
                rate: wide(4),
                byte_rate: wide(8),
                block_align: field(12),
                bits: field(14),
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
        if &bytes[offset..offset + 4] == b"data" {
            anyhow::ensure!(
                data.is_none() && size > 0,
                "WAV file has an invalid audio data chunk"
            );
            data = Some(size);
        }
        offset = end + (size % 2);
    }
    let (Some(format), Some(data)) = (format, data) else {
        anyhow::bail!("WAV file has no audio");
    };
    anyhow::ensure!(
        data.is_multiple_of(usize::from(format.block_align)),
        "WAV file has an invalid audio data chunk"
    );
    Ok(Wav { data, ..format })
}

/// Checks a mono, 16-bit PCM WAV file and answers its length in seconds.
fn validate_wav(bytes: &[u8]) -> Result<f64> {
    let wav = wav(bytes)?;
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

fn audio_command(binary: &Path) -> Command {
    let mut command = Command::new(binary);
    if let Some(directory) = binary.parent() {
        command.current_dir(directory);
    }
    command
}

/// Runs the job's process to its end on a blocking thread, under the job's
/// cancel, a ten-minute deadline and its memory ceiling, and reports each
/// fraction `progress` reads off a line of its output.
async fn execute(
    state: &SharedState,
    id: &str,
    engine: &str,
    command: Command,
    ceiling: crate::job::Ceiling,
    progress: fn(&str) -> Option<f64>,
) -> Result<crate::job::Output> {
    let state = state.clone();
    let id = id.to_owned();
    let engine = engine.to_owned();
    tokio::task::spawn_blocking(move || {
        crate::job::run(
            &engine,
            command,
            Some(Duration::from_secs(600)),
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
