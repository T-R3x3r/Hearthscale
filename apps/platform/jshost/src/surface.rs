//! Surface commands: a tool body drives a tab on the session's executor
//! surface. The executor is the live attachment with commands that posted
//! the turn's newest user message, else the first such attachment that
//! read the session's entries; the binding lives in memory. Each command
//! goes to that attachment only, once, and only its answer counts. A
//! command with no executor waits for one until its call is cancelled or
//! runs out of time; a dispatched command whose executor ended settles
//! the tool call as unknown. Nothing here names an app.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use authority::principals::{Caller, Refusal};
use authority::tokens::Attachments;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Extension, Json, Router};
use contract::events::{PlatformEvent, SurfaceCommand, SurfaceOp};
use contract::surface::{ErrorCode, SurfaceAttachment};
use ports::{Log, LogLevel};
use serde_json::{Map, Value, json};
use store::sessions::SessionStore;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use crate::channel::Emit;
use crate::hosts::RunningCall;

/// How long an executor may take over one command.
const COMMAND_MS: u64 = 120_000;

/// The tab commands a tool body may send, in the words a refusal lists.
const OPS: [&str; 5] = ["navigate", "evaluate", "screenshot", "show", "close"];

/// How a command ended without its answer.
pub enum Unanswered {
    /// It failed, in these words.
    Failed(String),
    /// The window that held it ended before it answered.
    Lost,
}

struct Pending {
    command: SurfaceCommand,
    /// The attachment the command went to; none while it waits for one.
    executor: Option<String>,
    answer: oneshot::Sender<Result<Map<String, Value>, Unanswered>>,
    timer: Option<JoinHandle<()>>,
}

#[derive(Default)]
struct Held {
    executors: HashMap<String, String>,
    pending: HashMap<String, Pending>,
}

pub struct Surface {
    attachments: Arc<Attachments>,
    store: Arc<SessionStore>,
    emit: Emit,
    log: Arc<dyn Log>,
    held: Mutex<Held>,
    me: std::sync::Weak<Surface>,
}

fn op_of(op: &str) -> Option<SurfaceOp> {
    Some(match op {
        "navigate" => SurfaceOp::Navigate,
        "evaluate" => SurfaceOp::Evaluate,
        "screenshot" => SurfaceOp::Screenshot,
        "show" => SurfaceOp::Show,
        "close" => SurfaceOp::Close,
        _ => return None,
    })
}

impl Surface {
    pub fn new(
        attachments: Arc<Attachments>,
        store: Arc<SessionStore>,
        emit: Emit,
        log: Arc<dyn Log>,
    ) -> Arc<Surface> {
        Arc::new_cyclic(|me| Surface {
            attachments,
            store,
            emit,
            log,
            held: Mutex::new(Held::default()),
            me: me.clone(),
        })
    }

    fn held(&self) -> std::sync::MutexGuard<'_, Held> {
        self.held.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// An attachment that draws cards and holds an open event stream: a
    /// command sent to one with no stream would reach nothing.
    fn can_execute(&self, attachment: &SurfaceAttachment) -> bool {
        attachment.commands && self.attachments.has_stream(&attachment.id)
    }

    /// A window posted a message: it runs the session's commands from now.
    pub fn note_message(&self, session: &str, attachment: &SurfaceAttachment) {
        if !self.can_execute(attachment) {
            return;
        }
        self.held()
            .executors
            .insert(session.to_string(), attachment.id.clone());
        self.dispatch_waiting(session);
    }

    /// A window read the session's entries: it runs the session's commands
    /// while no executor is live.
    pub fn note_reader(&self, session: &str, attachment: &SurfaceAttachment) {
        if !self.can_execute(attachment) || self.live_executor(session).is_some() {
            return;
        }
        self.held()
            .executors
            .insert(session.to_string(), attachment.id.clone());
        self.dispatch_waiting(session);
    }

    /// An attachment ended: its dispatched commands settle unknown, and
    /// the sessions it ran commands for wait for the next window.
    pub fn ended(&self, attachment: &str) {
        let mut held = self.held();
        held.executors.retain(|_, id| id != attachment);
        let lost: Vec<String> = held
            .pending
            .iter()
            .filter(|(_, p)| p.executor.as_deref() == Some(attachment))
            .map(|(id, _)| id.clone())
            .collect();
        for id in lost {
            if let Some(pending) = held.pending.remove(&id) {
                if let Some(timer) = pending.timer {
                    timer.abort();
                }
                let _ = pending.answer.send(Err(Unanswered::Lost));
            }
        }
    }

    fn live_executor(&self, session: &str) -> Option<String> {
        let id = self.held().executors.get(session).cloned()?;
        match self.attachments.get(&id) {
            Some(attachment) if self.can_execute(&attachment) => Some(id),
            _ => {
                self.held().executors.remove(session);
                None
            }
        }
    }

    fn send(&self, id: &str, executor: &str) {
        let surface = self.me.clone();
        let command = {
            let mut held = self.held();
            let Some(pending) = held.pending.get_mut(id) else {
                return;
            };
            pending.executor = Some(executor.to_string());
            let timed = id.to_string();
            pending.timer = Some(tokio::spawn(async move {
                tokio::time::sleep(Duration::from_millis(COMMAND_MS)).await;
                let Some(surface) = surface.upgrade() else {
                    return;
                };
                let Some(pending) = surface.held().pending.remove(&timed) else {
                    return;
                };
                let op = serde_json::to_value(pending.command.op)
                    .ok()
                    .and_then(|v| v.as_str().map(str::to_string))
                    .unwrap_or_default();
                let _ = pending.answer.send(Err(Unanswered::Failed(format!(
                    "the window did not answer the {op} command in time"
                ))));
            }));
            pending.command.clone()
        };
        (self.emit)(PlatformEvent::SurfaceCommand {
            command,
            to: executor.to_string(),
        });
    }

    fn dispatch_waiting(&self, session: &str) {
        let Some(executor) = self.live_executor(session) else {
            return;
        };
        let waiting: Vec<(String, String)> = self
            .held()
            .pending
            .iter()
            .filter(|(_, p)| p.executor.is_none() && p.command.session == session)
            .map(|(id, p)| (id.clone(), p.command.call_id.clone()))
            .collect();
        for (id, call) in waiting {
            self.store.release_call(session, &call);
            self.send(&id, &executor);
        }
    }

    /// One command from a tool body, answered by the executor or failed
    /// with the reason.
    pub async fn dispatch(
        &self,
        call: &RunningCall,
        app: &str,
        op: &str,
        args: Map<String, Value>,
    ) -> Result<Map<String, Value>, Unanswered> {
        let Some(session) = call.context.session.clone() else {
            return Err(Unanswered::Failed(
                "surface.command runs inside a session".into(),
            ));
        };
        let Some(surface_op) = op_of(op) else {
            return Err(Unanswered::Failed(format!(
                "\"{op}\" is not a surface command; the set is {}",
                OPS.join(", ")
            )));
        };
        let id = uuid::Uuid::new_v4().to_string();
        let (answer, answered) = oneshot::channel();
        self.held().pending.insert(
            id.clone(),
            Pending {
                command: SurfaceCommand {
                    id: id.clone(),
                    session: session.clone(),
                    app: app.to_string(),
                    call_id: call.call_id.clone(),
                    op: surface_op,
                    args,
                },
                executor: None,
                answer,
                timer: None,
            },
        );
        match self.live_executor(&session) {
            Some(executor) => self.send(&id, &executor),
            None => {
                self.store.hold_call(&session, &call.call_id);
                self.log.write(
                    &format!("app:{app}"),
                    LogLevel::Info,
                    &format!(
                        "a {op} command waits for a window to read session {}",
                        toolkit::js::slice(&session, 0, 8)
                    ),
                );
            }
        }
        let words = tokio::select! {
            answer = answered => return answer.unwrap_or(Err(Unanswered::Failed("the call was cancelled".into()))),
            () = call.signal.cancelled() => "the call was cancelled",
            () = call.deadline.expired() => "the call ran out of time",
        };
        if let Some(pending) = self.held().pending.remove(&id) {
            if let Some(timer) = pending.timer {
                timer.abort();
            }
            if pending.executor.is_none() {
                self.store.release_call(&session, &call.call_id);
            }
        }
        Err(Unanswered::Failed(words.into()))
    }

    /// The executor's answer; false when no such command is open. Only the
    /// attachment the command went to may answer it.
    fn answer(
        &self,
        id: &str,
        attachment: &str,
        result: Map<String, Value>,
    ) -> Result<bool, String> {
        let mut held = self.held();
        match held.pending.get(id) {
            Some(p) if p.executor.is_some() => {
                if p.executor.as_deref() != Some(attachment) {
                    return Err("the command went to another window".into());
                }
            }
            _ => return Ok(false),
        }
        let Some(pending) = held.pending.remove(id) else {
            return Ok(false);
        };
        if let Some(timer) = pending.timer {
            timer.abort();
        }
        let answer = match result.get("error").and_then(Value::as_str) {
            Some(error) => Err(Unanswered::Failed(error.to_string())),
            None => Ok(result),
        };
        let _ = pending.answer.send(answer);
        Ok(true)
    }
}

fn refused(code: ErrorCode, message: impl Into<String>) -> Response {
    let refusal = Refusal::new(code, message);
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

/// The executor's answer to a command; only the attachment the command
/// went to is heard, and a command nobody holds open is named.
async fn answer(
    State(surface): State<Arc<Surface>>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let mut result = Map::new();
    result.insert("id".into(), Value::String(id.clone()));
    for key in ["url", "title", "asset", "error"] {
        if let Some(Value::String(text)) = body.get(key) {
            result.insert(key.into(), Value::String(text.clone()));
        }
    }
    if let Some(value) = body.get("result") {
        result.insert("result".into(), value.clone());
    }
    if let Some(Value::Bool(shown)) = body.get("shown") {
        result.insert("shown".into(), Value::Bool(*shown));
    }
    match surface.answer(&id, &caller.attachment.id, result) {
        Ok(true) => Json(json!({ "answered": true })).into_response(),
        Ok(false) => refused(ErrorCode::NotFound, "no such command is open"),
        Err(words) => refused(ErrorCode::Scope, words),
    }
}

/// The route the executor answers commands by.
pub fn routes(surface: Arc<Surface>) -> Router {
    Router::new()
        .route("/surfaces/commands/{id}", post(answer))
        .with_state(surface)
}
