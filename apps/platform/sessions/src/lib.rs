//! The routes of conversations and of what the agent harness keeps beside
//! them: the sessions a surface creates, lists, reads, posts into, forks,
//! files and deletes; their assets; the memory stores; the skills.

mod assets;
mod conversations;
mod fork;
mod memory;
mod skills;
mod storage;

pub use assets::ranged_body;

use std::path::PathBuf;
use std::sync::Arc;

use apps::catalogue::Catalogue;
use authority::grants::GrantStore;
use authority::log::AuthorityLog;
use authority::principals::Refusal;
use axum::Json;
use axum::Router;
use axum::body::Bytes;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use contract::events::PlatformEvent;
use contract::surface::ErrorCode;
use fence::Fence;
use harness::Harness;
use models::Models;
use ports::{Log, LogLevel};
use serde_json::{Value, json};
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
    pub log: Arc<dyn Log>,
    pub emit: Emit,
}

type Shared = Arc<Sessions>;

/// The routes under `/sessions`, `/assets`, `/memory` and `/skills`.
pub fn routes(sessions: Sessions) -> Router {
    let shared = Arc::new(sessions);
    Router::new()
        .nest("/sessions", conversations::routes())
        .nest("/assets", assets::routes())
        .nest("/memory", memory::routes())
        .nest("/skills", skills::routes())
        .with_state(shared)
}

/// A route's refusal, or a fault answered in words and logged.
enum No {
    Refused(Refusal),
    Failed(String),
}

fn no(code: ErrorCode, message: impl Into<String>) -> No {
    No::Refused(Refusal::new(code, message))
}

impl From<Refusal> for No {
    fn from(refusal: Refusal) -> No {
        No::Refused(refusal)
    }
}

impl IntoResponse for No {
    fn into_response(self) -> Response {
        match self {
            No::Refused(refusal) => {
                let status = StatusCode::from_u16(refusal.status())
                    .unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
                (status, Json(refusal.body())).into_response()
            }
            No::Failed(message) => (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": "refused", "message": message })),
            )
                .into_response(),
        }
    }
}

type Answer = Result<Response, No>;

impl Sessions {
    /// A fault of a store or a file, logged with the route it failed.
    fn fault(&self, route: &str, e: impl std::fmt::Display) -> No {
        let message = e.to_string();
        self.log
            .write("http", LogLevel::Error, &format!("{route}: {message}"));
        No::Failed(message)
    }

    fn emit(&self, event: PlatformEvent) {
        (self.emit)(event);
    }
}

/// The body of a request as JSON, or an empty object when it is none.
fn body_of(bytes: &Bytes) -> Value {
    serde_json::from_slice(bytes).unwrap_or_else(|_| json!({}))
}

fn ok(value: Value) -> Answer {
    Ok(Json(value).into_response())
}
