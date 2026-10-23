//! The session API as a command reaches it: one request with a JSON
//! answer, one request whose answer is a byte stream, and the event stream
//! with the resync rule.

use std::time::Duration;

use contract::events::PlatformEvent;
use contract::surface::ErrorBody;
use http_body_util::BodyExt;
use hyper::Method;
use hyper::body::Incoming;
use models::SseFrames;
use models::http::{Http, request};
use serde::de::DeserializeOwned;
use serde_json::Value;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

/// The longest wait before an event stream that dropped opens again.
const RECONNECT_MAX_MS: f64 = 30_000.0;

/// Why a request failed: the daemon refused it, with its words, or it
/// never got an answer.
#[derive(Debug)]
pub enum Failure {
    Refused(String),
    Transport(String),
}

impl From<Failure> for String {
    fn from(failure: Failure) -> String {
        match failure {
            Failure::Refused(words) | Failure::Transport(words) => words,
        }
    }
}

#[derive(Clone)]
pub struct Client {
    http: Http,
    url: String,
    token: String,
}

/// The words of a refusal: the body's message, else the status.
fn refused(path: &str, status: u16, body: &[u8]) -> Failure {
    let message = serde_json::from_slice::<ErrorBody>(body)
        .map(|b| b.message)
        .unwrap_or_else(|_| format!("{path} answered HTTP {status}"));
    Failure::Refused(message)
}

impl Client {
    pub fn new(http: Http, url: &str, token: &str) -> Client {
        Client {
            http,
            url: url.to_string(),
            token: token.to_string(),
        }
    }

    async fn send(
        &self,
        method: Method,
        path: &str,
        body: Option<&Value>,
    ) -> Result<models::http::Answer, Failure> {
        let mut headers = vec![("authorization", format!("Bearer {}", self.token))];
        if body.is_some() {
            headers.push(("content-type", "application/json".into()));
        }
        request(
            &self.http,
            method,
            &format!("{}{path}", self.url),
            &headers,
            body.map(|body| body.to_string().into()),
        )
        .await
        .map_err(Failure::Transport)
    }

    /// One request; a refusal fails with the daemon's words.
    pub async fn call<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        body: Option<&Value>,
    ) -> Result<T, Failure> {
        let answer = self.send(method, path, body).await?;
        let status = answer.status;
        let ok = answer.ok();
        let bytes = answer.bytes(None).await.map_err(Failure::Transport)?;
        if !ok {
            return Err(refused(path, status, &bytes));
        }
        let text = if bytes.is_empty() {
            &b"null"[..]
        } else {
            &bytes[..]
        };
        serde_json::from_slice(text).map_err(|e| Failure::Transport(e.to_string()))
    }

    /// One request whose answer is read as it arrives.
    pub async fn stream(
        &self,
        method: Method,
        path: &str,
        body: Option<&Value>,
    ) -> Result<Incoming, Failure> {
        let answer = self.send(method, path, body).await?;
        if !answer.ok() {
            let status = answer.status;
            let bytes = answer.bytes(None).await.unwrap_or_default();
            return Err(refused(path, status, &bytes));
        }
        Ok(answer.body)
    }

    /// The event stream from a sequence number until the cancel, live when
    /// this answers: the daemon follows its bus for the stream before it
    /// answers the request. The stream opens again from its cursor after a
    /// drop, with a growing wait, moves the cursor on every durable entry,
    /// and hands on a `resync` frame once a stream that opened again is
    /// live, because the transient frames of the gap are gone.
    pub async fn events(
        &self,
        after: u64,
        cancel: CancellationToken,
    ) -> mpsc::UnboundedReceiver<PlatformEvent> {
        let (tx, rx) = mpsc::unbounded_channel();
        let first = self.open_events(after).await;
        let client = self.clone();
        tokio::spawn(async move {
            tokio::select! {
                () = client.follow(first, after, &tx) => {}
                () = cancel.cancelled() => {}
                () = tx.closed() => {}
            }
        });
        rx
    }

    async fn open_events(&self, after: u64) -> Result<Incoming, Failure> {
        self.stream(Method::GET, &format!("/events?after={after}"), None)
            .await
    }

    async fn follow(
        &self,
        first: Result<Incoming, Failure>,
        after: u64,
        tx: &mpsc::UnboundedSender<PlatformEvent>,
    ) {
        let mut cursor = after;
        let mut attempt: u32 = 0;
        let mut dropped = false;
        let mut opened = Some(first);
        loop {
            let mut told = false;
            let stream = match opened.take() {
                Some(first) => first,
                None => self.open_events(cursor).await,
            };
            match stream {
                Ok(mut body) => {
                    if dropped && tx.send(PlatformEvent::Resync).is_err() {
                        return;
                    }
                    let mut frames = SseFrames::default();
                    'read: while let Some(Ok(frame)) = body.frame().await {
                        let Ok(chunk) = frame.into_data() else {
                            continue;
                        };
                        let Ok(values) = frames.feed(&chunk) else {
                            break;
                        };
                        for value in values {
                            let Ok(event) = serde_json::from_value::<PlatformEvent>(value) else {
                                continue;
                            };
                            attempt = 0;
                            if let PlatformEvent::Entry { entry } = &event {
                                cursor = cursor.max(entry.seq);
                            }
                            let resync = matches!(event, PlatformEvent::Resync);
                            if tx.send(event).is_err() {
                                return;
                            }
                            if resync {
                                told = true;
                                break 'read;
                            }
                        }
                    }
                }
                Err(_) => attempt += 1,
            }
            dropped = !told;
            let jitter = 0.5 + random_fraction();
            let wait = RECONNECT_MAX_MS.min(500.0 * 2f64.powi(attempt.min(6) as i32)) * jitter;
            tokio::time::sleep(Duration::from_millis(wait as u64)).await;
        }
    }
}

/// A fraction in [0, 1) from the system's random source.
fn random_fraction() -> f64 {
    let mut bytes = [0u8; 4];
    let _ = getrandom::fill(&mut bytes);
    f64::from(u32::from_le_bytes(bytes)) / (f64::from(u32::MAX) + 1.0)
}
