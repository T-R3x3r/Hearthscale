//! The persistent socket to the broker.
//!
//! Outbound and always-on: that direction is what removes port forwarding,
//! dynamic DNS and firewall rules from the user's problem, and it is why a Mac
//! behind a home NAT can serve a phone on cellular.
//!
//! Three timings are the broker's, not ours, and the link is built around them
//! (`apps/broker/src/config.ts`):
//!
//! - `device.hello` must arrive within **10 s** of the socket opening, or the
//!   broker closes it with 4003. The socket is unauthenticated until then.
//! - A heartbeat must arrive every **30 s** or the device is marked offline.
//!   We send one every 10 s, so two can be lost without going dark.
//! - Idle sockets are pinged every 30 s and dropped after **90 s** without a
//!   pong.
//!
//! And one close code is special. `4401` means the token will never be
//! accepted again — the user unpaired this device, or it was never valid. It
//! is terminal, not transient: retrying is pointless, and retrying forever is
//! the bug `useRelay` has today (`docs/DEPLOY.md`, gotchas).

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc;
use tokio::time::{interval, sleep, MissedTickBehavior};
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::Message as WsMessage;
use uuid::Uuid;

use crate::backoff::{Backoff, BackoffConfig};
use crate::protocol::{
    parse_message, AgentFolder, AgentSkill, Body, ChatAnswer, DeviceHeartbeat, DeviceHello,
    HardwareInfo, InferenceRequest, InstalledModel, McpServerStatus, Message,
};
use crate::storage::DeviceCredentials;

/// The broker's `CLOSE.UNAUTHORIZED`. The token will never be accepted again.
pub const CLOSE_UNAUTHORIZED: u16 = 4401;

/// The broker's `CLOSE.REPLACED`: a newer socket took this device's place.
///
/// Also terminal, and safe to treat that way. The link holds one socket at a
/// time and only ever reads frames from the socket it currently believes is
/// live, so a 4000 arriving here means something *else* registered as this
/// device — never our own reconnect racing itself. Retrying would replace that
/// something, which would retry, which is the flap in `SHORTCUTS.md` §8.2.
/// Standing down gives last-one-wins.
pub const CLOSE_REPLACED: u16 = 4000;

/// Heartbeat cadence. A third of the broker's 30 s offline threshold, so two
/// heartbeats can be lost to a hiccup without the web app showing the device
/// as offline mid-conversation.
pub const HEARTBEAT_INTERVAL: Duration = Duration::from_secs(10);

#[derive(Debug, Clone)]
pub struct LinkConfig {
    /// e.g. `wss://broker.hearthscale.com/ws/device`.
    pub url: String,
    pub credentials: DeviceCredentials,
    pub device_name: Option<String>,
    pub hardware: HardwareInfo,
    pub models: Vec<InstalledModel>,
    /// Snapshot of the granted folders, for the web app's display list.
    pub agent_folders: Vec<AgentFolder>,
    /// Snapshot of the MCP servers, same display-mirror framing.
    pub mcp_servers: Vec<McpServerStatus>,
    /// Snapshot of the installed skills, including the ones that failed to
    /// load — the settings row is mostly there to explain a skill that isn't
    /// working.
    pub agent_skills: Vec<AgentSkill>,
    /// How many notes the agent has recorded. A count, never the notes.
    pub agent_memory_notes: u32,
    pub heartbeat_interval: Duration,
    pub backoff: BackoffConfig,
}

impl LinkConfig {
    pub fn new(
        url: impl Into<String>,
        credentials: DeviceCredentials,
        hardware: HardwareInfo,
        models: Vec<InstalledModel>,
    ) -> Self {
        Self {
            url: url.into(),
            credentials,
            device_name: None,
            hardware,
            models,
            agent_folders: Vec::new(),
            mcp_servers: Vec::new(),
            agent_skills: Vec::new(),
            agent_memory_notes: 0,
            heartbeat_interval: HEARTBEAT_INTERVAL,
            backoff: BackoffConfig::default(),
        }
    }
}

/// What the link tells the daemon.
#[derive(Debug, Clone)]
pub enum LinkEvent {
    Connected,
    Disconnected {
        code: Option<u16>,
        reason: String,
    },
    /// Work to do. The daemon answers on the outbound channel.
    Request(Box<InferenceRequest>),
    /// The user's answer to a running turn's `inference.ask`.
    Answer(ChatAnswer),
    /// Stop generating. Unknown or already-finished ids are a no-op.
    Cancel(Uuid),
    /// Terminal. The token is dead; the daemon wipes it and parks.
    Revoked,
    /// Terminal. Another client is serving as this device now; the token is
    /// still valid, so the daemon parks *without* wiping it.
    Replaced,
    /// The connection attempt failed and will be retried after `retry_in`.
    Retrying {
        attempt: u32,
        retry_in: Duration,
    },
}

/// Handle the daemon keeps: send messages up, and tell the link how busy we are.
#[derive(Debug, Clone)]
pub struct LinkHandle {
    outbound: mpsc::Sender<Message>,
    active_requests: Arc<AtomicU32>,
}

impl LinkHandle {
    /// Queue a message for the broker.
    ///
    /// Returns `false` if the link task has stopped — the caller's stream is
    /// then pointless to continue, but this is never an error worth failing a
    /// generation over.
    pub async fn send(&self, message: Message) -> bool {
        self.outbound.send(message).await.is_ok()
    }

    /// Mirrors what goes into `device.heartbeat.activeRequests`, which is what
    /// the web app would use to show a device as busy.
    pub fn set_active_requests(&self, count: u32) {
        self.active_requests.store(count, Ordering::Relaxed);
    }
}

/// Start the link. It owns its socket, reconnects on its own, and only returns
/// when the token is revoked or the outbound channel is dropped.
pub fn spawn(
    config: LinkConfig,
    events: mpsc::Sender<LinkEvent>,
) -> (LinkHandle, tokio::task::JoinHandle<()>) {
    let (outbound_tx, outbound_rx) = mpsc::channel::<Message>(256);
    let active_requests = Arc::new(AtomicU32::new(0));

    let handle =
        LinkHandle { outbound: outbound_tx, active_requests: Arc::clone(&active_requests) };

    let task = tokio::spawn(run(config, events, outbound_rx, active_requests));
    (handle, task)
}

async fn run(
    config: LinkConfig,
    events: mpsc::Sender<LinkEvent>,
    mut outbound: mpsc::Receiver<Message>,
    active_requests: Arc<AtomicU32>,
) {
    let mut backoff = Backoff::new(config.backoff);

    loop {
        match connect_and_serve(&config, &events, &mut outbound, &active_requests).await {
            Session::Revoked => {
                let _ = events.send(LinkEvent::Revoked).await;
                return;
            }
            Session::Replaced => {
                let _ = events.send(LinkEvent::Replaced).await;
                return;
            }
            Session::ShutDown => return,
            Session::Retry => {
                let delay = backoff.next_delay();
                let _ = events
                    .send(LinkEvent::Retrying { attempt: backoff.attempt(), retry_in: delay })
                    .await;
                sleep(delay).await;
            }
            Session::Served => {
                // A session that actually ran resets the schedule, so a
                // long-lived device that drops once is back in a second.
                backoff.reset();
            }
        }
    }
}

enum Session {
    /// Another client took this device over.
    Replaced,
    /// Connected and did some work; reconnect immediately-ish.
    Served,
    /// Never got going; back off.
    Retry,
    /// Token is dead.
    Revoked,
    /// The daemon dropped its handle.
    ShutDown,
}

async fn connect_and_serve(
    config: &LinkConfig,
    events: &mpsc::Sender<LinkEvent>,
    outbound: &mut mpsc::Receiver<Message>,
    active_requests: &Arc<AtomicU32>,
) -> Session {
    let Ok((mut socket, _)) = tokio_tungstenite::connect_async(&config.url).await else {
        // Includes the case that matters most in production: Cloudflare turns
        // a rejected upgrade into a 502, so an auth failure at handshake time
        // is indistinguishable from the broker being down. Both are retried;
        // only a 4401 on an *established* socket is terminal.
        tracing::warn!(url = %config.url, "broker connection failed");
        return Session::Retry;
    };

    let hello = Message::new(Body::DeviceHello(DeviceHello {
        device_token: config.credentials.device_token.clone(),
        device_name: config.device_name.clone(),
        hardware: config.hardware.clone(),
        models: config.models.clone(),
        agent_folders: config.agent_folders.clone(),
        mcp_servers: config.mcp_servers.clone(),
        agent_skills: config.agent_skills.clone(),
        agent_memory_notes: config.agent_memory_notes,
    }));

    // First message, immediately. The broker's 10 s deadline starts at the
    // handshake, not here.
    if socket.send(WsMessage::text(hello.to_json())).await.is_err() {
        return Session::Retry;
    }

    let _ = events.send(LinkEvent::Connected).await;
    tracing::info!(url = %config.url, "connected to broker");

    let mut heartbeat = interval(config.heartbeat_interval);
    // A Mac that was asleep wakes with several missed ticks queued; firing
    // them all at once would send a burst of identical heartbeats.
    heartbeat.set_missed_tick_behavior(MissedTickBehavior::Delay);
    heartbeat.tick().await; // the first tick is immediate; hello just went out

    let mut served = false;

    loop {
        tokio::select! {
            frame = socket.next() => {
                let Some(frame) = frame else {
                    tracing::info!("broker closed the socket");
                    let _ = events.send(LinkEvent::Disconnected {
                        code: None,
                        reason: "stream ended".into(),
                    }).await;
                    return if served { Session::Served } else { Session::Retry };
                };

                let Ok(frame) = frame else {
                    let _ = events.send(LinkEvent::Disconnected {
                        code: None,
                        reason: "transport error".into(),
                    }).await;
                    return if served { Session::Served } else { Session::Retry };
                };

                match frame {
                    WsMessage::Text(text) => {
                        served = true;
                        dispatch(&text, events).await;
                    }
                    WsMessage::Binary(bytes) => {
                        served = true;
                        dispatch(&String::from_utf8_lossy(&bytes), events).await;
                    }
                    WsMessage::Ping(payload) => {
                        // The broker drops a socket that misses pongs for 90 s.
                        // tungstenite queues a pong itself, but only flushes it
                        // on the next write, and an idle device has none.
                        if socket.send(WsMessage::Pong(payload)).await.is_err() {
                            return Session::Retry;
                        }
                    }
                    WsMessage::Close(frame) => {
                        let code = frame.as_ref().map(|f| close_code(f.code));
                        let reason = frame
                            .map(|f| f.reason.to_string())
                            .unwrap_or_else(|| "no reason given".into());

                        if code == Some(CLOSE_UNAUTHORIZED) {
                            tracing::warn!(%reason, "broker revoked this device");
                            return Session::Revoked;
                        }

                        if code == Some(CLOSE_REPLACED) {
                            tracing::warn!(%reason, "another client took this device over");
                            return Session::Replaced;
                        }

                        tracing::info!(?code, %reason, "broker closed the socket");
                        let _ = events.send(LinkEvent::Disconnected { code, reason }).await;
                        return if served { Session::Served } else { Session::Retry };
                    }
                    WsMessage::Pong(_) | WsMessage::Frame(_) => {}
                }
            }

            message = outbound.recv() => {
                let Some(message) = message else { return Session::ShutDown };
                if socket.send(WsMessage::text(message.to_json())).await.is_err() {
                    return if served { Session::Served } else { Session::Retry };
                }
            }

            _ = heartbeat.tick() => {
                let beat = Message::new(Body::DeviceHeartbeat(DeviceHeartbeat {
                    active_requests: active_requests.load(Ordering::Relaxed),
                    // Reporting the engine's resident size would mean sampling
                    // the child process every 10 s; the field is optional and
                    // nothing consumes it yet.
                    memory_used_bytes: None,
                }));
                if socket.send(WsMessage::text(beat.to_json())).await.is_err() {
                    return if served { Session::Served } else { Session::Retry };
                }
            }
        }
    }
}

/// Turn one received frame into an event.
///
/// Conformance rule 1: anything unparseable is logged and dropped. Closing the
/// socket over a bad frame would let a newer broker disconnect an older client
/// by adding a message type.
async fn dispatch(text: &str, events: &mpsc::Sender<LinkEvent>) {
    let message = match parse_message(text) {
        Ok(message) => message,
        Err(error) => {
            tracing::warn!(%error, "rejected a frame from the broker");
            return;
        }
    };

    match message.body {
        Body::InferenceRequest(request) => {
            let _ = events.send(LinkEvent::Request(Box::new(request))).await;
        }
        Body::ChatAnswer(answer) => {
            let _ = events.send(LinkEvent::Answer(answer)).await;
        }
        Body::InferenceCancel(cancel) => {
            let _ = events.send(LinkEvent::Cancel(cancel.request_id)).await;
        }
        other => {
            // Device-to-broker or browser-to-broker types arriving here are a
            // protocol violation on the broker's side, and harmless.
            tracing::warn!(r#type = other.type_name(), "ignoring message sent in wrong direction");
        }
    }
}

fn close_code(code: CloseCode) -> u16 {
    u16::from(code)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_terminal_close_codes_are_the_brokers() {
        // apps/broker/src/ws/socket.ts — CLOSE.UNAUTHORIZED and CLOSE.REPLACED.
        assert_eq!(CLOSE_UNAUTHORIZED, 4401);
        assert_eq!(CLOSE_REPLACED, 4000);
    }

    #[test]
    fn heartbeats_fit_three_into_the_offline_threshold() {
        // The broker marks a device offline after 30 s without one.
        assert!(HEARTBEAT_INTERVAL.as_secs() * 3 <= 30);
    }
}
