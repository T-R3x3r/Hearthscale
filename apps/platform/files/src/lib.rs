//! The file browser's and the diff panel's reads, and a view's reads of
//! its app's mounts: a folder's listing, the head of one file, one file's
//! bytes for a preview, the search behind the composer's mention menu, and
//! what `git` says about a repository. A window reads with the person's
//! own authority, so no read raises a card; a view reads for its app, and
//! only inside the folders and files the person gave that app. A path in
//! the deny-read set is refused in words, unless the app is at Bypass all
//! permissions. A read that fails is refused in words too.

mod fs;
mod git;
mod vcs;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use authority::levels::LevelStore;
use authority::principals::{Caller, Refusal};
use axum::Json;
use axum::Router;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use contract::authority::PermissionLevel;
use contract::surface::ErrorCode;
use harness::Roots;
use ports::agents::Agents;
use serde_json::json;
use store::sessions::SessionStore;
use toolkit::paths::{is_inside_any, resolve};

/// The folders and files the person gave an app, by its id.
pub type MountsOf = dyn Fn(&str) -> Vec<PathBuf> + Send + Sync;

/// What the reads reach.
pub struct Files {
    pub levels: Arc<LevelStore>,
    pub deny_read: Vec<PathBuf>,
    /// The folders and files the person gave an app, which its views read
    /// inside.
    pub mounts_of: Box<MountsOf>,
    pub store: Arc<SessionStore>,
    pub agents: Arc<dyn Agents>,
    pub roots: Roots,
}

type Shared = Arc<Files>;

/// The routes under `/fs` and `/vcs`.
pub fn routes(files: Files) -> Router {
    Router::new()
        .nest("/fs", fs::routes())
        .nest("/vcs", vcs::routes())
        .with_state(Arc::new(files))
}

/// The refusal of a path in the deny-read set, as a panel shows it.
const DENY_READ_WORDS: &str =
    "This path holds credentials or another program\u{2019}s secrets, so it is not opened.";

/// The refusal of a path a view names outside its app's mounts.
const OUTSIDE_WORDS: &str = "This path is outside the folders and files the person gave this app.";

/// The refusal of a folder where a file was asked for.
const NOT_A_FILE: &str = "This is a folder, not a file.";

/// A route's refusal, or a fault answered in words.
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

fn ok(value: impl serde::Serialize) -> Answer {
    Ok(Json(value).into_response())
}

/// A request's query as URL search parameters read it.
struct Query(Vec<(String, String)>);

impl Query {
    fn of(raw: Option<&str>) -> Query {
        Query(
            url::form_urlencoded::parse(raw.unwrap_or("").as_bytes())
                .into_owned()
                .collect(),
        )
    }

    /// The first value of a parameter.
    fn get(&self, name: &str) -> Option<&str> {
        self.0
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }

    /// The first value of a parameter, absent when it is empty.
    fn given(&self, name: &str) -> Option<&str> {
        self.get(name).filter(|value| !value.is_empty())
    }

    /// Every value of a parameter, in order.
    fn all(&self, name: &str) -> Vec<&str> {
        self.0
            .iter()
            .filter(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
            .collect()
    }
}

impl Files {
    /// The deny-read set a panel of an app reads under: none at Bypass all
    /// permissions.
    fn denied_for(&self, app: &str) -> &[PathBuf] {
        if self.levels.level_for(app) == PermissionLevel::Bypass {
            &[]
        } else {
            &self.deny_read
        }
    }

    /// Whether a view reads past its app's mounts at `path`; a window
    /// never does.
    fn outside_mounts(&self, caller: &Caller, path: &Path, app: &str) -> bool {
        caller.view.is_some() && !is_inside_any(path, &(self.mounts_of)(app))
    }

    /// The path a panel read names in the query parameter `name`, resolved,
    /// with the app it reads for; refused when either is missing, and for a
    /// view, when the app is not its own or the path lies outside its
    /// app's mounts.
    fn panel_path(
        &self,
        caller: &Caller,
        query: &Query,
        name: &str,
    ) -> Result<(PathBuf, String), No> {
        let raw = query
            .given(name)
            .ok_or_else(|| no(ErrorCode::Invalid, format!("{name} is required")))?;
        let app = query
            .given("app")
            .ok_or_else(|| no(ErrorCode::Invalid, "app is required"))?;
        caller.own_app(app)?;
        // Resolved, because a client that walks up from `C:\Users` arrives
        // at `C:`, which names the drive's working directory, not its root.
        let path = resolve(Path::new(raw));
        if self.outside_mounts(caller, &path, app) {
            return Err(no(ErrorCode::Refused, OUTSIDE_WORDS));
        }
        refuse_denied(&path, self.denied_for(app))?;
        Ok((path, app.to_string()))
    }
}

/// Refuses a path inside the deny-read set a panel reads under.
fn refuse_denied(path: &Path, denied: &[PathBuf]) -> Result<(), No> {
    if is_inside_any(path, denied) {
        return Err(no(ErrorCode::Refused, DENY_READ_WORDS));
    }
    Ok(())
}

/// What a panel reads: a folder or a file.
#[derive(Clone, Copy)]
enum Kind {
    Folder,
    File,
}

impl Kind {
    fn word(self) -> &'static str {
        match self {
            Kind::Folder => "folder",
            Kind::File => "file",
        }
    }
}

/// A failed read of a folder or a file, refused in the panel's words; a
/// failure of another kind keeps Node's words for it.
fn read_refusal(e: &std::io::Error, kind: Kind, syscall: &str, path: &Path) -> No {
    use std::io::ErrorKind::*;
    let what = kind.word();
    let words = match e.kind() {
        NotFound => format!("This {what} does not exist."),
        NotADirectory => "This is a file, not a folder.".into(),
        IsADirectory => NOT_A_FILE.into(),
        PermissionDenied => format!("You do not have permission to open this {what}."),
        ResourceBusy => format!("Another program is using this {what}."),
        _ => toolkit::files::node_words(e, syscall, path),
    };
    no(ErrorCode::Invalid, words)
}
