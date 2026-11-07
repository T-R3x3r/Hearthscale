//! Streaming transcription. A client opens a stream on a transcription
//! model, sends 16 kHz mono 16-bit little-endian PCM in base64 as it
//! comes, and reads what was said as server-sent events: `partial` the
//! open segment's words so far, `segment` a closed segment's text with its
//! start and end in seconds, in order, `error` a segment that failed, and
//! `done` after the last segment once the client ends the stream.
//!
//! A model that streams on a resident engine is live: the engine hears the
//! sound as it comes, its words so far are the partials, and it ends a
//! segment at a pause where the stream has pauses, else at the stream's
//! end. Any other model has the sound cut by the Server: a 20 ms stretch
//! louder than -45 dBFS opens a segment with the 200 ms before it, and
//! where the stream has pauses, 600 ms of quiet or 20 s of length close it;
//! each closed segment runs as one interactive transcription. The hint
//! words a stream opens with go to the live engine's session, or to each
//! segment's transcription. Every engine hears a short quiet ahead of the
//! sound, which keeps the first word of a person who speaks as the microphone
//! opens. A stream nobody feeds or reads for a minute is dropped.

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::convert::Infallible;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use anyhow::{bail, Context, Result};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::Json;
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::json;
use tokio::sync::{mpsc, Notify};
use tokio_tungstenite::tungstenite::Message;

use crate::contract::{
    TranscriptionStreamAudio, TranscriptionStreamEvent, TranscriptionStreamOpen,
    TranscriptionStreamOpened,
};
use crate::fail::fail;
use crate::library::ModelRecord;
use crate::render::Priority;
use crate::resident::lost;
use crate::server::refuse;
use crate::spelling::Spelling;
use crate::state::SharedState;

const RATE: u32 = 16_000;
/// 20 ms of samples.
const FRAME: usize = 320;
/// The loudness above which a stretch of sound holds a voice.
pub(crate) const VOICE_DBFS: f64 = -45.0;
/// The quiet frames that close a segment, 600 ms.
const PAUSE: usize = 30;
/// The quiet that ends a live segment where the stream has pauses.
const PAUSE_MS: u64 = 600;
/// The quiet that ends a live segment where it runs until the stream's
/// end: longer than a stream lives unread.
const WHOLE_MS: u64 = 24 * 60 * 60 * 1000;
/// The longest segment where the stream has pauses, 20 s.
const LONGEST: usize = 1000;
/// The most samples one segment holds: a WAV of 25 MiB.
const MOST_SAMPLES: usize = (crate::audio::MAX_AUDIO_BYTES - 44) / 2;
/// The frames before a voice a segment begins with, 200 ms.
const BEFORE: usize = 10;
const IDLE: Duration = Duration::from_secs(60);
/// The most PCM one request carries, 10 s.
const MOST_BYTES: usize = 10 * RATE as usize * 2;
/// The most a request's body takes: the PCM in base64, in JSON.
const MOST_BODY: usize = MOST_BYTES * 4 / 3 + 1024;
/// How long a byte of kept sound takes to go to an engine that hears it again:
/// a tenth of the 31 µs it takes to speak.
const AGAIN_MICROS_PER_BYTE: u64 = 3;
/// The quiet an engine hears ahead of a stream's sound, 300 ms of PCM: a model
/// loses a word whose start comes with the first sound it hears.
const LEAD_BYTES: usize = 3 * RATE as usize / 10 * 2;
/// The most PCM a live stream keeps to hear again on another device, 30 min.
const MOST_KEPT: usize = 30 * 60 * RATE as usize * 2;

/// What a stream has told its reader, and the reader's wake-up.
#[derive(Default)]
struct Told {
    said: Mutex<Said>,
    changed: Notify,
}

/// Every segment, error and `done` of a stream in order, and the open
/// segment's latest words, which replace the words before them.
#[derive(Default)]
struct Said {
    events: Vec<TranscriptionStreamEvent>,
    partial: Option<TranscriptionStreamEvent>,
    /// How many partials came, so a reader knows one it has not read.
    partials: u64,
}

impl Told {
    fn push(&self, event: TranscriptionStreamEvent) {
        {
            let mut said = self.said.lock().unwrap_or_else(|e| e.into_inner());
            if matches!(event, TranscriptionStreamEvent::Partial { .. }) {
                said.partial = Some(event);
                said.partials += 1;
            } else {
                said.partial = None;
                said.events.push(event);
            }
        }
        self.changed.notify_waiters();
    }
}

/// The sound a live stream's engine is sent, and the stream's end.
enum Sound {
    Pcm(Vec<u8>),
    End,
}

struct Open {
    index: u64,
    /// The frame the segment starts at, counted from the stream's start.
    start: u64,
    samples: Vec<i16>,
    quiet: usize,
}

/// The sound of a stream the Server cuts into segments.
#[derive(Default)]
struct Cut {
    /// Samples that do not fill a frame yet.
    pending: Vec<i16>,
    /// Frames heard since the stream began.
    heard: u64,
    before: VecDeque<Vec<i16>>,
    open: Option<Open>,
    next: u64,
    /// Segment transcriptions still running.
    working: usize,
    ended: bool,
    /// The next segment whose event goes out, so segments go in order.
    told: u64,
    finished: HashMap<u64, TranscriptionStreamEvent>,
}

/// What a stream does with its sound.
enum Hearing {
    Cut(Mutex<Cut>),
    /// A resident engine hears the sound; its bridge task takes it here.
    Live {
        sound: mpsc::UnboundedSender<Sound>,
        ended: AtomicBool,
        bridge: tokio::task::AbortHandle,
    },
}

struct Stream {
    /// Who opened the stream, as the channel names it; its transcription
    /// jobs are that requester's.
    requester: String,
    model: String,
    language: Option<String>,
    pauses: bool,
    translate: bool,
    words: Option<Vec<String>>,
    aliases: Option<BTreeMap<String, Vec<String>>>,
    hearing: Hearing,
    /// Leaves out the sound that holds no voice, where the stream asks.
    gate: Option<tokio::sync::Mutex<crate::silence::Gate>>,
    told: Arc<Told>,
    touched: Mutex<Instant>,
}

impl Drop for Stream {
    fn drop(&mut self) {
        if let Hearing::Live { bridge, .. } = &self.hearing {
            bridge.abort();
        }
    }
}

impl Stream {
    fn cut(&self) -> MutexGuard<'_, Cut> {
        match &self.hearing {
            Hearing::Cut(cut) => cut.lock().unwrap_or_else(|e| e.into_inner()),
            Hearing::Live { .. } => unreachable!("a live stream has no cut"),
        }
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

    fn ended(&self) -> bool {
        match &self.hearing {
            Hearing::Cut(_) => self.cut().ended,
            Hearing::Live { ended, .. } => ended.load(Ordering::Acquire),
        }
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
        self.held().get(id).cloned()
    }

    fn holds(&self, id: &str) -> bool {
        self.held().contains_key(id)
    }

    /// Drops every stream nobody has fed or read for a minute.
    pub fn sweep(&self) {
        self.held().retain(|_, stream| !stream.idle());
    }
}

/// The loudness of a stretch of 16-bit samples, in dBFS.
pub(crate) fn loudness(frame: &[i16]) -> f64 {
    let sum: f64 = frame.iter().map(|s| f64::from(*s).powi(2)).sum();
    let rms = (sum / frame.len().max(1) as f64).sqrt() / 32768.0;
    if rms > 0.0 {
        20.0 * rms.log10()
    } else {
        -100.0
    }
}

/// A mono 16 kHz 16-bit WAV file of samples, after the quiet ahead of them.
fn wav_of(samples: &[i16]) -> Vec<u8> {
    let bytes = LEAD_BYTES + samples.len() * 2;
    let mut wav = Vec::with_capacity(44 + bytes);
    wav.extend_from_slice(&crate::audio::wav_header(RATE, bytes as u32));
    wav.resize(wav.len() + LEAD_BYTES, 0);
    for sample in samples {
        wav.extend_from_slice(&sample.to_le_bytes());
    }
    wav
}

/// The text of one interactive transcription over samples.
async fn transcribe(state: &SharedState, stream: &Stream, samples: &[i16]) -> Result<String> {
    let id = crate::audio::submit_transcription_of(
        state,
        &stream.requester,
        &stream.model,
        Priority::Interactive,
        &wav_of(samples),
        crate::audio::Asked {
            language: stream.language.clone(),
            translate: Some(stream.translate),
            words: stream.words.clone(),
            aliases: stream.aliases.clone(),
        },
    )
    .await?;
    let bytes = crate::render::output(state, id).await?;
    Ok(String::from_utf8_lossy(&bytes).trim().to_string())
}

/// Transcribes a closed segment, which the caller has counted in
/// `working`, then tells the segments that are ready in order, and `done`
/// after the last one of an ended stream.
fn close(state: &SharedState, stream: &Arc<Stream>, open: Open) {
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
        let mut cut = stream.cut();
        cut.working -= 1;
        cut.finished.insert(open.index, event);
        loop {
            let told = cut.told;
            let Some(event) = cut.finished.remove(&told) else {
                break;
            };
            stream.told.push(event);
            cut.told += 1;
        }
        if cut.ended && cut.working == 0 && cut.open.is_none() {
            stream.told.push(TranscriptionStreamEvent::Done);
        }
    });
}

/// Takes the sound of a stream the Server cuts: frames it, opens and
/// closes segments, and starts their transcriptions. Sound that comes
/// once the stream has ended is dropped, so no segment opens after its
/// last one.
fn hear(state: &SharedState, stream: &Arc<Stream>, bytes: &[u8]) {
    let mut closed = Vec::new();
    {
        let mut cut = stream.cut();
        if cut.ended {
            return;
        }
        cut.pending
            .extend(bytes.as_chunks().0.iter().copied().map(i16::from_le_bytes));
        while cut.pending.len() >= FRAME {
            let frame: Vec<i16> = cut.pending.drain(..FRAME).collect();
            let voiced = loudness(&frame) > VOICE_DBFS;
            let heard = cut.heard;
            cut.heard += 1;
            if cut.open.is_none() {
                if voiced {
                    let mut samples: Vec<i16> = cut.before.drain(..).flatten().collect();
                    let start = heard - (samples.len() / FRAME) as u64;
                    samples.extend_from_slice(&frame);
                    let index = cut.next;
                    cut.next += 1;
                    cut.open = Some(Open {
                        index,
                        start,
                        samples,
                        quiet: 0,
                    });
                } else {
                    cut.before.push_back(frame);
                    if cut.before.len() > BEFORE {
                        cut.before.pop_front();
                    }
                }
                continue;
            }
            let open = cut.open.as_mut().expect("an open segment");
            open.samples.extend_from_slice(&frame);
            open.quiet = if voiced { 0 } else { open.quiet + 1 };
            let paused =
                stream.pauses && (open.quiet >= PAUSE || open.samples.len() >= LONGEST * FRAME);
            if paused || open.samples.len() >= MOST_SAMPLES {
                if let Some(open) = cut.open.take() {
                    cut.working += 1;
                    closed.push(open);
                }
            }
        }
    }
    for open in closed {
        close(state, stream, open);
    }
}

/// Closes the open segment of a stream the Server cuts, where a gate left out
/// a pause and the stream has pauses.
fn pause(state: &SharedState, stream: &Arc<Stream>) {
    if !stream.pauses {
        return;
    }
    let open = {
        let mut cut = stream.cut();
        let open = cut.open.take();
        if open.is_some() {
            cut.working += 1;
        }
        open
    };
    if let Some(open) = open {
        close(state, stream, open);
    }
}

/// Gives a stream what its gate let through.
fn pass(state: &SharedState, stream: &Arc<Stream>, pieces: Vec<crate::silence::Piece>) {
    for piece in pieces {
        match (piece, &stream.hearing) {
            (crate::silence::Piece::Sound(pcm), Hearing::Cut(_)) => hear(state, stream, &pcm),
            (crate::silence::Piece::Gap, Hearing::Cut(_)) => pause(state, stream),
            (crate::silence::Piece::Sound(pcm), Hearing::Live { sound, .. }) => {
                let _ = sound.send(Sound::Pcm(pcm));
            }
            (crate::silence::Piece::Gap, Hearing::Live { .. }) => {}
        }
    }
}

/// Where a live stream's engine is in the sound it heard.
#[derive(Default)]
struct Heard {
    index: u64,
    /// The open segment's words so far.
    open: String,
    /// The words after them that may still change.
    tentative: String,
    /// The second the open segment starts at.
    start: f64,
    /// The sound of the open segment, for its engine to hear again if it fails.
    kept: Vec<Vec<u8>>,
    kept_bytes: usize,
    /// More sound than a stream keeps has gone by.
    lost_some: bool,
    /// No more sound comes.
    ending: bool,
    /// The engine runs on a graphics device.
    on_device: bool,
}

/// One event of the engine's realtime socket.
#[derive(Deserialize)]
struct EngineEvent {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    delta: String,
    #[serde(default)]
    transcript: String,
    #[serde(default)]
    text: String,
    error: Option<EngineError>,
}

#[derive(Deserialize)]
struct EngineError {
    #[serde(default)]
    code: String,
    message: String,
}

/// The `session.update` a live stream's engine is sent first: the sound's
/// rate, the quiet that ends a segment, the language, the translation and the
/// hint words.
fn session(
    language: Option<&str>,
    pauses: bool,
    translate: bool,
    words: Option<&[String]>,
) -> serde_json::Value {
    let mut session = json!({
        "sample_rate": RATE,
        "endpointing_ms": if pauses { PAUSE_MS } else { WHOLE_MS },
    });
    if let Some(language) = language {
        session["language"] = json!(language);
    }
    if translate {
        session["translate"] = json!(true);
    }
    if let Some(words) = words {
        session["speech_contexts"] = crate::resident::speech_contexts(words);
    }
    json!({ "type": "session.update", "session": session })
}

/// Hears a live stream's sound on its model's engine, after its session
/// update, and tells what the engine heard, then `done`; a failure is told
/// as an error of the open segment.
async fn bridge(
    state: SharedState,
    model: ModelRecord,
    update: serde_json::Value,
    spelled: Spelled,
    mut sound: mpsc::UnboundedReceiver<Sound>,
    told: Arc<Told>,
) {
    let mut heard = Heard::default();
    let mut result = live(
        &state, &model, &update, &spelled, &mut sound, &told, &mut heard,
    )
    .await;
    if let Err(e) = &result {
        if !heard.lost_some
            && state
                .residents
                .fall_back(&state, &model, heard.on_device, e)
        {
            tracing::warn!("{} failed while it heard a stream: {e:#}", model.id);
            result = live(
                &state, &model, &update, &spelled, &mut sound, &told, &mut heard,
            )
            .await;
        }
    }
    if let Err(e) = result {
        told.push(TranscriptionStreamEvent::Error {
            index: heard.index,
            message: crate::fail::message(&e),
        });
    }
    told.push(TranscriptionStreamEvent::Done);
}

/// The words a live stream's text is spelled by.
struct Spelled {
    words: Option<Vec<String>>,
    aliases: Option<BTreeMap<String, Vec<String>>>,
}

/// The open segment's words and those that may still change, as a reader takes
/// them.
fn partial(heard: &Heard, spelling: &Spelling) -> TranscriptionStreamEvent {
    let tentative = heard.tentative.trim();
    TranscriptionStreamEvent::Partial {
        index: heard.index,
        text: spelling.correct(heard.open.trim()),
        tentative: (!tentative.is_empty()).then(|| spelling.correct(tentative)),
    }
}

async fn live(
    state: &SharedState,
    model: &ModelRecord,
    update: &serde_json::Value,
    spelled: &Spelled,
    sound: &mut mpsc::UnboundedReceiver<Sound>,
    told: &Told,
    heard: &mut Heard,
) -> Result<()> {
    let engine = state.residents.hold(state, model).await?;
    heard.on_device = engine.on_device;
    heard.open.clear();
    heard.tentative.clear();
    let took_hints = engine
        .hints
        .unwrap_or_else(|| crate::audio::takes_hints(model));
    let spelling = Spelling::new(
        spelled.words.as_deref(),
        spelled.aliases.as_ref(),
        !took_hints,
    );
    let (socket, _) = tokio_tungstenite::connect_async(engine.realtime())
        .await
        .map_err(|e| lost(format!("the speech engine's socket did not open: {e}")))?;
    let (mut to, mut from) = socket.split();
    // An engine that cannot send its events stops reading sound, so a send must
    // never keep this loop from reading them. A send that fails ends only the
    // sending: the reading tells whether the engine said why first.
    let (out, mut going) = mpsc::unbounded_channel::<Message>();
    let sending = async move {
        while let Some(message) = going.recv().await {
            if to.send(message).await.is_err() {
                break;
            }
        }
        std::future::pending::<()>().await
    };
    tokio::pin!(sending);
    let send = |message| {
        let _ = out.send(message);
    };
    send(Message::text(update.to_string()));
    send(Message::binary(vec![0; LEAD_BYTES]));
    let mut samples = (heard.start * f64::from(RATE)) as u64;
    let mut again: VecDeque<Vec<u8>> = std::mem::take(&mut heard.kept).into();
    let commit = Message::text(json!({ "type": "input_audio_buffer.commit" }).to_string());
    if heard.ending && again.is_empty() {
        send(commit.clone());
    }
    let pace = tokio::time::sleep(Duration::ZERO);
    tokio::pin!(pace);
    loop {
        tokio::select! {
            () = &mut sending => {}
            () = &mut pace, if !again.is_empty() => {
                let pcm = again.pop_front().expect("the branch runs while sound is left");
                samples += (pcm.len() / 2) as u64;
                // An engine hears a burst of sound badly, so what it hears again
                // comes at ten times the pace of speech.
                pace.as_mut().reset(
                    tokio::time::Instant::now()
                        + Duration::from_micros(pcm.len() as u64 * AGAIN_MICROS_PER_BYTE),
                );
                send(Message::binary(pcm));
                if heard.ending && again.is_empty() {
                    send(commit.clone());
                }
            }
            next = sound.recv(), if !heard.ending && again.is_empty() => match next {
                Some(Sound::Pcm(pcm)) => {
                    samples += (pcm.len() / 2) as u64;
                    heard.kept_bytes += pcm.len();
                    if heard.kept_bytes > MOST_KEPT {
                        heard.lost_some = true;
                        heard.kept.clear();
                    }
                    if !heard.lost_some {
                        heard.kept.push(pcm.clone());
                    }
                    send(Message::binary(pcm));
                }
                Some(Sound::End) | None => {
                    heard.ending = true;
                    send(commit.clone());
                }
            },
            message = from.next() => {
                let Some(message) = message else {
                    return Err(lost("the speech engine closed its socket"));
                };
                let message =
                    message.map_err(|e| lost(format!("the speech engine's socket broke: {e}")))?;
                let Message::Text(text) = message else {
                    continue;
                };
                let event: EngineEvent = serde_json::from_str(&text)
                    .context("the speech engine sent an event that does not read")?;
                match event.kind.as_str() {
                    "conversation.item.input_audio_transcription.delta" if !event.delta.is_empty() => {
                        heard.open.push_str(&event.delta);
                        told.push(partial(heard, &spelling));
                    }
                    "conversation.item.input_audio_transcription.tentative" => {
                        heard.tentative = event.text;
                        told.push(partial(heard, &spelling));
                    }
                    "conversation.item.input_audio_transcription.completed" => {
                        let end = samples as f64 / f64::from(RATE);
                        let text = event.transcript.trim();
                        if !text.is_empty() {
                            told.push(TranscriptionStreamEvent::Segment {
                                index: heard.index,
                                start: heard.start,
                                end,
                                text: spelling.correct(text),
                            });
                            heard.index += 1;
                        }
                        heard.start = end;
                        heard.open.clear();
                        heard.tentative.clear();
                        heard.kept.clear();
                        heard.kept_bytes = 0;
                        heard.lost_some = false;
                    }
                    "input_audio_buffer.committed" if heard.ending => return Ok(()),
                    "error" => {
                        let error = event.error.unwrap_or(EngineError {
                            code: String::new(),
                            message: String::new(),
                        });
                        if error.code == crate::transcribe_host::BUSY_CODE {
                            return Err(fail(crate::transcribe_host::BUSY_CODE, error.message));
                        }
                        bail!("the speech engine refused the sound: {}", error.message);
                    }
                    _ => {}
                }
            }
        }
    }
}

/// Whether a model streams: its runtime keeps it resident and its file
/// states an encoder that hears sound as it comes.
async fn streams(state: &SharedState, model: &ModelRecord) -> Result<bool> {
    let resident = state.engines.lock().unwrap().shape_of(&model.engine)
        == Some(crate::engines::Shape::Resident);
    if !resident {
        return Ok(false);
    }
    let weights = crate::library::asset_path(model, "weights")
        .with_context(|| format!("{} requires a weights asset", model.id))?;
    Ok(
        tokio::task::spawn_blocking(move || crate::gguf::inspect(&weights))
            .await??
            .streams,
    )
}

async fn open(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<crate::server::Peer>>,
    Json(request): Json<TranscriptionStreamOpen>,
) -> Response {
    let usable = {
        let _plan = state.residency.lock().await;
        crate::audio::transcriber(&state, &request.model)
    };
    let model = match usable {
        Ok(model) => model,
        Err(e) => return refuse(e),
    };
    if let Some(words) = &request.words {
        if let Err(e) = crate::audio::check_words(&state, &model, words) {
            return refuse(e);
        }
    }
    if let Some(aliases) = &request.aliases {
        if let Err(e) = crate::audio::check_aliases(aliases) {
            return refuse(e);
        }
    }
    let live = match streams(&state, &model).await {
        Ok(live) => live,
        Err(e) => return refuse(e),
    };
    let saved = state.resolved_settings(&model).audio;
    let language = request
        .language
        .or(saved.language)
        .filter(|language| language != "auto");
    let translate =
        request.translate.or(saved.translate).unwrap_or(false) && crate::audio::translates(&model);
    let told = Arc::new(Told::default());
    let hearing = if live {
        let (sound, heard) = mpsc::unbounded_channel();
        let bridge = tokio::spawn(bridge(
            state.clone(),
            model.clone(),
            session(
                language.as_deref(),
                request.pauses,
                translate,
                request
                    .words
                    .as_deref()
                    .filter(|_| crate::audio::takes_hints(&model)),
            ),
            Spelled {
                words: request.words.clone(),
                aliases: request.aliases.clone(),
            },
            heard,
            told.clone(),
        ));
        Hearing::Live {
            sound,
            ended: AtomicBool::new(false),
            bridge: bridge.abort_handle(),
        }
    } else {
        Hearing::Cut(Mutex::new(Cut::default()))
    };
    let gate = request
        .filter_silence
        .then(|| crate::silence::Gate::open(&state, live))
        .flatten()
        .map(tokio::sync::Mutex::new);
    let id = hex::encode(rand::random::<[u8; 8]>());
    state.streams.held().insert(
        id.clone(),
        Arc::new(Stream {
            requester: crate::server::principal_of(&peer).0.to_owned(),
            model: model.id,
            language,
            pauses: request.pauses,
            translate,
            words: request.words,
            aliases: request.aliases,
            hearing,
            gate,
            told,
            touched: Mutex::new(Instant::now()),
        }),
    );
    Json(TranscriptionStreamOpened { id, live }).into_response()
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
    if stream.ended() {
        return refuse(fail("invalid_request", "the stream has ended"));
    }
    if body.len() > MOST_BYTES || !body.len().is_multiple_of(2) {
        return refuse(fail(
            "invalid_request",
            "send at most 10 s of 16-bit samples at a time",
        ));
    }
    stream.touch();
    let pieces = match &stream.gate {
        Some(gate) => gate.lock().await.hear(body).await,
        None => vec![crate::silence::Piece::Sound(body)],
    };
    pass(&state, &stream, pieces);
    StatusCode::NO_CONTENT.into_response()
}

async fn end(State(state): State<SharedState>, Path(id): Path<String>) -> Response {
    let Some(stream) = state.streams.get(&id) else {
        return unknown(&id);
    };
    stream.touch();
    if let Some(gate) = &stream.gate {
        let pieces = gate.lock().await.end().await;
        pass(&state, &stream, pieces);
    }
    match &stream.hearing {
        Hearing::Live { sound, ended, .. } => {
            if !ended.swap(true, Ordering::AcqRel) {
                let _ = sound.send(Sound::End);
            }
        }
        Hearing::Cut(_) => {
            let open = {
                let mut cut = stream.cut();
                if cut.ended {
                    return StatusCode::NO_CONTENT.into_response();
                }
                cut.ended = true;
                let open = cut.open.take();
                if open.is_some() {
                    cut.working += 1;
                } else if cut.working == 0 {
                    stream.told.push(TranscriptionStreamEvent::Done);
                }
                open
            };
            if let Some(open) = open {
                close(&state, &stream, open);
            }
        }
    }
    StatusCode::NO_CONTENT.into_response()
}

async fn drop_stream(State(state): State<SharedState>, Path(id): Path<String>) -> Response {
    let dropped = state.streams.held().remove(&id);
    match dropped {
        Some(stream) => {
            stream.told.changed.notify_waiters();
            StatusCode::NO_CONTENT.into_response()
        }
        None => unknown(&id),
    }
}

/// Where a reader is in what its stream told.
struct Reader {
    state: SharedState,
    id: String,
    stream: Arc<Stream>,
    /// The next of the stream's events to send.
    at: usize,
    /// The partials sent or passed over.
    partials: u64,
}

/// Sends a stream's events, then its open segment's latest words where
/// they are new. A reader keeps its stream from going idle, and ends after
/// `done` or once the stream is dropped.
async fn events(State(state): State<SharedState>, Path(id): Path<String>) -> Response {
    let Some(stream) = state.streams.get(&id) else {
        return unknown(&id);
    };
    let reader = Reader {
        state,
        id,
        stream,
        at: 0,
        partials: 0,
    };
    let sent = futures_util::stream::unfold(reader, |mut reader| async move {
        loop {
            reader.stream.touch();
            let told = reader.stream.told.clone();
            let changed = told.changed.notified();
            tokio::pin!(changed);
            changed.as_mut().enable();
            let next = {
                let said = told.said.lock().unwrap_or_else(|e| e.into_inner());
                let last = reader.at.checked_sub(1).and_then(|i| said.events.get(i));
                if matches!(last, Some(TranscriptionStreamEvent::Done)) {
                    return None;
                }
                if let Some(event) = said.events.get(reader.at) {
                    reader.at += 1;
                    Some(event.clone())
                } else if said.partials > reader.partials {
                    reader.partials = said.partials;
                    said.partial.clone()
                } else {
                    None
                }
            };
            if let Some(event) = next {
                let sent = Event::default().data(serde_json::to_string(&event).unwrap_or_default());
                return Some((Ok::<Event, Infallible>(sent), reader));
            }
            if !reader.state.streams.holds(&reader.id) {
                return None;
            }
            let _ = tokio::time::timeout(IDLE / 2, changed).await;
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
