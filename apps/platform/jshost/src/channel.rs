//! The daemon's side of a backend's channel: every method a backend may
//! call, each gated twice. The manifest's `uses` decides which namespaces
//! exist, and a request made inside a tool body is held against that
//! body's flags: `net.*` and `peers.send` need `outbound`, a write or a
//! session write needs `mutating`. Files are handles inside mounts,
//! assets are ids the app holds, and the relay carries every byte out.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, PoisonError, Weak};

use apps::capabilities::Capabilities;
use apps::catalogue::Catalogue;
use apps::hands::{Handed, Hands};
use apps::readers::Readers;
use apps::settings::AppSettings;
use apps::triggers::WatchPlace;
use authority::grants::GrantStore;
use authority::levels::LevelStore;
use authority::secrets::KeychainStore;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use consent::asks::Asks;
use consent::reviewer::Reviewer;
use contract::app::{Manifest, ModelKind, Placement, Schemed, SurfaceDeclaration, Uses};
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::authority::{Grant, Right};
use contract::backend::{
    AlarmRequest, AppListing, AppSkill, IndexDocument, ModelListing, NoticeAction, NoticeOpen,
    OpenedSession, ProjectListing, SessionListing,
};
use contract::catalogue::Mount;
use contract::connectors::SchemedIcon;
use contract::events::{NoticeButton, PlatformEvent};
use contract::models::{
    CardState, CompletionDelta, CompletionStop, HubSearch, InstallTarget, Priority,
};
use contract::principal::{Origin, PrincipalRef};
use contract::relay::FetchParams;
use contract::sensors::{OverlayAnchor, Sensor, SensorOp};
use contract::session::{
    AppAskKind, AskFacts, AskKind, AskOption, CoreAskKind, EntryBody, PathShape, PostedMessage,
    UserPart,
};
use fence::Fence;
use fence::relay::Relay;
use harness::{AppSkills, Harness};
use models::Models;
use peers::Peers;
use ports::LogLevel;
use ports::capabilities::CapabilityIndex;
use ports::policy::{OpenAsk, OutsideCard, Resolution};
use ports::sessions::{AppendOptions, CreateOptions};
use serde_json::{Map, Value, json};
use store::assets::AssetStore;
use store::clock::now_iso;
use store::index::ListOptions;
use store::sessions::SessionStore;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use toolkit::edit_match::{
    Edit, apply_edits, detect_line_ending, normalize_to_lf, restore_line_endings, strip_bom,
};
use toolkit::files::{atomic_write, node_words};
use toolkit::ids::hex;
use toolkit::js;
use toolkit::paths::{in_one_file, is_inside, is_one_file, is_within, resolve, same_path};
use url::Url;

use crate::hosts::{Hosts, Running, RunningCall};
use crate::logins::LoginAsk;
use crate::surface::{Surface, Unanswered};
use crate::worker::Isolate;

/// The most one `fs.read` answers.
const READ_MAX_BYTES: usize = 256 * 1024;

pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

/// What a backend's requests reach beyond the hosts.
pub struct Deps {
    pub store: Arc<SessionStore>,
    pub assets: Arc<AssetStore>,
    pub relay: Arc<Relay>,
    pub secrets: Arc<KeychainStore>,
    pub asks: Arc<Asks>,
    pub models: Arc<Models>,
    /// The shared index of the apps' documents.
    pub index: Arc<index::Index>,
    /// The person's sensors and actions.
    pub sensors: Arc<sensors::Sensors>,
    pub grants: Arc<GrantStore>,
    pub catalogue: Arc<Catalogue>,
    pub capabilities: Arc<Capabilities>,
    pub fence: Arc<Fence>,
    pub levels: Arc<LevelStore>,
    /// Reviews what the fence kept a program from at Auto.
    pub reviewer: Arc<Reviewer>,
    /// The folders that hold credentials or a browser profile, which no
    /// program is given below Bypass all permissions.
    pub deny_read: Vec<PathBuf>,
    pub settings: Arc<AppSettings>,
    pub readers: Arc<Readers>,
    pub surface: Arc<Surface>,
    /// The windows' workspaces, where an app's own surface comes to the
    /// front beside the conversation of a call.
    pub workspace: Arc<dyn ports::workspace::Workspace>,
    /// The person's accounts, attached to apps.
    pub accounts: Arc<dyn crate::accounts::Accounts>,
    /// The rooms the apps are in.
    pub peers: Arc<Peers>,
    /// The notices the apps showed, whose buttons call them.
    pub notices: Arc<apps::notices::Notices>,
    /// The triggers: the alarms and the folder watches a backend keeps,
    /// and the events it publishes to other apps.
    pub triggers: Arc<apps::triggers::Triggers>,
    /// The skills the apps add while they run.
    pub app_skills: Arc<AppSkills>,
    /// The files and assets one app hands another.
    pub hands: Arc<Hands>,
    pub emit: Emit,
    /// The harness, once it started: it runs the turns a backend's
    /// sessions post.
    pub harness: Arc<OnceLock<Arc<Harness>>>,
}

type Answer = Result<Value, String>;

/// What `ctx.overlay.view` asks for: a view surface the manifest places
/// in `overlay`, where it shows, whether presses pass through it, and the
/// tool input it opens with.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct OverlayRequest {
    surface: String,
    anchor: OverlayAnchor,
    click_through: bool,
    input: Option<Map<String, Value>>,
}

/// A refusal in the channel's words: the code first.
fn denied(what: &str) -> String {
    format!("capability.denied: {what}")
}

/// What an install names, in words, for a target that is neither form.
const TARGET_WORDS: &str =
    "\"target\" is a card id, or { server, kind, repo, file, projector?, companions? }";

/// Whether a backend reads a Server's Discover, which reads Hugging Face
/// on a person's act and on nothing else: with `models`, inside a call a
/// person's press started.
fn discovers(manifest: &Manifest, call: Option<&RunningCall>) -> Result<(), String> {
    needs(manifest, Uses::Models)?;
    if call.is_some_and(|c| c.flags.pressed) {
        return Ok(());
    }
    Err(denied(
        "a Server's Discover is read only inside a call a person's press started",
    ))
}

fn str_of<'a>(params: &'a Value, name: &str) -> Result<&'a str, String> {
    params
        .get(name)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("\"{name}\" is a string"))
}

/// A string a request may name, or none where it names none.
fn maybe_str<'a>(params: &'a Value, name: &str) -> Result<Option<&'a str>, String> {
    match params.get(name) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(text)) => Ok(Some(text)),
        Some(_) => Err(format!("\"{name}\" is a string")),
    }
}

/// The kind a request names, a kind word.
fn kind_of(params: &Value) -> Result<ModelKind, String> {
    ModelKind::parse(str_of(params, "kind")?).ok_or_else(|| "\"kind\" is a kind word".into())
}

/// The place inside a view a request names: a path that starts with `/`;
/// none where the request names none.
fn view_path(params: &Value) -> Result<Option<&str>, String> {
    match params.get("path") {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(path)) if path.starts_with('/') => Ok(Some(path)),
        Some(_) => Err("\"path\" is a string that starts with /".into()),
    }
}

/// The most buttons a notice carries, and the most characters of a
/// button's title and of the id it gives the app.
const NOTICE_BUTTONS: usize = 2;
const BUTTON_TITLE_MOST: usize = 40;
const BUTTON_ID_MOST: usize = 256;

/// The place in the app a notice opens: a surface the app places in the
/// rail or a tab, at a path inside a view.
fn notice_open(manifest: &Manifest, params: &Value) -> Result<Option<NoticeOpen>, String> {
    let Some(open) = params.get("open").filter(|o| !o.is_null()) else {
        return Ok(None);
    };
    let surface = str_of(open, "surface")?;
    let declared = manifest.surfaces.iter().flatten().find(|s| {
        s.id() == surface
            && s.placements()
                .iter()
                .any(|p| matches!(p, Placement::Rail | Placement::Tab))
    });
    let Some(declared) = declared else {
        return Err(format!(
            "the app places no surface \"{surface}\" in the rail or a tab"
        ));
    };
    let path = view_path(open)?;
    if path.is_some() && matches!(declared, SurfaceDeclaration::Web(_)) {
        return Err(format!(
            "\"{surface}\" is a web page, which opens on no path"
        ));
    }
    Ok(Some(NoticeOpen {
        surface: surface.to_string(),
        path: path.map(String::from),
    }))
}

/// A notice's buttons: each `{ title, url }` with an `https:` address, or
/// `{ title, id }`.
fn notice_actions(params: &Value) -> Result<Vec<NoticeAction>, String> {
    let Some(listed) = params.get("actions").filter(|a| !a.is_null()) else {
        return Ok(Vec::new());
    };
    let Some(listed) = listed.as_array().filter(|a| a.len() <= NOTICE_BUTTONS) else {
        return Err(format!(
            "\"actions\" lists at most {NOTICE_BUTTONS} buttons"
        ));
    };
    listed
        .iter()
        .map(|action| {
            let title = str_of(action, "title")?;
            if title.is_empty() || title.chars().count() > BUTTON_TITLE_MOST {
                return Err(format!(
                    "a button's title has 1 to {BUTTON_TITLE_MOST} characters"
                ));
            }
            let title = title.to_string();
            match (action.get("url"), action.get("id")) {
                (Some(Value::String(url)), None) => {
                    if Url::parse(url).map_or(true, |u| u.scheme() != "https") {
                        return Err(format!("{url} is no https: address"));
                    }
                    Ok(NoticeAction::Link {
                        title,
                        url: url.clone(),
                    })
                }
                (None, Some(Value::String(id)))
                    if !id.is_empty() && id.chars().count() <= BUTTON_ID_MOST =>
                {
                    Ok(NoticeAction::Call {
                        title,
                        id: id.clone(),
                    })
                }
                _ => Err(format!(
                    "a button has a \"url\" or an \"id\" of 1 to {BUTTON_ID_MOST} characters"
                )),
            }
        })
        .collect()
}

fn needs(manifest: &Manifest, namespace: Uses) -> Result<(), String> {
    if manifest.uses.iter().flatten().any(|u| *u == namespace) {
        return Ok(());
    }
    let name = serde_json::to_value(namespace)
        .ok()
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_default();
    Err(denied(&format!("the manifest does not use \"{name}\"")))
}

/// The priority of the work a backend asks for: interactive inside a tool
/// call that a person's turn or view started, and shortly after a press of
/// the app's hotkey, when a person waits for it; batch when the backend
/// works on its own or for another backend.
fn priority_of(call: Option<&RunningCall>, pressed: bool) -> Priority {
    match call.map(|call| call.context.origin) {
        None | Some(Origin::App | Origin::Core) if !pressed => Priority::Batch,
        _ => Priority::Interactive,
    }
}

fn mutating(call: Option<&RunningCall>) -> Result<(), String> {
    match call {
        Some(call) if !call.flags.mutating => Err(denied("this tool is not declared mutating")),
        _ => Ok(()),
    }
}

/// A write to a mount: in the app's own data folder from any call, as
/// the store's are; anywhere else only from a tool declared mutating.
fn writes(call: Option<&RunningCall>, params: &Value) -> Result<(), String> {
    if str_of(params, "root")? == "data" {
        return Ok(());
    }
    mutating(call)
}

/// Refuses a request about skills from an app with no agent to carry them.
fn with_agent(manifest: &Manifest) -> Result<(), String> {
    if manifest.agent.is_some() {
        Ok(())
    } else {
        Err(denied("the manifest declares no agent to carry skills"))
    }
}

/// Refuses a request about accounts from an app whose manifest uses none.
fn accounts_used(manifest: &Manifest) -> Result<(), String> {
    if manifest.accounts.as_ref().is_some_and(|a| !a.is_empty()) {
        Ok(())
    } else {
        Err(denied("the manifest uses no accounts"))
    }
}

fn outbound(call: Option<&RunningCall>) -> Result<(), String> {
    match call {
        Some(call) if !call.flags.outbound => Err(denied("this tool is not declared outbound")),
        _ => Ok(()),
    }
}

/// Where a relayed stream's events go: the backend, as `net.*` events.
fn net_events(isolate: Isolate) -> fence::relay::Emit {
    Arc::new(move |event| {
        if let Ok(Value::Object(mut event)) = serde_json::to_value(event) {
            let name = event.remove("name").unwrap_or_default();
            let data = event.remove("data").unwrap_or_default();
            isolate.event(name.as_str().unwrap_or_default(), data);
        }
    })
}

/// The sensor a capture's `source` names.
fn captured(source: &str) -> Result<Sensor, String> {
    match source {
        "microphone" => Ok(Sensor::Microphone),
        "system-sound" => Ok(Sensor::SystemSound),
        "program-sound" => Ok(Sensor::ProgramSound),
        "screen" => Ok(Sensor::Screen),
        "window" => Ok(Sensor::Window),
        "camera" => Ok(Sensor::Camera),
        _ => Err(
            "\"source\" is microphone, system-sound, program-sound, screen, window or camera"
                .into(),
        ),
    }
}

/// The watched sensor a method reads, watches or unwatches by its first
/// word.
fn watched(method: &str) -> Sensor {
    match method.split('.').next() {
        Some("controllers") => Sensor::Controller,
        Some("system") => Sensor::System,
        _ => Sensor::Context,
    }
}

/// The longest rumble one call asks for.
const RUMBLE_MOST_MS: u64 = 10_000;

/// A rumble's arguments as the window takes them: the controller, a motor
/// or both, each from 0 to 1, and how long, in milliseconds. A motor the
/// call does not name stays still.
fn rumble_args(params: &Value) -> Result<Map<String, Value>, String> {
    let controller = params
        .get("controller")
        .and_then(Value::as_str)
        .filter(|id| !id.is_empty())
        .ok_or("\"controller\" is the id of a controller, as list names it")?;
    let motor = |name: &str| match params.get(name) {
        None => Ok(None),
        Some(value) => value
            .as_f64()
            .filter(|v| (0.0..=1.0).contains(v))
            .map(Some)
            .ok_or(format!("\"{name}\" is a number from 0 to 1")),
    };
    let (strong, weak) = (motor("strong")?, motor("weak")?);
    if strong.is_none() && weak.is_none() {
        return Err("a rumble names \"strong\", \"weak\" or both".into());
    }
    let ms = params
        .get("ms")
        .and_then(Value::as_u64)
        .filter(|ms| (1..=RUMBLE_MOST_MS).contains(ms))
        .ok_or(format!(
            "\"ms\" is a whole number of milliseconds from 1 to {RUMBLE_MOST_MS}"
        ))?;
    Ok(Map::from_iter([
        ("controller".to_string(), json!(controller)),
        ("strong".to_string(), json!(strong.unwrap_or(0.0))),
        ("weak".to_string(), json!(weak.unwrap_or(0.0))),
        ("ms".to_string(), json!(ms)),
    ]))
}

/// Copies a file into the asset store as it reads it, once the disk and
/// the owner's share of the assets' room hold its size, and answers the
/// asset's id.
fn import(
    assets: &AssetStore,
    file: &Path,
    named: &Path,
    media_type: &str,
    owner: &AssetOwner,
    name: Option<&str>,
) -> Result<String, String> {
    use std::io::Read as _;
    let mut source = std::fs::File::open(file).map_err(|e| node_words(&e, "open", named))?;
    let size = source
        .metadata()
        .map_err(|e| node_words(&e, "stat", named))?
        .len();
    let mut arriving = assets.arrive(size, owner).map_err(|e| e.to_string())?;
    let mut part = vec![0u8; 1 << 16];
    loop {
        let read = source
            .read(&mut part)
            .map_err(|e| node_words(&e, "read", named))?;
        if read == 0 {
            break;
        }
        arriving.write(&part[..read]).map_err(|e| e.to_string())?;
    }
    assets
        .publish_arrived(arriving, media_type, owner, name)
        .map(|asset| asset.id)
        .map_err(|e| e.to_string())
}

fn app_owner(app: &str) -> AssetOwner {
    AssetOwner {
        kind: AssetOwnerKind::App,
        id: app.to_string(),
    }
}

/// Whether an app, or one of its own sessions, holds an asset.
fn app_holds(deps: &Deps, app: &str, id: &str) -> bool {
    store::assets::app_holds(&deps.assets, &deps.store, app, id)
}

/// Held while a store is read, changed and written, so two changes of one
/// store never lose one another.
static STORE_CHANGES: Mutex<()> = Mutex::new(());

/// The app's key-value store, `app-data/<id>/store.json`: empty while the
/// file does not exist, and refused with its path when it does not parse,
/// rather than read as empty and overwritten. The app's own programs can
/// write the data folder, so a link there that leads out of it is
/// refused.
pub fn read_store(data: &Path) -> Result<Map<String, Value>, String> {
    let file = data.join("store.json");
    if !is_within(&file, data) {
        return Err(format!(
            "{} leads outside the app's data folder",
            file.display()
        ));
    }
    let text = match std::fs::read_to_string(&file) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Map::new()),
        Err(e) => return Err(node_words(&e, "open", &file)),
    };
    serde_json::from_str(&text).map_err(|e| format!("{} does not parse ({e})", file.display()))
}

/// Reads the app's store, changes it and writes it whole, as one change.
pub fn change_store(
    data: &Path,
    change: impl FnOnce(&mut Map<String, Value>),
) -> Result<(), String> {
    let _held = STORE_CHANGES.lock().unwrap_or_else(PoisonError::into_inner);
    let mut values = read_store(data)?;
    change(&mut values);
    std::fs::create_dir_all(data).map_err(|e| format!("{}: {e}", data.display()))?;
    let text = js::stringify_pretty(&Value::Object(values)) + "\n";
    let file = data.join("store.json");
    atomic_write(&file, text.as_bytes()).map_err(|e| node_words(&e, "open", &file))
}

/// The bytes of a file that a range names, its `offset` and `length` cut
/// to the file, read alone; the whole file when no range is named.
fn read_range(path: &Path, range: Option<&Value>) -> std::io::Result<Vec<u8>> {
    use std::io::{Read, Seek, SeekFrom};
    let Some(range) = range else {
        return std::fs::read(path);
    };
    let offset = range.get("offset").and_then(Value::as_u64).unwrap_or(0);
    let length = range.get("length").and_then(Value::as_u64).unwrap_or(0);
    let mut file = std::fs::File::open(path)?;
    let size = file.metadata()?.len();
    let start = offset.min(size);
    let end = start.saturating_add(length).min(size);
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.take(end - start).read_to_end(&mut bytes)?;
    Ok(bytes)
}

/// The path inside its mount that a request names, which the words of a
/// failed file operation name in place of the path on the platform's
/// machine: `.` for the mount itself.
fn inside(params: &Value) -> PathBuf {
    match params.get("path").and_then(Value::as_str) {
        Some(path) if !path.is_empty() => PathBuf::from(path),
        _ => PathBuf::from("."),
    }
}

/// The folder above a path inside a mount, as `inside` names it.
fn folder_above(named: &Path) -> &Path {
    named
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .unwrap_or(Path::new("."))
}

/// Why an asset's bytes could not be read.
fn asset_words(id: &str, e: &std::io::Error) -> String {
    format!("the bytes of the asset {id} could not be read: {e}")
}

/// The token that ends a request: its call's, or the backend's end for one
/// made outside any call.
fn signal_of(running: &Running, call: Option<&RunningCall>) -> CancellationToken {
    call.map_or_else(|| running.ended_token(), |call| call.signal.clone())
}

/// The absolute path a mount handle and a path name, confined to the
/// backend's mounts.
fn in_mount(running: &Running, params: &Value, write: bool) -> Result<PathBuf, String> {
    in_mounts(&running.mounts, params, write)
}

/// The absolute path a mount handle and a path name, confined to one of
/// these mounts. A mount of one file holds that file, named by its base
/// name, "." or "".
fn in_mounts(mounts: &[Mount], params: &Value, write: bool) -> Result<PathBuf, String> {
    let root = str_of(params, "root")?;
    let path = params.get("path").and_then(Value::as_str).unwrap_or("");
    let mount = mounts
        .iter()
        .find(|m| m.handle == root)
        .ok_or_else(|| format!("\"{root}\" is not a mount of this app"))?;
    if write && mount.mode != contract::session::MountMode::ReadWrite {
        return Err(format!("\"{root}\" is read-only"));
    }
    if Path::new(path).is_absolute() || path.starts_with('/') || path.starts_with('\\') {
        return Err("a path inside a mount is relative".into());
    }
    let base = Path::new(&mount.path);
    if is_one_file(base) {
        let name = base
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        return in_one_file(base, path).ok_or_else(|| format!("\"{root}\" is the one file {name}"));
    }
    let target = resolve(&base.join(if path.is_empty() { "." } else { path }));
    if !is_inside(&target, base) || !is_within(&target, base) {
        return Err(format!("\"{path}\" leaves the mount"));
    }
    Ok(target)
}

/// The folder a job's `save` names, inside one of these mounts that the
/// app may write. A file there is refused: the outputs go into a folder.
fn save_folder(mounts: &[Mount], save: &Value) -> Result<PathBuf, String> {
    let folder = in_mounts(mounts, save, true)?;
    if std::fs::metadata(&folder).is_ok_and(|m| !m.is_dir()) {
        let path = str_of(save, "path")?;
        let named = if path.is_empty() {
            str_of(save, "root")?
        } else {
            path
        };
        return Err(format!("\"{named}\" is a file, and save names a folder"));
    }
    Ok(folder)
}

/// The folder a job's `save` names as the app's mounts stand when the job
/// writes its outputs, made where it is missing and checked again once
/// made: a grant that went, or a link put in the folder's place while the
/// job ran, refuses the write.
fn saved_folder(hosts: &Weak<Hosts>, app: &str, save: &Value) -> Result<PathBuf, String> {
    let hosts = hosts.upgrade().ok_or("the platform is stopping")?;
    let mounts = hosts.mounts_of(app);
    let folder = save_folder(&mounts, save)?;
    std::fs::create_dir_all(&folder).map_err(|e| node_words(&e, "mkdir", &inside(save)))?;
    save_folder(&mounts, save)
}

impl Hosts {
    /// The absolute path a mount handle and a path name, confined to the
    /// backend's mounts; a file another app handed this one only while
    /// that app still reaches it.
    fn mounted(&self, running: &Running, params: &Value, write: bool) -> Result<PathBuf, String> {
        let path = in_mount(running, params, write)?;
        match self.options.deps.hands.refusal(&running.app, &path) {
            Some(words) => Err(words),
            None => Ok(path),
        }
    }

    /// The absolute path a write names inside a mount the app may write,
    /// with the folders above it made where they are missing, and checked
    /// again once they are: a link put in a folder's place meanwhile
    /// refuses the write.
    fn writable(&self, running: &Running, params: &Value) -> Result<PathBuf, String> {
        let target = self.mounted(running, params, true)?;
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| node_words(&e, "mkdir", folder_above(&inside(params))))?;
        }
        self.mounted(running, params, true)
    }

    /// One request of a running backend, made inside the call it names
    /// when it names one of this backend's.
    pub(crate) async fn handle(
        &self,
        running: &Arc<Running>,
        method: &str,
        params: Value,
        call: Option<&str>,
    ) -> Answer {
        if !params.is_object() {
            return Err("params is an object".into());
        }
        let held = running.call_of(call);
        let call = held.as_deref();
        let app = running.app.as_str();
        let manifest = &running.manifest;
        let deps = &self.options.deps;
        let data = self.options.app_data_dir.join(app);
        match method {
            "log" => {
                let level = match params.get("level").and_then(Value::as_str) {
                    Some("warn") => LogLevel::Warn,
                    Some("error") => LogLevel::Error,
                    _ => LogLevel::Info,
                };
                self.options
                    .log
                    .write(&format!("app:{app}"), level, str_of(&params, "message")?);
                Ok(Value::Null)
            }
            "store.get" => {
                needs(manifest, Uses::Store)?;
                let key = str_of(&params, "key")?;
                Ok(read_store(&data)?.get(key).cloned().unwrap_or(Value::Null))
            }
            "store.set" => {
                needs(manifest, Uses::Store)?;
                let key = str_of(&params, "key")?;
                let value = params.get("value").cloned().unwrap_or(Value::Null);
                change_store(&data, |values| {
                    values.insert(key.to_string(), value);
                })?;
                Ok(Value::Null)
            }
            "store.delete" => {
                needs(manifest, Uses::Store)?;
                let key = str_of(&params, "key")?;
                change_store(&data, |values| {
                    values.shift_remove(key);
                })?;
                Ok(Value::Null)
            }
            "db.query" | "db.exec" | "db.batch" => {
                needs(manifest, Uses::Db)?;
                let signal = signal_of(running, call);
                let data = data.clone();
                let op = method.trim_start_matches("db.").to_string();
                tokio::task::spawn_blocking(move || {
                    crate::db::request(&data, &op, &params, &signal)
                })
                .await
                .map_err(|e| e.to_string())?
            }
            "assets.get" => {
                let id = str_of(&params, "id")?;
                let asset = deps.assets.get(id).ok().flatten();
                let Some(asset) = asset.filter(|_| app_holds(deps, app, id)) else {
                    return Err(format!("this app holds no asset {id}"));
                };
                let bytes = read_range(&deps.assets.path(id), params.get("range"))
                    .map_err(|e| asset_words(id, &e))?;
                Ok(json!({ "bytes": STANDARD.encode(bytes), "mediaType": asset.media_type }))
            }
            "assets.put" => {
                let bytes = STANDARD
                    .decode(str_of(&params, "bytes")?)
                    .map_err(|_| "\"bytes\" is base64".to_string())?;
                let media_type = str_of(&params, "mediaType")?;
                let name = params.get("name").and_then(Value::as_str);
                let asset = deps
                    .assets
                    .publish(&bytes, media_type, &app_owner(app), name)
                    .map_err(|e| e.to_string())?;
                Ok(Value::String(asset.id))
            }
            "assets.import" => {
                let target = self.mounted(running, &params, false)?;
                let named = inside(&params);
                let name = str_of(&params, "path")?
                    .rsplit(['/', '\\'])
                    .next()
                    .map(str::to_string);
                let media_type = str_of(&params, "mediaType")?.to_string();
                let (assets, owner) = (deps.assets.clone(), app_owner(app));
                tokio::task::spawn_blocking(move || {
                    import(
                        &assets,
                        &target,
                        &named,
                        &media_type,
                        &owner,
                        name.as_deref(),
                    )
                })
                .await
                .map_err(|e| e.to_string())?
                .map(Value::String)
            }
            "assets.release" => {
                deps.assets
                    .release(str_of(&params, "id")?, &app_owner(app))
                    .map_err(|e| e.to_string())?;
                Ok(Value::Null)
            }
            "net.fetch" => {
                outbound(call)?;
                let fetch: FetchParams =
                    serde_json::from_value(params).map_err(|e| e.to_string())?;
                let answer = deps
                    .relay
                    .fetch(app, &running.reach(), &fetch, false)
                    .await?;
                serde_json::to_value(answer).map_err(|e| e.to_string())
            }
            "net.connect" => {
                outbound(call)?;
                let host = str_of(&params, "host")?;
                let port = params
                    .get("port")
                    .and_then(Value::as_u64)
                    .and_then(|p| u16::try_from(p).ok())
                    .ok_or("\"port\" is a port number")?;
                let tls = params.get("tls").and_then(Value::as_bool) == Some(true);
                let conn = deps
                    .relay
                    .connect(
                        app,
                        &running.isolate.relay_owner(),
                        &running.reach(),
                        (host, port, tls),
                        net_events(running.isolate.clone()),
                    )
                    .await?;
                serde_json::to_value(conn).map_err(|e| e.to_string())
            }
            "net.listen" => {
                outbound(call)?;
                let port = params
                    .get("port")
                    .and_then(Value::as_u64)
                    .and_then(|p| u16::try_from(p).ok())
                    .ok_or("\"port\" is a port number")?;
                let declared: Vec<u16> = manifest
                    .environment
                    .iter()
                    .flat_map(|e| e.listen.iter().flatten())
                    .map(|port| port.0)
                    .collect();
                deps.relay
                    .listen(
                        (app, &running.isolate.relay_owner()),
                        (str_of(&params, "listener")?, port),
                        &declared,
                        net_events(running.isolate.clone()),
                    )
                    .await?;
                Ok(Value::Null)
            }
            "net.unlisten" => {
                deps.relay
                    .unlisten(str_of(&params, "listener")?, &running.isolate.relay_owner());
                Ok(Value::Null)
            }
            "net.startTls" => {
                outbound(call)?;
                let conn = deps
                    .relay
                    .start_tls(str_of(&params, "conn")?, &running.isolate.relay_owner())
                    .await?;
                serde_json::to_value(conn).map_err(|e| e.to_string())
            }
            "net.write" => {
                outbound(call)?;
                let bytes = STANDARD
                    .decode(str_of(&params, "bytes")?)
                    .map_err(|_| "\"bytes\" is base64".to_string())?;
                deps.relay
                    .write(
                        str_of(&params, "conn")?,
                        &running.isolate.relay_owner(),
                        &bytes,
                    )
                    .await?;
                Ok(Value::Null)
            }
            "net.ack" => {
                let bytes = params.get("bytes").and_then(Value::as_u64).unwrap_or(0);
                deps.relay.drained(
                    str_of(&params, "conn")?,
                    &running.isolate.relay_owner(),
                    bytes as usize,
                );
                Ok(Value::Null)
            }
            "net.close" => {
                deps.relay
                    .close(str_of(&params, "conn")?, &running.isolate.relay_owner())
                    .await;
                Ok(Value::Null)
            }
            "secrets.get" => {
                needs(manifest, Uses::Secrets)?;
                let name = str_of(&params, "name")?;
                deps.secrets
                    .get(&format!("app:{app}/secret/{name}"))
                    .map(|v| v.map_or(Value::Null, Value::String))
                    .map_err(|e| e.to_string())
            }
            "secrets.set" => {
                needs(manifest, Uses::Secrets)?;
                let name = str_of(&params, "name")?;
                deps.secrets
                    .set(
                        &format!("app:{app}/secret/{name}"),
                        str_of(&params, "value")?,
                    )
                    .map_err(|e| e.to_string())?;
                Ok(Value::Null)
            }
            "secrets.delete" => {
                needs(manifest, Uses::Secrets)?;
                let name = str_of(&params, "name")?;
                deps.secrets
                    .delete(&format!("app:{app}/secret/{name}"))
                    .map_err(|e| e.to_string())?;
                Ok(Value::Null)
            }
            "events.emit" => self.events_emit(running, &params),
            "events.publish" => deps
                .triggers
                .publish(
                    app,
                    str_of(&params, "event")?,
                    params.get("data").cloned().unwrap_or(Value::Null),
                )
                .map(|()| Value::Null),
            "skills.add" => {
                with_agent(manifest)?;
                let skill: AppSkill = serde_json::from_value(params)
                    .map_err(|e| format!("a skill is {{ name, title, description, body }}: {e}"))?;
                deps.app_skills.add(app, &skill)?;
                self.log(
                    app,
                    LogLevel::Info,
                    &format!("added the skill {}", skill.name),
                );
                Ok(Value::Null)
            }
            "skills.remove" => {
                with_agent(manifest)?;
                let name = str_of(&params, "name")?;
                let removed = deps.app_skills.remove(app, name)?;
                if removed {
                    self.log(app, LogLevel::Info, &format!("removed the skill {name}"));
                }
                Ok(Value::Bool(removed))
            }
            "skills.list" => {
                with_agent(manifest)?;
                serde_json::to_value(deps.app_skills.list(app)).map_err(|e| e.to_string())
            }
            "notify" => {
                needs(manifest, Uses::Notifications)?;
                let title = str_of(&params, "title")?.to_string();
                let body = str_of(&params, "body")?.to_string();
                let session = match params.get("session").and_then(Value::as_str) {
                    Some(id) => Some(self.own_session(app, id)?),
                    None => None,
                };
                let open = notice_open(manifest, &params)?;
                if session.is_some() && open.is_some() {
                    return Err(
                        "a notice opens a conversation or a place in the app, not both".into(),
                    );
                }
                let actions = notice_actions(&params)?;
                let buttons = actions
                    .iter()
                    .map(|action| match action {
                        NoticeAction::Link { title, url } => NoticeButton {
                            title: title.clone(),
                            url: Some(url.clone()),
                        },
                        NoticeAction::Call { title, .. } => NoticeButton {
                            title: title.clone(),
                            url: None,
                        },
                    })
                    .collect::<Vec<_>>();
                let calls = actions
                    .iter()
                    .any(|a| matches!(a, NoticeAction::Call { .. }));
                let notice = calls.then(|| deps.notices.keep(app, actions));
                self.options.log.write(
                    &format!("app:{app}"),
                    LogLevel::Info,
                    &format!(
                        "notify \"{title}\"{}",
                        session.as_deref().map_or(String::new(), |s| format!(
                            " for session {}",
                            js::slice(s, 0, 8)
                        ))
                    ),
                );
                (deps.emit)(PlatformEvent::Notify {
                    app: app.to_string(),
                    notice,
                    title,
                    body,
                    session,
                    open,
                    buttons: (!buttons.is_empty()).then_some(buttons),
                });
                Ok(Value::Null)
            }
            "tool.progress" => {
                let output = str_of(&params, "output")?.to_string();
                if let Some(call) = call {
                    let _ = call.progress.send(output);
                }
                Ok(Value::Null)
            }
            "apps.list" => listed(
                deps.catalogue
                    .records()
                    .into_iter()
                    .filter(|r| r.state == contract::app::AppState::Enabled)
                    .map(|r| AppListing {
                        icon: r.manifest.icon.as_ref().map(per_scheme),
                        agent: r.manifest.agent.is_some(),
                        capabilities: r
                            .manifest
                            .capabilities
                            .and_then(|c| c.tools)
                            .unwrap_or_default(),
                        id: r.id,
                        name: r.manifest.name,
                        description: r.manifest.description,
                    })
                    .collect::<Vec<_>>(),
            ),
            "ask" => self.ask(running, &params, call).await,
            "roots.list" => {
                needs(manifest, Uses::Roots)?;
                serde_json::to_value(self.mounts_of(app)).map_err(|e| e.to_string())
            }
            "roots.request" => self.roots_request(running, &params, call).await,
            "accounts.list" => {
                accounts_used(manifest)?;
                serde_json::to_value(deps.accounts.attached(app)?).map_err(|e| e.to_string())
            }
            "accounts.add" => {
                accounts_used(manifest)?;
                let Some(pressed) = call.filter(|c| c.flags.pressed) else {
                    return Err(denied(
                        "an account is asked for only inside a call a person's press started",
                    ));
                };
                let ask = CallAsk {
                    hosts: self,
                    app,
                    call,
                };
                let added = deps.accounts.add(
                    app,
                    str_of(&params, "provider")?,
                    &ask,
                    pressed.signal.clone(),
                );
                let added = pressed.deadline.hold(added).await?;
                running.set_reach(self.reach_of(app));
                serde_json::to_value(added).map_err(|e| e.to_string())
            }
            "accounts.credential" => {
                accounts_used(manifest)?;
                let credential = deps
                    .accounts
                    .credential(app, str_of(&params, "id")?)
                    .await?;
                serde_json::to_value(credential).map_err(|e| e.to_string())
            }
            "net.ask" => self.net_ask(running, &params, call).await,
            "capabilities.search" => {
                needs(manifest, Uses::Catalogue)?;
                let queries: Vec<String> = params
                    .get("queries")
                    .and_then(Value::as_array)
                    .map(|q| {
                        q.iter()
                            .filter_map(Value::as_str)
                            .map(str::to_string)
                            .collect()
                    })
                    .unwrap_or_default();
                if queries.is_empty() {
                    return Err("\"queries\" names at least one query".into());
                }
                let limit = params.get("limit").and_then(Value::as_f64);
                Ok(Value::String(
                    CapabilityIndex::search(&*deps.capabilities, app, &queries, limit).text,
                ))
            }
            "capabilities.call" => self.capabilities_call(running, &params, call).await,
            "exec.run" => {
                needs(manifest, Uses::Exec)?;
                mutating(call)?;
                let cwd =
                    self.mounted(running, params.get("cwd").unwrap_or(&Value::Null), false)?;
                self.exec_run(running, &params, held.as_ref(), cwd)
            }
            "exec.wait" => self.exec_wait(running, str_of(&params, "run")?).await,
            "exec.cancel" => {
                if let Some(program) = running.programs().get(str_of(&params, "run")?) {
                    program.stop.cancel();
                }
                Ok(Value::Null)
            }
            "capabilities.cancel" => {
                if let Some(token) = running.capability_calls().get(str_of(&params, "id")?) {
                    token.cancel();
                }
                Ok(Value::Null)
            }
            "settings.get" => deps
                .settings
                .values(app)
                .map(Value::Object)
                .map_err(|refusal| refusal.message),
            "projects.list" => {
                let target = self.creatable_in(manifest, app, params.get("app"))?;
                listed(
                    deps.catalogue
                        .projects()
                        .list(Some(&target))
                        .into_iter()
                        .map(|p| ProjectListing {
                            id: p.id,
                            name: p.name,
                            folder: p.folder,
                        })
                        .collect::<Vec<_>>(),
                )
            }
            "index.put" => {
                needs(manifest, Uses::Index)?;
                let document: IndexDocument =
                    serde_json::from_value(params.get("document").cloned().unwrap_or(Value::Null))
                        .map_err(|e| format!("\"document\": {e}"))?;
                let passages = deps
                    .index
                    .put(app, &document, &signal_of(running, call))
                    .await?;
                Ok(json!({ "passages": passages }))
            }
            "index.remove" => {
                needs(manifest, Uses::Index)?;
                Ok(Value::Bool(
                    deps.index.remove(app, str_of(&params, "source")?)?,
                ))
            }
            "index.search" => {
                needs(manifest, Uses::Index)?;
                let limit = params.get("limit").and_then(Value::as_u64).unwrap_or(10) as usize;
                let hits = deps
                    .index
                    .search(
                        app,
                        str_of(&params, "query")?,
                        limit,
                        &signal_of(running, call),
                    )
                    .await?;
                serde_json::to_value(hits).map_err(|e| e.to_string())
            }
            "index.watch" => {
                needs(manifest, Uses::Index)?;
                let place = self.mounted(running, &params, false)?;
                let path = params.get("path").and_then(Value::as_str).unwrap_or("");
                deps.index
                    .watch(app, str_of(&params, "root")?, path, &place)?;
                Ok(Value::Null)
            }
            "index.unwatch" => {
                needs(manifest, Uses::Index)?;
                let place = self.mounted(running, &params, false)?;
                Ok(Value::Bool(deps.index.unwatch(app, &place)?))
            }
            "alarms.set" => {
                let request: AlarmRequest = serde_json::from_value(params)
                    .map_err(|e| format!("an alarm is {{ trigger, at?, every?, data? }}: {e}"))?;
                serde_json::to_value(deps.triggers.alarm_set(app, request)?)
                    .map_err(|e| e.to_string())
            }
            "alarms.clear" => Ok(Value::Bool(
                deps.triggers.alarm_clear(app, str_of(&params, "id")?)?,
            )),
            "alarms.list" => {
                serde_json::to_value(deps.triggers.alarm_list(app)).map_err(|e| e.to_string())
            }
            "triggers.arm" => {
                let on = params
                    .get("on")
                    .and_then(Value::as_bool)
                    .ok_or("\"on\" is true or false")?;
                deps.triggers
                    .arm_hotkey(app, str_of(&params, "name")?, on)?;
                Ok(Value::Null)
            }
            "triggers.hotkeys" => {
                serde_json::to_value(deps.triggers.hotkeys_of(app)?).map_err(|e| e.to_string())
            }
            "triggers.watch" => {
                let trigger = str_of(&params, "name")?;
                let place = self.mounted(running, &params, false)?;
                let root = str_of(&params, "root")?;
                let mount = running
                    .mounts
                    .iter()
                    .find(|m| m.handle == root)
                    .map(|m| m.path.clone())
                    .ok_or_else(|| format!("\"{root}\" is not a mount of this app"))?;
                deps.triggers.watch(
                    app,
                    trigger,
                    WatchPlace {
                        root: root.to_string(),
                        mount,
                        place,
                    },
                )?;
                Ok(Value::Null)
            }
            "triggers.unwatch" => {
                let trigger = str_of(&params, "name")?;
                let place = match params.get("root") {
                    Some(_) => Some(self.mounted(running, &params, false)?),
                    None => None,
                };
                Ok(Value::Bool(deps.triggers.unwatch(
                    app,
                    trigger,
                    place.as_deref(),
                )))
            }
            "handoff" => self.handoff(running, &params, call).await,
            "capture.start" => {
                let sensor = captured(str_of(&params, "source")?)?;
                needs(manifest, Uses::of_sensor(sensor))?;
                let mut args = params.as_object().cloned().unwrap_or_default();
                args.remove("source");
                let (capture, started) = deps
                    .sensors
                    .capture(app, sensor, args)
                    .await
                    .map_err(|words| denied(&words))?;
                Ok(json!({ "capture": capture, "startedAt": started.started_at }))
            }
            "capture.devices" => {
                let sensor = captured(str_of(&params, "source")?)?;
                needs(manifest, Uses::of_sensor(sensor))?;
                let devices = deps
                    .sensors
                    .devices(app, sensor)
                    .await
                    .map_err(|words| denied(&words))?;
                serde_json::to_value(devices).map_err(|e| e.to_string())
            }
            "capture.stop" => {
                deps.sensors
                    .stop_capture(app, str_of(&params, "capture")?)
                    .await
            }
            "desktop.context" | "controllers.list" | "system.state" => {
                let sensor = watched(method);
                needs(manifest, Uses::of_sensor(sensor))?;
                deps.sensors
                    .read(app, sensor)
                    .await
                    .map_err(|words| denied(&words))
            }
            "desktop.watch" | "controllers.watch" | "system.watch" => {
                let sensor = watched(method);
                needs(manifest, Uses::of_sensor(sensor))?;
                deps.sensors
                    .watch(app, sensor)
                    .await
                    .map_err(|words| denied(&words))?;
                Ok(Value::Null)
            }
            "desktop.unwatch" | "controllers.unwatch" | "system.unwatch" => {
                let sensor = watched(method);
                needs(manifest, Uses::of_sensor(sensor))?;
                Ok(Value::Bool(deps.sensors.unwatch(app, sensor).await))
            }
            "controllers.rumble" => {
                needs(manifest, Uses::InputController)?;
                let args = rumble_args(&params)?;
                deps.sensors
                    .act(app, SensorOp::Rumble, args)
                    .await
                    .map_err(|words| denied(&words))?;
                Ok(Value::Null)
            }
            "desktop.around" => {
                needs(manifest, Uses::DesktopAround)?;
                deps.sensors
                    .around(app)
                    .await
                    .map_err(|words| denied(&words))
            }
            "desktop.front" => {
                needs(manifest, Uses::DesktopActions)?;
                let ready = deps
                    .sensors
                    .ready(app, SensorOp::Type)
                    .await
                    .map_err(|words| denied(&words))?;
                Ok(ready.get("front").cloned().unwrap_or(Value::Null))
            }
            "desktop.type" | "desktop.paste" | "desktop.keys" => {
                needs(manifest, Uses::DesktopActions)?;
                mutating(call)?;
                let op = match method {
                    "desktop.type" => SensorOp::Type,
                    "desktop.paste" => SensorOp::Paste,
                    _ => SensorOp::Keys,
                };
                let args = params.as_object().cloned().unwrap_or_default();
                let well_formed = match op {
                    SensorOp::Keys => args
                        .get("keys")
                        .and_then(Value::as_array)
                        .is_some_and(|keys| !keys.is_empty() && keys.iter().all(Value::is_string)),
                    _ => args.get("text").is_some_and(Value::is_string),
                };
                if !well_formed {
                    return Err(match op {
                        SensorOp::Keys => "\"keys\" is a list of key names".into(),
                        _ => "\"text\" is a string".into(),
                    });
                }
                deps.sensors
                    .act(app, op, args)
                    .await
                    .map_err(|words| denied(&words))?;
                Ok(Value::Null)
            }
            "overlay.show" => {
                needs(manifest, Uses::DesktopOverlay)?;
                let mut args = params.as_object().cloned().unwrap_or_default();
                let well_formed = args.get("text").is_some_and(Value::is_string)
                    && args.get("title").is_none_or(Value::is_string)
                    && args.get("at").is_none_or(|at| {
                        matches!(at.as_str(), Some("cursor" | "top" | "bottom" | "tray"))
                    })
                    && args.get("hideAfter").is_none_or(Value::is_u64);
                if !well_formed {
                    return Err(
                        "a note is { text, title?, at?: cursor | top | bottom | tray, hideAfter?: milliseconds }"
                            .into(),
                    );
                }
                args.insert("appName".into(), json!(manifest.name));
                deps.sensors
                    .act(app, SensorOp::OverlayShow, args)
                    .await
                    .map_err(|words| denied(&words))?;
                Ok(Value::Null)
            }
            "overlay.hide" => {
                needs(manifest, Uses::DesktopOverlay)?;
                deps.sensors
                    .act(app, SensorOp::OverlayHide, Map::new())
                    .await
                    .map_err(|words| denied(&words))?;
                Ok(Value::Null)
            }
            "overlay.view" => {
                needs(manifest, Uses::DesktopOverlay)?;
                let request: OverlayRequest = serde_json::from_value(params.clone()).map_err(|e| {
                    format!(
                        "an overlay is {{ surface, anchor, clickThrough, input? }}, the anchor {{ at: \"pointer\" }}, {{ at: \"screen\", place, margin? }} or {{ at: \"rect\", x, y, width, height }}: {e}"
                    )
                })?;
                let placed = manifest.surfaces.iter().flatten().any(|s| {
                    matches!(s, SurfaceDeclaration::View(view)
                        if view.id == request.surface && view.placements.contains(&Placement::Overlay))
                });
                if !placed {
                    return Err(format!(
                        "the manifest places no view \"{}\" in an overlay",
                        request.surface
                    ));
                }
                let overlay = deps
                    .sensors
                    .show_overlay(
                        app,
                        &request.surface,
                        request.anchor,
                        request.click_through,
                        request.input.unwrap_or_default(),
                    )
                    .await
                    .map_err(|words| denied(&words))?;
                Ok(json!({ "overlay": overlay }))
            }
            "overlay.close" => {
                needs(manifest, Uses::DesktopOverlay)?;
                let overlay = str_of(&params, "overlay")?;
                Ok(Value::Bool(deps.sensors.close_overlay(app, overlay).await))
            }
            "readers.register" => {
                needs(manifest, Uses::Readers)?;
                let format = str_of(&params, "format")?;
                let declared = manifest.formats.iter().flatten().any(|f| f.id == format);
                if !declared {
                    return Err(format!("the manifest declares no format \"{format}\""));
                }
                deps.readers.register(self, app, format);
                Ok(Value::Null)
            }
            "readers.unregister" => {
                needs(manifest, Uses::Readers)?;
                deps.readers.unregister(app, str_of(&params, "format")?);
                Ok(Value::Null)
            }
            "region" => deps
                .sensors
                .region()
                .ok_or_else(|| "no Hearthscale window has stated the person's region yet".into())
                .and_then(|region| serde_json::to_value(region).map_err(|e| e.to_string())),
            "models.complete" => self.models_complete(running, &params, call).await,
            "models.listen" => {
                needs(manifest, Uses::Models)?;
                let options: models::ListenOptions = serde_json::from_value(params.clone())
                    .map_err(|e| format!("the options of a stream do not fit: {e}"))?;
                let hosts = Arc::downgrade(&self.this());
                let tell: models::Tell = Arc::new(move |app, event| {
                    if let Some(hosts) = hosts.upgrade()
                        && let Ok(event) = serde_json::to_value(event)
                    {
                        hosts.event(app, "listen.event", event);
                    }
                });
                let model = maybe_str(&params, "model")?;
                let stream = deps.models.listen(app, model, options, tell).await?;
                Ok(json!({ "stream": stream }))
            }
            "models.listen.audio" => {
                needs(manifest, Uses::Models)?;
                deps.models
                    .listen_audio(app, str_of(&params, "stream")?, str_of(&params, "pcm")?)
                    .await?;
                Ok(Value::Null)
            }
            "models.listen.end" => {
                needs(manifest, Uses::Models)?;
                deps.models
                    .listen_end(app, str_of(&params, "stream")?)
                    .await?;
                Ok(Value::Null)
            }
            "models.listen.close" => {
                needs(manifest, Uses::Models)?;
                Ok(Value::Bool(
                    deps.models
                        .listen_close(app, str_of(&params, "stream")?)
                        .await,
                ))
            }
            "models.cancel" => {
                needs(manifest, Uses::Models)?;
                if let Some(stream) = running.streams_of().get(str_of(&params, "stream")?) {
                    stream.cancel();
                }
                Ok(Value::Null)
            }
            "models.for" => {
                needs(manifest, Uses::Models)?;
                let target = self.creatable_in(manifest, app, params.get("app"))?;
                let target = target.as_str();
                let agent = deps.catalogue.record(target).and_then(|r| r.manifest.agent);
                if agent.is_none() {
                    return Err(format!("{target} has no agent"));
                }
                listed(
                    deps.models
                        .chat_cards()
                        .into_iter()
                        .map(|c| ModelListing {
                            id: c.id,
                            name: c.label,
                            provider: c.provider,
                        })
                        .collect::<Vec<_>>(),
                )
            }
            "models.effective" => {
                needs(manifest, Uses::Models)?;
                let target = self.creatable_in(manifest, app, params.get("app"))?;
                let target = target.as_str();
                let kind = kind_of(&params)?;
                let agent = deps
                    .catalogue
                    .record(target)
                    .and_then(|r| r.manifest.agent)
                    .filter(|a| a.model.kind == kind);
                serde_json::to_value(deps.models.effective_for(
                    kind.as_str(),
                    target,
                    agent.as_ref(),
                ))
                .map_err(|e| e.to_string())
            }
            "models.languages" => {
                needs(manifest, Uses::Models)?;
                serde_json::to_value(deps.models.app_languages(app)).map_err(|e| e.to_string())
            }
            "models.list" => {
                needs(manifest, Uses::Models)?;
                let kind = match maybe_str(&params, "kind")? {
                    Some(_) => Some(kind_of(&params)?),
                    None => None,
                };
                let task = maybe_str(&params, "task")?;
                let state = match maybe_str(&params, "state")? {
                    None => CardState::Ready,
                    Some(state) => models::state_of(state).ok_or(
                        "\"state\" is ready, absent, downloading or unavailable".to_string(),
                    )?,
                };
                let list =
                    deps.models
                        .list(app, kind.as_ref().map(ModelKind::as_str), task, state)?;
                serde_json::to_value(list).map_err(|e| e.to_string())
            }
            "models.servers" => {
                needs(manifest, Uses::Models)?;
                listed(deps.models.servers())
            }
            "models.recommended" => {
                needs(manifest, Uses::Models)?;
                let kind = kind_of(&params)?;
                listed(deps.models.recommended_cards(kind.as_str()))
            }
            "models.discover" => {
                discovers(manifest, call)?;
                let server = str_of(&params, "server")?;
                let mut fields = params.as_object().cloned().unwrap_or_default();
                fields.remove("server");
                let search: HubSearch = serde_json::from_value(Value::Object(fields))
                    .map_err(|e| format!("the search: {e}"))?;
                listed(deps.models.discover(server, &search).await?)
            }
            "models.repository" => {
                discovers(manifest, call)?;
                let server = str_of(&params, "server")?;
                listed(
                    deps.models
                        .repository(server, str_of(&params, "repo")?)
                        .await?,
                )
            }
            "models.install" => self.models_install(running, &params, call).await,
            "jobs.submit" => {
                needs(manifest, Uses::Jobs)?;
                let kind = kind_of(&params)?;
                let Some(input) = params.get("input").and_then(Value::as_object) else {
                    return Err("\"input\" is an object".into());
                };
                let save = match params.get("save") {
                    None | Some(Value::Null) => None,
                    Some(save) => {
                        writes(call, save)?;
                        let path = str_of(save, "path")?.to_string();
                        save_folder(&running.mounts, save)?;
                        let hosts = Arc::downgrade(&self.this());
                        let app = app.to_string();
                        let save = save.clone();
                        Some(models::Saved {
                            folder: Box::new(move || saved_folder(&hosts, &app, &save)),
                            path,
                        })
                    }
                };
                let job = deps
                    .models
                    .submit_job(models::JobOrder {
                        kind,
                        input: input.clone(),
                        model: maybe_str(&params, "model")?,
                        save,
                        app,
                        session: call.and_then(|c| c.context.session.as_deref()),
                        call: call.and_then(|c| c.context.call.as_deref()),
                        priority: priority_of(call, self.pressed_lately(app)),
                    })
                    .map_err(models::JobRefusal::words)?;
                serde_json::to_value(job).map_err(|e| e.to_string())
            }
            "jobs.get" | "jobs.cancel" => {
                needs(manifest, Uses::Jobs)?;
                let id = str_of(&params, "id")?;
                if !deps.models.job(id).is_some_and(|job| job.app == app) {
                    return Err("no such job".into());
                }
                let job = if method == "jobs.get" {
                    deps.models.job(id)
                } else {
                    deps.models.cancel_job(id)
                };
                serde_json::to_value(job).map_err(|e| e.to_string())
            }
            "surfaces.show" => self.surfaces_show(running, &params, call),
            "surface.command" => {
                needs(manifest, Uses::Surface)?;
                let Some(call) = call else {
                    return Err(denied("surface.command runs inside a tool call"));
                };
                let op = str_of(&params, "op")?;
                // Showing the page reaches no network, so any tool may ask
                // for it.
                if op != "show" {
                    outbound(Some(call))?;
                }
                let args = match params.get("args") {
                    None => Map::new(),
                    Some(Value::Object(args)) => args.clone(),
                    Some(_) => return Err("params is an object".into()),
                };
                match deps.surface.dispatch(call, app, op, args).await {
                    Ok(mut answer) => {
                        answer.shift_remove("id");
                        Ok(Value::Object(answer))
                    }
                    Err(Unanswered::Failed(words)) => Err(words),
                    Err(Unanswered::Lost) => {
                        call.lost.store(true, std::sync::atomic::Ordering::SeqCst);
                        Err("the window that ran this call closed before it answered".into())
                    }
                }
            }
            "fs.read" => {
                let target = self.mounted(running, &params, false)?;
                use std::io::Read;
                let file = std::fs::File::open(&target)
                    .map_err(|e| node_words(&e, "open", &inside(&params)))?;
                let mut head = Vec::new();
                file.take(READ_MAX_BYTES as u64)
                    .read_to_end(&mut head)
                    .map_err(|e| node_words(&e, "read", &inside(&params)))?;
                if head.contains(&0) {
                    return Err(format!("{} is a binary file", str_of(&params, "path")?));
                }
                let text = String::from_utf8_lossy(&head);
                let lines: Vec<&str> = text
                    .split('\n')
                    .map(|l| l.strip_suffix('\r').unwrap_or(l))
                    .collect();
                let start = params
                    .get("offset")
                    .and_then(Value::as_f64)
                    .map_or(0, |o| (o.floor() as i64 - 1).max(0) as usize)
                    .min(lines.len());
                let end = params
                    .get("limit")
                    .and_then(Value::as_f64)
                    .map_or(lines.len(), |l| {
                        (start + l.floor().max(0.0) as usize).min(lines.len())
                    });
                Ok(json!({ "text": lines[start..end.max(start)].join("\n") }))
            }
            "fs.readBytes" => {
                let target = self.mounted(running, &params, false)?;
                let bytes = read_range(&target, params.get("range"))
                    .map_err(|e| node_words(&e, "open", &inside(&params)))?;
                Ok(json!({ "bytes": STANDARD.encode(bytes) }))
            }
            "fs.writeBytes" => {
                writes(call, &params)?;
                let bytes = STANDARD
                    .decode(str_of(&params, "bytes")?)
                    .map_err(|_| "\"bytes\" is base64".to_string())?;
                let target = self.writable(running, &params)?;
                atomic_write(&target, &bytes)
                    .map_err(|e| node_words(&e, "open", &inside(&params)))?;
                Ok(Value::Null)
            }
            "fs.stat" => {
                let target = self.mounted(running, &params, false)?;
                match std::fs::metadata(&target) {
                    Ok(meta) => Ok(json!({
                        "kind": if meta.is_dir() { "folder" } else { "file" },
                        "size": meta.len(),
                        "modified": meta
                            .modified()
                            .ok()
                            .map(store::clock::iso_of),
                    })),
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
                    Err(e) => Err(node_words(&e, "stat", &inside(&params))),
                }
            }
            "fs.mkdir" => {
                writes(call, &params)?;
                let target = self.mounted(running, &params, true)?;
                std::fs::create_dir_all(&target)
                    .map_err(|e| node_words(&e, "mkdir", &inside(&params)))?;
                Ok(Value::Null)
            }
            "fs.rename" => {
                writes(call, &params)?;
                let from = self.mounted(running, &params, true)?;
                let mut moved = params.clone();
                moved["path"] = Value::String(str_of(&params, "to")?.to_string());
                let to = self.mounted(running, &moved, true)?;
                if from == to || to.starts_with(&from) {
                    return Err(format!(
                        "{} cannot move into itself",
                        inside(&params).display()
                    ));
                }
                let to = self.writable(running, &moved)?;
                std::fs::rename(&from, &to)
                    .map_err(|e| node_words(&e, "rename", &inside(&params)))?;
                Ok(Value::Null)
            }
            "fs.remove" => {
                writes(call, &params)?;
                let target = self.mounted(running, &params, true)?;
                let mount = json!({ "root": str_of(&params, "root")? });
                if self.mounted(running, &mount, true)? == target {
                    return Err("a mount itself is not removed".into());
                }
                let recursive = params.get("recursive").and_then(Value::as_bool) == Some(true);
                let removed = match std::fs::symlink_metadata(&target) {
                    Ok(meta) if meta.is_dir() && recursive => std::fs::remove_dir_all(&target),
                    Ok(meta) if meta.is_dir() => std::fs::remove_dir(&target),
                    Ok(_) => std::fs::remove_file(&target),
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Value::Null),
                    Err(e) => Err(e),
                };
                removed.map_err(|e| node_words(&e, "rm", &inside(&params)))?;
                Ok(Value::Null)
            }
            "fs.list" => {
                let target = self.mounted(running, &params, false)?;
                let entries = std::fs::read_dir(&target)
                    .map_err(|e| node_words(&e, "scandir", &inside(&params)))?;
                let (mut dirs, mut files) = (Vec::new(), Vec::new());
                for entry in entries.flatten() {
                    let name = entry.file_name().to_string_lossy().into_owned();
                    if entry.file_type().is_ok_and(|t| t.is_dir()) {
                        dirs.push(name);
                    } else {
                        files.push(name);
                    }
                }
                js::sort(&mut dirs);
                js::sort(&mut files);
                Ok(json!({ "dirs": dirs, "files": files }))
            }
            "fs.write" => {
                writes(call, &params)?;
                let text = str_of(&params, "text")?;
                let target = self.writable(running, &params)?;
                atomic_write(&target, text.as_bytes())
                    .map_err(|e| node_words(&e, "open", &inside(&params)))?;
                Ok(Value::Null)
            }
            "fs.edit" => {
                writes(call, &params)?;
                let target = self.mounted(running, &params, true)?;
                let raw = std::fs::read_to_string(&target)
                    .map_err(|e| node_words(&e, "open", &inside(&params)))?;
                let (bom, text) = strip_bom(&raw);
                let ending = detect_line_ending(text);
                let edited = apply_edits(
                    &normalize_to_lf(text),
                    &[Edit {
                        old_text: str_of(&params, "old")?.to_string(),
                        new_text: str_of(&params, "new")?.to_string(),
                    }],
                    &target.to_string_lossy(),
                )?;
                let written = format!("{bom}{}", restore_line_endings(&edited, ending));
                atomic_write(&target, written.as_bytes())
                    .map_err(|e| node_words(&e, "open", &inside(&params)))?;
                Ok(Value::Null)
            }
            "fs.export" => {
                writes(call, &params)?;
                let id = str_of(&params, "asset")?;
                if !app_holds(deps, app, id) {
                    return Err(format!("this app holds no asset {id}"));
                }
                let bytes = std::fs::read(deps.assets.path(id)).map_err(|e| asset_words(id, &e))?;
                let target = self.writable(running, &params)?;
                atomic_write(&target, &bytes)
                    .map_err(|e| node_words(&e, "open", &inside(&params)))?;
                Ok(Value::Null)
            }
            "sessions.list" => {
                needs(manifest, Uses::Sessions)?;
                let all = deps
                    .store
                    .list(&ListOptions::default())
                    .map_err(|e| e.to_string())?;
                listed(
                    all.into_iter()
                        .filter(|s| s.app == app || started_here(s.started_by.as_ref(), app))
                        .map(|s| SessionListing {
                            id: s.id,
                            app: s.app,
                            title: s.title,
                            created_at: s.created_at,
                            updated_at: s.updated_at,
                        })
                        .collect::<Vec<_>>(),
                )
            }
            "sessions.open" => {
                needs(manifest, Uses::Sessions)?;
                let id = self.own_session(app, str_of(&params, "id")?)?;
                let summary = deps.store.summary(&id).map_err(|e| e.to_string())?;
                let entries = deps
                    .store
                    .entries(&id)
                    .map_err(|e| e.to_string())?
                    .unwrap_or_default();
                listed(OpenedSession {
                    title: summary.map(|s| s.title).unwrap_or_default(),
                    entries,
                    id,
                })
            }
            "sessions.create" => self.sessions_create(running, &params, call),
            "sessions.send" => {
                needs(manifest, Uses::Sessions)?;
                mutating(call)?;
                let id = self.own_session(app, str_of(&params, "id")?)?;
                let text = str_of(&params, "text")?;
                if js::trim(text).is_empty() {
                    return Err("the message is empty".into());
                }
                self.harness()?.post(
                    &id,
                    PostedMessage {
                        parts: vec![UserPart::Text {
                            text: text.to_string(),
                        }],
                        by: PrincipalRef::App { id: app.into() },
                        origin: Origin::App,
                    },
                )?;
                Ok(Value::Null)
            }
            "sessions.wait" => {
                needs(manifest, Uses::Sessions)?;
                let id = self.own_session(app, str_of(&params, "id")?)?;
                let end = self.harness()?.wait(&id).await?;
                serde_json::to_value(end).map_err(|e| e.to_string())
            }
            "peers.list" => {
                needs(manifest, Uses::Peers)?;
                Ok(json!(deps.peers.rooms_of(app)))
            }
            "peers.send" => {
                needs(manifest, Uses::Peers)?;
                outbound(call)?;
                let data = params.get("data").cloned().unwrap_or(Value::Null);
                deps.peers.send(app, str_of(&params, "room")?, data)?;
                Ok(Value::Null)
            }
            "peers.leave" => {
                needs(manifest, Uses::Peers)?;
                deps.peers.leave(app, str_of(&params, "room")?).await?;
                Ok(Value::Null)
            }
            _ => Err(denied(&format!("no method {method}"))),
        }
    }

    /// A call made inside a running call runs under it, in its
    /// conversation and at its level, and the outer call's time stands
    /// still meanwhile; a call the backend makes on its own is a root
    /// outside any conversation.
    async fn capabilities_call(
        &self,
        running: &Arc<Running>,
        params: &Value,
        call: Option<&RunningCall>,
    ) -> Answer {
        needs(&running.manifest, Uses::Catalogue)?;
        let app = running.app.as_str();
        let id = str_of(params, "id")?.to_string();
        let name = str_of(params, "name")?.to_string();
        let input = match params.get("input") {
            None | Some(Value::Null) => Map::new(),
            Some(Value::Object(input)) => input.clone(),
            Some(_) => return Err("params is an object".into()),
        };
        let harness = self.harness()?;
        let invocation = match call {
            Some(call) => harness
                .nested(&call.call_id, app, Origin::App)?
                .ok_or_else(|| "the call this request was made in has ended".to_string())?,
            None => harness.root(app, Origin::App, CancellationToken::new()),
        };
        running
            .capability_calls()
            .insert(id.clone(), invocation.signal.clone());
        let settling = harness.call_named(&invocation, &name, input);
        let settled = match call {
            Some(call) => call.deadline.hold(settling).await,
            None => settling.await,
        };
        running.capability_calls().remove(&id);
        if settled.is_error {
            let words = settled.words();
            return Err(if words.is_empty() {
                format!("{name} reported an error")
            } else {
                words
            });
        }
        let mut answer = json!({ "content": settled.content });
        if let Some(structured) = settled.structured {
            answer["structured"] = Value::Object(structured.0);
        }
        Ok(answer)
    }

    fn harness(&self) -> Result<Arc<Harness>, String> {
        self.options
            .deps
            .harness
            .get()
            .cloned()
            .ok_or_else(|| "the harness has not started".to_string())
    }

    /// A session of this app, or one it started elsewhere.
    fn own_session(&self, app: &str, id: &str) -> Result<String, String> {
        let summary = self
            .options
            .deps
            .store
            .summary(id)
            .map_err(|e| e.to_string())?;
        match summary {
            Some(s) if s.app == app || started_here(s.started_by.as_ref(), app) => Ok(s.id),
            _ => Err(denied("not a session of this app")),
        }
    }

    /// The app a request names, or this app when it names none; another
    /// app only under this one's `sessions.create` grant: every app, or the
    /// ones the person named. An app that holds no conversations is
    /// refused with the choices.
    fn creatable_in(
        &self,
        manifest: &Manifest,
        app: &str,
        named: Option<&Value>,
    ) -> Result<String, String> {
        let target = named
            .and_then(Value::as_str)
            .filter(|n| !n.is_empty())
            .unwrap_or(app);
        if target == app {
            return Ok(target.to_string());
        }
        needs(manifest, Uses::SessionsCreate)?;
        let deps = &self.options.deps;
        let rights: Vec<String> = deps
            .grants
            .for_principal(&PrincipalRef::App { id: app.into() }, None)
            .into_iter()
            .filter(|g| g.right == Right::SessionsCreate)
            .map(|g| g.subject)
            .collect();
        let allowed =
            |id: &str| id == app || rights.iter().any(|r| r == "*" || *r == format!("app:{id}"));
        let enabled = contract::app::AppState::Enabled;
        let record = deps.catalogue.record(target);
        let holds = record
            .as_ref()
            .is_some_and(|r| r.state == enabled && r.manifest.agent.is_some());
        if !holds {
            let choices: Vec<String> = deps
                .catalogue
                .records()
                .into_iter()
                .filter(|r| r.state == enabled && r.manifest.agent.is_some() && allowed(&r.id))
                .map(|r| format!("{} ({})", r.id, r.manifest.name))
                .collect();
            let what = match &record {
                Some(r) if r.state == enabled => {
                    format!("{} holds no conversations", r.manifest.name)
                }
                _ => format!("no enabled app \"{target}\""),
            };
            let leave = if manifest.agent.is_some() {
                format!(" Leave app out to start in {}.", manifest.name)
            } else {
                String::new()
            };
            let choices = if choices.is_empty() {
                "none".to_string()
            } else {
                choices.join(", ")
            };
            return Err(format!(
                "{what}; the apps that hold conversations are: {choices}.{leave}"
            ));
        }
        if !allowed(target) {
            let name = record.map(|r| r.manifest.name).unwrap_or_default();
            return Err(denied(&format!(
                "{} may not start conversations in {name}; the person narrowed it in Settings",
                manifest.name
            )));
        }
        Ok(target.to_string())
    }

    fn sessions_create(
        &self,
        running: &Running,
        params: &Value,
        call: Option<&RunningCall>,
    ) -> Answer {
        let manifest = &running.manifest;
        let app = running.app.as_str();
        needs(manifest, Uses::Sessions)?;
        mutating(call)?;
        let target = self.creatable_in(manifest, app, params.get("app"))?;
        let target = target.as_str();
        let agent_name = params
            .get("agent")
            .and_then(Value::as_str)
            .filter(|a| !a.is_empty())
            .unwrap_or("agent");
        let deps = &self.options.deps;
        let agent = deps.catalogue.agent_of(target, agent_name)?;
        let project = params
            .get("project")
            .and_then(Value::as_str)
            .filter(|p| !p.is_empty());
        if let Some(refusal) = project.and_then(|p| {
            deps.catalogue
                .projects()
                .file_refusal(p, target, agent_name)
        }) {
            return Err(refusal.into());
        }
        let model = params
            .get("model")
            .and_then(Value::as_str)
            .filter(|m| !m.is_empty());
        if let Some(model) = model.filter(|m| !deps.models.lists(m)) {
            return Err(format!("no model \"{model}\" in the catalogue"));
        }
        let principal = PrincipalRef::App { id: app.into() };
        let as_app = || AppendOptions {
            by: principal.clone(),
            origin: Origin::App,
            fsync: false,
        };
        let id = deps
            .store
            .create(CreateOptions {
                app: target.to_string(),
                app_version: agent.version,
                agent: agent_name.to_string(),
                project: project.map(String::from),
                started_by: Some(principal.clone()),
                forked_from: None,
                spawned_by: None,
                authority_session: None,
                by: principal.clone(),
                origin: Origin::App,
            })
            .map_err(|e| e.to_string())?;
        if let Some(title) = params
            .get("title")
            .and_then(Value::as_str)
            .filter(|t| !js::trim(t).is_empty())
        {
            let entry = deps
                .store
                .append(
                    &id,
                    EntryBody::SessionTitle {
                        title: js::slice(js::trim(title), 0, 200),
                    },
                    as_app(),
                )
                .map_err(|e| e.to_string())?;
            (deps.emit)(PlatformEvent::Entry {
                entry: Box::new(entry),
            });
        }
        if let Some(model) = model {
            let entry = deps
                .store
                .append(
                    &id,
                    EntryBody::SessionSettings {
                        model: Some(Some(model.to_string())),
                    },
                    as_app(),
                )
                .map_err(|e| e.to_string())?;
            (deps.emit)(PlatformEvent::Entry {
                entry: Box::new(entry),
            });
        }
        (deps.emit)(PlatformEvent::SessionChanged {
            session: id.clone(),
        });
        if let Some(message) = params
            .get("message")
            .and_then(Value::as_str)
            .filter(|m| !js::trim(m).is_empty())
        {
            self.harness()?.post(
                &id,
                PostedMessage {
                    parts: vec![UserPart::Text {
                        text: message.to_string(),
                    }],
                    by: principal,
                    origin: Origin::App,
                },
            )?;
        }
        Ok(json!({ "id": id }))
    }

    /// One turn of an app's agent on what the caller hands it: the text,
    /// then each material fenced as untrusted with its source. Before the
    /// turn, the computer is asked whether it can take the answer where
    /// the caller named, and an answer typed or pasted is held to the
    /// window in front then. Once the turn ends, the answer goes there,
    /// and back to the caller.
    async fn handoff(
        &self,
        running: &Running,
        params: &Value,
        call: Option<&RunningCall>,
    ) -> Answer {
        let manifest = &running.manifest;
        let app = running.app.as_str();
        let deps = &self.options.deps;
        needs(manifest, Uses::Sessions)?;
        mutating(call)?;
        let answer = params.get("answer").cloned().unwrap_or(json!("reply"));
        let goes = match answer.as_str() {
            Some("reply") => None,
            Some(word @ ("clipboard" | "caret" | "selection")) => {
                needs(manifest, Uses::DesktopActions)?;
                Some(word)
            }
            Some("notification") => {
                needs(manifest, Uses::Notifications)?;
                Some("notification")
            }
            Some("overlay") => {
                needs(manifest, Uses::DesktopOverlay)?;
                Some("overlay")
            }
            None if answer.get("file").is_some() => {
                needs(manifest, Uses::Roots)?;
                self.mounted(running, &answer["file"], true)?;
                Some("file")
            }
            _ => {
                return Err(
                    "\"answer\" is reply, clipboard, caret, selection, notification, overlay or { file }"
                        .into(),
                );
            }
        };
        let mut message = str_of(params, "text")?.to_string();
        for material in params
            .get("material")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let source = str_of(material, "source")?;
            let text = match material.get("kind").and_then(Value::as_str) {
                Some("text") => str_of(material, "text")?.to_string(),
                Some("file") => {
                    let target = self.mounted(running, material, false)?;
                    let bytes = std::fs::read(&target)
                        .map_err(|e| node_words(&e, "open", &inside(material)))?;
                    if bytes.len() > READ_MAX_BYTES || bytes.contains(&0) {
                        return Err(format!("{source} is not a text file of at most 256 KiB"));
                    }
                    String::from_utf8_lossy(&bytes).into_owned()
                }
                _ => return Err("a material is text or a file".into()),
            };
            message.push_str("\n\n");
            message.push_str(&toolkit::fence::fenced(source, &text));
        }
        let acts = match goes {
            Some("clipboard") => Some(SensorOp::Copy),
            Some("caret") => Some(SensorOp::Type),
            Some("selection") => Some(SensorOp::Paste),
            Some("overlay") => Some(SensorOp::OverlayShow),
            _ => None,
        };
        let mut text = match acts {
            Some(op) => deps
                .sensors
                .ready(app, op)
                .await
                .map_err(|words| denied(&words))?,
            None => Map::new(),
        };
        let mut create = Map::new();
        create.insert("message".into(), json!(message));
        for key in ["app", "title"] {
            if let Some(value) = params.get(key) {
                create.insert(key.into(), value.clone());
            }
        }
        let created = self.sessions_create(running, &Value::Object(create), call)?;
        let id = created
            .get("id")
            .and_then(Value::as_str)
            .ok_or("the conversation was not made")?
            .to_string();
        let end = self.harness()?.wait(&id).await?;
        text.insert("text".into(), json!(end.text));
        let title = || {
            let target = deps
                .store
                .summary(&id)
                .ok()
                .flatten()
                .map(|s| s.app)
                .unwrap_or_else(|| app.to_string());
            deps.catalogue.manifest(&target).map_or(target, |m| m.name)
        };
        match goes {
            Some("clipboard") => deps.sensors.act(app, SensorOp::Copy, text).await,
            Some("caret") => deps.sensors.act(app, SensorOp::Type, text).await,
            Some("selection") => deps.sensors.act(app, SensorOp::Paste, text).await,
            Some("overlay") => {
                text.insert("title".into(), json!(title()));
                text.insert("appName".into(), json!(manifest.name));
                deps.sensors.act(app, SensorOp::OverlayShow, text).await
            }
            Some("notification") => {
                (deps.emit)(PlatformEvent::Notify {
                    app: app.to_string(),
                    notice: None,
                    title: title(),
                    body: js::slice(&end.text, 0, 500),
                    session: Some(id.clone()),
                    open: None,
                    buttons: None,
                });
                Ok(())
            }
            Some("file") => {
                let target = self.writable(running, &answer["file"])?;
                atomic_write(&target, end.text.as_bytes())
                    .map_err(|e| node_words(&e, "open", &inside(&answer["file"])))
            }
            _ => Ok(()),
        }
        .map_err(|words| denied(&words))?;
        Ok(json!({ "session": id, "text": end.text, "stopReason": end.stop_reason }))
    }

    /// Brings a surface to the front beside the conversation of a tool
    /// call: one of this app's, or with `surfaces.open` another app's, at a
    /// path inside a view, or on a file of this app's mounts or an asset it
    /// holds, which it hands the surface's app once the window opens it. A
    /// hand-off runs only inside a call a person's press started.
    fn surfaces_show(
        &self,
        running: &Running,
        params: &Value,
        call: Option<&RunningCall>,
    ) -> Answer {
        let manifest = &running.manifest;
        let app = running.app.as_str();
        let deps = &self.options.deps;
        let Some(from) = call.and_then(|c| {
            c.context
                .authority_session
                .as_ref()
                .or(c.context.session.as_ref())
        }) else {
            return Err(denied(
                "surfaces.show runs inside a conversation's tool call",
            ));
        };
        let surface = str_of(params, "surface")?;
        let to = maybe_str(params, "app")?.unwrap_or(app);
        if to != app {
            needs(manifest, Uses::SurfacesOpen)?;
        }
        let path = view_path(params)?;
        let file = match params.get("file").filter(|f| !f.is_null()) {
            Some(file) => Some(self.mounted(running, file, false)?),
            None => None,
        };
        let handed = match (&file, maybe_str(params, "asset")?) {
            (None, None) => None,
            (Some(file), None) => Some(Handed::File(file)),
            (None, Some(asset)) => Some(Handed::Asset(asset)),
            (Some(_), Some(_)) => {
                return Err("a surface opens on a file or an asset, not both".into());
            }
        };
        let Some(handed) = handed else {
            return deps
                .workspace
                .open(from, to, surface, path, None)
                .map(Value::String);
        };
        if path.is_some() {
            return Err("a view opens at a path or on a file, not both".into());
        }
        if !call.is_some_and(|c| c.flags.pressed) {
            return Err(denied(
                "a file or an asset is handed only inside a call a person's press started",
            ));
        }
        let plan = deps
            .hands
            .plan(app, to, Some(surface), handed, &running.mounts)
            .map_err(|refusal| refusal.message)?;
        let words = deps.workspace.open(
            from,
            to,
            &plan.opened.surface,
            None,
            Some(plan.opened.file.clone()),
        )?;
        deps.hands.make(plan).map_err(|refusal| refusal.message)?;
        Ok(Value::String(words))
    }

    fn events_emit(&self, running: &Running, params: &Value) -> Answer {
        let manifest = &running.manifest;
        let app = running.app.as_str();
        needs(manifest, Uses::Events)?;
        let deps = &self.options.deps;
        let name = str_of(params, "name")?.to_string();
        let data = params.get("data").cloned().unwrap_or(Value::Null);
        let session = params.get("session");
        if params.get("durable").and_then(Value::as_bool) == Some(true) {
            let Some(session) = session.and_then(Value::as_str) else {
                return Err("a durable event names a session".into());
            };
            let session = self.own_session(app, session)?;
            let parent = deps.store.leaf(&session).map_err(|e| e.to_string())?;
            let entry = deps
                .store
                .append(
                    &session,
                    EntryBody::AppEntry {
                        parent,
                        app: app.to_string(),
                        kind: name,
                        data,
                        context: params
                            .get("context")
                            .and_then(Value::as_str)
                            .map(str::to_string),
                    },
                    AppendOptions {
                        by: PrincipalRef::App { id: app.into() },
                        origin: Origin::App,
                        fsync: false,
                    },
                )
                .map_err(|e| e.to_string())?;
            (deps.emit)(PlatformEvent::Entry {
                entry: Box::new(entry),
            });
            return Ok(Value::Null);
        }
        let session = match session.and_then(Value::as_str) {
            Some(id) => Some(self.own_session(app, id)?),
            None => None,
        };
        (deps.emit)(PlatformEvent::AppEvent {
            app: app.to_string(),
            name,
            session,
            data,
        });
        Ok(Value::Null)
    }

    /// One completion on the usable chat card the request names, else on
    /// the app's chosen chat card or the chat role, its frames sent to the
    /// backend as `models.delta` events, and the tokens it spent charged
    /// to the calling body. Options the card does not take refuse the
    /// request before it is sent.
    async fn models_complete(
        &self,
        running: &Running,
        params: &Value,
        call: Option<&RunningCall>,
    ) -> Answer {
        needs(&running.manifest, Uses::Models)?;
        let deps = &self.options.deps;
        let stream = str_of(params, "stream")?.to_string();
        let request = models::completion_of(params)?;
        if let Some(id) = models::pictures_of(&request)
            .into_iter()
            .find(|id| !app_holds(deps, &running.app, id))
        {
            return Err(format!("this app holds no asset {id}"));
        }
        if running.streams_of().contains_key(&stream) {
            return Err(format!("stream {stream} is already running"));
        }
        let card = deps
            .models
            .chat_card_for(&running.app, maybe_str(params, "model")?)?;
        if let Some(words) = models::options_refusal(&card, &request) {
            return Err(words);
        }
        let cancel = CancellationToken::new();
        running.streams_of().insert(stream.clone(), cancel.clone());
        let (out, mut frames) = mpsc::channel::<CompletionDelta>(64);
        let tell = |delta: &CompletionDelta| {
            if let (
                Some(call),
                CompletionDelta::Done {
                    usage: Some(spent), ..
                },
            ) = (call, delta)
            {
                let mut usage = call.usage.lock().unwrap_or_else(|e| e.into_inner());
                let total = usage.get_or_insert(contract::session::Usage {
                    input: 0,
                    output: 0,
                    estimated: None,
                });
                total.input += spent.input;
                total.output += spent.output;
            }
            running
                .isolate
                .event("models.delta", json!({ "stream": stream, "delta": delta }));
        };
        let ended = {
            let completing = deps.models.complete_on(
                &card,
                &request,
                &cancel,
                &out,
                priority_of(call, self.pressed_lately(&running.app)),
            );
            tokio::pin!(completing);
            loop {
                tokio::select! {
                    Some(delta) = frames.recv() => tell(&delta),
                    ended = &mut completing => break ended,
                }
            }
        };
        drop(out);
        while let Some(delta) = frames.recv().await {
            tell(&delta);
        }
        if let Err(error) = ended {
            tell(&CompletionDelta::Done {
                done: contract::schema::True,
                tool_calls: None,
                usage: None,
                stop: if cancel.is_cancelled() {
                    CompletionStop::Cancelled
                } else {
                    CompletionStop::Error
                },
                error: Some(error),
            });
        }
        running.streams_of().remove(&stream);
        Ok(Value::Null)
    }

    /// An app's own question, raised from inside a tool call of a turn:
    /// the card docks on its conversation and the call's time stands still
    /// meanwhile.
    async fn ask(&self, running: &Running, params: &Value, call: Option<&RunningCall>) -> Answer {
        let manifest = &running.manifest;
        let app = running.app.as_str();
        let kind = str_of(params, "kind")?;
        let declared = manifest
            .asks
            .as_ref()
            .and_then(|asks| asks.iter().find(|a| a.kind == kind))
            .ok_or_else(|| denied(&format!("the manifest declares no ask \"{kind}\"")))?;
        let (Some(call), Some(session), Some(turn)) = (
            call,
            call.and_then(|c| c.context.session.clone()),
            call.and_then(|c| c.context.turn.clone()),
        ) else {
            return Err("an app question is raised from inside a tool call".into());
        };
        let summary = self
            .options
            .deps
            .store
            .summary(&session)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| format!("no such session {session}"))?;
        let principal = PrincipalRef::App { id: app.into() };
        let asked = self.options.deps.asks.ask(OpenAsk {
            session: summary.id,
            authority_session: summary.authority_session,
            turn,
            call_id: call.call_id.clone(),
            kind: AskKind::App(AppAskKind(format!("app:{app}/{kind}"))),
            principal: principal.clone(),
            chain: vec![principal],
            facts: AskFacts {
                title: Some(declared.title.clone()),
                text: Some(js::slice(str_of(params, "text")?, 0, 1500)),
                ..AskFacts::default()
            },
            options: vec![AskOption {
                id: "done".into(),
                label: "Done".into(),
                pick: None,
                grant: None,
            }],
            origin: call.context.origin,
            deadline: None,
            signal: call.signal.clone(),
        });
        let resolution = call.deadline.hold(asked).await;
        let mut answer = json!({ "allow": resolution.allow });
        if let Some(option) = resolution.option {
            answer["option"] = Value::String(option);
        }
        Ok(answer)
    }

    /// Asks inside the call that raised the request, so the card docks on
    /// its conversation and the call waits on it; outside any call, as a
    /// card of no conversation. The call's time stands still meanwhile.
    /// The signal, when given, closes the card too.
    pub(crate) async fn ask_for(
        &self,
        app: &str,
        call: Option<&RunningCall>,
        card: AppCard,
        signal: Option<CancellationToken>,
    ) -> Resolution {
        let asks = &self.options.deps.asks;
        let principal = PrincipalRef::App { id: app.into() };
        let until = match (&signal, call) {
            (Some(signal), Some(call)) => {
                let both = call.signal.child_token();
                let own = signal.clone();
                let cut = both.clone();
                tokio::spawn(async move {
                    tokio::select! {
                        () = own.cancelled() => cut.cancel(),
                        () = cut.cancelled() => {}
                    }
                });
                Some(both)
            }
            (signal, _) => signal.clone(),
        };
        let in_call = call.and_then(|c| {
            Some((
                c,
                c.context.session.clone()?,
                c.context.turn.clone()?,
                c.context.call.clone()?,
            ))
        });
        match in_call {
            Some((call, session, turn, call_id)) => {
                let asked = asks.ask(OpenAsk {
                    authority_session: call
                        .context
                        .authority_session
                        .clone()
                        .unwrap_or_else(|| session.clone()),
                    session,
                    turn,
                    call_id,
                    kind: card.kind,
                    principal: principal.clone(),
                    chain: vec![principal],
                    facts: card.facts,
                    options: card.options,
                    origin: Origin::App,
                    deadline: card.deadline,
                    signal: until.unwrap_or_else(|| call.signal.clone()),
                });
                call.deadline.hold(asked).await
            }
            None => {
                let asked = asks.ask_outside(OutsideCard {
                    kind: card.kind,
                    principal: principal.clone(),
                    chain: vec![principal],
                    facts: card.facts,
                    options: card.options,
                    deadline: card.deadline,
                    signal: until.unwrap_or_default(),
                });
                match call {
                    Some(call) => call.deadline.hold(asked).await,
                    None => asked.await,
                }
            }
        }
    }

    /// A host the person named in the app, asked for on a card at every
    /// level, as a folder is: only inside a call a person's press started.
    /// The platform reaches the host only once the person allowed it: with
    /// `tls`, it then looks at the certificate the host presents, and where
    /// no authority the system trusts signed it, a second card shows it,
    /// and allowing trusts that certificate for the host. What the person
    /// allows is a lasting grant that reaches the backend at once; the
    /// answer is whether the host can be reached as asked.
    async fn net_ask(
        &self,
        running: &Arc<Running>,
        params: &Value,
        call: Option<&RunningCall>,
    ) -> Answer {
        let manifest = &running.manifest;
        let app = running.app.as_str();
        needs(manifest, Uses::NetAsk)?;
        if !call.is_some_and(|c| c.flags.pressed) {
            return Err(denied(
                "a host is asked for only inside a call a person's press started",
            ));
        }
        let (name, port) = named_host(str_of(params, "host")?)?;
        let entry = port.map_or_else(|| name.clone(), |p| format!("{name}:{p}"));
        let purpose = js::slice(str_of(params, "purpose")?, 0, 300);
        let principal = PrincipalRef::App { id: app.into() };
        let held = |deps: &Deps| {
            deps.grants
                .for_principal(&principal, None)
                .into_iter()
                .find(|g| g.right == Right::NetHost && g.subject == entry)
        };
        let deps = &self.options.deps;
        let ask = |certificate: Option<String>| AppCard {
            kind: AskKind::Core(CoreAskKind::NetHost),
            facts: AskFacts {
                purpose: Some(purpose.clone()),
                hosts: Some(vec![entry.clone()]),
                certificate,
                ..AskFacts::default()
            },
            options: vec![AskOption {
                id: "allow".into(),
                label: "Allow".into(),
                pick: None,
                grant: None,
            }],
            deadline: None,
        };
        let grant = |pin: Option<String>| Grant {
            principal: principal.clone(),
            right: Right::NetHost,
            subject: entry.clone(),
            label: match pin {
                Some(_) => format!(
                    "{} may reach {entry} and trusts its certificate",
                    manifest.name
                ),
                None => format!("{} may reach {entry}", manifest.name),
            },
            created_at: now_iso(),
            pin,
            session: None,
        };
        let pin = match held(deps) {
            Some(g) => g.pin,
            None => {
                let resolution = self.ask_for(app, call, ask(None), None).await;
                if !resolution.allow {
                    return Ok(Value::Bool(false));
                }
                deps.asks
                    .renew(
                        grant(None),
                        resolution.answered_by.unwrap_or(principal.clone()),
                    )
                    .map_err(|e| e.to_string())?;
                None
            }
        };
        if params.get("tls").and_then(Value::as_bool) == Some(true) {
            let presented = deps.relay.presented(&name, port.unwrap_or(443)).await?;
            let shown = (!presented.trusted).then(|| hex(&presented.sha256));
            if shown.is_some() && shown != pin {
                let resolution = self.ask_for(app, call, ask(shown.clone()), None).await;
                if !resolution.allow {
                    running.set_reach(self.reach_of(app));
                    return Ok(Value::Bool(false));
                }
                deps.asks
                    .renew(
                        grant(shown.clone()),
                        resolution.answered_by.unwrap_or(principal.clone()),
                    )
                    .map_err(|e| e.to_string())?;
            }
        }
        running.set_reach(self.reach_of(app));
        Ok(Value::Bool(true))
    }

    /// A model the backend asks to install, on a card at every level, as a
    /// host is: only inside a call a person's press started. The target is
    /// a card a Hearthscale Server lists, or a file of a Hugging Face
    /// repository on a Server the backend names. The card names the model
    /// and what it takes on disk, as its Server planned the install for the
    /// app; this computer's Server installs it on the person's yes, and a
    /// Server on another computer once the person there approves too. A
    /// model of an app the catalogue listed names the listed archive to
    /// that Server. The answer is the card the model installs as, or null
    /// where the person declined.
    async fn models_install(
        &self,
        running: &Running,
        params: &Value,
        call: Option<&RunningCall>,
    ) -> Answer {
        let app = running.app.as_str();
        needs(&running.manifest, Uses::Models)?;
        if !call.is_some_and(|c| c.flags.pressed) {
            return Err(denied(
                "a model is installed only inside a call a person's press started",
            ));
        }
        let target: InstallTarget =
            serde_json::from_value(params.get("target").cloned().unwrap_or(Value::Null))
                .map_err(|_| TARGET_WORDS.to_string())?;
        let deps = &self.options.deps;
        let artifact = deps.capabilities.market.listed_archive(app);
        let ask = |shown: models::InstallCard| AppCard {
            kind: AskKind::Core(CoreAskKind::ModelInstall),
            facts: shown.facts(),
            options: models::InstallCard::options(),
            deadline: None,
        };
        let card = deps
            .models
            .install(app, &target, artifact, |shown| async move {
                self.ask_for(app, call, ask(shown), None).await.allow
            })
            .await?;
        Ok(card.map_or(Value::Null, Value::String))
    }

    /// The card offers the pick; what the person picks becomes a grant,
    /// and the grant a mount when the backend restarts after the call, or
    /// the answer of a request made outside any call. A request from a tool
    /// body declared mutating asks to write what is picked; any other asks
    /// to read it.
    async fn roots_request(
        &self,
        running: &Arc<Running>,
        params: &Value,
        call: Option<&RunningCall>,
    ) -> Answer {
        let manifest = &running.manifest;
        let app = running.app.as_str();
        needs(manifest, Uses::Roots)?;
        let shape = match params.get("shape").and_then(Value::as_str) {
            Some("folder") => PathShape::Folder,
            Some("file") => PathShape::File,
            _ => return Err("\"shape\" is \"folder\" or \"file\"".into()),
        };
        let purpose = str_of(params, "purpose")?.to_string();
        let _answering = call.is_none().then(|| running.answering());
        let card = AppCard {
            kind: AskKind::Core(CoreAskKind::Root),
            facts: AskFacts {
                purpose: Some(purpose),
                shape: Some(shape),
                ..AskFacts::default()
            },
            options: vec![AskOption {
                id: "pick".into(),
                label: match shape {
                    PathShape::File => "Choose a file".into(),
                    PathShape::Folder => "Choose a folder".into(),
                },
                pick: Some(shape),
                grant: None,
            }],
            deadline: None,
        };
        let resolution = self.ask_for(app, call, card, None).await;
        let Some(path) = resolution.path.filter(|_| resolution.allow) else {
            return Ok(Value::Null);
        };
        let principal = PrincipalRef::App { id: app.into() };
        let (right, may) = if call.is_some_and(|c| c.flags.mutating) {
            (Right::FsWrite, "read and write")
        } else {
            (Right::FsRead, "read")
        };
        self.options
            .deps
            .asks
            .mint(
                Grant {
                    principal: principal.clone(),
                    right,
                    subject: path.clone(),
                    label: format!("{} may {may} {path}", manifest.name),
                    created_at: now_iso(),
                    pin: None,
                    session: None,
                },
                resolution.answered_by.unwrap_or(principal),
            )
            .map_err(|e| e.to_string())?;
        let mount = self
            .mounts_of(app)
            .into_iter()
            .find(|m| same_path(Path::new(&m.path), Path::new(&path)));
        serde_json::to_value(mount).map_err(|e| e.to_string())
    }
}

/// A host the person names, `name[:port]` in lowercase: a DNS name or an
/// IPv4 address of four numbers, no wildcard, the port 1 to 65535.
fn named_host(text: &str) -> Result<(String, Option<u16>), String> {
    let entry = text.trim().to_lowercase();
    let (name, port) = match entry.rsplit_once(':') {
        Some((name, port)) => (
            name.to_string(),
            Some(
                port.parse::<u16>()
                    .ok()
                    .filter(|p| *p > 0)
                    .ok_or_else(|| format!("{text} names no port 1 to 65535"))?,
            ),
        ),
        None => (entry.clone(), None),
    };
    let label = |l: &str| {
        !l.is_empty()
            && l.len() <= 63
            && !l.starts_with('-')
            && !l.ends_with('-')
            && l.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    };
    // A name that ends in digits is an IPv4 address written as four
    // numbers, never a shorter form a resolver also reads as one.
    let numeric = name
        .rsplit('.')
        .next()
        .is_some_and(|last| last.bytes().all(|b| b.is_ascii_digit()));
    let address = name.parse::<std::net::Ipv4Addr>().is_ok();
    if name.len() > 253 || !name.split('.').all(label) || (numeric && !address) {
        return Err(format!("{text} is not a host name or an IPv4 address"));
    }
    Ok((name, port))
}

/// The cards of one backend request, raised where its call is.
struct CallAsk<'a> {
    hosts: &'a Hosts,
    app: &'a str,
    call: Option<&'a RunningCall>,
}

impl LoginAsk for CallAsk<'_> {
    fn ask(
        &self,
        card: AppCard,
        signal: CancellationToken,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Resolution> + Send + '_>> {
        Box::pin(self.hosts.ask_for(self.app, self.call, card, Some(signal)))
    }
}

/// A card a backend's request raises: its kind, facts and options, and
/// when it expires, in milliseconds since the epoch; none for the
/// platform's own deadline.
pub struct AppCard {
    pub kind: AskKind,
    pub facts: AskFacts,
    pub options: Vec<AskOption>,
    pub deadline: Option<i64>,
}

/// An icon as one picture per colour scheme.
fn per_scheme(icon: &Schemed) -> SchemedIcon {
    match icon {
        Schemed::One(picture) => SchemedIcon {
            light: picture.0.clone(),
            dark: picture.0.clone(),
        },
        Schemed::PerScheme(pair) => SchemedIcon {
            light: pair.light.0.clone(),
            dark: pair.dark.0.clone(),
        },
    }
}

/// A listing as the channel answers it.
fn listed(value: impl serde::Serialize) -> Answer {
    serde_json::to_value(value).map_err(|e| e.to_string())
}

/// Whether an app started a session that lives in another app.
fn started_here(started_by: Option<&PrincipalRef>, app: &str) -> bool {
    matches!(started_by, Some(PrincipalRef::App { id }) if id == app)
}
