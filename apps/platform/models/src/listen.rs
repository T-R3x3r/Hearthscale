//! Transcription for apps: a whole recording's words, and streams. For a
//! stream the platform opens one on the Server that runs the app's
//! transcription card, relays the app's sound to it, and tells the app's
//! backend each event the Server sends: `partial`, `segment`, `error` and
//! `done`. A stream ends after `done`, when the app closes it, and when
//! its backend stops.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};

use contract::app::ModelKind;
use contract::backend::ListenEvent;
use serde_json::{Value, json};
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

use toolkit::ids::random_hex;

use crate::Models;
use crate::http::transport_words;
use crate::openai::{Call, Endpoint, SseFrames, body_json, refusal_of, send, transcribe};

/// Tells an app's backend one event of its stream.
pub type Tell = Arc<dyn Fn(&str, ListenEvent) + Send + Sync>;

struct Held {
    app: String,
    endpoint: Endpoint,
    /// The stream's id on the Server.
    remote: String,
    reader: JoinHandle<()>,
}

#[derive(Default)]
pub(crate) struct Listens {
    held: Mutex<HashMap<String, Held>>,
}

impl Listens {
    fn held(&self) -> MutexGuard<'_, HashMap<String, Held>> {
        self.held.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// Reads the Server's events of a stream and tells them to the app, until
/// `done` or the stream's end, then lets the stream go.
async fn relay(
    listens: Arc<Listens>,
    endpoint: Endpoint,
    remote: String,
    stream: String,
    app: String,
    tell: Tell,
) {
    read(&endpoint, &remote, &stream, &app, &tell).await;
    listens.held().remove(&stream);
}

async fn read(endpoint: &Endpoint, remote: &str, stream: &str, app: &str, tell: &Tell) {
    let path = format!("/v1/audio/transcriptions/streams/{remote}/events");
    let cancel = CancellationToken::new();
    let answer = match send(endpoint, Call::get(&path).cancel(&cancel)).await {
        Ok(answer) if answer.ok() => answer,
        Ok(answer) => {
            let refusal = refusal_of(answer, &endpoint.provider).await;
            failed(tell, app, stream, refusal.message);
            return;
        }
        Err(e) => {
            failed(tell, app, stream, e.message);
            return;
        }
    };
    let mut frames = SseFrames::default();
    let mut body = answer.body;
    let cut = |message: &str| failed(tell, app, stream, message.to_string());
    use http_body_util::BodyExt;
    loop {
        match body.frame().await {
            None => {
                cut("the Server ended the stream before it was done");
                return;
            }
            Some(Err(e)) => {
                cut(&transport_words(&e));
                return;
            }
            Some(Ok(frame)) => {
                let Ok(chunk) = frame.into_data() else {
                    continue;
                };
                let Ok(events) = frames.feed(&chunk) else {
                    cut("the Server sent an event that does not read");
                    return;
                };
                for mut event in events {
                    if let Some(fields) = event.as_object_mut() {
                        fields.insert("stream".into(), json!(stream));
                    }
                    let Ok(event) = serde_json::from_value::<ListenEvent>(event) else {
                        cut("the Server sent an event that does not read");
                        return;
                    };
                    let done = matches!(event, ListenEvent::Done { .. });
                    tell(app, event);
                    if done {
                        return;
                    }
                }
            }
        }
    }
}

/// Tells the app that its stream failed, in words.
fn failed(tell: &Tell, app: &str, stream: &str, message: String) {
    tell(
        app,
        ListenEvent::Error {
            stream: stream.to_string(),
            index: None,
            message,
        },
    );
}

impl Models {
    /// The words of a whole WAV recording, from the app's transcription
    /// card; nothing of it is kept.
    pub async fn transcribe(
        &self,
        app: &str,
        wav: Vec<u8>,
        cancel: &CancellationToken,
    ) -> Result<String, String> {
        let card = self
            .registry
            .card_for(Some(app), ModelKind::Transcription)?;
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this computer", card.provider))?;
        let model = crate::registry::model_of(&card);
        transcribe(&endpoint, model, wav, cancel)
            .await
            .map_err(|e| e.message)
    }

    /// Opens a transcription stream on the Server of the app's
    /// transcription card; answers its id.
    pub async fn listen(
        &self,
        app: &str,
        language: Option<String>,
        tell: Tell,
    ) -> Result<String, String> {
        let card = self
            .registry
            .card_for(Some(app), ModelKind::Transcription)?;
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this computer", card.provider))?;
        if !endpoint.hearthd {
            return Err(format!(
                "{} transcribes only whole recordings; streaming runs on a Hearthscale Server",
                card.label
            ));
        }
        let model = crate::registry::model_of(&card);
        let body = json!({ "model": model, "language": language });
        let opened = send(
            &endpoint,
            Call::post("/v1/audio/transcriptions/streams", Some(&body)),
        )
        .await
        .map_err(|e| e.message)?;
        if !opened.ok() {
            return Err(refusal_of(opened, &endpoint.provider).await.message);
        }
        let remote = body_json(opened, None)
            .await?
            .get("id")
            .and_then(Value::as_str)
            .map(String::from)
            .ok_or("the Server named no stream")?;
        let stream = format!("listen-{}", random_hex(8));
        let reader = tokio::spawn(relay(
            self.listens.clone(),
            endpoint.clone(),
            remote.clone(),
            stream.clone(),
            app.to_string(),
            tell,
        ));
        self.listens.held().insert(
            stream.clone(),
            Held {
                app: app.into(),
                endpoint,
                remote,
                reader,
            },
        );
        Ok(stream)
    }

    fn listened(&self, app: &str, stream: &str) -> Result<(Endpoint, String), String> {
        self.listens
            .held()
            .get(stream)
            .filter(|held| held.app == app)
            .map(|held| (held.endpoint.clone(), held.remote.clone()))
            .ok_or_else(|| format!("no stream {stream} of this app is open"))
    }

    /// Sends a stream sound: 16 kHz mono 16-bit PCM in base64.
    pub async fn listen_audio(&self, app: &str, stream: &str, pcm: &str) -> Result<(), String> {
        let (endpoint, remote) = self.listened(app, stream)?;
        let path = format!("/v1/audio/transcriptions/streams/{remote}/audio");
        let body = json!({ "pcm": pcm });
        let sent = send(&endpoint, Call::post(&path, Some(&body)))
            .await
            .map_err(|e| e.message)?;
        if sent.ok() {
            Ok(())
        } else {
            Err(refusal_of(sent, &endpoint.provider).await.message)
        }
    }

    /// Ends a stream's sound; its last segments and `done` follow.
    pub async fn listen_end(&self, app: &str, stream: &str) -> Result<(), String> {
        let (endpoint, remote) = self.listened(app, stream)?;
        let path = format!("/v1/audio/transcriptions/streams/{remote}/end");
        let sent = send(&endpoint, Call::post(&path, None))
            .await
            .map_err(|e| e.message)?;
        if sent.ok() {
            Ok(())
        } else {
            Err(refusal_of(sent, &endpoint.provider).await.message)
        }
    }

    /// Closes a stream at once; answers whether it was open.
    pub async fn listen_close(&self, app: &str, stream: &str) -> bool {
        let held = {
            let mut held = self.listens.held();
            match held.get(stream) {
                Some(one) if one.app == app => held.remove(stream),
                _ => None,
            }
        };
        let Some(held) = held else {
            return false;
        };
        held.reader.abort();
        let path = format!("/v1/audio/transcriptions/streams/{}", held.remote);
        let _ = send(&held.endpoint, Call::delete(&path)).await;
        true
    }

    /// Closes every stream an app holds, as its backend stops.
    pub async fn close_listens(&self, app: &str) {
        let streams: Vec<String> = self
            .listens
            .held()
            .iter()
            .filter(|(_, held)| held.app == app)
            .map(|(id, _)| id.clone())
            .collect();
        for stream in streams {
            self.listen_close(app, &stream).await;
        }
    }
}
