use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use axum::extract::{DefaultBodyLimit, Multipart, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use serde_json::json;

use crate::engines::{self, EngineSpec};
use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::model_settings::AudioConfig;
use crate::state::SharedState;
use crate::supervise;

const MAX_AUDIO_BYTES: usize = 25 * 1024 * 1024;

pub struct Workers {
    slots: Arc<tokio::sync::Semaphore>,
    jobs: Mutex<(bool, Vec<Weak<AtomicBool>>)>,
}

impl Workers {
    pub fn new() -> Self {
        Self {
            slots: Arc::new(tokio::sync::Semaphore::new(2)),
            jobs: Mutex::new((false, Vec::new())),
        }
    }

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

struct Lease {
    activity: Arc<Activity>,
    cancelled: Arc<AtomicBool>,
}

struct Activity {
    state: SharedState,
    model: String,
    _slot: tokio::sync::OwnedSemaphorePermit,
}

impl Drop for Activity {
    fn drop(&mut self) {
        self.state.release(&self.model);
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        self.cancelled.store(true, Ordering::Release);
    }
}

async fn acquire(
    state: &SharedState,
    id: &str,
    role: &str,
) -> Result<(ModelRecord, EngineSpec, AudioConfig, Lease)> {
    let (slot, cancelled) = state.audio.acquire()?;
    let _lock = state.residency.lock().await;
    let model = state
        .model(id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {id}")))?;
    anyhow::ensure!(model.role == role, "{id} does not provide {role}");
    anyhow::ensure!(library::present(&model), "download {id} before using it");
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
    state.touch(id, |runtime| runtime.active += 1);
    let lease = Lease {
        activity: Arc::new(Activity {
            state: state.clone(),
            model: id.to_owned(),
            _slot: slot,
        }),
        cancelled,
    };
    Ok((model, spec, config, lease))
}

fn refusal(error: anyhow::Error) -> Response {
    let text = format!("{error:#}");
    let (code, message) = text
        .split_once(": ")
        .filter(|(code, _)| code.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'))
        .unwrap_or(("invalid_request", &text));
    let status = match code {
        "model_unknown" => StatusCode::NOT_FOUND,
        "no_capacity" => StatusCode::CONFLICT,
        "engine_failed" | "engine_absent" => StatusCode::SERVICE_UNAVAILABLE,
        _ => StatusCode::BAD_REQUEST,
    };
    (
        status,
        Json(json!({"error":{"code":code,"message":message}})),
    )
        .into_response()
}

async fn transcribe(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<crate::server::Peer>>,
    multipart: Multipart,
) -> Response {
    match transcription(&state, peer, multipart).await {
        Ok(text) => Json(json!({ "text": text })).into_response(),
        Err(error) => refusal(error),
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
    while let Some(field) = multipart.next_field().await? {
        let name = field
            .name()
            .context("multipart field has no name")?
            .to_owned();
        anyhow::ensure!(fields.insert(name.clone()), "duplicate audio field {name}");
        if name == "file" {
            let bytes = field.bytes().await?;
            anyhow::ensure!(bytes.len() <= MAX_AUDIO_BYTES, "audio exceeds 25 MB");
            audio = Some(bytes);
        } else {
            let value = field.text().await?;
            anyhow::ensure!(value.len() <= 1024, "audio field {name} is too long");
            match name.as_str() {
                "model" => model_id = Some(value),
                "language" => language = Some(value),
                "response_format" => anyhow::ensure!(
                    value == "json",
                    "transcriptions support response_format=json"
                ),
                _ => anyhow::bail!("unsupported transcription field {name}"),
            }
        }
    }
    let audio = audio.context("a WAV file is required")?;
    validate_wav(&audio)?;
    let model_id = model_id.context("model is required")?;
    let (model, spec, mut config, lease) = acquire(state, &model_id, "transcription").await?;
    if let Some(language) = language {
        config.language = Some(language);
    }
    config.validate()?;
    let (principal, kind) = match &peer {
        Some(peer) => (peer.0 .0.as_str(), "peer"),
        None => ("loopback", "platform"),
    };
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
            if let Some(language) = &config.language {
                command.args(["-l", language]);
            }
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
        engine => anyhow::bail!("{engine} has no transcription adapter"),
    }
    let output = run(
        command,
        lease.cancelled.clone(),
        lease.activity.clone(),
        dir.clone(),
    )
    .await?;
    if model.engine == "whisper.cpp" {
        return Ok(std::fs::read_to_string(output_path.with_extension("txt"))?
            .trim()
            .to_owned());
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
        Err(error) => refusal(error),
    }
}

async fn synthesize(
    state: &SharedState,
    peer: Option<axum::Extension<crate::server::Peer>>,
    request: crate::contract::AudioSpeechRequest,
) -> Result<Vec<u8>> {
    if state
        .model(&request.model)
        .is_some_and(|model| model.role == "music")
    {
        anyhow::ensure!(
            request.voice.is_none() && request.speed.is_none(),
            "Music uses instructions for vocals and tempo; voice and speed are speech settings"
        );
        anyhow::ensure!(
            request
                .response_format
                .as_deref()
                .is_none_or(|value| value == "wav"),
            "Music supports response_format=wav"
        );
        let (principal, kind) = match &peer {
            Some(peer) => (peer.0 .0.as_str(), "peer"),
            None => ("loopback", "platform"),
        };
        state.note_surface(principal, kind, &request.model);
        return crate::music::synthesize(
            state,
            &request.model,
            request.input,
            request
                .instructions
                .context("Music requires instructions describing the song")?,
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
    anyhow::ensure!(
        request.instructions.is_none()
            && request.duration.is_none()
            && request.seed.is_none()
            && request.steps.is_none()
            && request.guidance_scale.is_none(),
        "Music parameters require a music model"
    );
    anyhow::ensure!(
        !request.input.trim().is_empty() && request.input.len() <= 16000,
        "speech input must contain 1–16000 bytes of text"
    );
    anyhow::ensure!(
        request
            .response_format
            .as_deref()
            .is_none_or(|format| format == "wav"),
        "speech supports response_format=wav"
    );
    let (model, spec, mut config, lease) = acquire(state, &request.model, "speech").await?;
    anyhow::ensure!(
        model.engine == "sherpa-onnx",
        "{} has no speech synthesis adapter",
        model.engine
    );
    if let Some(voice) = request.voice {
        config.speaker = Some(
            voice
                .parse()
                .context("voice must be a numeric speaker ID")?,
        );
    }
    if let Some(speed) = request.speed {
        config.speed = Some(speed);
    }
    config.validate()?;
    let (principal, kind) = match &peer {
        Some(peer) => (peer.0 .0.as_str(), "peer"),
        None => ("loopback", "platform"),
    };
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
    run(
        command,
        lease.cancelled.clone(),
        lease.activity.clone(),
        dir.clone(),
    )
    .await?;
    let wav = std::fs::read(&output_path).context("speech runtime produced no WAV")?;
    anyhow::ensure!(
        wav.len() >= 44 && wav.starts_with(b"RIFF"),
        "speech runtime produced an invalid WAV"
    );
    Ok(wav)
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
                !data && size > 0 && size % 2 == 0,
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

async fn run(
    mut command: Command,
    cancelled: Arc<AtomicBool>,
    activity: Arc<Activity>,
    directory: Arc<tempfile::TempDir>,
) -> Result<String> {
    tokio::task::spawn_blocking(move || {
        let _keepalive = (activity, directory);
        anyhow::ensure!(
            !cancelled.load(Ordering::Acquire),
            "speech request was cancelled"
        );
        let mut child = command.spawn().context("starting speech runtime")?;
        supervise::adopt(&child);
        let pid = child.id();
        let stdout = child.stdout.take().context("speech stdout unavailable")?;
        let stderr = child.stderr.take().context("speech stderr unavailable")?;
        let out = std::thread::spawn(move || bounded_output(stdout));
        let err = std::thread::spawn(move || bounded_output(stderr));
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
        if !status.success() {
            return Err(fail(
                "engine_failed",
                format!(
                    "speech runtime exited {status}: {}",
                    String::from_utf8_lossy(&stderr)
                ),
            ));
        }
        String::from_utf8(stdout).context("speech output is not UTF-8")
    })
    .await
    .context("speech worker failed")?
}

fn bounded_output(mut reader: impl Read) -> std::io::Result<Vec<u8>> {
    let mut output = Vec::new();
    let mut buffer = [0; 4096];
    loop {
        let count = reader.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        output.extend_from_slice(&buffer[..count]);
        if output.len() > 1024 * 1024 {
            output.drain(..output.len() - 1024 * 1024);
        }
    }
    Ok(output)
}
