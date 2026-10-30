//! The event stream. Every event of the platform passes the one bus, and
//! `GET /events` replays the durable entries after a cursor from the
//! index, then follows the bus. A text delta waits in its stream up to a
//! step for the deltas of the same part that follow it and goes as one
//! frame with them, so a window draws a streaming reply a few words at a
//! time; no frame is ever dropped silently, so an overflow tells the client
//! to resync. A stream lives as long as its token: an attachment that ended
//! hears nothing more, and a stream that ends for any reason, a resync
//! included, starts its attachment's grace.

use std::collections::VecDeque;
use std::convert::Infallible;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::Duration;

use authority::principals::Caller;
use authority::tokens::{Attachments, StreamOpen};
use axum::body::{Body, Bytes};
use axum::extract::{RawQuery, State};
use axum::http::{HeaderMap, header};
use axum::response::Response;
use axum::routing::get;
use axum::{Extension, Router};
use contract::events::PlatformEvent;
use contract::surface::SurfaceAttachment;
use serde_json::value::RawValue;
use store::index::EntryPlace;
use tokio::sync::Notify;
use tokio::time::{Instant, Interval, MissedTickBehavior};

use toolkit::js;

use crate::request::query_value;
use crate::{Platform, Shared, bearer};

/// How many frames one stream may queue before it is told to resync.
const STREAM_QUEUE_MAX: usize = 256;

/// The longest a text delta waits in a stream for the deltas of its part
/// that follow it.
const DELTA_STEP: Duration = Duration::from_millis(50);

/// How often a quiet stream is pinged, which also notices an ended token.
const PING: Duration = Duration::from_secs(15);

/// How many index rows one replay read takes.
const REPLAY_PAGE: u64 = 500;

type Listener = Arc<dyn Fn(&Arc<PlatformEvent>) + Send + Sync>;

/// The one funnel every event passes: the streams read from it, and the
/// stores and modules write into it. A listener is told of each event in
/// the order the listeners subscribed, before `emit` returns.
pub struct EventBus {
    listeners: Mutex<Vec<(u64, Listener)>>,
    next: AtomicU64,
    me: Weak<EventBus>,
}

impl EventBus {
    pub fn new() -> Arc<EventBus> {
        Arc::new_cyclic(|me| EventBus {
            listeners: Mutex::new(Vec::new()),
            next: AtomicU64::new(0),
            me: me.clone(),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Vec<(u64, Listener)>> {
        self.listeners.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn emit(&self, event: PlatformEvent) {
        let event = Arc::new(event);
        let listeners: Vec<Listener> = self.lock().iter().map(|(_, l)| l.clone()).collect();
        for listener in listeners {
            listener(&event);
        }
    }

    /// Adds a listener until the subscription drops.
    pub fn subscribe(
        &self,
        listener: impl Fn(&Arc<PlatformEvent>) + Send + Sync + 'static,
    ) -> Subscription {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        self.lock().push((id, Arc::new(listener)));
        Subscription {
            bus: self.me.clone(),
            id,
        }
    }
}

pub struct Subscription {
    bus: Weak<EventBus>,
    id: u64,
}

impl Drop for Subscription {
    fn drop(&mut self) {
        if let Some(bus) = self.bus.upgrade() {
            bus.lock().retain(|(id, _)| *id != self.id);
        }
    }
}

/// The notices posted while no window is attached, which wait here for the
/// next window's stream, so a card raised with every window closed is not
/// lost.
pub(crate) struct KeptNotices {
    notices: Arc<Mutex<Vec<Arc<PlatformEvent>>>>,
    _watching: Subscription,
}

impl KeptNotices {
    pub(crate) fn watch(platform: &Platform) -> Arc<KeptNotices> {
        let notices = Arc::new(Mutex::new(Vec::new()));
        let kept = notices.clone();
        let attachments = platform.attachments.clone();
        let watching = platform.events.subscribe(move |event| {
            if matches!(**event, PlatformEvent::Notify { .. })
                && !attachments.list().iter().any(|a| a.commands)
            {
                kept.lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .push(event.clone());
            }
        });
        Arc::new(KeptNotices {
            notices,
            _watching: watching,
        })
    }

    fn take(&self) -> Vec<Arc<PlatformEvent>> {
        std::mem::take(&mut *self.notices.lock().unwrap_or_else(|e| e.into_inner()))
    }
}

struct Streams {
    platform: Shared,
    kept: Arc<KeptNotices>,
}

pub(crate) fn routes(platform: Shared, kept: Arc<KeptNotices>) -> Router {
    Router::new()
        .route("/events", get(stream))
        .with_state(Arc::new(Streams { platform, kept }))
}

#[derive(Default)]
struct Queue {
    frames: VecDeque<Arc<PlatformEvent>>,
    /// When the last frame was queued as a frame of its own.
    pushed: Option<Instant>,
    closed: bool,
    overflowed: bool,
}

impl Queue {
    /// Until when the queue's one frame waits: a text delta alone waits a
    /// step from its queueing for the deltas of its part, and goes at once
    /// when any other frame queues behind it or the stream closes.
    fn held_until(&self) -> Option<Instant> {
        if self.closed
            || self.frames.len() != 1
            || !matches!(**self.frames.front()?, PlatformEvent::TextDelta { .. })
        {
            return None;
        }
        let until = self.pushed? + DELTA_STEP;
        (Instant::now() < until).then_some(until)
    }
}

/// What an open stream holds while it is open: its place on the bus, and
/// the open count of its attachment.
struct Held {
    _subscription: Subscription,
    _open: StreamOpen,
}

/// One open stream's side of the bus.
struct Follower {
    attachment: SurfaceAttachment,
    token: String,
    attachments: Arc<Attachments>,
    queue: Mutex<Queue>,
    wake: Notify,
    held: Mutex<Option<Held>>,
}

impl Follower {
    fn queue(&self) -> MutexGuard<'_, Queue> {
        self.queue.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn live(&self) -> bool {
        self.attachments.resolve(&self.token).is_some()
    }

    /// A command, a sensor request, an open, and a move of a hosted view's
    /// chips, its end or a change of a file it watches go to the one
    /// attachment they name.
    fn visible(&self, event: &PlatformEvent) -> bool {
        match event {
            PlatformEvent::SurfaceCommand { to, .. }
            | PlatformEvent::SensorRequest { to, .. }
            | PlatformEvent::WorkspaceOpen { to, .. }
            | PlatformEvent::ViewContext { to, .. }
            | PlatformEvent::ViewEnded { to, .. }
            | PlatformEvent::ViewResourceUpdated { to, .. } => *to == self.attachment.id,
            _ => true,
        }
    }

    fn enqueue(&self, event: &Arc<PlatformEvent>) {
        if self.queue().closed {
            return;
        }
        if !self.live() {
            self.stop();
            return;
        }
        let mut queue = self.queue();
        if queue.closed || queue.overflowed || !self.visible(event) {
            return;
        }
        if let Some(joined) = queue.frames.back().and_then(|last| joined(last, event)) {
            *queue.frames.back_mut().expect("a last frame") = Arc::new(joined);
            return;
        }
        if queue.frames.len() >= STREAM_QUEUE_MAX {
            queue.overflowed = true;
            queue.frames.clear();
            queue.frames.push_back(Arc::new(PlatformEvent::Resync));
        } else {
            queue.frames.push_back(event.clone());
        }
        queue.pushed = Some(Instant::now());
        drop(queue);
        self.wake.notify_one();
    }

    /// Ends the stream: it hears nothing more, and its attachment's grace
    /// starts when it holds no other stream.
    fn stop(&self) {
        self.queue().closed = true;
        self.wake.notify_one();
        let held = self.held.lock().unwrap_or_else(|e| e.into_inner()).take();
        drop(held);
    }
}

/// A queued frame that takes the new event in: the next delta of the same
/// part, or the newer progress of the same turn.
fn joined(last: &PlatformEvent, event: &PlatformEvent) -> Option<PlatformEvent> {
    match (last, event) {
        (
            PlatformEvent::TextDelta {
                session,
                turn,
                part_id,
                delta,
                reasoning,
            },
            PlatformEvent::TextDelta {
                part_id: next_part,
                delta: next,
                reasoning: next_reasoning,
                ..
            },
        ) if part_id == next_part && reasoning == next_reasoning => {
            Some(PlatformEvent::TextDelta {
                session: session.clone(),
                turn: turn.clone(),
                part_id: part_id.clone(),
                delta: format!("{delta}{next}"),
                reasoning: *reasoning,
            })
        }
        (
            PlatformEvent::PromptProgress { turn, .. },
            PlatformEvent::PromptProgress { turn: next, .. },
        ) if turn == next => Some(event.clone()),
        _ => None,
    }
}

fn sse(data: &str) -> Bytes {
    Bytes::from(format!("data: {data}\n\n"))
}

fn frame(event: &PlatformEvent) -> Bytes {
    sse(&serde_json::to_string(event).expect("an event serializes"))
}

/// A replayed entry, as its session's file holds it.
fn replayed(entry: &RawValue) -> Bytes {
    sse(&format!(r#"{{"type":"entry","entry":{}}}"#, entry.get()))
}

enum Phase {
    /// The cursor is beyond the sequence: one resync, and the end.
    Resync,
    Replay {
        cursor: u64,
        rows: VecDeque<EntryPlace>,
    },
    Follow,
    Done,
}

/// The body of one stream, written as the client reads it.
struct Writer {
    follower: Arc<Follower>,
    platform: Shared,
    kept: Arc<KeptNotices>,
    phase: Phase,
    /// The last sequence number the replay sent: a live entry at or before
    /// it was sent already.
    replayed_to: u64,
    ping: Interval,
}

impl Writer {
    /// The replay is done: a window takes the notices kept for it, and the
    /// stream follows the bus.
    fn follow(&mut self) {
        if self.follower.attachment.commands {
            for notice in self.kept.take() {
                self.follower.enqueue(&notice);
            }
        }
        self.phase = Phase::Follow;
    }

    async fn next(&mut self) -> Option<Bytes> {
        loop {
            match &mut self.phase {
                Phase::Resync => {
                    self.phase = Phase::Done;
                    return Some(frame(&PlatformEvent::Resync));
                }
                Phase::Replay { cursor, rows } => {
                    if let Some(row) = rows.pop_front() {
                        *cursor = row.seq;
                        // A deleted session's rows vanish between scan and read.
                        if let Ok(entry) = self.platform.store.read_replay_entry(&row) {
                            return Some(replayed(&entry));
                        }
                        continue;
                    }
                    let Ok(page) = self.platform.store.replay_after(*cursor, REPLAY_PAGE) else {
                        self.phase = Phase::Done;
                        continue;
                    };
                    if page.is_empty() {
                        self.replayed_to = *cursor;
                        self.follow();
                    } else {
                        rows.extend(page);
                    }
                }
                Phase::Follow => {
                    let (next, closed, held) = {
                        let mut queue = self.follower.queue();
                        let held = queue.held_until();
                        let next = if held.is_none() {
                            queue.frames.pop_front()
                        } else {
                            None
                        };
                        (next, queue.closed, held)
                    };
                    if let Some(event) = next {
                        if let PlatformEvent::Entry { entry } = &*event
                            && entry.seq <= self.replayed_to
                        {
                            continue;
                        }
                        if matches!(*event, PlatformEvent::Resync) {
                            self.phase = Phase::Done;
                        }
                        return Some(frame(&event));
                    }
                    if closed {
                        self.phase = Phase::Done;
                        continue;
                    }
                    let mut closing = self.platform.closing.clone();
                    let held_until = held.unwrap_or_else(Instant::now);
                    tokio::select! {
                        () = self.follower.wake.notified() => {}
                        () = tokio::time::sleep_until(held_until), if held.is_some() => {}
                        _ = self.ping.tick() => {
                            if self.follower.live() {
                                return Some(Bytes::from_static(b": ping\n\n"));
                            }
                            self.follower.stop();
                        }
                        _ = closing.wait_for(|closing| *closing) => self.phase = Phase::Done,
                    }
                }
                Phase::Done => {
                    self.follower.stop();
                    return None;
                }
            }
        }
    }
}

async fn stream(
    State(streams): State<Arc<Streams>>,
    Extension(caller): Extension<Caller>,
    headers: HeaderMap,
    RawQuery(query): RawQuery,
) -> Response {
    let platform = streams.platform.clone();
    let after = query_value(query.as_deref(), "after").map(|a| js::number(&a));
    let follower = Arc::new(Follower {
        attachment: caller.attachment.clone(),
        token: bearer(&headers).unwrap_or_default(),
        attachments: platform.attachments.clone(),
        queue: Mutex::new(Queue::default()),
        wake: Notify::new(),
        held: Mutex::new(None),
    });
    let listening = Arc::downgrade(&follower);
    let subscription = platform.events.subscribe(move |event| {
        if let Some(follower) = listening.upgrade() {
            follower.enqueue(event);
        }
    });
    let open = platform.attachments.stream_opened(&caller.attachment.id);
    *follower.held.lock().unwrap_or_else(|e| e.into_inner()) = Some(Held {
        _subscription: subscription,
        _open: open,
    });
    let mut ping = tokio::time::interval_at(Instant::now() + PING, PING);
    ping.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut writer = Writer {
        follower,
        platform: platform.clone(),
        kept: streams.kept.clone(),
        phase: Phase::Follow,
        replayed_to: 0,
        ping,
    };
    match after.filter(|a| a.is_finite()) {
        Some(after) if after > platform.store.current_seq() as f64 => writer.phase = Phase::Resync,
        Some(after) => {
            writer.phase = Phase::Replay {
                cursor: after.max(0.0) as u64,
                rows: VecDeque::new(),
            }
        }
        None => writer.follow(),
    }
    let body = futures_util::stream::unfold(writer, |mut writer| async move {
        writer
            .next()
            .await
            .map(|bytes| (Ok::<_, Infallible>(bytes), writer))
    });
    Response::builder()
        .header(header::CONTENT_TYPE, "text/event-stream")
        .header(header::CACHE_CONTROL, "no-cache")
        .header(header::CONNECTION, "keep-alive")
        .body(Body::from_stream(body))
        .expect("a stream answer builds")
}
