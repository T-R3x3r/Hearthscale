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

use std::convert::Infallible;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use apps::catalogue::Catalogue;
use authority::Error;
use authority::grants::GrantStore;
use authority::http::body_of;
use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::principals::Caller;
use axum::body::Bytes;
use axum::extract::{Path as RouteParams, State};
use axum::response::sse::{Event, KeepAlive, Sse};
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
}

type Shared = Arc<Shells>;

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
    });
    Router::new()
        .route("/terminals", post(open))
        .route("/terminals/{id}", axum::routing::delete(close))
        .route("/terminals/{id}/stream", get(stream))
        .route("/terminals/{id}/write", post(write))
        .route("/terminals/{id}/resize", post(resize))
        .with_state(shells)
}

type Answer = Result<Response, Error>;

fn ok(value: Value) -> Answer {
    Ok(Json(value).into_response())
}

/// A body's whole number, as `Number.isInteger` accepts it.
fn integer(value: Option<&Value>) -> Option<f64> {
    value
        .and_then(Value::as_f64)
        .filter(|n| n.is_finite() && n.fract() == 0.0)
}

/// The size a body names: two whole numbers, each at least one.
fn size_of(body: &Value) -> Result<(u16, u16), Error> {
    let (Some(cols), Some(rows)) = (integer(body.get("cols")), integer(body.get("rows"))) else {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "cols and rows are required",
        ));
    };
    if cols < 1.0 || rows < 1.0 {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "cols and rows must be positive",
        ));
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
    fn bound(&self, caller: &Caller, id: &str) -> Result<String, Error> {
        let snapshot = self
            .terminals
            .snapshot(id)
            .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such terminal"))?;
        reaches(caller, snapshot.app.as_deref())?;
        if self.terminals.holder_of(id).as_deref() != Some(caller.attachment.id.as_str()) {
            return Err(Error::refused(ErrorCode::TerminalBound, BOUND_WORDS));
        }
        Ok(snapshot.cwd)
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
        let input = self.terminals.view_input(id)?;
        let typing = input.typing();
        let mut held = typing.lock().await;
        let mut rest = std::mem::take(&mut *held) + data;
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
                return refusal;
            }
            match self.terminals.write_typed(&input, &typed) {
                Ok(Reach::Exited) => return Some("the shell has ended".into()),
                Ok(_) => {}
                Err(words) => return Some(words),
            }
        }
        *held = rest;
        None
    }
}

/// Whether a caller reaches a terminal of an app, or one a window opened
/// for the person itself, which no view reaches.
fn reaches(caller: &Caller, app: Option<&str>) -> Result<(), Error> {
    match app {
        Some(app) => Ok(caller.own_app(app)?),
        None if caller.view.is_some() => Err(Error::refused(
            ErrorCode::Scope,
            "a view reaches its own app only",
        )),
        None => Ok(()),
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
    let id = text("id").ok_or_else(|| Error::refused(ErrorCode::Invalid, "id is required"))?;
    let app = text("app");
    reaches(&caller, app)?;
    let cwd = text("cwd").ok_or_else(|| Error::refused(ErrorCode::Invalid, "cwd is required"))?;
    let (cols, rows) = size_of(&body)?;
    let cwd = resolve(Path::new(cwd)).to_string_lossy().into_owned();
    let existing = s.terminals.snapshot(id);
    if let Some(existing) = &existing {
        reaches(&caller, existing.app.as_deref())?;
        if existing.app.as_deref() != app {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "this terminal belongs to another app",
            ));
        }
    } else if !Path::new(&cwd).is_dir() {
        return Err(Error::refused(
            ErrorCode::Invalid,
            format!("{cwd} is not a folder"),
        ));
    }
    let shell = shell_path().map_err(|words| Error::refused(ErrorCode::Unavailable, words))?;
    let holding = s.terminals.holder_of(id);
    if holding
        .as_deref()
        .is_some_and(|holder| holder != caller.attachment.id)
    {
        return Err(Error::refused(ErrorCode::TerminalBound, BOUND_WORDS));
    }
    if caller.view.is_some()
        && holding.is_none()
        && let Some(app) = app
        && let Some(refusal) = s.view_opens(app, &cwd, &shell.to_string_lossy()).await
    {
        return Err(Error::refused(ErrorCode::Refused, refusal));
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
        .map_err(Error::Failed)?;
    let Opened::Snapshot(snapshot) = opened else {
        return Err(Error::refused(ErrorCode::TerminalBound, BOUND_WORDS));
    };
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

fn frame(event: &TerminalFrame) -> Event {
    Event::default().data(serde_json::to_string(event).unwrap_or_default())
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
        .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such terminal"))?;
    let attached = Attached {
        terminals: s.terminals.clone(),
        id,
        stream,
    };
    let first = Some(TerminalFrame::Snapshot { snapshot: opening });
    let frames = futures_util::stream::unfold((attached, first), |(attached, first)| async move {
        let next = match first {
            Some(first) => first,
            None => attached.stream.next().await?,
        };
        Some((Ok::<_, Infallible>(frame(&next)), (attached, None)))
    });
    Ok(Sse::new(frames)
        .keep_alive(KeepAlive::new().interval(PING).text("ping"))
        .into_response())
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
        return Err(Error::refused(ErrorCode::Invalid, "data is required"));
    };
    if data.len() > WRITE_BYTES {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "one write carries at most 64 KiB",
        ));
    }
    let refusal = match &caller.view {
        None => match s.terminals.write(&id, data).map_err(Error::Failed)? {
            Reach::Exited => Some("the shell has ended".to_string()),
            _ => None,
        },
        Some(view) => s.view_writes(&caller, &view.app, &id, &cwd, data).await,
    };
    match refusal {
        Some(words) => Err(Error::refused(ErrorCode::Refused, words)),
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
    match s.terminals.resize(&id, cols, rows).map_err(Error::Failed)? {
        Reach::Exited => Err(Error::refused(ErrorCode::Refused, "the shell has ended")),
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
    ok(json!({ "closed": true }))
}
