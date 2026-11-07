//! Triggers: the events an app's manifest names to start its backend. The
//! person's window registers a hotkey, a tray item, a device in use, a
//! program, a device and a system event, and fires them here with the data
//! of their kind; the platform itself fires an inbound trigger, which
//! answers on the local API at `/inbound/<secret>`, the alarms of a time
//! trigger, the changes of a folder trigger's watches and the events
//! other apps publish to an event trigger. A hotkey's keys
//! are the ones the person set, or else the declared ones. When two
//! triggers of enabled apps hold the same keys, the one that held them
//! first keeps them while it still holds them, and the other is taken.
//! `triggers.json` keeps the inbound secrets, the holders of the keys and
//! the person's keys; one that cannot be read is logged with its reason,
//! and every inbound trigger gets a new secret and every hotkey its
//! declared keys. A fired trigger starts the app's backend and reaches
//! its `ctx.triggers.on(name)` with the data it carries. A backend reads
//! the keys that fire each of its hotkeys now, and hears when they move.

mod alarms;
mod fired;
mod folders;
mod published;

use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, OnceLock, Weak};
use std::time::Instant;

use authority::Error;
use authority::http::refused;
use authority::principals::{Caller, Refusal};
use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{DefaultBodyLimit, Path as RoutePath, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Extension, Json, Router};
use contract::app::{
    ACCELERATOR, ACCELERATOR_WORDS, AppRecord, AppState, HotkeyKeys, HotkeyState, PERSON_KEYS,
    TriggerDeclaration, TriggerState,
};
use contract::events::PlatformEvent;
use contract::surface::ErrorCode;
use fancy_regex::Regex;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use toolkit::files::atomic_write;
use toolkit::ids::random_hex;

use crate::backends::Backends;
use crate::catalogue::Catalogue;
use crate::manifest::hotkey_problem;

pub use folders::WatchPlace;

/// The most an inbound call's body takes.
const INBOUND_BYTES: usize = 64 * 1024;

/// The most a window's fire carries.
const FIRE_BYTES: usize = 4 * 1024;

static ACCELERATOR_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(ACCELERATOR).expect("the accelerator pattern compiles"));

static PERSON_KEYS_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(PERSON_KEYS).expect("the pattern of a person's keys compiles"));

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
struct Kept {
    /// The secret of each inbound trigger, by `<app>/<name>`.
    secrets: BTreeMap<String, String>,
    /// The hotkey, `<app>/<name>`, that holds each combination of keys, by
    /// the keys it means on this system.
    hotkeys: BTreeMap<String, String>,
    /// The keys the person set for a hotkey, by `<app>/<name>`.
    keys: BTreeMap<String, String>,
}

pub struct Triggers {
    catalogue: Arc<Catalogue>,
    backends: OnceLock<Arc<dyn Backends>>,
    emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    log: Arc<dyn Log>,
    file: PathBuf,
    kept: Mutex<Kept>,
    alarms: alarms::Alarms,
    folders: folders::Folders,
    /// When each app's second of publishing began, and how many events it
    /// published in it.
    published: Mutex<HashMap<String, (Instant, u32)>>,
    /// The hotkeys each app's backend was last told of.
    told: Mutex<HashMap<String, Vec<HotkeyState>>>,
    /// The hotkeys declared with `armed: false` their backends armed now.
    armed: Mutex<HashSet<String>>,
    me: Weak<Triggers>,
}

/// The key of one trigger of one app.
fn key_of(app: &str, name: &str) -> String {
    format!("{app}/{name}")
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

/// Whether an app's record declares a trigger of this name and kind.
fn declares(record: &AppRecord, name: &str, kind: &str) -> bool {
    record
        .manifest
        .triggers
        .iter()
        .flatten()
        .any(|t| t.name() == name && t.kind() == kind)
}

/// Reads a JSON file the triggers keep: absent, it is the default; one
/// that cannot be read is logged with the words of what follows.
fn read_kept<T: Default + for<'de> Deserialize<'de>>(file: &Path, log: &dyn Log, then: &str) -> T {
    let read = match std::fs::read(file) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|e| format!("{} does not parse: {e}", file.display())),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(T::default()),
        Err(e) => Err(format!("{} cannot be read: {e}", file.display())),
    };
    read.unwrap_or_else(|words| {
        log.write("triggers", LogLevel::Error, &format!("{words}; {then}"));
        T::default()
    })
}

/// Writes a JSON file the triggers keep.
fn write_kept(file: &Path, value: &impl Serialize) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    atomic_write(file, format!("{text}\n").as_bytes())
        .map_err(|e| format!("{}: {e}", file.display()))
}

impl Triggers {
    pub fn open(
        data_root: &Path,
        catalogue: Arc<Catalogue>,
        log: Arc<dyn Log>,
        emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    ) -> Arc<Self> {
        let file = data_root.join("triggers.json");
        let kept = read_kept(
            &file,
            log.as_ref(),
            "each inbound trigger gets a new secret and each hotkey its declared keys",
        );
        let alarms = alarms::Alarms::open(data_root, log.as_ref());
        let folders = folders::Folders::open(data_root, log.as_ref());
        Arc::new_cyclic(|me| Triggers {
            catalogue,
            backends: OnceLock::new(),
            emit,
            log,
            file,
            kept: Mutex::new(kept),
            alarms,
            folders,
            published: Mutex::new(HashMap::new()),
            told: Mutex::new(HashMap::new()),
            armed: Mutex::new(HashSet::new()),
            me: me.clone(),
        })
    }

    /// Starts the work of the triggers the platform fires, once the
    /// backends they start are up: the alarms and the watches of apps
    /// that went while the platform was stopped go, the kept watches are
    /// armed, and the alarms' clock runs.
    pub fn start(self: &Arc<Self>, backends: Arc<dyn Backends>) {
        let _ = self.backends.set(backends);
        self.apps_changed();
        self.grants_changed();
        self.run_alarms();
    }

    fn kept(&self) -> MutexGuard<'_, Kept> {
        self.kept.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn published(&self) -> MutexGuard<'_, HashMap<String, (Instant, u32)>> {
        self.published.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn warn(&self, app: &str, words: &str) {
        self.log.write(&format!("app:{app}"), LogLevel::Warn, words);
    }

    /// Starts a trigger's app's backend when it is stopped and hands its
    /// `ctx.triggers.on(name)` the data.
    fn deliver(&self, app: &str, trigger: &str, kind: &str, data: Value) {
        if let Some(backends) = self.backends.get() {
            backends.deliver(
                app,
                "trigger",
                json!({ "name": trigger, "kind": kind, "data": data }),
            );
        }
    }

    /// The triggers of the enabled apps that can run, in app order, with
    /// the secrets, the person's keys and the holders brought up to date.
    pub fn list(&self) -> Result<Vec<TriggerState>, String> {
        let records = self.catalogue.records();
        let declared: Vec<(String, String, TriggerDeclaration)> = records
            .iter()
            .filter(|r| r.state == AppState::Enabled && r.available)
            .flat_map(|r| {
                r.manifest
                    .triggers
                    .iter()
                    .flatten()
                    .map(|t| (r.id.clone(), r.manifest.name.clone(), t.clone()))
            })
            .collect();
        let mut kept = self.kept();
        let before = kept.clone();
        kept.secrets.retain(|key, _| {
            declared.iter().any(|(app, _, t)| {
                matches!(t, TriggerDeclaration::Inbound { .. }) && key_of(app, t.name()) == *key
            })
        });
        kept.keys.retain(|key, _| {
            records.iter().any(|r| {
                r.manifest.triggers.iter().flatten().any(|t| {
                    matches!(t, TriggerDeclaration::Hotkey { .. })
                        && key_of(&r.id, t.name()) == *key
                })
            })
        });
        let armed = self.armed.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let holding: BTreeMap<String, String> = declared
            .iter()
            .filter_map(|(app, _, t)| match t {
                TriggerDeclaration::Hotkey {
                    name,
                    keys,
                    armed: declared,
                    ..
                } => {
                    let key = key_of(app, name);
                    if *declared == Some(false) && !armed.contains(&key) {
                        return None;
                    }
                    let keys = kept.keys.get(&key).or(keys.as_ref())?.clone();
                    Some((key, keys))
                }
                _ => None,
            })
            .collect();
        kept.hotkeys.retain(|keys, holder| {
            holding
                .get(holder)
                .is_some_and(|held| combination(held) == *keys)
        });
        let mut states = Vec::new();
        for (app, app_name, trigger) in declared {
            let key = key_of(&app, trigger.name());
            let mut state = TriggerState {
                app: app.clone(),
                app_name,
                trigger: trigger.clone(),
                keys: None,
                path: None,
                taken_by: None,
                armed: matches!(
                    trigger,
                    TriggerDeclaration::Hotkey {
                        armed: Some(false),
                        ..
                    }
                )
                .then(|| armed.contains(&key)),
            };
            match &trigger {
                TriggerDeclaration::Hotkey { keys, .. } => {
                    if let Some(keys) = holding.get(&key) {
                        let holder = kept
                            .hotkeys
                            .entry(combination(keys))
                            .or_insert_with(|| key.clone());
                        if *holder != key {
                            let (holder_app, _) = holder.split_once('/').unwrap_or((holder, ""));
                            state.taken_by = Some(holder_app.to_string());
                        }
                    }
                    state.keys = kept.keys.get(&key).or(keys.as_ref()).cloned();
                }
                TriggerDeclaration::Inbound { .. } => {
                    let secret = kept.secrets.entry(key).or_insert_with(|| random_hex(24));
                    state.path = Some(format!("/inbound/{secret}"));
                }
                _ => {}
            }
            states.push(state);
        }
        if *kept != before {
            write_kept(&self.file, &*kept)?;
        }
        Ok(states)
    }

    /// The hotkeys of the enabled apps that can run, by app, each with the
    /// keys that fire it now.
    fn hotkeys(&self) -> Result<BTreeMap<String, Vec<HotkeyState>>, String> {
        let mut by_app: BTreeMap<String, Vec<HotkeyState>> = BTreeMap::new();
        for state in self.list()? {
            if !matches!(state.trigger, TriggerDeclaration::Hotkey { .. }) {
                continue;
            }
            by_app
                .entry(state.app.clone())
                .or_default()
                .push(HotkeyState {
                    name: state.trigger.name().to_string(),
                    keys: state.keys.filter(|_| state.taken_by.is_none()),
                    taken_by: state.taken_by,
                });
        }
        Ok(by_app)
    }

    /// An app's hotkeys, each with the keys that fire it now.
    pub fn hotkeys_of(&self, app: &str) -> Result<Vec<HotkeyState>, String> {
        Ok(self.hotkeys()?.remove(app).unwrap_or_default())
    }

    /// The apps whose hotkeys moved since their backends were last told,
    /// each with its hotkeys now; none, logged, where the triggers cannot
    /// be read.
    pub fn hotkeys_moved(&self) -> Vec<(String, Vec<HotkeyState>)> {
        let now = match self.hotkeys() {
            Ok(now) => now,
            Err(words) => {
                self.log.write("triggers", LogLevel::Warn, &words);
                return Vec::new();
            }
        };
        let mut told = self.told.lock().unwrap_or_else(|e| e.into_inner());
        let mut moved = Vec::new();
        for app in told.keys().cloned().collect::<Vec<_>>() {
            if !now.contains_key(&app) {
                told.remove(&app);
                moved.push((app, Vec::new()));
            }
        }
        for (app, hotkeys) in now {
            if told.get(&app) != Some(&hotkeys) {
                told.insert(app.clone(), hotkeys.clone());
                moved.push((app, hotkeys));
            }
        }
        moved
    }

    /// Sets the keys of an enabled app's hotkey, or with none goes back to
    /// its declared keys. Keys that are the declared ones clear the
    /// person's. Refused: keys that are not an accelerator, keys other
    /// programs need, and keys another hotkey holds.
    fn set_keys(&self, app: &str, name: &str, keys: Option<&str>) -> Result<(), Error> {
        let refusal = |code, words: String| Error::Refused(Refusal::new(code, words));
        let states = self.list().map_err(Error::Failed)?;
        let declared = states.into_iter().find_map(|s| match s.trigger {
            TriggerDeclaration::Hotkey {
                name: declared,
                keys,
                ..
            } if s.app == app && declared == name => Some(keys),
            _ => None,
        });
        let Some(declared) = declared else {
            return Err(refusal(
                ErrorCode::NotFound,
                format!("no enabled app {app} has a hotkey {name}"),
            ));
        };
        let key = key_of(app, name);
        let mut kept = self.kept();
        match keys {
            None => {
                kept.keys.remove(&key);
            }
            Some(keys) if declared.as_deref().map(combination) == Some(combination(keys)) => {
                kept.keys.remove(&key);
            }
            Some(keys) => {
                let alone = PERSON_KEYS_RE.is_match(keys).unwrap_or(false);
                if !alone && !ACCELERATOR_RE.is_match(keys).unwrap_or(false) {
                    return Err(refusal(
                        ErrorCode::Invalid,
                        format!("\"keys\" {ACCELERATOR_WORDS}"),
                    ));
                }
                if !alone && let Some(why) = hotkey_problem(keys) {
                    return Err(refusal(
                        ErrorCode::Refused,
                        format!("{keys}, {why}, cannot be a hotkey"),
                    ));
                }
                if let Some(holder) = kept.hotkeys.get(&combination(keys))
                    && *holder != key
                {
                    let holder_app = holder.split_once('/').map_or(holder.as_str(), |(a, _)| a);
                    let words = self
                        .catalogue
                        .manifest(holder_app)
                        .map_or_else(|| holder_app.to_string(), |m| m.name);
                    return Err(refusal(ErrorCode::Refused, format!("{words} holds {keys}")));
                }
                kept.keys.insert(key, keys.to_string());
            }
        }
        write_kept(&self.file, &*kept).map_err(Error::Failed)?;
        drop(kept);
        (self.emit)(PlatformEvent::TriggersChanged);
        Ok(())
    }

    /// Makes a hotkey declared with `armed: false` hold its keys, or lets them
    /// go. The window hears at once, and the keys reach the program in front
    /// again once it lets them go.
    pub fn arm_hotkey(&self, app: &str, name: &str, on: bool) -> Result<(), String> {
        let declared = self
            .catalogue
            .manifest(app)
            .and_then(|manifest| manifest.triggers)
            .into_iter()
            .flatten()
            .any(|trigger| {
                matches!(
                    trigger,
                    TriggerDeclaration::Hotkey { name: ref declared, armed: Some(false), .. }
                        if declared == name
                )
            });
        if !declared {
            return Err(format!(
                "\"{name}\" is no hotkey declared with \"armed\": false"
            ));
        }
        let key = key_of(app, name);
        let mut armed = self.armed.lock().unwrap_or_else(|e| e.into_inner());
        let changed = if on {
            armed.insert(key)
        } else {
            armed.remove(&key)
        };
        drop(armed);
        if changed {
            (self.emit)(PlatformEvent::TriggersChanged);
        }
        Ok(())
    }

    /// Lets go of every hotkey an app armed, as its backend stops.
    pub fn disarm_hotkeys(&self, app: &str) {
        let start = key_of(app, "");
        let mut armed = self.armed.lock().unwrap_or_else(|e| e.into_inner());
        let held = armed.len();
        armed.retain(|key| !key.starts_with(&start));
        let changed = armed.len() != held;
        drop(armed);
        if changed {
            (self.emit)(PlatformEvent::TriggersChanged);
        }
    }

    /// An app changed: the alarms and watches of an app that went or was
    /// disabled go, and so do those of a trigger its manifest no longer
    /// declares; an app whose manifest does not read keeps them. They stay
    /// in every other state, and fire only while the app can run. An
    /// alarm held while its app could not run is looked at again.
    pub fn apps_changed(&self) {
        let records = self.catalogue.records();
        let keeps = |app: &str, trigger: &str, kind: &str| {
            records
                .iter()
                .find(|r| r.id == app)
                .is_some_and(|r| match r.state {
                    AppState::Disabled => false,
                    AppState::Error => true,
                    _ => declares(r, trigger, kind),
                })
        };
        self.alarms_retain(|app, trigger| keeps(app, trigger, "time"));
        self.watches_retain(|app, trigger, _| keeps(app, trigger, "folder"));
    }

    /// A grant changed: a watch on a mount that is no longer the app's
    /// ends, and every kept watch not armed is armed.
    pub fn grants_changed(&self) {
        let Some(backends) = self.backends.get().cloned() else {
            return;
        };
        self.watches_retain(|app, _, place| {
            backends
                .mounts_of(app)
                .iter()
                .any(|m| m.handle == place.root && m.path == place.mount)
        });
        self.arm_watches();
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

/// A trigger the person's window registered, fired with the data of its
/// kind: the body, JSON, or nothing for a tray item.
async fn fire(
    State(triggers): State<Arc<Triggers>>,
    Extension(caller): Extension<Caller>,
    RoutePath((app, name)): RoutePath<(String, String)>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    if caller.view.is_some() {
        return refused(ErrorCode::Scope, "a view cannot fire a trigger");
    }
    let data = match body {
        Ok(body) if body.is_empty() => Value::Null,
        Ok(body) => match serde_json::from_slice(&body) {
            Ok(data) => data,
            Err(e) => return refused(ErrorCode::Invalid, format!("the body is not JSON: {e}")),
        },
        Err(rejection) if rejection.status() == StatusCode::PAYLOAD_TOO_LARGE => {
            return refused(ErrorCode::Invalid, "a fire carries at most 4 KiB");
        }
        Err(rejection) => return refused(ErrorCode::Invalid, rejection.body_text()),
    };
    let states = match triggers.list() {
        Ok(states) => states,
        Err(words) => return authority::http::fault(words),
    };
    let not_found = || {
        refused(
            ErrorCode::NotFound,
            format!("no enabled app {app} has a trigger {name} that a window fires"),
        )
    };
    let Some(state) = states
        .into_iter()
        .find(|s| s.app == app && s.trigger.name() == name)
    else {
        return not_found();
    };
    if let Some(holder) = &state.taken_by {
        return refused(ErrorCode::Refused, format!("{holder} holds these keys"));
    }
    if matches!(state.trigger, TriggerDeclaration::Hotkey { .. }) && state.keys.is_none() {
        return refused(ErrorCode::Refused, format!("the hotkey {name} has no keys"));
    }
    match fired::checked(&state.trigger, data) {
        None => not_found(),
        Some(Ok(data)) => {
            triggers.deliver(&state.app, &name, state.trigger.kind(), data);
            Json(json!({ "fired": true })).into_response()
        }
        Some(Err(words)) => refused(ErrorCode::Invalid, words),
    }
}

/// The person sets or clears the keys of a hotkey, `PUT
/// /triggers/{app}/{name}/keys`.
async fn keys(
    State(triggers): State<Arc<Triggers>>,
    Extension(caller): Extension<Caller>,
    RoutePath((app, name)): RoutePath<(String, String)>,
    body: Bytes,
) -> Response {
    if caller.view.is_some() {
        return refused(ErrorCode::Scope, "a view cannot set a hotkey's keys");
    }
    let asked: HotkeyKeys = match serde_json::from_slice(&body) {
        Ok(asked) => asked,
        Err(e) => {
            return refused(
                ErrorCode::Invalid,
                format!("the body is {{ \"keys\": keys or null }}: {e}"),
            );
        }
    };
    match triggers.set_keys(&app, &name, asked.keys.as_deref()) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => e.into_response(),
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
            triggers.deliver(&state.app, state.trigger.name(), "inbound", data);
            (StatusCode::ACCEPTED, Json(json!({ "fired": true }))).into_response()
        }
        None => refused(ErrorCode::NotFound, "no trigger answers at this address"),
    }
}

/// The routes a window reaches with its attachment.
pub fn routes(triggers: Arc<Triggers>) -> Router {
    Router::new()
        .route("/triggers", get(list))
        .route(
            "/triggers/{app}/{name}",
            post(fire).layer(DefaultBodyLimit::max(FIRE_BYTES)),
        )
        .route("/triggers/{app}/{name}/keys", put(keys))
        .with_state(triggers)
}

/// The route a program on this computer reaches with the secret alone.
pub fn inbound_route(triggers: Arc<Triggers>) -> Router {
    Router::new()
        .route("/inbound/{secret}", post(inbound))
        .layer(DefaultBodyLimit::max(INBOUND_BYTES))
        .with_state(triggers)
}
