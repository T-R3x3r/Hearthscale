//! A window's dictation: its sound goes to the transcription card of the
//! app the window dictates in. On a Hearthscale Server whose model streams,
//! the platform relays the sound to a Server stream that keeps one segment
//! until the dictation ends, and the window hears the words while they
//! are spoken; on any other card the platform keeps the sound and sends it
//! as one recording when the dictation ends. A dictation nobody feeds or
//! reads for a minute is dropped.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::{Duration, Instant};

use base64::Engine as _;
use contract::backend::ListenEvent;
use contract::models::DictationOpened;
use contract::schema::JsNumber;
use tokio::sync::Notify;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

use toolkit::ids::random_hex;

use crate::Models;
use crate::listen::{Tell, drop_remote, end, read, sound};
use crate::openai::Endpoint;

const IDLE: Duration = Duration::from_secs(60);

/// How often idle dictations are dropped.
const SWEEP: Duration = Duration::from_secs(15);

/// The rate dictated sound is sent at, 16-bit mono.
const RATE: u32 = 16_000;

/// The most sound a kept dictation holds: what a Server transcribes at
/// once, less the WAV header.
const MOST_KEPT: usize = 25 * 1024 * 1024 - 44;

/// What a dictation has told, and its readers' wake-up.
#[derive(Default)]
struct Told {
    said: Mutex<Said>,
    changed: Notify,
}

/// Every segment, error and `done` of a dictation in order, and the open
/// segment's latest words, which replace the words before them.
#[derive(Default)]
struct Said {
    events: Vec<ListenEvent>,
    partial: Option<ListenEvent>,
    /// How many partials came, so a reader knows one it has not read.
    partials: u64,
}

impl Told {
    fn push(&self, event: ListenEvent) {
        {
            let mut said = self.said.lock().unwrap_or_else(|e| e.into_inner());
            if matches!(event, ListenEvent::Partial { .. }) {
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

/// A reader of a dictation's events. It keeps the dictation from going
/// idle while it reads, and ends after `done` or once the dictation is
/// dropped.
pub(crate) struct Reader {
    dictation: Weak<Dictation>,
    told: Arc<Told>,
    /// The next of the events to send.
    at: usize,
    /// The partials sent or passed over.
    partials: u64,
}

impl Reader {
    /// The next event, then the open segment's latest words where they
    /// are new; none after `done`.
    pub(crate) async fn next(&mut self) -> Option<ListenEvent> {
        loop {
            let changed = self.told.changed.notified();
            tokio::pin!(changed);
            changed.as_mut().enable();
            {
                let said = self.told.said.lock().unwrap_or_else(|e| e.into_inner());
                let last = self.at.checked_sub(1).and_then(|i| said.events.get(i));
                if matches!(last, Some(ListenEvent::Done { .. })) {
                    return None;
                }
                if let Some(event) = said.events.get(self.at) {
                    self.at += 1;
                    return Some(event.clone());
                }
                if said.partials > self.partials {
                    self.partials = said.partials;
                    if let Some(partial) = &said.partial {
                        return Some(partial.clone());
                    }
                }
            }
            self.dictation.upgrade()?.touch();
            let _ = tokio::time::timeout(IDLE / 2, changed).await;
        }
    }
}

enum Hearing {
    /// A live Server stream, whose events a task relays.
    Live {
        endpoint: Box<Endpoint>,
        remote: String,
        relay: JoinHandle<()>,
    },
    /// The sound, kept for one recording at the end.
    Kept(Mutex<Vec<u8>>),
}

struct Dictation {
    app: String,
    hearing: Hearing,
    told: Arc<Told>,
    touched: Mutex<Instant>,
}

impl Dictation {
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
}

impl Drop for Dictation {
    fn drop(&mut self) {
        if let Hearing::Live {
            endpoint,
            remote,
            relay,
        } = &self.hearing
        {
            relay.abort();
            let (endpoint, remote) = (endpoint.as_ref().clone(), remote.clone());
            if let Ok(runtime) = tokio::runtime::Handle::try_current() {
                runtime.spawn(async move { drop_remote(&endpoint, &remote).await });
            }
        }
    }
}

#[derive(Default)]
pub(crate) struct Dictations {
    held: Mutex<HashMap<String, Arc<Dictation>>>,
}

impl Dictations {
    fn held(&self) -> MutexGuard<'_, HashMap<String, Arc<Dictation>>> {
        self.held.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Drops every dictation nobody has fed or read for a minute, each
    /// `SWEEP`, while the dictations are kept.
    pub(crate) async fn sweep(dictations: Weak<Dictations>) {
        loop {
            tokio::time::sleep(SWEEP).await;
            let Some(dictations) = dictations.upgrade() else {
                return;
            };
            dictations.held().retain(|_, dictation| !dictation.idle());
        }
    }

    fn get(&self, id: &str) -> Result<Arc<Dictation>, String> {
        let dictation = self
            .held()
            .get(id)
            .cloned()
            .ok_or_else(|| format!("no dictation {id} is open"))?;
        dictation.touch();
        Ok(dictation)
    }
}

/// A mono 16 kHz 16-bit WAV file of PCM.
fn wav_of(pcm: &[u8]) -> Vec<u8> {
    let data = pcm.len() as u32;
    let mut wav = Vec::with_capacity(44 + pcm.len());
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
    wav.extend_from_slice(pcm);
    wav
}

impl Models {
    /// Opens a dictation on the app's transcription card.
    pub(crate) async fn dictate(
        &self,
        app: &str,
        language: Option<String>,
    ) -> Result<DictationOpened, String> {
        let id = format!("dictation-{}", random_hex(8));
        let told = Arc::new(Told::default());
        let opened = self
            .open_stream(
                app,
                None,
                crate::listen::ListenOptions {
                    language,
                    pauses: Some(false),
                    ..Default::default()
                },
            )
            .await?;
        let hearing = match opened {
            Some(opened) if opened.live => {
                let tell: Tell = {
                    let told = told.clone();
                    Arc::new(move |_, event| told.push(event))
                };
                let relay = {
                    let (endpoint, remote, id, app) = (
                        opened.endpoint.clone(),
                        opened.remote.clone(),
                        id.clone(),
                        app.to_string(),
                    );
                    tokio::spawn(async move { read(&endpoint, &remote, &id, &app, &tell).await })
                };
                Hearing::Live {
                    endpoint: Box::new(opened.endpoint),
                    remote: opened.remote,
                    relay,
                }
            }
            Some(opened) => {
                drop_remote(&opened.endpoint, &opened.remote).await;
                Hearing::Kept(Mutex::default())
            }
            None => Hearing::Kept(Mutex::default()),
        };
        self.dictations.held().insert(
            id.clone(),
            Arc::new(Dictation {
                app: app.to_string(),
                hearing,
                told,
                touched: Mutex::new(Instant::now()),
            }),
        );
        Ok(DictationOpened { id })
    }

    /// Takes a dictation's sound: 16 kHz mono 16-bit PCM.
    pub(crate) async fn dictation_sound(&self, id: &str, pcm: &[u8]) -> Result<(), String> {
        let dictation = self.dictations.get(id)?;
        match &dictation.hearing {
            Hearing::Live {
                endpoint, remote, ..
            } => {
                let pcm = base64::engine::general_purpose::STANDARD.encode(pcm);
                sound(endpoint, remote, &pcm).await
            }
            Hearing::Kept(kept) => {
                let mut kept = kept.lock().unwrap_or_else(|e| e.into_inner());
                if kept.len() + pcm.len() > MOST_KEPT {
                    return Err(
                        "the dictation is longer than one recording a Server transcribes".into(),
                    );
                }
                kept.extend_from_slice(pcm);
                Ok(())
            }
        }
    }

    /// Ends a dictation's sound. A live dictation's last words and `done`
    /// follow on its events; a kept one is transcribed now, and its words
    /// and `done` are told before this answers.
    pub(crate) async fn dictation_end(&self, id: &str) -> Result<(), String> {
        let dictation = self.dictations.get(id)?;
        match &dictation.hearing {
            Hearing::Live {
                endpoint, remote, ..
            } => end(endpoint, remote).await,
            Hearing::Kept(kept) => {
                let pcm = std::mem::take(&mut *kept.lock().unwrap_or_else(|e| e.into_inner()));
                if !pcm.is_empty() {
                    let cancel = CancellationToken::new();
                    let seconds = pcm.len() as f64 / f64::from(RATE * 2);
                    let event = match self.transcribe(&dictation.app, wav_of(&pcm), &cancel).await {
                        Ok(text) => ListenEvent::Segment {
                            stream: id.to_string(),
                            index: 0,
                            start: JsNumber(0.0),
                            end: JsNumber(seconds),
                            text,
                        },
                        Err(message) => ListenEvent::Error {
                            stream: id.to_string(),
                            index: Some(0),
                            message,
                        },
                    };
                    dictation.told.push(event);
                }
                dictation.told.push(ListenEvent::Done {
                    stream: id.to_string(),
                });
                Ok(())
            }
        }
    }

    /// Drops a dictation at once; answers whether it was open.
    pub(crate) fn dictation_close(&self, id: &str) -> bool {
        self.dictations.held().remove(id).is_some()
    }

    /// A reader of what a dictation tells, from its first event.
    pub(crate) fn dictation_reader(&self, id: &str) -> Result<Reader, String> {
        let dictation = self.dictations.get(id)?;
        Ok(Reader {
            dictation: Arc::downgrade(&dictation),
            told: dictation.told.clone(),
            at: 0,
            partials: 0,
        })
    }
}
