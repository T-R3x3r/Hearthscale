//! The terminal routes: the person's own shell, outside every sandbox,
//! held by the attachment that opened it and bound to it on every route.
//! A window opens one for the person with no card. A view that opens one,
//! and every line it types into it, goes at its app's level: Bypass all
//! permissions and Full access run it, Auto sends the open and each line
//! to the review, Supervised asks for the open and for each line. A view's
//! input is held until its line ends and reaches the shell only when
//! allowed; every line is written to the authority log. An app with no
//! agent has no level and opens a shell only where the person granted it
//! one. The stream is a byte stream of its own with a keepalive and a
//! bound queue, because one `dir /s` would overflow the event bus for
//! every surface.

mod shells;

use std::collections::HashMap;
use std::convert::Infallible;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use apps::catalogue::Catalogue;
use authority::grants::GrantStore;
use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::principals::{Caller, Refusal};
use axum::body::{Body, Bytes};
use axum::extract::{Path as RouteParams, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use consent::ladder::Ladder;
use contract::authority::{AuthorityAct, PermissionLevel, Right};
use contract::files::TerminalFrame;
use contract::principal::PrincipalRef;
use contract::session::{AskFacts, AskKind, AskOption, CoreAskKind, GrantScope, OptionGrant};
use contract::surface::ErrorCode;
use ports::policy::{OutsideCard, Policy};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::time::{Instant, MissedTickBehavior};
use tokio_util::sync::CancellationToken;
use toolkit::paths::resolve;

pub use shells::Terminals;
use shells::{OpenSpec, Opened, Reach, Stream, shell_path};

/// The most one write may carry.
const WRITE_BYTES: usize = 64 * 1024;

/// How often a quiet stream is pinged.
const PING: Duration = Duration::from_secs(15);

const BOUND_WORDS: &str = "This terminal is open in another window.";

/// What the routes reach.
pub struct Shells {
    pub terminals: Arc<Terminals>,
    pub catalogue: Arc<Catalogue>,
    pub grants: Arc<GrantStore>,
    pub levels: Arc<LevelStore>,
    pub ladder: Arc<Ladder>,
    pub authority: Arc<AuthorityLog>,
    /// Per terminal, a view's input past its last line end.
    held: Mutex<HashMap<String, String>>,
    /// Per terminal, a view's writes in order: a line waits for the one
    /// before it to be decided.
    queues: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
}

type Shared = Arc<Shells>;

fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The routes under `/terminals`.
pub fn routes(
    terminals: Arc<Terminals>,
    catalogue: Arc<Catalogue>,
    grants: Arc<GrantStore>,
    levels: Arc<LevelStore>,
    ladder: Arc<Ladder>,
    authority: Arc<AuthorityLog>,
) -> Router {
    let shells = Arc::new(Shells {
        terminals,
        catalogue,
        grants,
        levels,
        ladder,
        authority,
        held: Mutex::new(HashMap::new()),
        queues: Mutex::new(HashMap::new()),
    });
    Router::new()
        .route("/terminals", post(open))
        .route("/terminals/{id}", axum::routing::delete(close))
        .route("/terminals/{id}/stream", get(stream))
        .route("/terminals/{id}/write", post(write))
        .route("/terminals/{id}/resize", post(resize))
        .with_state(shells)
}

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

fn ok(value: Value) -> Answer {
    Ok(Json(value).into_response())
}

/// The body of a request as JSON, or an empty object when it is none.
fn body_of(bytes: &Bytes) -> Value {
    serde_json::from_slice(bytes).unwrap_or_else(|_| json!({}))
}

/// A body's whole number, as `Number.isInteger` accepts it.
fn integer(value: Option<&Value>) -> Option<f64> {
    value
        .and_then(Value::as_f64)
        .filter(|n| n.is_finite() && n.fract() == 0.0)
}

/// The size a body names: two whole numbers, each at least one.
fn size_of(body: &Value) -> Result<(u16, u16), No> {
    let (Some(cols), Some(rows)) = (integer(body.get("cols")), integer(body.get("rows"))) else {
        return Err(no(ErrorCode::Invalid, "cols and rows are required"));
    };
    if cols < 1.0 || rows < 1.0 {
        return Err(no(ErrorCode::Invalid, "cols and rows must be positive"));
    }
    Ok((
        cols.min(f64::from(u16::MAX)) as u16,
        rows.min(f64::from(u16::MAX)) as u16,
    ))
}

/// The terminal id a route names; the routes also answer under a view's
/// prefix, whose own parameter is beside it.
#[derive(Deserialize)]
struct Named {
    id: String,
}

impl Shells {
    /// A terminal the caller holds: refused when there is none, when it
    /// belongs to another app than a view's own, or when another window
    /// holds it.
    fn bound(&self, caller: &Caller, id: &str) -> Result<String, No> {
        let snapshot = self
            .terminals
            .snapshot(id)
            .ok_or_else(|| no(ErrorCode::NotFound, "no such terminal"))?;
        caller.own_app(&snapshot.app)?;
        if self.terminals.holder_of(id).as_deref() != Some(caller.attachment.id.as_str()) {
            return Err(no(ErrorCode::TerminalBound, BOUND_WORDS));
        }
        Ok(snapshot.cwd)
    }

    fn forget(&self, id: &str) {
        locked(&self.held).remove(id);
        locked(&self.queues).remove(id);
    }

    /// A view asks for a shell in a folder: none to open it, or the
    /// refusal in words.
    async fn view_opens(&self, app: &str, cwd: &str, shell: &str) -> Option<String> {
        let principal = PrincipalRef::App { id: app.into() };
        if self.grants.covers(&principal, Right::Terminal, cwd, None) {
            return None;
        }
        let manifest = self.catalogue.manifest(app);
        if manifest.as_ref().is_none_or(|m| m.agent.is_none()) {
            let name = manifest.map_or_else(|| app.to_string(), |m| m.name);
            return Some(format!(
                "refused: {name} has no agent, so it opens a shell only in a folder the person granted it"
            ));
        }
        match self.levels.level_for(app) {
            PermissionLevel::Bypass | PermissionLevel::Skip => None,
            PermissionLevel::Auto => {
                let action = format!(
                    "Open the person's own shell ({shell}), outside every sandbox, in {cwd}"
                );
                self.ladder.review_outside(app, None, &action).await
            }
            PermissionLevel::Manual => {
                let label = format!("Always allow a shell in {cwd}");
                let allowed = self
                    .ask(
                        principal.clone(),
                        "Open your shell",
                        cwd,
                        shell,
                        vec![
                            option("once", "Allow once", None),
                            option(
                                "always",
                                &label,
                                Some(OptionGrant {
                                    principal,
                                    right: Right::Terminal,
                                    subject: cwd.into(),
                                    scope: GrantScope::Always,
                                    pin: None,
                                }),
                            ),
                        ],
                    )
                    .await;
                (!allowed).then(|| format!("The person did not allow a shell in {cwd}."))
            }
        }
    }

    /// One line a view typed: none to pass it to the shell, or the
    /// refusal in words.
    async fn view_types(&self, app: &str, cwd: &str, line: &str) -> Option<String> {
        self.catalogue.manifest(app).and_then(|m| m.agent)?;
        match self.levels.level_for(app) {
            PermissionLevel::Bypass | PermissionLevel::Skip => None,
            PermissionLevel::Auto => {
                let action =
                    format!("Shell command typed into the person's own shell in {cwd}:\n{line}");
                self.ladder.review_outside(app, Some(line), &action).await
            }
            PermissionLevel::Manual => {
                let principal = PrincipalRef::App { id: app.into() };
                let allowed = self
                    .ask(
                        principal,
                        "Type a line into your shell",
                        cwd,
                        line,
                        vec![option("once", "Run it", None)],
                    )
                    .await;
                (!allowed).then(|| "The person did not allow this line.".to_string())
            }
        }
    }

    /// A `terminal` card outside every conversation; whether the person
    /// allowed it.
    async fn ask(
        &self,
        principal: PrincipalRef,
        title: &str,
        cwd: &str,
        command: &str,
        options: Vec<AskOption>,
    ) -> bool {
        self.ladder
            .ask_outside(OutsideCard {
                kind: AskKind::Core(CoreAskKind::Terminal),
                principal: principal.clone(),
                chain: vec![principal],
                facts: AskFacts {
                    title: Some(title.into()),
                    path: Some(cwd.into()),
                    command: Some(command.into()),
                    ..AskFacts::default()
                },
                options,
                deadline: None,
                signal: CancellationToken::new(),
            })
            .await
            .allow
    }

    /// The lines a view's write ends, each decided at its app's level and
    /// logged, in the order the view wrote them; the rest waits for its
    /// line end. The refusal of the first line not allowed, in words.
    async fn view_writes(
        &self,
        caller: &Caller,
        app: &str,
        id: &str,
        cwd: &str,
        data: &str,
    ) -> Option<String> {
        let queue = locked(&self.queues).entry(id.into()).or_default().clone();
        let _turn = queue.lock().await;
        let mut rest = locked(&self.held).remove(id).unwrap_or_default() + data;
        while let Some(end) = rest.find(['\r', '\n']) {
            let cut = if rest[end..].starts_with("\r\n") {
                end + 2
            } else {
                end + 1
            };
            let typed: String = rest.drain(..cut).collect();
            let line = typed.trim_end_matches(['\r', '\n']);
            let typed_anything = !toolkit::js::trim(line).is_empty();
            let refusal = if typed_anything {
                self.view_types(app, cwd, line).await
            } else {
                None
            };
            if typed_anything {
                let _ = self.authority.append(
                    caller.principal.clone(),
                    AuthorityAct::TerminalLine {
                        app: app.into(),
                        terminal: id.into(),
                        line: line.into(),
                        allowed: refusal.is_none(),
                    },
                );
            }
            if refusal.is_some() {
                locked(&self.held).insert(id.into(), String::new());
                return refusal;
            }
            match self.terminals.write(id, &typed) {
                Ok(Reach::Exited) => return Some("the shell has ended".into()),
                Ok(_) => {}
                Err(words) => return Some(words),
            }
        }
        locked(&self.held).insert(id.into(), rest);
        None
    }
}

fn option(id: &str, label: &str, grant: Option<OptionGrant>) -> AskOption {
    AskOption {
        id: id.into(),
        label: label.into(),
        pick: None,
        grant,
    }
}

async fn open(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Answer {
    let body = body_of(&body);
    let text = |key: &str| {
        body.get(key)
            .and_then(Value::as_str)
            .filter(|t| !t.is_empty())
    };
    let id = text("id").ok_or_else(|| no(ErrorCode::Invalid, "id is required"))?;
    let app = text("app").ok_or_else(|| no(ErrorCode::Invalid, "app is required"))?;
    caller.own_app(app)?;
    let cwd = text("cwd").ok_or_else(|| no(ErrorCode::Invalid, "cwd is required"))?;
    let (cols, rows) = size_of(&body)?;
    let cwd = resolve(Path::new(cwd)).to_string_lossy().into_owned();
    let existing = s.terminals.snapshot(id);
    if let Some(existing) = &existing {
        caller.own_app(&existing.app)?;
        if existing.app != app {
            return Err(no(
                ErrorCode::Invalid,
                "this terminal belongs to another app",
            ));
        }
    } else if !Path::new(&cwd).is_dir() {
        return Err(no(ErrorCode::Invalid, format!("{cwd} is not a folder")));
    }
    let shell = shell_path().map_err(|words| no(ErrorCode::Unavailable, words))?;
    let holding = s.terminals.holder_of(id);
    if holding
        .as_deref()
        .is_some_and(|holder| holder != caller.attachment.id)
    {
        return Err(no(ErrorCode::TerminalBound, BOUND_WORDS));
    }
    if caller.view.is_some()
        && holding.is_none()
        && let Some(refusal) = s.view_opens(app, &cwd, &shell.to_string_lossy()).await
    {
        return Err(no(ErrorCode::Refused, refusal));
    }
    let opened = s
        .terminals
        .open(OpenSpec {
            id,
            app,
            cwd: &cwd,
            cols,
            rows,
            surface: &caller.attachment.id,
        })
        .map_err(No::Failed)?;
    let Opened::Snapshot(snapshot) = opened else {
        return Err(no(ErrorCode::TerminalBound, BOUND_WORDS));
    };
    // A new shell under an id takes none of the input a view left for the
    // shell that id named before.
    if existing.is_none() {
        s.forget(id);
    }
    ok(serde_json::to_value(snapshot).unwrap_or_default())
}

/// A stream's hold on its terminal, let go when the answer ends.
struct Attached {
    terminals: Arc<Terminals>,
    id: String,
    stream: Arc<Stream>,
}

impl Drop for Attached {
    fn drop(&mut self) {
        self.terminals.detach(&self.id, &self.stream);
    }
}

fn frame(event: &TerminalFrame) -> Bytes {
    let data = serde_json::to_string(event).unwrap_or_default();
    Bytes::from(format!("data: {data}\n\n"))
}

async fn stream(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteParams(Named { id }): RouteParams<Named>,
) -> Answer {
    s.bound(&caller, &id)?;
    let (opening, stream) = s
        .terminals
        .attach(&id)
        .ok_or_else(|| no(ErrorCode::NotFound, "no such terminal"))?;
    let attached = Attached {
        terminals: s.terminals.clone(),
        id,
        stream,
    };
    let mut ping = tokio::time::interval_at(Instant::now() + PING, PING);
    ping.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let first = Some(TerminalFrame::Snapshot { snapshot: opening });
    let body = futures_util::stream::unfold(
        (attached, ping, first),
        |(attached, mut ping, first)| async move {
            if let Some(first) = first {
                return Some((Ok::<_, Infallible>(frame(&first)), (attached, ping, None)));
            }
            tokio::select! {
                next = attached.stream.next() => {
                    let next = next?;
                    Some((Ok(frame(&next)), (attached, ping, None)))
                }
                _ = ping.tick() => Some((Ok(Bytes::from_static(b": ping\n\n")), (attached, ping, None))),
            }
        },
    );
    Response::builder()
        .header(header::CONTENT_TYPE, "text/event-stream")
        .header(header::CACHE_CONTROL, "no-cache")
        .header(header::CONNECTION, "keep-alive")
        .body(Body::from_stream(body))
        .map_err(|e| No::Failed(e.to_string()))
}

async fn write(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteParams(Named { id }): RouteParams<Named>,
    body: Bytes,
) -> Answer {
    let cwd = s.bound(&caller, &id)?;
    let body = body_of(&body);
    let Some(data) = body.get("data").and_then(Value::as_str) else {
        return Err(no(ErrorCode::Invalid, "data is required"));
    };
    if data.len() > WRITE_BYTES {
        return Err(no(ErrorCode::Invalid, "one write carries at most 64 KiB"));
    }
    let refusal = match &caller.view {
        None => match s.terminals.write(&id, data).map_err(No::Failed)? {
            Reach::Exited => Some("the shell has ended".to_string()),
            _ => None,
        },
        Some(view) => s.view_writes(&caller, &view.app, &id, &cwd, data).await,
    };
    match refusal {
        Some(words) => Err(no(ErrorCode::Refused, words)),
        None => ok(json!({ "ok": true })),
    }
}

async fn resize(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteParams(Named { id }): RouteParams<Named>,
    body: Bytes,
) -> Answer {
    s.bound(&caller, &id)?;
    let (cols, rows) = size_of(&body_of(&body))?;
    match s.terminals.resize(&id, cols, rows).map_err(No::Failed)? {
        Reach::Exited => Err(no(ErrorCode::Refused, "the shell has ended")),
        _ => ok(json!({ "ok": true })),
    }
}

async fn close(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteParams(Named { id }): RouteParams<Named>,
) -> Answer {
    s.bound(&caller, &id)?;
    s.terminals.close(&id);
    s.forget(&id);
    ok(json!({ "closed": true }))
}
