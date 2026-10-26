//! Streaming transcription. A client opens a stream on a transcription
//! model, sends 16 kHz mono 16-bit little-endian PCM in base64 as it
//! comes, and reads what was said as server-sent events. The Server cuts the sound
//! into voiced segments: a 20 ms stretch louder than -45 dBFS opens one
//! with the 200 ms before it, and 600 ms of quiet or 20 s of length close
//! it. Each closed segment, and every 1.5 s the segment still open, runs
//! as an interactive transcription job. A `partial` event carries the
//! open segment's text so far, a `segment` event a closed segment's text
//! with its start and end in seconds, in order; `done` follows the last
//! segment once the client ends the stream. A stream nobody feeds or
//! reads for a minute is dropped.

use std::collections::{HashMap, VecDeque};
use std::convert::Infallible;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use anyhow::Result;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::Json;
use tokio::sync::Notify;

use crate::contract::{
    TranscriptionStreamAudio, TranscriptionStreamEvent, TranscriptionStreamOpen,
    TranscriptionStreamOpened,
};
use crate::fail::fail;
use crate::render::Priority;
use crate::server::refuse;
use crate::state::SharedState;

const RATE: u32 = 16_000;
/// 20 ms of samples.
const FRAME: usize = 320;
const VOICE_DBFS: f64 = -45.0;
/// The quiet frames that close a segment, 600 ms.
const PAUSE: usize = 30;
/// The longest segment, 20 s.
const LONGEST: usize = 1000;
/// The frames before a voice a segment begins with, 200 ms.
const BEFORE: usize = 10;
/// The shortest open segment a partial transcribes, 1 s.
const PARTIAL_LEAST: usize = 50;
const PARTIAL_EVERY: Duration = Duration::from_millis(1500);
const IDLE: Duration = Duration::from_secs(60);
/// The most PCM one request carries, 10 s.
const MOST_BYTES: usize = 10 * RATE as usize * 2;
/// The most a request's body takes: the PCM in base64, in JSON.
const MOST_BODY: usize = MOST_BYTES * 4 / 3 + 1024;

struct Open {
    index: u64,
    /// The frame the segment starts at, counted from the stream's start.
    start: u64,
    samples: Vec<i16>,
    quiet: usize,
}

#[derive(Default)]
struct Inner {
    /// Samples that do not fill a frame yet.
    pending: Vec<i16>,
    /// Frames heard since the stream began.
    heard: u64,
    before: VecDeque<Vec<i16>>,
    open: Option<Open>,
    next: u64,
    /// Segment jobs still running.
    working: usize,
    partial_running: bool,
    last_partial: Option<Instant>,
    ended: bool,
    events: Vec<TranscriptionStreamEvent>,
    /// The next segment whose event goes out, so segments go in order.
    told: u64,
    finished: HashMap<u64, TranscriptionStreamEvent>,
}

struct Stream {
    model: String,
    language: Option<String>,
    inner: Mutex<Inner>,
    changed: Notify,
    touched: Mutex<Instant>,
}

impl Stream {
    fn inner(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn touch(&self) {
        *self.touched.lock().unwrap_or_else(|e| e.into_inner()) = Instant::now();
    }

    fn idle(&self) -> bool {
        self.touched
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .elapsed()
            > IDLE
    }

    fn push(&self, event: TranscriptionStreamEvent) {
        self.inner().events.push(event);
        self.changed.notify_waiters();
    }
}

#[derive(Default)]
pub struct Streams {
    held: Mutex<HashMap<String, Arc<Stream>>>,
}

impl Streams {
    fn held(&self) -> MutexGuard<'_, HashMap<String, Arc<Stream>>> {
        self.held.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn get(&self, id: &str) -> Option<Arc<Stream>> {
        let mut held = self.held();
        held.retain(|_, stream| !stream.idle());
        held.get(id).cloned()
    }
}

fn loudness(frame: &[i16]) -> f64 {
    let sum: f64 = frame.iter().map(|s| f64::from(*s).powi(2)).sum();
    let rms = (sum / frame.len().max(1) as f64).sqrt() / 32768.0;
    if rms > 0.0 {
        20.0 * rms.log10()
    } else {
        -100.0
    }
}

/// A mono 16 kHz 16-bit WAV file of samples.
fn wav_of(samples: &[i16]) -> Vec<u8> {
    let data = (samples.len() * 2) as u32;
    let mut wav = Vec::with_capacity(44 + data as usize);
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data).to_le_bytes());
    wav.extend_from_slice(b"WAVEfmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&RATE.to_le_bytes());
    wav.extend_from_slice(&(RATE * 2).to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes());
    wav.extend_from_slice(&16u16.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data.to_le_bytes());
    for sample in samples {
        wav.extend_from_slice(&sample.to_le_bytes());
    }
    wav
}

/// The text of one interactive transcription job over samples.
async fn transcribe(state: &SharedState, stream: &Stream, samples: &[i16]) -> Result<String> {
    let id = crate::audio::submit_transcription(
        state,
        &stream.model,
        Priority::Interactive,
        wav_of(samples),
        stream.language.clone(),
    )
    .await?;
    let bytes = crate::render::output(state, id).await?;
    Ok(String::from_utf8_lossy(&bytes).trim().to_string())
}

/// Runs a closed segment's job, then sends the segments that are ready
/// in order, and `done` after the last one of an ended stream.
fn close(state: &SharedState, stream: &Arc<Stream>, open: Open) {
    stream.inner().working += 1;
    let state = state.clone();
    let stream = stream.clone();
    tokio::spawn(async move {
        let end = open.start + (open.samples.len() / FRAME) as u64;
        let seconds = |frames: u64| frames as f64 * FRAME as f64 / f64::from(RATE);
        let event = match transcribe(&state, &stream, &open.samples).await {
            Ok(text) => TranscriptionStreamEvent::Segment {
                index: open.index,
                start: seconds(open.start),
                end: seconds(end),
                text,
            },
            Err(e) => TranscriptionStreamEvent::Error {
                index: open.index,
                message: format!("{e:#}"),
            },
        };
        let mut ready = Vec::new();
        let finished = {
            let mut inner = stream.inner();
            inner.working -= 1;
            inner.finished.insert(open.index, event);
            loop {
                let told = inner.told;
                let Some(event) = inner.finished.remove(&told) else {
                    break;
                };
                ready.push(event);
                inner.told += 1;
            }
            inner.ended && inner.working == 0 && inner.open.is_none()
        };
        for event in ready {
            stream.push(event);
        }
        if finished {
            stream.push(TranscriptionStreamEvent::Done);
        }
    });
}

/// Transcribes the open segment so far, unless one runs or ran lately.
fn partial(state: &SharedState, stream: &Arc<Stream>) {
    let (index, samples) = {
        let mut inner = stream.inner();
        let due = inner
            .last_partial
            .is_none_or(|at| at.elapsed() >= PARTIAL_EVERY);
        let Some(open) = inner.open.as_ref() else {
            return;
        };
        if inner.partial_running || !due || open.samples.len() < PARTIAL_LEAST * FRAME {
            return;
        }
        let taken = (open.index, open.samples.clone());
        inner.partial_running = true;
        inner.last_partial = Some(Instant::now());
        taken
    };
    let state = state.clone();
    let stream = stream.clone();
    tokio::spawn(async move {
        let text = transcribe(&state, &stream, &samples).await;
        let still_open = {
            let mut inner = stream.inner();
            inner.partial_running = false;
            inner.open.as_ref().is_some_and(|open| open.index == index)
        };
        if let (Ok(text), true) = (text, still_open) {
            stream.push(TranscriptionStreamEvent::Partial { index, text });
        }
    });
}

/// Takes sound: frames it, opens and closes segments, and starts the
/// jobs.
fn hear(state: &SharedState, stream: &Arc<Stream>, bytes: &[u8]) {
    let mut closed = Vec::new();
    {
        let mut inner = stream.inner();
        let samples = bytes
            .chunks_exact(2)
            .map(|pair| i16::from_le_bytes([pair[0], pair[1]]));
        inner.pending.extend(samples);
        while inner.pending.len() >= FRAME {
            let frame: Vec<i16> = inner.pending.drain(..FRAME).collect();
            let voiced = loudness(&frame) > VOICE_DBFS;
            let heard = inner.heard;
            inner.heard += 1;
            if inner.open.is_none() {
                if voiced {
                    let mut samples: Vec<i16> = inner.before.drain(..).flatten().collect();
                    let start = heard - (samples.len() / FRAME) as u64;
                    samples.extend_from_slice(&frame);
                    let index = inner.next;
                    inner.next += 1;
                    inner.open = Some(Open {
                        index,
                        start,
                        samples,
                        quiet: 0,
                    });
                } else {
                    inner.before.push_back(frame);
                    if inner.before.len() > BEFORE {
                        inner.before.pop_front();
                    }
                }
                continue;
            }
            let open = inner.open.as_mut().expect("an open segment");
            open.samples.extend_from_slice(&frame);
            open.quiet = if voiced { 0 } else { open.quiet + 1 };
            if open.quiet >= PAUSE || open.samples.len() >= LONGEST * FRAME {
                closed.extend(inner.open.take());
                inner.last_partial = None;
            }
        }
    }
    for open in closed {
        close(state, stream, open);
    }
    partial(state, stream);
}

async fn open(
    State(state): State<SharedState>,
    Json(request): Json<TranscriptionStreamOpen>,
) -> Response {
    let usable = {
        let _plan = state.residency.lock().await;
        crate::audio::transcriber(&state, &request.model)
    };
    if let Err(e) = usable {
        return refuse(e);
    }
    let id = hex::encode(rand::random::<[u8; 8]>());
    state.streams.held().insert(
        id.clone(),
        Arc::new(Stream {
            model: request.model,
            language: request.language,
            inner: Mutex::new(Inner::default()),
            changed: Notify::new(),
            touched: Mutex::new(Instant::now()),
        }),
    );
    Json(TranscriptionStreamOpened { id }).into_response()
}

fn unknown(id: &str) -> Response {
    refuse(fail(
        "stream_unknown",
        format!("no transcription stream {id}"),
    ))
}

async fn audio(
    State(state): State<SharedState>,
    Path(id): Path<String>,
    Json(request): Json<TranscriptionStreamAudio>,
) -> Response {
    use base64::Engine;
    let Ok(body) = base64::engine::general_purpose::STANDARD.decode(&request.pcm) else {
        return refuse(fail("invalid_request", "\"pcm\" is base64"));
    };
    let Some(stream) = state.streams.get(&id) else {
        return unknown(&id);
    };
    if stream.inner().ended {
        return refuse(fail("invalid_request", "the stream has ended"));
    }
    if body.len() > MOST_BYTES || !body.len().is_multiple_of(2) {
        return refuse(fail(
            "invalid_request",
            "send at most 10 s of 16-bit samples at a time",
        ));
    }
    stream.touch();
    hear(&state, &stream, &body);
    StatusCode::NO_CONTENT.into_response()
}

async fn end(State(state): State<SharedState>, Path(id): Path<String>) -> Response {
    let Some(stream) = state.streams.get(&id) else {
        return unknown(&id);
    };
    stream.touch();
    let (open, done) = {
        let mut inner = stream.inner();
        if inner.ended {
            return StatusCode::NO_CONTENT.into_response();
        }
        inner.ended = true;
        let open = inner.open.take();
        let done = open.is_none() && inner.working == 0;
        (open, done)
    };
    if let Some(open) = open {
        close(&state, &stream, open);
    }
    if done {
        stream.push(TranscriptionStreamEvent::Done);
    }
    StatusCode::NO_CONTENT.into_response()
}

async fn drop_stream(State(state): State<SharedState>, Path(id): Path<String>) -> Response {
    match state.streams.held().remove(&id) {
        Some(_) => StatusCode::NO_CONTENT.into_response(),
        None => unknown(&id),
    }
}

async fn events(State(state): State<SharedState>, Path(id): Path<String>) -> Response {
    let Some(stream) = state.streams.get(&id) else {
        return unknown(&id);
    };
    let sent = futures_util::stream::unfold((stream, 0usize), |(stream, at)| async move {
        loop {
            let watched = stream.clone();
            let changed = watched.changed.notified();
            tokio::pin!(changed);
            changed.as_mut().enable();
            let (last, next) = {
                let inner = stream.inner();
                let last = at.checked_sub(1).and_then(|i| inner.events.get(i).cloned());
                (last, inner.events.get(at).cloned())
            };
            if last.is_some_and(|e| matches!(e, TranscriptionStreamEvent::Done)) {
                return None;
            }
            if let Some(event) = next {
                stream.touch();
                let sent = Event::default().data(serde_json::to_string(&event).unwrap_or_default());
                return Some((Ok::<Event, Infallible>(sent), (stream, at + 1)));
            }
            if tokio::time::timeout(IDLE, changed).await.is_err() && stream.idle() {
                return None;
            }
        }
    });
    Sse::new(sent)
        .keep_alive(KeepAlive::default())
        .into_response()
}

pub fn router() -> axum::Router<SharedState> {
    axum::Router::new()
        .route("/v1/audio/transcriptions/streams", post(open))
        .route("/v1/audio/transcriptions/streams/{id}/audio", post(audio))
        .route("/v1/audio/transcriptions/streams/{id}/end", post(end))
        .route(
            "/v1/audio/transcriptions/streams/{id}/events",
            axum::routing::get(events),
        )
        .route(
            "/v1/audio/transcriptions/streams/{id}",
            axum::routing::delete(drop_stream),
        )
        .layer(axum::extract::DefaultBodyLimit::max(MOST_BODY))
}
