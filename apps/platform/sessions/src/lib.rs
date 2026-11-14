//! The routes of conversations and of what the agent harness keeps beside
//! them: the sessions a surface creates, lists, reads, posts into, forks,
//! files and deletes; their assets; the memory stores; the skills; the
//! warm-up of the model a composer's next turn runs on.

mod assets;
mod conversations;
mod fork;
mod memory;
mod skills;
mod warm;

use std::any::Any;
use std::path::PathBuf;
use std::sync::Arc;

use apps::catalogue::Catalogue;
use authority::Error;
use authority::grants::GrantStore;
use authority::log::AuthorityLog;
use axum::Json;
use axum::Router;
use axum::response::{IntoResponse, Response};
use contract::events::PlatformEvent;
use contract::surface::ErrorCode;
use fence::Fence;
use harness::Harness;
use models::Models;
use ports::index::FileIndex;
use ports::{Log, LogLevel};
use serde_json::Value;
use store::assets::AssetStore;
use store::sessions::SessionStore;

/// Hands one event to the event stream.
pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

/// What the routes reach.
pub struct Sessions {
    pub data_root: PathBuf,
    pub store: Arc<SessionStore>,
    pub harness: Arc<Harness>,
    pub catalogue: Arc<Catalogue>,
    pub models: Arc<Models>,
    pub assets: Arc<AssetStore>,
    pub authority: Arc<AuthorityLog>,
    pub grants: Arc<GrantStore>,
    pub fence: Arc<Fence>,
    /// The windows that run the sessions' surface commands.
    pub surface: Arc<jshost::surface::Surface>,
    /// The app backends, which hear that a conversation of theirs is gone.
    pub hosts: Arc<jshost::hosts::Hosts>,
    /// The chips of the views each window hosts, which ride the window's
    /// next message.
    pub contexts: Arc<views::ViewContexts>,
    /// The file index, whose places a conversation searches in.
    pub index: Arc<dyn FileIndex>,
    pub log: Arc<dyn Log>,
    pub emit: Emit,
}

type Shared = Arc<Sessions>;

pub use conversations::forget_place;

/// The routes under `/sessions`, `/assets`, `/memory` and `/skills`, and
/// the warm-up at `/models/warm`.
pub fn routes(sessions: Sessions) -> Router {
    let shared = Arc::new(sessions);
    Router::new()
        .nest("/sessions", conversations::routes())
        .nest("/assets", assets::routes())
        .nest("/memory", memory::routes())
        .nest("/skills", skills::routes())
        .nest("/models", warm::routes())
        .with_state(shared)
}

type Answer = Result<Response, Error>;

impl Sessions {
    /// A fault of a store or a file, logged with the route it failed; a
    /// store's save that the disk had no room for is refused as
    /// `storage.full`.
    fn fault(&self, route: &str, e: impl std::fmt::Display + 'static) -> Error {
        let message = e.to_string();
        self.log
            .write("http", LogLevel::Error, &format!("{route}: {message}"));
        match (&e as &dyn Any).downcast_ref::<store::Error>() {
            Some(store::Error::Frozen) => Error::refused(ErrorCode::StorageFull, message),
            Some(store::Error::Io(io)) if io.kind() == std::io::ErrorKind::StorageFull => {
                Error::refused(
                    ErrorCode::StorageFull,
                    "The change was not saved: the disk is full.",
                )
            }
            _ => Error::Failed(message),
        }
    }

    fn emit(&self, event: PlatformEvent) {
        (self.emit)(event);
    }
}

fn ok(value: Value) -> Answer {
    Ok(Json(value).into_response())
}
