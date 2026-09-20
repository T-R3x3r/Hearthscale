//! Transcription and speech synthesis: one whisper.cpp or sherpa-onnx
//! process per request, run to completion under a two-slot limit, with
//! the WAV in and out on disk in a folder that goes with the request.
//! A music model answers the speech route too, through the render queue.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use axum::extract::{DefaultBodyLimit, Multipart, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use serde_json::json;

use crate::engines::{self, EngineSpec};
use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::model_settings::AudioConfig;
use crate::server::{principal_of, refuse};
use crate::state::SharedState;
use crate::supervise;

const MAX_AUDIO_BYTES: usize = 25 * 1024 * 1024;

pub struct Workers {
    slots: Arc<tokio::sync::Semaphore>,
    jobs: Mutex<(bool, Vec<Weak<AtomicBool>>)>,
}

impl Default for Workers {
    fn default() -> Self {
        Self {
            slots: Arc::new(tokio::sync::Semaphore::new(2)),
            jobs: Mutex::new((false, Vec::new())),
        }
    }
}

impl Workers {
    fn acquire(&self) -> Result<(tokio::sync::OwnedSemaphorePermit, Arc<AtomicBool>)> {
        let mut jobs = self.jobs.lock().unwrap();
        anyhow::ensure!(!jobs.0, "speech workers are shutting down");
        let slot = self
            .slots
            .clone()
            .try_acquire_owned()
            .map_err(|_| fail("no_capacity", "both speech workers are busy"))?;
        let cancelled = Arc::new(AtomicBool::new(false));
        jobs.1.retain(|job| job.strong_count() > 0);
        jobs.1.push(Arc::downgrade(&cancelled));
        Ok((slot, cancelled))
    }

    pub async fn shutdown(&self) {
        {
            let mut jobs = self.jobs.lock().unwrap();
            jobs.0 = true;
            for job in jobs.1.iter().filter_map(Weak::upgrade) {
                job.store(true, Ordering::Release);
            }
        }
        if tokio::time::timeout(
            Duration::from_secs(10),
            self.slots.clone().acquire_many_owned(2),
        )
        .await
        .is_err()
        {
            tracing::error!("speech workers did not exit within ten seconds of shutdown");
        }
    }
}

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/v1/audio/transcriptions", post(transcribe))
        .route("/v1/audio/speech", post(speech))
        .layer(DefaultBodyLimit::max(MAX_AUDIO_BYTES + 65536))
}

/// What one run holds until its process ends: the worker slot, the request
/// counted on the model, and the flag the handler raises when the caller
/// goes away, which ends the process.
struct Run {
    held: Arc<Held>,
    cancelled: Arc<AtomicBool>,
}

struct Held {
    _lease: crate::state::Lease,
    _slot: tokio::sync::OwnedSemaphorePermit,
}

impl Drop for Run {
    fn drop(&mut self) {
        self.cancelled.store(true, Ordering::Release);
    }
}

async fn acquire(
    state: &SharedState,
    id: &str,
    role: &str,
) -> Result<(ModelRecord, EngineSpec, AudioConfig, Run)> {
    let (slot, cancelled) = state.audio.acquire()?;
    let _lock = state.residency.lock().await;
    let model = state
        .model(id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {id}")))?;
    if model.role != role {
        return Err(fail(
            "invalid_request",
            format!("{id} does not provide {role}"),
        ));
    }
    if !library::present(&model) {
        return Err(fail("model_unavailable", format!("{id} is not downloaded")));
    }
    let spec = {
        let engines = state.engines.lock().unwrap();
        engines.selected_binary(&model.engine)?;
        engines
            .selected_row(&model.engine)
            .context("selected audio runtime is missing")?
            .spec
            .clone()
    };
    let config = state.resolved_settings(&model).audio;
    let run = Run {
        held: Arc::new(Held {
            _lease: state.lease(id),
            _slot: slot,
        }),
        cancelled,
    };
    Ok((model, spec, config, run))
}

/// A request the caller got wrong, as the code says.
fn invalid(message: impl Into<String>) -> anyhow::Error {
    fail("invalid_request", message)
}

async fn transcribe(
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
            if value.len() > 1024 {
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
    validate_wav(&audio).map_err(|e| invalid(e.to_string()))?;
    let model_id = model_id.ok_or_else(|| invalid("model is required"))?;
    let (model, spec, mut config, run) = acquire(state, &model_id, "transcription").await?;
    if let Some(language) = language {
        config.language = Some(language);
    }
    config.validate()?;
    let (principal, kind) = principal_of(&peer);
    state.note_surface(principal, kind, &model_id);
    let dir = Arc::new(
        tempfile::Builder::new()
            .prefix("hearthscale-audio-")
            .tempdir()?,
    );
    let input = dir.path().join("input.wav");
    std::fs::write(&input, &audio)?;
    let mut command;
    let output_path = dir.path().join("transcript");
    match model.engine.as_str() {
        "whisper.cpp" => {
            command = audio_command(&engines::companion_binary(&spec, "whisper-cli"));
            command
                .arg("-m")
                .arg(required_asset(&model, "weights")?)
                .arg("-f")
                .arg(&input)
                .args(["-otxt", "-of"])
                .arg(&output_path)
                .arg("-ng");
            if let Some(threads) = config.threads {
                command.args(["-t", &threads.to_string()]);
            }
            command.args(["-l", config.language.as_deref().unwrap_or("auto")]);
            if config.translate == Some(true) {
                command.arg("-tr");
            }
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
        }
        engine => {
            return Err(fail(
                "engine_absent",
                format!("{engine} has no transcription adapter"),
            ))
        }
    }
    let (output, errors) = execute(&model.engine, command, run, dir.clone()).await?;
    if model.engine == "whisper.cpp" {
        // whisper-cli exits 0 with no transcript when it refuses an
        // argument, and says why in one stderr line among its usage text.
        return match std::fs::read_to_string(output_path.with_extension("txt")) {
            Ok(text) => Ok(text.trim().to_owned()),
            Err(_) => {
                let reason = errors
                    .lines()
                    .map(str::trim)
                    .find(|line| line.contains("error"))
                    .or_else(|| errors.lines().map(str::trim).find(|line| !line.is_empty()))
                    .unwrap_or_default();
                Err(fail(
                    "engine_failed",
                    format!("whisper.cpp wrote no transcript: {reason}"),
                ))
            }
        };
    }
    let result: serde_json::Value =
        serde_json::from_str(output.trim()).context("transcription runtime did not return JSON")?;
    Ok(result["text"]
        .as_str()
        .context("transcription runtime returned no text")?
        .to_owned())
}

async fn speech(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<crate::server::Peer>>,
    Json(request): Json<crate::contract::AudioSpeechRequest>,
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
    request: crate::contract::AudioSpeechRequest,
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
    if model.role == "music" {
        if request.voice.is_some() || request.speed.is_some() {
            return Err(invalid(
                "Music uses instructions for vocals and tempo; voice and speed are speech settings",
            ));
        }
        state.note_surface(principal, kind, &request.model);
        return crate::music::synthesize(
            state,
            &request.model,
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
        .await;
    }
    if request.instructions.is_some()
        || request.duration.is_some()
        || request.seed.is_some()
        || request.steps.is_some()
        || request.guidance_scale.is_some()
    {
        return Err(invalid("Music parameters require a music model"));
    }
    if request.input.trim().is_empty() || request.input.len() > 16000 {
        return Err(invalid("speech input must contain 1–16000 bytes of text"));
    }
    let (model, spec, mut config, run) = acquire(state, &model.id, "speech").await?;
    if model.engine != "sherpa-onnx" {
        return Err(fail(
            "engine_absent",
            format!("{} has no speech synthesis adapter", model.engine),
        ));
    }
    if let Some(voice) = request.voice {
        config.speaker = Some(
            voice
                .parse()
                .map_err(|_| invalid("voice must be a numeric speaker ID"))?,
        );
    }
    if let Some(speed) = request.speed {
        config.speed = Some(speed);
    }
    config.validate()?;
    state.note_surface(principal, kind, &request.model);
    let dir = Arc::new(
        tempfile::Builder::new()
            .prefix("hearthscale-speech-")
            .tempdir()?,
    );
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
        .arg(request.input);
    execute(&model.engine, command, run, dir.clone()).await?;
    let wav = std::fs::read(&output_path).context("speech runtime produced no WAV")?;
    anyhow::ensure!(
        wav.len() >= 44 && wav.starts_with(b"RIFF"),
        "speech runtime produced an invalid WAV"
    );
    Ok(wav)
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

fn validate_wav(bytes: &[u8]) -> Result<()> {
    anyhow::ensure!(
        bytes.len() >= 44 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WAVE",
        "upload a mono, 16-bit PCM WAV file"
    );
    let mut offset = 12;
    let mut pcm = false;
    let mut data = false;
    while offset + 8 <= bytes.len() {
        let size = u32::from_le_bytes(bytes[offset + 4..offset + 8].try_into()?) as usize;
        let start = offset + 8;
        let end = start.checked_add(size).context("invalid WAV chunk size")?;
        anyhow::ensure!(end <= bytes.len(), "truncated WAV file");
        if &bytes[offset..offset + 4] == b"fmt " {
            anyhow::ensure!(!pcm, "WAV file has multiple format chunks");
            anyhow::ensure!(size >= 16, "invalid WAV format");
            let format = u16::from_le_bytes(bytes[start..start + 2].try_into()?);
            let channels = u16::from_le_bytes(bytes[start + 2..start + 4].try_into()?);
            let bits = u16::from_le_bytes(bytes[start + 14..start + 16].try_into()?);
            let sample_rate = u32::from_le_bytes(bytes[start + 4..start + 8].try_into()?);
            let byte_rate = u32::from_le_bytes(bytes[start + 8..start + 12].try_into()?);
            let block_align = u16::from_le_bytes(bytes[start + 12..start + 14].try_into()?);
            anyhow::ensure!(
                format == 1 && channels == 1 && bits == 16,
                "upload a mono, 16-bit PCM WAV file"
            );
            anyhow::ensure!(
                (8000..=384000).contains(&sample_rate)
                    && byte_rate == sample_rate * 2
                    && block_align == 2,
                "WAV file has an invalid sample rate or block alignment"
            );
            pcm = true;
        }
        if &bytes[offset..offset + 4] == b"data" {
            anyhow::ensure!(
                !data && size > 0 && size.is_multiple_of(2),
                "WAV file has an invalid audio data chunk"
            );
            data = true;
        }
        offset = end + (size % 2);
    }
    anyhow::ensure!(pcm && data, "WAV file has no PCM audio");
    Ok(())
}

fn audio_command(binary: &Path) -> Command {
    let mut command = Command::new(binary);
    if let Some(directory) = binary.parent() {
        command.current_dir(directory);
    }
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    supervise::group(&mut command);
    command
}

/// Runs the process to its end on a blocking thread, which keeps the run
/// and its folder alive past the handler: a dropped handler raises the
/// cancel flag and the thread ends the process. Answers what the process
/// wrote to stdout and to stderr; every line of both goes to the Server
/// log as the engine's output.
async fn execute(
    engine: &str,
    mut command: Command,
    run: Run,
    directory: Arc<tempfile::TempDir>,
) -> Result<(String, String)> {
    let cancelled = run.cancelled.clone();
    let held = run.held.clone();
    let engine = engine.to_owned();
    tokio::task::spawn_blocking(move || {
        let _keepalive = (held, directory);
        anyhow::ensure!(
            !cancelled.load(Ordering::Acquire),
            "speech request was cancelled"
        );
        let mut child = command.spawn().context("starting speech runtime")?;
        supervise::adopt(&child);
        let pid = child.id();
        let stdout = child.stdout.take().context("speech stdout unavailable")?;
        let stderr = child.stderr.take().context("speech stderr unavailable")?;
        let out = {
            let engine = engine.clone();
            std::thread::spawn(move || bounded_output(&engine, stdout))
        };
        let err = std::thread::spawn(move || bounded_output(&engine, stderr));
        let started = Instant::now();
        let result = loop {
            if cancelled.load(Ordering::Acquire) || started.elapsed() > Duration::from_secs(600) {
                supervise::kill(pid);
                let _ = child.wait();
                break Err(fail(
                    "engine_failed",
                    "speech request cancelled or exceeded ten minutes",
                ));
            }
            match child.try_wait() {
                Ok(Some(status)) => break Ok(status),
                Ok(None) => std::thread::sleep(Duration::from_millis(25)),
                Err(error) => {
                    supervise::kill(pid);
                    let _ = child.wait();
                    break Err(error.into());
                }
            }
        };
        supervise::release(pid);
        let stdout = out
            .join()
            .map_err(|_| anyhow::anyhow!("speech output reader failed"))??;
        let stderr = err
            .join()
            .map_err(|_| anyhow::anyhow!("speech error reader failed"))??;
        let status = result?;
        let stderr = String::from_utf8_lossy(&stderr).into_owned();
        if !status.success() {
            return Err(fail(
                "engine_failed",
                format!("speech runtime exited {status}: {stderr}"),
            ));
        }
        Ok((
            String::from_utf8(stdout).context("speech output is not UTF-8")?,
            stderr,
        ))
    })
    .await
    .context("speech worker failed")?
}

/// Reads a stream to its end, keeping its last mebibyte and logging each
/// complete line as the engine's output.
fn bounded_output(engine: &str, mut reader: impl Read) -> std::io::Result<Vec<u8>> {
    let mut output = Vec::new();
    let mut line = Vec::new();
    let mut buffer = [0; 4096];
    loop {
        let count = reader.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        for byte in &buffer[..count] {
            if *byte == b'\n' || *byte == b'\r' {
                if !line.is_empty() {
                    crate::diagnostics::runtime(engine, &String::from_utf8_lossy(&line));
                    line.clear();
                }
            } else {
                line.push(*byte);
            }
        }
        output.extend_from_slice(&buffer[..count]);
        if output.len() > 1024 * 1024 {
            output.drain(..output.len() - 1024 * 1024);
        }
    }
    if !line.is_empty() {
        crate::diagnostics::runtime(engine, &String::from_utf8_lossy(&line));
    }
    Ok(output)
}
