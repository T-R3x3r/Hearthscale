//! Attachments and their tokens. The bootstrap token lives in the keychain
//! and is exchanged for one attachment per desktop window, tray or CLI
//! command; an attachment token lives in memory for one boot. An attachment
//! is live while its event stream is open and for a grace after the stream
//! closes, so a dropped connection reopens with the same token and keeps
//! its id; after the grace, a detach or a restart, it has ended and its
//! token answers `unauthorized`.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::Duration;

use contract::authority::DetachReason;
use contract::surface::SurfaceAttachment;
use indexmap::IndexMap;
use tokio::task::JoinHandle;
use toolkit::ids::random_hex;
use uuid::Uuid;

/// How long an attachment stays live after its stream closes.
const ATTACHMENT_GRACE: Duration = Duration::from_secs(10);

struct Live {
    attachment: SurfaceAttachment,
    token: String,
    /// Open event streams; the grace timer runs while this is zero.
    streams: u32,
    grace: Option<JoinHandle<()>>,
}

#[derive(Default)]
struct State {
    /// Attachment ids by token.
    by_token: HashMap<String, String>,
    /// The live attachments in the order they registered.
    by_id: IndexMap<String, Live>,
}

type Ended = Box<dyn Fn(&SurfaceAttachment, DetachReason) + Send + Sync>;

pub struct Attachments {
    state: Mutex<State>,
    ended: Ended,
    me: Weak<Attachments>,
}

impl Attachments {
    /// `ended` is told of every attachment that ends, and why, after its
    /// token has stopped answering.
    pub fn new(
        ended: impl Fn(&SurfaceAttachment, DetachReason) + Send + Sync + 'static,
    ) -> Arc<Attachments> {
        Arc::new_cyclic(|me| Attachments {
            state: Mutex::new(State::default()),
            ended: Box::new(ended),
            me: me.clone(),
        })
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Registers one attachment; the grace runs from now, because a client
    /// that never opens its stream is one that left.
    pub fn register(&self, commands: bool) -> (SurfaceAttachment, String) {
        let attachment = SurfaceAttachment {
            id: Uuid::new_v4().to_string(),
            commands,
        };
        let token = random_hex(32);
        let mut state = self.lock();
        state.by_token.insert(token.clone(), attachment.id.clone());
        state.by_id.insert(
            attachment.id.clone(),
            Live {
                attachment: attachment.clone(),
                token: token.clone(),
                streams: 0,
                grace: None,
            },
        );
        self.arm_grace(&mut state, &attachment.id);
        (attachment, token)
    }

    /// The live attachment a token names, or none.
    pub fn resolve(&self, token: &str) -> Option<SurfaceAttachment> {
        let state = self.lock();
        let id = state.by_token.get(token)?;
        state.by_id.get(id).map(|live| live.attachment.clone())
    }

    pub fn get(&self, id: &str) -> Option<SurfaceAttachment> {
        self.lock()
            .by_id
            .get(id)
            .map(|live| live.attachment.clone())
    }

    pub fn list(&self) -> Vec<SurfaceAttachment> {
        self.lock()
            .by_id
            .values()
            .map(|live| live.attachment.clone())
            .collect()
    }

    /// Whether the attachment holds an open event stream: what a frame
    /// sent to it alone needs.
    pub fn has_stream(&self, id: &str) -> bool {
        self.lock()
            .by_id
            .get(id)
            .is_some_and(|live| live.streams > 0)
    }

    /// One event stream opened; the attachment is live while any is. The
    /// stream is closed when the answer drops.
    pub fn stream_opened(&self, id: &str) -> StreamOpen {
        let mut state = self.lock();
        if let Some(live) = state.by_id.get_mut(id) {
            live.streams += 1;
            if let Some(grace) = live.grace.take() {
                grace.abort();
            }
        }
        StreamOpen {
            attachments: self.me.clone(),
            id: id.to_string(),
        }
    }

    fn stream_closed(&self, id: &str) {
        let mut state = self.lock();
        let Some(live) = state.by_id.get_mut(id) else {
            return;
        };
        live.streams = live.streams.saturating_sub(1);
        if live.streams == 0 {
            self.arm_grace(&mut state, id);
        }
    }

    fn arm_grace(&self, state: &mut State, id: &str) {
        let Some(live) = state.by_id.get_mut(id) else {
            return;
        };
        if let Some(grace) = live.grace.take() {
            grace.abort();
        }
        let me = self.me.clone();
        let ended = id.to_string();
        live.grace = Some(tokio::spawn(async move {
            tokio::time::sleep(ATTACHMENT_GRACE).await;
            if let Some(attachments) = me.upgrade() {
                attachments.end(&ended, DetachReason::Closed);
            }
        }));
    }

    /// Ends one attachment: its token answers `unauthorized` from now.
    pub fn end(&self, id: &str, reason: DetachReason) {
        let live = {
            let mut state = self.lock();
            let Some(live) = state.by_id.shift_remove(id) else {
                return;
            };
            state.by_token.remove(&live.token);
            live
        };
        if let Some(grace) = live.grace {
            grace.abort();
        }
        (self.ended)(&live.attachment, reason);
    }

    /// Every attachment ends with the boot.
    pub fn end_all(&self, reason: DetachReason) {
        let ids: Vec<String> = self.lock().by_id.keys().cloned().collect();
        for id in ids {
            self.end(&id, reason);
        }
    }
}

/// An open event stream of one attachment; dropping it closes the stream.
pub struct StreamOpen {
    attachments: Weak<Attachments>,
    id: String,
}

impl Drop for StreamOpen {
    fn drop(&mut self) {
        if let Some(attachments) = self.attachments.upgrade() {
            attachments.stream_closed(&self.id);
        }
    }
}
