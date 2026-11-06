//! Leaves out of a stream the sound that holds no voice, on any runtime. A voice
//! detector runs as a child of its own on `transcribe.cpp`'s library, on the
//! processor, and scores each 32 ms of a stream. A gate keeps what the scores
//! call speech, with a short stretch before it and after it, so no word loses its
//! start or its end. The catalogue names the detector's file, which comes the
//! first time a stream asks; a stream that cannot have it keeps all its sound.
//! After T3 Code's `createSpeechAudio` (MIT, `LICENSE-T3Code`).

use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use serde::Deserialize;

use crate::resident::Helper;
use crate::state::SharedState;

const RATE: usize = 16_000;
/// The samples the detector scores at once, 32 ms.
const FRAME: usize = 512;
/// The score at or above which a frame holds a voice.
const VOICED: f32 = 0.3;
/// The sound kept before a voice, 450 ms.
const BEFORE_MS: usize = 450;
/// The voice a stretch must hold before it counts as speech, 60 ms.
const ONSET_MS: usize = 60;
/// The sound kept after a voice where the engine hears a stream as it comes:
/// long enough for it to end a segment by itself, 1650 ms.
const AFTER_LIVE_MS: usize = 1650;
/// The sound kept after a voice otherwise, 450 ms.
const AFTER_MS: usize = 450;
/// The sound left out that counts as a pause between segments, 600 ms.
const GAP_MS: usize = 600;
/// How long a detector that hears nothing stays loaded.
const IDLE: Duration = Duration::from_secs(600);
/// How long a stream waits for the detector's file, the first time.
const FETCH_MOST: Duration = Duration::from_secs(15);

const fn frames_of(ms: usize) -> usize {
    (ms * RATE / 1000).div_ceil(FRAME)
}

/// The catalogue's voice detector.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Detector {
    pub repo: String,
    pub revision: String,
    pub file: String,
    pub sha256: String,
}

struct Running {
    helper: Helper,
    last_used: Instant,
}

/// The detector's child, while it runs.
#[derive(Default)]
pub struct Silence {
    running: tokio::sync::Mutex<Option<Running>>,
}

/// The detector's file, fetched where it is not here yet.
async fn file_of(state: &SharedState, detector: &Detector) -> Result<PathBuf> {
    let dest = crate::paths::data_dir()
        .join("speech-helpers")
        .join(&detector.file);
    if dest.is_file() {
        return Ok(dest);
    }
    std::fs::create_dir_all(dest.parent().context("the helper's folder")?)?;
    let part = dest.with_extension("part");
    let url = format!(
        "https://huggingface.co/{}/resolve/{}/{}",
        detector.repo, detector.revision, detector.file
    );
    let cancel = AtomicBool::new(false);
    crate::download::fetch(
        &state.http,
        &url,
        &dest,
        &part,
        &detector.sha256,
        None,
        &cancel,
        |_| {},
    )
    .await?;
    Ok(dest)
}

impl Silence {
    async fn helper(&self, state: &SharedState) -> Result<Helper> {
        let mut running = self.running.lock().await;
        if let Some(held) = running.as_mut().filter(|held| held.helper.alive()) {
            held.last_used = Instant::now();
            return Ok(held.helper.clone());
        }
        let detector = crate::library::catalog()?
            .voice_detector
            .context("the catalogue names no voice detector")?;
        let binary = match state
            .engines
            .lock()
            .unwrap()
            .selected_binary(crate::transcribe_host::ENGINE)
        {
            Ok(binary) => binary,
            Err(e) => {
                state.request_family(crate::transcribe_host::ENGINE)?;
                return Err(e.context("the runtime of the voice detector is on its way"));
            }
        };
        let file = tokio::time::timeout(FETCH_MOST, file_of(state, &detector))
            .await
            .context("the voice detector's file did not come in time")??;
        let helper = crate::resident::start_helper(&state.loopback, &binary, &file).await?;
        *running = Some(Running {
            helper: helper.clone(),
            last_used: Instant::now(),
        });
        Ok(helper)
    }

    /// Stops a detector no stream has used for a while.
    pub async fn sweep(&self) {
        let mut running = self.running.lock().await;
        if running
            .as_ref()
            .is_some_and(|held| held.last_used.elapsed() > IDLE)
        {
            running.take();
        }
    }
}

/// What a gate lets through.
pub enum Piece {
    Sound(Vec<u8>),
    /// A pause was left out here.
    Gap,
}

/// The scores of one stream's sound and what they keep.
pub struct Gate {
    http: reqwest::Client,
    helper: Helper,
    id: String,
    /// The samples from frame `first` on.
    samples: Vec<i16>,
    first: usize,
    /// Each scored frame from frame `first` on is kept.
    keep: Vec<bool>,
    /// The next frame to let through.
    at: usize,
    in_speech: bool,
    onset: usize,
    hangover: usize,
    after: usize,
    /// The detector failed, so every sample goes through.
    open: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Scores {
    probs: Vec<f32>,
}

impl Gate {
    /// A gate for a stream, none where the detector cannot run: the stream then
    /// keeps all its sound.
    pub async fn open(state: &SharedState, live: bool) -> Option<Gate> {
        match state.silence.helper(state).await {
            Ok(helper) => Some(Gate {
                http: state.loopback.clone(),
                helper,
                id: hex::encode(rand::random::<[u8; 8]>()),
                samples: Vec::new(),
                first: 0,
                keep: Vec::new(),
                at: 0,
                in_speech: false,
                onset: 0,
                hangover: 0,
                after: frames_of(if live { AFTER_LIVE_MS } else { AFTER_MS }),
                open: false,
            }),
            Err(e) => {
                tracing::warn!("Filter silence is off for this stream: {e:#}");
                None
            }
        }
    }

    fn score(&mut self, scores: &[f32]) {
        for score in scores {
            let frame = self.first + self.keep.len();
            self.keep.push(false);
            let voiced = *score > VOICED;
            if !self.in_speech && voiced {
                self.onset += 1;
                if self.onset >= frames_of(ONSET_MS) {
                    self.in_speech = true;
                    self.hangover = self.after;
                    self.onset = 0;
                    let from = frame.saturating_sub(frames_of(BEFORE_MS)).max(self.first);
                    for kept in &mut self.keep[from - self.first..=frame - self.first] {
                        *kept = true;
                    }
                }
            } else if self.in_speech && voiced {
                self.hangover = self.after;
                self.keep[frame - self.first] = true;
            } else if self.in_speech && self.hangover > 0 {
                self.hangover -= 1;
                self.keep[frame - self.first] = true;
            } else {
                self.in_speech = false;
                self.onset = 0;
            }
        }
    }

    /// Takes what is decided: each kept frame, and a gap where a pause went.
    fn take(&mut self, last: bool) -> Vec<Piece> {
        if last && self.onset > 0 {
            // A word cut short before its voice was sure of itself stays.
            let from = self.keep.len().saturating_sub(frames_of(BEFORE_MS) + 1);
            self.keep[from..].fill(true);
        }
        let mut pieces = Vec::new();
        let mut kept = Vec::new();
        let mut left_out = 0;
        let scored = self.first + self.keep.len();
        let mut next = self.at;
        for frame in self.at..scored {
            if self.keep[frame - self.first] {
                if left_out >= frames_of(GAP_MS) {
                    if !kept.is_empty() {
                        pieces.push(Piece::Sound(std::mem::take(&mut kept)));
                    }
                    pieces.push(Piece::Gap);
                }
                left_out = 0;
                let start = (frame - self.first) * FRAME;
                let end = (start + FRAME).min(self.samples.len());
                for sample in &self.samples[start..end] {
                    kept.extend_from_slice(&sample.to_le_bytes());
                }
                next = frame + 1;
            } else {
                left_out += 1;
            }
        }
        if !kept.is_empty() {
            pieces.push(Piece::Sound(kept));
        }
        // A frame still inside the stretch before a voice may yet be kept.
        self.at = next.max(scored.saturating_sub(frames_of(BEFORE_MS)));
        let done = self.at - self.first;
        self.samples.drain(..(done * FRAME).min(self.samples.len()));
        self.keep.drain(..done.min(self.keep.len()));
        self.first = self.at;
        pieces
    }

    /// Every sample not yet through, once the detector has failed.
    fn let_all_through(&mut self) -> Vec<Piece> {
        self.open = true;
        self.keep.clear();
        let bytes = self.samples.drain(..).flat_map(i16::to_le_bytes).collect();
        vec![Piece::Sound(bytes)]
    }

    async fn scores(&self, route: &str, body: Vec<u8>) -> Result<Vec<f32>> {
        let answer = self
            .http
            .post(self.helper.url(&format!("/v1/vad/{}{route}", self.id)))
            .header(reqwest::header::AUTHORIZATION, self.helper.bearer())
            .body(body)
            .send()
            .await
            .context("the voice detector did not answer")?
            .error_for_status()
            .context("the voice detector refused the sound")?;
        Ok(answer.json::<Scores>().await?.probs)
    }

    /// Hears a part of the stream's sound.
    pub async fn hear(&mut self, pcm: Vec<u8>) -> Vec<Piece> {
        if self.open {
            return vec![Piece::Sound(pcm)];
        }
        self.samples.extend(
            pcm.chunks_exact(2)
                .map(|pair| i16::from_le_bytes([pair[0], pair[1]])),
        );
        match self.scores("", pcm).await {
            Ok(scores) => {
                self.score(&scores);
                self.take(false)
            }
            Err(e) => {
                tracing::warn!("Filter silence stopped: {e:#}");
                self.let_all_through()
            }
        }
    }

    /// The last of the stream's sound.
    pub async fn end(&mut self) -> Vec<Piece> {
        if self.open {
            return Vec::new();
        }
        match self.scores("/flush", Vec::new()).await {
            Ok(scores) => {
                self.score(&scores);
                self.take(true)
            }
            Err(e) => {
                tracing::warn!("Filter silence stopped: {e:#}");
                self.let_all_through()
            }
        }
    }
}

impl Drop for Gate {
    fn drop(&mut self) {
        let (http, helper, id) = (self.http.clone(), self.helper.clone(), self.id.clone());
        tokio::spawn(async move {
            let _ = http
                .delete(helper.url(&format!("/v1/vad/{id}")))
                .header(reqwest::header::AUTHORIZATION, helper.bearer())
                .send()
                .await;
        });
    }
}
