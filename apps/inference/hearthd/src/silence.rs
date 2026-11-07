//! Leaves out of a stream the sound that holds no voice, on any runtime. A voice
//! detector runs as a child of its own on `transcribe.cpp`'s library, on the
//! processor, and scores each 32 ms of a stream. A gate keeps what the scores
//! call speech, with a short stretch before it and after it, so no word loses its
//! start or its end. The catalogue names the detector's file. A stream never
//! waits for the detector: where it does not run yet, the stream keeps all its
//! sound, and the file and the child come in the background for the streams after
//! it. A computer with no build of the runtime has no detector, and no stream
//! installs one. After T3 Code's `createSpeechAudio` (MIT, `LICENSE-T3Code`).

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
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
/// How long a stream waits for the detector to score a part of its sound.
const SCORES_MOST: Duration = Duration::from_secs(5);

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
    running: Mutex<Option<Running>>,
    /// The file and the child are on their way.
    preparing: AtomicBool,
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

/// The detector's child, once its file is here and it answers.
async fn prepared(state: &SharedState) -> Result<Helper> {
    let binary = state
        .engines
        .lock()
        .unwrap()
        .selected_binary(crate::transcribe_host::ENGINE)?;
    let detector = crate::library::catalog()?
        .voice_detector
        .context("the catalogue names no voice detector")?;
    let file = file_of(state, &detector).await?;
    crate::resident::start_helper(&state.loopback, &binary, &file).await
}

impl Silence {
    fn running(&self) -> MutexGuard<'_, Option<Running>> {
        self.running.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The detector where it runs; otherwise none, and it gets ready for the
    /// streams to come.
    fn helper(&self, state: &SharedState) -> Option<Helper> {
        if let Some(held) = self.running().as_mut().filter(|held| held.helper.alive()) {
            held.last_used = Instant::now();
            return Some(held.helper.clone());
        }
        if !self.preparing.swap(true, Ordering::SeqCst) {
            let state = state.clone();
            tokio::spawn(async move {
                match prepared(&state).await {
                    Ok(helper) => {
                        *state.silence.running() = Some(Running {
                            helper,
                            last_used: Instant::now(),
                        });
                    }
                    Err(e) => tracing::warn!("The voice detector did not start: {e:#}"),
                }
                state.silence.preparing.store(false, Ordering::SeqCst);
            });
        }
        None
    }

    /// Stops a detector no stream has used for a while.
    pub fn sweep(&self) {
        let idle = self
            .running()
            .take_if(|held| held.last_used.elapsed() > IDLE);
        drop(idle);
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
    /// The frame after the last one that went through.
    through: usize,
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
    /// A gate for a stream, none where the detector does not run: the stream
    /// then keeps all its sound.
    pub fn open(state: &SharedState, live: bool) -> Option<Gate> {
        Some(Gate {
            http: state.loopback.clone(),
            helper: state.silence.helper(state)?,
            id: hex::encode(rand::random::<[u8; 8]>()),
            samples: Vec::new(),
            first: 0,
            keep: Vec::new(),
            at: 0,
            through: 0,
            in_speech: false,
            onset: 0,
            hangover: 0,
            after: frames_of(if live { AFTER_LIVE_MS } else { AFTER_MS }),
            open: false,
        })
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
        let scored = self.first + self.keep.len();
        for frame in self.at..scored {
            if !self.keep[frame - self.first] {
                continue;
            }
            if frame - self.through >= frames_of(GAP_MS) {
                if !kept.is_empty() {
                    pieces.push(Piece::Sound(std::mem::take(&mut kept)));
                }
                pieces.push(Piece::Gap);
            }
            let start = (frame - self.first) * FRAME;
            let end = (start + FRAME).min(self.samples.len());
            for sample in &self.samples[start..end] {
                kept.extend_from_slice(&sample.to_le_bytes());
            }
            self.through = frame + 1;
        }
        if !kept.is_empty() {
            pieces.push(Piece::Sound(kept));
        }
        // A frame still inside the stretch before a voice may yet be kept.
        self.at = self
            .through
            .max(scored.saturating_sub(frames_of(BEFORE_MS)));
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
            .timeout(SCORES_MOST)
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
        self.samples
            .extend(pcm.as_chunks().0.iter().copied().map(i16::from_le_bytes));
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
