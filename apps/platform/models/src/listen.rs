//! Transcription on an app's transcription card: a whole recording's
//! words, which a dictation takes, and streams. For a stream an app's
//! backend opens, the platform opens one on the Server that runs the
//! transcription card the backend names or else the app's, relays the
//! app's sound to it, and tells the app's
//! backend each event the Server sends: `partial`, `segment`, `error` and
//! `done`. A stream ends after `done`, when the app closes it, and when
//! its backend stops.

use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex, MutexGuard};

use contract::backend::ListenEvent;
use contract::models::TRANSCRIPTION;
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

use toolkit::ids::random_hex;

use crate::Models;
use crate::openai::{Call, Endpoint, SseFrames, body_json, refusal_of, send, transcribe};
use net::http::transport_words;

/// Tells an app's backend one event of its stream.
pub type Tell = Arc<dyn Fn(&str, ListenEvent) + Send + Sync>;

/// What a stream asks of its model beside its sound: the Server's
/// `TranscriptionStreamOpen`, with the card it runs on named apart.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListenOptions {
    pub language: Option<String>,
    /// Names and terms the sound holds, which the text is spelled by.
    pub words: Option<Vec<String>>,
    /// For a term, what the model may write for it.
    pub aliases: Option<BTreeMap<String, Vec<String>>>,
    /// With `false`, one segment runs until the stream ends.
    pub pauses: Option<bool>,
    /// English from another language, on a model that translates, or not,
    /// over the setting the person saved on the model; absent, that setting.
    pub translate: Option<bool>,
    /// Leaves out the sound that holds no voice.
    pub filter_silence: Option<bool>,
}

/// A Server stream as it opened.
pub(crate) struct Opened {
    pub endpoint: Endpoint,
    /// The stream's id on the Server.
    pub remote: String,
    /// Its words come while they are spoken.
    pub live: bool,
}

/// Posts to a route of a Server stream; answers a refusal in words.
async fn post(
    endpoint: &Endpoint,
    remote: &str,
    route: &str,
    body: Option<&Value>,
) -> Result<(), String> {
    let path = format!("/v1/audio/transcriptions/streams/{remote}/{route}");
    let sent = send(endpoint, Call::post(&path, body))
        .await
        .map_err(|e| e.message)?;
    if sent.ok() {
        Ok(())
    } else {
        Err(refusal_of(sent, &endpoint.provider).await.message)
    }
}

/// Sends a Server stream sound: 16 kHz mono 16-bit PCM in base64.
pub(crate) async fn sound(endpoint: &Endpoint, remote: &str, pcm: &str) -> Result<(), String> {
    post(endpoint, remote, "audio", Some(&json!({ "pcm": pcm }))).await
}

/// Ends a Server stream's sound; its last segments and `done` follow.
pub(crate) async fn end(endpoint: &Endpoint, remote: &str) -> Result<(), String> {
    post(endpoint, remote, "end", None).await
}

/// Drops a Server stream at once.
pub(crate) async fn drop_remote(endpoint: &Endpoint, remote: &str) {
    let path = format!("/v1/audio/transcriptions/streams/{remote}");
    let _ = send(endpoint, Call::delete(&path)).await;
}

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

/// Tells each event the Server sends of a stream, under the platform's
/// name of the stream, until `done`; a stream cut short before it is told
/// as an error, then `done`.
pub(crate) async fn read(endpoint: &Endpoint, remote: &str, stream: &str, app: &str, tell: &Tell) {
    if let Err(message) = relay_events(endpoint, remote, stream, app, tell).await {
        tell(
            app,
            ListenEvent::Error {
                stream: stream.to_string(),
                index: None,
                message,
            },
        );
        tell(
            app,
            ListenEvent::Done {
                stream: stream.to_string(),
            },
        );
    }
}

/// Tells each event the Server sends of a stream until `done`; answers
/// why the events ended before it.
async fn relay_events(
    endpoint: &Endpoint,
    remote: &str,
    stream: &str,
    app: &str,
    tell: &Tell,
) -> Result<(), String> {
    const UNREAD: &str = "the Server sent an event that does not read";
    let path = format!("/v1/audio/transcriptions/streams/{remote}/events");
    let answer = send(endpoint, Call::get(&path))
        .await
        .map_err(|e| e.message)?;
    if !answer.ok() {
        return Err(refusal_of(answer, &endpoint.provider).await.message);
    }
    let mut frames = SseFrames::default();
    let mut body = answer.body;
    use http_body_util::BodyExt;
    loop {
        let frame = match body.frame().await {
            None => return Err("the Server ended the stream before it was done".into()),
            Some(Err(e)) => return Err(endpoint.away(&transport_words(&e)).message),
            Some(Ok(frame)) => frame,
        };
        let Ok(chunk) = frame.into_data() else {
            continue;
        };
        let events = frames.feed(&chunk).map_err(|_| UNREAD.to_string())?;
        for mut event in events {
            if let Some(fields) = event.as_object_mut() {
                fields.insert("stream".into(), json!(stream));
            }
            let event =
                serde_json::from_value::<ListenEvent>(event).map_err(|_| UNREAD.to_string())?;
            let done = matches!(event, ListenEvent::Done { .. });
            tell(app, event);
            if done {
                return Ok(());
            }
        }
    }
}

impl Models {
    /// The words of a whole WAV recording, from the app's transcription
    /// card; nothing of it is kept.
    pub(crate) async fn transcribe(
        &self,
        app: &str,
        wav: Vec<u8>,
        cancel: &CancellationToken,
    ) -> Result<String, String> {
        let card = self.registry.card_for(Some(app), TRANSCRIPTION)?;
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this computer", card.provider))?;
        let model = crate::registry::model_of(&card);
        transcribe(&endpoint, model, wav, cancel)
            .await
            .map_err(|e| e.message)
    }

    /// Opens a stream on the Server of the transcription card the caller
    /// names or else the app's; none where the card's provider is not a
    /// Hearthscale Server.
    pub(crate) async fn open_stream(
        &self,
        app: &str,
        model: Option<&str>,
        options: ListenOptions,
    ) -> Result<Option<Opened>, String> {
        let card = self.registry.card_named(Some(app), TRANSCRIPTION, model)?;
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this computer", card.provider))?;
        if !endpoint.hearthd {
            return Ok(None);
        }
        let model = crate::registry::model_of(&card);
        let mut body = json!({
            "model": model,
            "language": options.language,
            "pauses": options.pauses.unwrap_or(true),
        });
        // A Server of an earlier version refuses a key it does not know, so
        // a stream names only what was asked of it.
        if options.filter_silence == Some(true) {
            body["filterSilence"] = json!(true);
        }
        if let Some(translate) = options.translate {
            body["translate"] = json!(translate);
        }
        if let Some(words) = options.words {
            body["words"] = json!(words);
        }
        if let Some(aliases) = options.aliases {
            body["aliases"] = json!(aliases);
        }
        let opened = send(
            &endpoint,
            Call::post("/v1/audio/transcriptions/streams", Some(&body)),
        )
        .await
        .map_err(|e| e.message)?;
        if !opened.ok() {
            return Err(refusal_of(opened, &endpoint.provider).await.message);
        }
        let answer = body_json(opened, None).await?;
        let remote = answer
            .get("id")
            .and_then(Value::as_str)
            .map(String::from)
            .ok_or("the Server named no stream")?;
        let live = answer
            .get("live")
            .and_then(Value::as_bool)
            .ok_or("the Server did not say whether the stream is live")?;
        Ok(Some(Opened {
            endpoint,
            remote,
            live,
        }))
    }

    /// Opens a transcription stream on the Server of the transcription
    /// card the backend names or else the app's; answers its id.
    pub async fn listen(
        &self,
        app: &str,
        model: Option<&str>,
        options: ListenOptions,
        tell: Tell,
    ) -> Result<String, String> {
        let Some(opened) = self.open_stream(app, model, options).await? else {
            let card = self.registry.card_named(Some(app), TRANSCRIPTION, model)?;
            return Err(format!(
                "{} transcribes only whole recordings; streaming runs on a Hearthscale Server",
                card.label
            ));
        };
        let stream = format!("listen-{}", random_hex(8));
        // The relay lets the stream go once it ends, so its entry is in
        // place before the relay can take the lock.
        let mut held = self.listens.held();
        let reader = tokio::spawn(relay(
            self.listens.clone(),
            opened.endpoint.clone(),
            opened.remote.clone(),
            stream.clone(),
            app.to_string(),
            tell,
        ));
        held.insert(
            stream.clone(),
            Held {
                app: app.into(),
                endpoint: opened.endpoint,
                remote: opened.remote,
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
        sound(&endpoint, &remote, pcm).await
    }

    /// Ends a stream's sound; its last segments and `done` follow.
    pub async fn listen_end(&self, app: &str, stream: &str) -> Result<(), String> {
        let (endpoint, remote) = self.listened(app, stream)?;
        end(&endpoint, &remote).await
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
        drop_remote(&held.endpoint, &held.remote).await;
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
