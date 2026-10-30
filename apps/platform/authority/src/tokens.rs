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

/// One view a window hosts: the app whose view it is, and the app whose
/// session hosts it, which is the view's own app for a view outside any
/// conversation. The instance id is known to the window alone and ends
/// when the window releases it, or with the attachment.
#[derive(Debug, Clone, PartialEq)]
pub struct ViewInstance {
    pub instance: String,
    pub app: String,
    pub host: String,
    /// The session and the call whose result the view renders; none for a
    /// view outside any conversation.
    pub session: Option<String>,
    pub call: Option<String>,
    /// The tool input, as JSON, a view outside any conversation opened with.
    pub input: Option<String>,
    pub attachment: String,
}

/// What a window hosts a view for: the view's app, the app whose session
/// hosts it, the result it renders or the input it opens with.
#[derive(Debug, Clone, PartialEq)]
pub struct Hosting {
    pub app: String,
    pub host: String,
    pub session: Option<String>,
    pub call: Option<String>,
    pub input: Option<String>,
}

#[derive(Default)]
struct State {
    /// Attachment ids by token.
    by_token: HashMap<String, String>,
    /// The live attachments in the order they registered.
    by_id: IndexMap<String, Live>,
    /// The views the windows host, by instance.
    views: HashMap<String, ViewInstance>,
    /// The views a window released while it still holds their chips, by
    /// instance.
    released: HashMap<String, Released>,
}

/// What the chips of a released view need: the window that holds them,
/// and the apps whose change ends them.
struct Released {
    attachment: String,
    app: String,
    host: String,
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

    /// Registers one attachment, of this computer or of the paired
    /// computer `peer`; the grace runs from now, because a client that
    /// never opens its stream is one that left.
    pub fn register(&self, commands: bool, peer: Option<String>) -> (SurfaceAttachment, String) {
        let attachment = SurfaceAttachment {
            id: Uuid::new_v4().to_string(),
            commands,
            peer,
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

    /// Registers one view a window hosts; the instance answers only to
    /// that attachment. None once the attachment has ended.
    pub fn mint_view(&self, attachment: &str, hosting: Hosting) -> Option<ViewInstance> {
        let mut state = self.lock();
        if !state.by_id.contains_key(attachment) {
            return None;
        }
        let view = ViewInstance {
            instance: random_hex(16),
            app: hosting.app,
            host: hosting.host,
            session: hosting.session,
            call: hosting.call,
            input: hosting.input,
            attachment: attachment.into(),
        };
        state.views.insert(view.instance.clone(), view.clone());
        Some(view)
    }

    /// The view hosted under an instance, by whichever attachment, or none.
    pub fn view(&self, instance: &str) -> Option<ViewInstance> {
        self.lock().views.get(instance).cloned()
    }

    /// The view an attachment hosts under an instance, or none.
    pub fn view_of(&self, attachment: &str, instance: &str) -> Option<ViewInstance> {
        self.lock()
            .views
            .get(instance)
            .filter(|view| view.attachment == attachment)
            .cloned()
    }

    /// A window lets go of a view it hosts: the instance no longer
    /// answers, and its chips stay with the window until the last of them
    /// goes ([`Attachments::chips_gone`]). The view, or none when the
    /// window hosts no such view.
    pub fn release_view(&self, attachment: &str, instance: &str) -> Option<ViewInstance> {
        let mut state = self.lock();
        if state
            .views
            .get(instance)
            .is_none_or(|view| view.attachment != attachment)
        {
            return None;
        }
        let view = state.views.remove(instance)?;
        state.released.insert(
            view.instance.clone(),
            Released {
                attachment: view.attachment.clone(),
                app: view.app.clone(),
                host: view.host.clone(),
            },
        );
        Some(view)
    }

    /// Whether a window's chips of a view stay: it hosts the view, or it
    /// released the view and the view's apps have not ended their views
    /// since.
    pub fn keeps_chips_of(&self, attachment: &str, instance: &str) -> bool {
        let state = self.lock();
        state
            .views
            .get(instance)
            .is_some_and(|view| view.attachment == attachment)
            || state
                .released
                .get(instance)
                .is_some_and(|released| released.attachment == attachment)
    }

    /// The last chip of a released view went.
    pub fn chips_gone(&self, instance: &str) {
        self.lock().released.remove(instance);
    }

    /// Every view of an app ends, with the chips of the ones its windows
    /// released: the app was disabled, updated or removed. Answers the
    /// views that ended.
    pub fn end_views_of(&self, app: &str) -> Vec<ViewInstance> {
        let mut state = self.lock();
        let (ended, kept): (HashMap<_, _>, HashMap<_, _>) = std::mem::take(&mut state.views)
            .into_iter()
            .partition(|(_, view)| view.app == app || view.host == app);
        state.views = kept;
        state
            .released
            .retain(|_, released| released.app != app && released.host != app);
        ended.into_values().collect()
    }

    /// Ends one attachment: its token answers `unauthorized` from now, and
    /// its views end.
    pub fn end(&self, id: &str, reason: DetachReason) {
        let live = {
            let mut state = self.lock();
            let Some(live) = state.by_id.shift_remove(id) else {
                return;
            };
            state.by_token.remove(&live.token);
            state.views.retain(|_, view| view.attachment != id);
            state
                .released
                .retain(|_, released| released.attachment != id);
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
