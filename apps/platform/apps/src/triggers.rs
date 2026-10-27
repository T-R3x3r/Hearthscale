//! Triggers: the events an app's manifest names to start its backend. A
//! hotkey and a tray item are the window's to register, and it fires them
//! here; an inbound trigger answers on the local API at
//! `/inbound/<secret>`, a secret of its own kept in `triggers.json`. When
//! two enabled apps name the same keys, the app that held them first keeps
//! them while it still names them, and the other's hotkey is taken. A
//! fired trigger starts the app's backend and reaches its
//! `ctx.triggers.on(name)` with the data it carries. A `triggers.json`
//! that cannot be read is logged with its reason, and every inbound
//! trigger gets a new secret.

use std::collections::BTreeMap;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use authority::http::refused;
use authority::principals::Caller;
use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{DefaultBodyLimit, Path as RoutePath, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use contract::app::{AppState, TriggerDeclaration, TriggerState};
use contract::surface::ErrorCode;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use toolkit::files::atomic_write;
use toolkit::ids::random_hex;

use crate::backends::Backends;
use crate::catalogue::Catalogue;

/// The most an inbound call's body takes.
const INBOUND_BYTES: usize = 64 * 1024;

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
struct Kept {
    /// The secret of each inbound trigger, by `<app>/<name>`.
    secrets: BTreeMap<String, String>,
    /// The app that holds each combination of keys, by the keys it means
    /// on this system.
    hotkeys: BTreeMap<String, String>,
}

pub struct Triggers {
    catalogue: Arc<Catalogue>,
    backends: Arc<dyn Backends>,
    file: PathBuf,
    kept: Mutex<Kept>,
}

/// The combination as the holders key it.
fn combination(keys: &str) -> String {
    hotkey_words(keys).join("+")
}

/// The words of a hotkey's keys: each in lower case, each modifier as the
/// key it means on this system, the modifiers in one order and once each,
/// and the key last. Electron reads Command, Super and Meta as one key,
/// and CommandOrControl as Command on macOS and as Control elsewhere.
pub(crate) fn hotkey_words(keys: &str) -> Vec<String> {
    let mut words: Vec<String> = keys
        .split('+')
        .map(|word| match word.to_ascii_lowercase().as_str() {
            "cmd" | "super" | "meta" => "command".into(),
            "ctrl" => "control".into(),
            "commandorcontrol" | "cmdorctrl" if cfg!(target_os = "macos") => "command".into(),
            "commandorcontrol" | "cmdorctrl" => "control".into(),
            "option" => "alt".into(),
            "return" => "enter".into(),
            "esc" => "escape".into(),
            other => other.to_string(),
        })
        .collect();
    let key = words.pop().unwrap_or_default();
    words.sort();
    words.dedup();
    words.push(key);
    words
}

/// Whether a path's secret is an inbound trigger's. The two are compared
/// as SHA-256 digests, so the time the compare takes tells nothing of
/// where a guess differs from the secret.
fn same_secret(path: &str, kept: &str) -> bool {
    Sha256::digest(path.as_bytes()) == Sha256::digest(kept.as_bytes())
}

impl Triggers {
    pub fn open(
        data_root: &Path,
        catalogue: Arc<Catalogue>,
        backends: Arc<dyn Backends>,
        log: &dyn Log,
    ) -> Self {
        let file = data_root.join("triggers.json");
        let read = match std::fs::read(&file) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map_err(|e| format!("{} does not parse: {e}", file.display())),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(Kept::default()),
            Err(e) => Err(format!("{} cannot be read: {e}", file.display())),
        };
        let kept = read.unwrap_or_else(|words| {
            log.write(
                "triggers",
                LogLevel::Error,
                &format!("{words}; each inbound trigger gets a new secret"),
            );
            Kept::default()
        });
        Triggers {
            catalogue,
            backends,
            file,
            kept: Mutex::new(kept),
        }
    }

    fn kept(&self) -> MutexGuard<'_, Kept> {
        self.kept.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The triggers of the enabled apps that can run, in app order, with
    /// the secrets and the holders brought up to date.
    pub fn list(&self) -> Result<Vec<TriggerState>, String> {
        let declared: Vec<(String, String, TriggerDeclaration)> = self
            .catalogue
            .records()
            .into_iter()
            .filter(|r| r.state == AppState::Enabled && r.available)
            .flat_map(|r| {
                let app = r.id.clone();
                let name = r.manifest.name.clone();
                r.manifest
                    .triggers
                    .unwrap_or_default()
                    .into_iter()
                    .map(move |t| (app.clone(), name.clone(), t))
            })
            .collect();
        let mut kept = self.kept();
        let before = kept.clone();
        kept.secrets.retain(|key, _| {
            declared
                .iter()
                .any(|(app, _, t)| format!("{app}/{}", t.name()) == *key)
        });
        kept.hotkeys.retain(|keys, holder| {
            declared.iter().any(|(app, _, t)| {
                app == holder
                    && matches!(t, TriggerDeclaration::Hotkey { keys: k, .. } if combination(k) == *keys)
            })
        });
        let mut states = Vec::new();
        for (app, app_name, trigger) in declared {
            let mut state = TriggerState {
                app: app.clone(),
                app_name,
                trigger: trigger.clone(),
                path: None,
                taken_by: None,
            };
            match &trigger {
                TriggerDeclaration::Hotkey { keys, .. } => {
                    let holder = kept
                        .hotkeys
                        .entry(combination(keys))
                        .or_insert_with(|| app.clone());
                    if *holder != app {
                        state.taken_by = Some(holder.clone());
                    }
                }
                TriggerDeclaration::Inbound { name } => {
                    let secret = kept
                        .secrets
                        .entry(format!("{app}/{name}"))
                        .or_insert_with(|| random_hex(24));
                    state.path = Some(format!("/inbound/{secret}"));
                }
                TriggerDeclaration::Tray { .. } => {}
            }
            states.push(state);
        }
        if *kept != before {
            let text = serde_json::to_string_pretty(&*kept).map_err(|e| e.to_string())?;
            atomic_write(&self.file, format!("{text}\n").as_bytes())
                .map_err(|e| format!("{}: {e}", self.file.display()))?;
        }
        Ok(states)
    }

    fn fire(&self, state: &TriggerState, data: Value) {
        let kind = match state.trigger {
            TriggerDeclaration::Hotkey { .. } => "hotkey",
            TriggerDeclaration::Tray { .. } => "tray",
            TriggerDeclaration::Inbound { .. } => "inbound",
        };
        self.backends.deliver(
            &state.app,
            "trigger",
            json!({ "name": state.trigger.name(), "kind": kind, "data": data }),
        );
    }
}

/// The triggers a window registers, `GET /triggers`.
async fn list(
    State(triggers): State<Arc<Triggers>>,
    Extension(caller): Extension<Caller>,
) -> Response {
    if caller.view.is_some() {
        return refused(ErrorCode::Scope, "a view cannot reach the triggers");
    }
    match triggers.list() {
        Ok(states) => Json(states).into_response(),
        Err(words) => authority::http::fault(words),
    }
}

/// A hotkey pressed or a tray item chosen, from the window that registered
/// it.
async fn fire(
    State(triggers): State<Arc<Triggers>>,
    Extension(caller): Extension<Caller>,
    RoutePath((app, name)): RoutePath<(String, String)>,
) -> Response {
    if caller.view.is_some() {
        return refused(ErrorCode::Scope, "a view cannot fire a trigger");
    }
    let states = match triggers.list() {
        Ok(states) => states,
        Err(words) => return authority::http::fault(words),
    };
    let found = states.into_iter().find(|s| {
        s.app == app
            && s.trigger.name() == name
            && !matches!(s.trigger, TriggerDeclaration::Inbound { .. })
    });
    match found {
        Some(state) if state.taken_by.is_some() => refused(
            ErrorCode::Refused,
            format!("{} holds these keys", state.taken_by.unwrap_or_default()),
        ),
        Some(state) => {
            triggers.fire(&state, Value::Null);
            Json(json!({ "fired": true })).into_response()
        }
        None => refused(
            ErrorCode::NotFound,
            format!("no enabled app {app} has a hotkey or tray trigger {name}"),
        ),
    }
}

/// A call on the local inbound API: the secret names the trigger, and the
/// body, JSON or nothing, is its data.
async fn inbound(
    State(triggers): State<Arc<Triggers>>,
    RoutePath(secret): RoutePath<String>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let body = match body {
        Ok(body) => body,
        Err(rejection) if rejection.status() == StatusCode::PAYLOAD_TOO_LARGE => {
            return refused(ErrorCode::Invalid, "an inbound call carries at most 64 KiB");
        }
        Err(rejection) => return refused(ErrorCode::Invalid, rejection.body_text()),
    };
    let data = if body.is_empty() {
        Value::Null
    } else {
        match serde_json::from_slice(&body) {
            Ok(data) => data,
            Err(e) => return refused(ErrorCode::Invalid, format!("the body is not JSON: {e}")),
        }
    };
    let path = format!("/inbound/{secret}");
    let states = match triggers.list() {
        Ok(states) => states,
        Err(words) => return authority::http::fault(words),
    };
    match states.iter().find(|s| {
        s.path
            .as_deref()
            .is_some_and(|kept| same_secret(&path, kept))
    }) {
        Some(state) => {
            triggers.fire(state, data);
            (StatusCode::ACCEPTED, Json(json!({ "fired": true }))).into_response()
        }
        None => refused(ErrorCode::NotFound, "no trigger answers at this address"),
    }
}

/// The routes a window reaches with its attachment.
pub fn routes(triggers: Arc<Triggers>) -> Router {
    Router::new()
        .route("/triggers", get(list))
        .route("/triggers/{app}/{name}", post(fire))
        .with_state(triggers)
}

/// The route a program on this computer reaches with the secret alone.
pub fn inbound_route(triggers: Arc<Triggers>) -> Router {
    Router::new()
        .route("/inbound/{secret}", post(inbound))
        .layer(DefaultBodyLimit::max(INBOUND_BYTES))
        .with_state(triggers)
}
