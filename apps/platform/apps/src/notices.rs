//! The notices the apps showed, kept so that a press of a button that calls
//! an app reaches that app's backend with the id the app gave it: the
//! window names a notice and a button only, and the platform holds what
//! they mean.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex, PoisonError};

use authority::http::refused;
use authority::principals::Caller;
use axum::extract::{Path as RoutePath, State};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Extension, Json, Router};
use contract::backend::NoticeAction;
use contract::surface::ErrorCode;
use serde_json::json;
use toolkit::ids::random_hex;

use crate::backends::Backends;

/// The notices kept of each app; an older notice of that app has buttons
/// that call nothing, and one app's notices never push out another's.
const KEPT: usize = 64;

#[derive(Default)]
pub struct Notices {
    shown: Mutex<VecDeque<Shown>>,
}

struct Shown {
    notice: String,
    app: String,
    actions: Vec<NoticeAction>,
}

impl Notices {
    /// Keeps a notice an app shows, answering the name the window gives
    /// back with a press of one of its buttons.
    pub fn keep(&self, app: &str, actions: Vec<NoticeAction>) -> String {
        let notice = random_hex(8);
        let mut shown = self.shown.lock().unwrap_or_else(PoisonError::into_inner);
        if shown.iter().filter(|s| s.app == app).count() == KEPT
            && let Some(oldest) = shown.iter().position(|s| s.app == app)
        {
            shown.remove(oldest);
        }
        shown.push_back(Shown {
            notice: notice.clone(),
            app: app.to_string(),
            actions,
        });
        notice
    }

    /// The app and the id of a notice's button that calls the app. A notice
    /// answers one press: the press takes it, so a second report of the
    /// same press calls nothing.
    fn call(&self, notice: &str, index: usize) -> Option<(String, String)> {
        let mut shown = self.shown.lock().unwrap_or_else(PoisonError::into_inner);
        let at = shown.iter().position(|s| s.notice == notice)?;
        let NoticeAction::Call { id, .. } = shown[at].actions.get(index)? else {
            return None;
        };
        let id = id.clone();
        let kept = shown.remove(at)?;
        Some((kept.app, id))
    }
}

/// A press of a notice's button that calls its app, from the window that
/// showed it.
async fn press(
    State((notices, backends)): State<(Arc<Notices>, Arc<dyn Backends>)>,
    Extension(caller): Extension<Caller>,
    RoutePath((notice, index)): RoutePath<(String, usize)>,
) -> Response {
    if caller.view.is_some() {
        return refused(ErrorCode::Scope, "a view cannot press a notice's button");
    }
    match notices.call(&notice, index) {
        Some((app, id)) => {
            backends.deliver(&app, "notice.action", json!({ "id": id }));
            Json(json!({ "called": true })).into_response()
        }
        None => refused(
            ErrorCode::NotFound,
            "no kept notice has a button there that calls its app",
        ),
    }
}

/// The route a window reaches with its attachment.
pub fn routes(notices: Arc<Notices>, backends: Arc<dyn Backends>) -> Router {
    Router::new()
        .route("/notices/{notice}/buttons/{index}", post(press))
        .with_state((notices, backends))
}
