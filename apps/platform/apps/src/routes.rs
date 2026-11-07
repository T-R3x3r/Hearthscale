//! The routes of the installed apps: the catalogue and one record; the
//! enable, disable, attach, revoke and remove acts; the leftovers; the
//! dev-link with its card; an app's environment and the package files it
//! serves; its settings and the calls the shell makes of its tools; the
//! capability calls of a window; projects, readers, the Marketplace, the
//! composer's `@` list, the files and links a window opens, and the files
//! and assets a view hands another app. A dev-link
//! is a person's act from the CLI: the first link of a path raises the
//! `app.dev` card, answered on any window or by the command itself; a path
//! linked before links again without one. A window's device pick for an
//! app's view raises the `device` card, and a view's model install the
//! `model.install` card.

use std::path::PathBuf;
use std::sync::Arc;

use authority::http::{body_of, fault, refused};
use authority::principals::{Caller, Refusal};
use axum::body::{Body, Bytes};
use axum::extract::{Path, Query, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, patch, post};
use axum::{Extension, Json, Router};
use consent::asks::Asks;
use contract::app::{AppState, EnvironmentKind};
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::authority::Right;
use contract::catalogue::{AppEnvironment, AssetOpen, HandRequest};
use contract::events::PlatformEvent;
use contract::models::{ModelInstall, ModelInstalled};
use contract::principal::PrincipalRef;
use contract::session::{
    AskFacts, AskKind, AskOption, CoreAskKind, EntryBody, GrantScope, OptionGrant,
};
use contract::surface::ErrorCode;
use contract::views::{DevicePick, DevicePicked};
use ports::CancellationToken;
use ports::policy::OutsideCard;
use ports::sessions::AppendOptions;
use serde::Deserialize;
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use store::assets::AssetStore;
use store::index::SpawnedBy;
use store::sessions::SessionStore;
use toolkit::ids::hex;
use tower_http::services::ServeFile;

use crate::backends::Backends;
use crate::calls::AppCalls;
use crate::capabilities::Capabilities;
use crate::catalogue::Catalogue;
use crate::hands::{Handed, Hands, Plan};
use crate::market::Market;
use crate::mcp::Mcp;
use crate::opens::Opens;
use crate::projects::ProjectStore;
use crate::readers::Readers;
use crate::settings::AppSettings;

/// The app or the project a route names; the routes a view reaches also
/// answer under its prefix, whose own parameter is beside it.
#[derive(Deserialize)]
struct Named {
    id: String,
}

/// What the routes reach.
pub struct Apps {
    pub catalogue: Arc<Catalogue>,
    pub capabilities: Arc<Capabilities>,
    pub asks: Arc<Asks>,
    pub backends: Arc<dyn Backends>,
    pub mcp: Arc<dyn Mcp>,
    pub calls: AppCalls,
    pub settings: Arc<AppSettings>,
    pub projects: Arc<ProjectStore>,
    pub readers: Arc<Readers>,
    pub market: Arc<Market>,
    pub opens: Arc<Opens>,
    pub hands: Arc<Hands>,
    pub models: Arc<models::Models>,
    pub store: Arc<SessionStore>,
    pub assets: Arc<AssetStore>,
    pub emit: Arc<dyn Fn(PlatformEvent) + Send + Sync>,
}

type Shared = Arc<Apps>;

/// The routes that need a live attachment.
pub fn routes(apps: Arc<Apps>) -> Router {
    Router::new()
        .route("/apps", get(list))
        .route("/apps/leftover", get(leftovers))
        .route("/apps/leftover/{id}", delete(remove_leftover))
        .route("/apps/dev", get(dev_record).post(dev))
        .route("/apps/{id}", get(one).delete(remove))
        .route("/apps/{id}/environment", get(environment))
        .route("/apps/{id}/enable", post(enable))
        .route("/apps/{id}/disable", post(disable))
        .route("/apps/{id}/attach", patch(attach))
        .route("/apps/{id}/revoke", post(revoke))
        .route("/apps/{id}/settings", get(settings).patch(set_settings))
        .route("/apps/{id}/settings/tools/{tool}", post(settings_tool))
        .route(
            "/apps/{id}/models/{kind}/recommended",
            post(recommended_models),
        )
        .route(
            "/apps/{id}/settings/options/{setting}",
            get(setting_options),
        )
        .route("/apps/{id}/quick-actions/{index}", post(quick_action))
        .route("/apps/{id}/devices/pick", post(pick_device))
        .route("/apps/{id}/models/install", post(install_model))
        .route("/capabilities", get(capabilities))
        .route("/capabilities/{app}/{name}/call", post(capability_call))
        .route("/projects", get(projects).post(create_project))
        .route(
            "/projects/{id}",
            patch(patch_project).delete(delete_project),
        )
        .route("/readers", get(readers))
        .route("/readers/promote", post(promote))
        .route("/readers/demote", post(demote))
        .route("/market", get(market))
        .route("/market/refresh", post(refresh))
        .route("/market/install/{id}", post(install))
        .route("/mentions", get(mentions))
        .route("/opens", post(open))
        .route("/opens/link", post(link))
        .route("/opens/picked", post(picked))
        .route("/opens/system", post(system))
        .route("/opens/hand", post(hand))
        .route("/opens/hand/check", post(hand_check))
        .route("/opens/asset", post(open_asset))
        .with_state(apps)
}

/// The routes that answer before any token: the fixed names an app's
/// package serves, by the app's id; and the kit every view loads from
/// `kit`, the design system's sheets and fonts and the MCP Apps SDK's
/// browser build.
pub fn open_routes(catalogue: Arc<Catalogue>, kit: PathBuf) -> Router {
    Router::new()
        .route("/apps/{id}/ui/{*name}", get(file))
        .with_state(catalogue)
        .merge(
            Router::new()
                .route("/ui/{*name}", get(kit_file))
                .with_state(Arc::new(kit)),
        )
}

fn answer<T: serde::Serialize>(outcome: Result<T, Refusal>) -> Response {
    match outcome {
        Ok(value) => Json(value).into_response(),
        Err(e) => e.into_response(),
    }
}

fn not_found(id: &str) -> Response {
    refused(ErrorCode::NotFound, format!("no app \"{id}\""))
}

async fn list(State(apps): State<Shared>) -> Response {
    Json(apps.catalogue.records()).into_response()
}

fn record(apps: &Apps, id: &str) -> Response {
    match apps.catalogue.record(id) {
        Some(record) => Json(record).into_response(),
        None => not_found(id),
    }
}

async fn one(State(apps): State<Shared>, Path(id): Path<String>) -> Response {
    record(&apps, &id)
}

/// The record of an app whose id is `dev`.
async fn dev_record(State(apps): State<Shared>) -> Response {
    record(&apps, "dev")
}

async fn leftovers(State(apps): State<Shared>) -> Response {
    Json(apps.catalogue.leftovers()).into_response()
}

/// An absent app's sign-ins end at their services before the rest of what
/// it left goes, its model choices and settings with it; an installed app
/// keeps them, and the catalogue refuses its removal here.
async fn remove_leftover(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
) -> Response {
    let unrevoked = if apps.catalogue.record(&id).is_some() {
        None
    } else {
        apps.mcp.forget_logins(&id).await
    };
    if let Err(e) = apps.catalogue.remove_leftover(&id, caller.principal) {
        return refused(ErrorCode::Refused, e);
    }
    if let Err(e) = apps.models.forget_app(&id) {
        return fault(e);
    }
    if let Err(e) = apps.settings.forget(&id) {
        return fault(e);
    }
    let mut body = json!({ "removed": true });
    if let Some(unrevoked) = unrevoked {
        body["unrevoked"] = Value::String(unrevoked);
    }
    Json(body).into_response()
}

/// Whether a string holds nothing but white space, as JavaScript's `trim`
/// counts it.
fn blank(text: &str) -> bool {
    text.chars().all(|c| c.is_whitespace() || c == '\u{feff}')
}

async fn dev(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let path = match body.get("path") {
        Some(Value::String(path)) if !blank(path) => path.clone(),
        _ => return refused(ErrorCode::Invalid, "path is required"),
    };
    if let Some(refusal) = apps.catalogue.dev_refusal(&path) {
        return refused(ErrorCode::Refused, refusal);
    }
    if !apps.catalogue.dev_linked(&path) {
        let allowed = apps
            .asks
            .ask_outside(OutsideCard {
                kind: AskKind::Core(CoreAskKind::AppDev),
                principal: PrincipalRef::Core,
                chain: Vec::new(),
                facts: serde_json::from_value::<AskFacts>(json!({ "path": path }))
                    .expect("a path is a card's facts"),
                options: vec![AskOption {
                    id: "yes".into(),
                    label: "Link it".into(),
                    pick: None,
                    grant: None,
                }],
                deadline: None,
                signal: CancellationToken::new(),
            })
            .await
            .allow;
        if !allowed {
            return refused(ErrorCode::Refused, "the dev-link was not allowed");
        }
    }
    match apps.catalogue.dev_link(&path, caller.principal).await {
        Ok(record) => (StatusCode::CREATED, Json(record)).into_response(),
        Err(message) => refused(ErrorCode::Refused, message),
    }
}

/// How long a device's card waits for the person, and the view's request
/// with it.
const DEVICE_PICK_MS: i64 = 2 * 60_000;

/// The person's pick of a device for one request of an app's view, on a
/// card at every level, as only the person can make it: the devices the
/// window that frames the view offers, each kept the app's as a `device`
/// grant once picked where the window names its subject.
async fn pick_device(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(Named { id }): Path<Named>,
    body: Bytes,
) -> Response {
    if caller.view.is_some() {
        return refused(
            ErrorCode::Scope,
            "only the window that frames a view offers its devices",
        );
    }
    let pick: DevicePick = match serde_json::from_slice(&body) {
        Ok(pick) => pick,
        Err(e) => return refused(ErrorCode::Invalid, e.to_string()),
    };
    let Some(record) = apps.catalogue.record(&id) else {
        return not_found(&id);
    };
    let family = pick.family.as_str();
    if record.state != AppState::Enabled {
        return refused(ErrorCode::Refused, format!("{id} is not enabled"));
    }
    let declared = record
        .manifest
        .permissions
        .iter()
        .flatten()
        .any(|p| p.family() == Some(pick.family));
    if !declared {
        return refused(
            ErrorCode::Refused,
            format!("{id} declares no \"device.{family}\" permission"),
        );
    }
    let prefix = format!("{family}:");
    let unnamed = pick.devices.iter().find(|device| {
        device
            .subject
            .as_ref()
            .is_some_and(|s| s.len() == prefix.len() || !s.starts_with(&prefix))
    });
    if let Some(device) = unnamed {
        return refused(
            ErrorCode::Invalid,
            format!(
                "the subject of {} is not \"{prefix}\" and the device's ids",
                device.name
            ),
        );
    }
    let mut ids = std::collections::HashSet::new();
    if !pick.devices.iter().all(|device| ids.insert(&device.id)) {
        return refused(ErrorCode::Invalid, "two devices have one id");
    }
    let principal = PrincipalRef::App { id: id.clone() };
    let options = pick
        .devices
        .iter()
        .map(|device| AskOption {
            id: device.id.clone(),
            label: device.name.clone(),
            pick: None,
            grant: device.subject.as_ref().map(|subject| OptionGrant {
                principal: principal.clone(),
                right: Right::Device,
                subject: subject.clone(),
                scope: GrantScope::Always,
                pin: None,
            }),
        })
        .collect();
    // The card closes when the window stops waiting for the answer.
    let signal = CancellationToken::new();
    let _closes = signal.clone().drop_guard();
    let resolution = apps
        .asks
        .ask_outside(OutsideCard {
            kind: AskKind::Core(CoreAskKind::Device),
            principal,
            chain: Vec::new(),
            facts: AskFacts {
                family: Some(pick.family),
                ..AskFacts::default()
            },
            options,
            deadline: Some(chrono::Utc::now().timestamp_millis() + DEVICE_PICK_MS),
            signal,
        })
        .await;
    let device = resolution.option.filter(|_| resolution.allow);
    Json(DevicePicked { device }).into_response()
}

/// A model to install for the app: a card a Hearthscale Server lists, or a
/// file of a Hugging Face repository. A view of the app asks, after the
/// window that frames it saw a press inside it, on the card at every level
/// a backend's ask raises, and the answer is the card the model installs
/// as, or null where the person declined. The window's own call is the
/// person's press in the window, so it installs with no card, and a model
/// that is there or on its way answers its card. A model installed either
/// way becomes the app's model of its kind once ready, where the app has
/// none. The install runs on a task of its own: a window that stops
/// waiting closes the card, and the task still drops the plan the Server
/// prepared.
async fn install_model(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(Named { id }): Path<Named>,
    body: Bytes,
) -> Response {
    if let Err(no) = caller.own_app(&id) {
        return no.into_response();
    }
    if apps.catalogue.record(&id).is_none() {
        return not_found(&id);
    }
    let request: ModelInstall = match serde_json::from_slice(&body) {
        Ok(request) => request,
        Err(e) => return refused(ErrorCode::Invalid, e.to_string()),
    };
    let artifact = apps.market.listed_archive(&id);
    if caller.view.is_none() {
        let installer = apps.models.clone();
        let installing = tokio::spawn(async move {
            installer
                .install_pressed(&id, &request.target, artifact)
                .await
        });
        return match installing.await {
            Ok(Ok(card)) => Json(ModelInstalled { card: Some(card) }).into_response(),
            Ok(Err(words)) => refused(ErrorCode::Refused, words),
            Err(e) => fault(e),
        };
    }
    let signal = CancellationToken::new();
    let _closes = signal.clone().drop_guard();
    let asks = apps.asks.clone();
    let installer = apps.models.clone();
    let installing = tokio::spawn(async move {
        let principal = PrincipalRef::App { id: id.clone() };
        installer
            .install(&id, &request.target, artifact, |shown| async move {
                asks.ask_outside(OutsideCard {
                    kind: AskKind::Core(CoreAskKind::ModelInstall),
                    principal: principal.clone(),
                    chain: vec![principal],
                    facts: shown.facts(),
                    options: models::InstallCard::options(),
                    deadline: None,
                    signal,
                })
                .await
                .allow
            })
            .await
    });
    match installing.await {
        Ok(Ok(card)) => Json(ModelInstalled { card }).into_response(),
        Ok(Err(words)) => refused(ErrorCode::Refused, words),
        Err(e) => fault(e),
    }
}

async fn environment(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(Named { id }): Path<Named>,
) -> Response {
    if let Err(no) = caller.own_app(&id) {
        return no.into_response();
    }
    let Some(record) = apps.catalogue.record(&id) else {
        return not_found(&id);
    };
    let environment = record.manifest.environment.as_ref();
    let mounts = apps.backends.mounts_of(&id);
    let data = mounts
        .iter()
        .find(|m| m.handle == "data")
        .map(|m| PathBuf::from(&m.path));
    let folder = tokio::task::spawn_blocking(move || data.as_deref().map_or(0, folder_bytes))
        .await
        .unwrap_or_default();
    let owner = AssetOwner {
        kind: AssetOwnerKind::App,
        id: id.clone(),
    };
    let held = match apps.assets.held_by(&owner) {
        Ok(held) => held,
        Err(e) => return fault(e.to_string()),
    };
    let answer = AppEnvironment {
        kind: environment.map_or(EnvironmentKind::Process, |e| e.kind),
        enforces: apps.catalogue.enforcement(),
        mounts,
        network: environment
            .and_then(|e| e.network.clone())
            .unwrap_or_default()
            .into_iter()
            .map(|entry| entry.0)
            .collect(),
        host: apps.backends.running(&id).map(|(host, _)| host),
        space: folder + held,
    };
    Json(answer).into_response()
}

/// The bytes of the files under a folder, its links not followed.
fn folder_bytes(folder: &std::path::Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return 0;
    };
    entries
        .flatten()
        .map(|entry| match entry.file_type() {
            Ok(kind) if kind.is_dir() => folder_bytes(&entry.path()),
            Ok(kind) if kind.is_file() => entry.metadata().map_or(0, |m| m.len()),
            _ => 0,
        })
        .sum()
}

/// The refusal of an enable whose body names no facts.
const FACTS_WORDS: &str = "facts is the list of consent facts the card showed, or null";

/// The body names the consent facts the enable card showed, the record's
/// `offered`.
async fn enable(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    if apps.catalogue.record(&id).is_none() {
        return not_found(&id);
    }
    let shown: Option<Vec<String>> = match body_of(&body).get("facts") {
        Some(Value::Null) => None,
        Some(facts) => match serde_json::from_value(facts.clone()) {
            Ok(facts) => Some(facts),
            Err(_) => return refused(ErrorCode::Invalid, FACTS_WORDS),
        },
        None => return refused(ErrorCode::Invalid, FACTS_WORDS),
    };
    match apps
        .catalogue
        .enable(&id, caller.principal, shown.as_deref())
        .await
    {
        Ok(record) => Json(record).into_response(),
        Err(e) => refused(ErrorCode::Refused, e),
    }
}

async fn disable(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
) -> Response {
    if apps.catalogue.record(&id).is_none() {
        return not_found(&id);
    }
    match apps.catalogue.disable(&id, caller.principal).await {
        Ok(record) => Json(record).into_response(),
        Err(e) => fault(e),
    }
}

async fn attach(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    if apps.catalogue.record(&id).is_none() {
        return not_found(&id);
    }
    let body = body_of(&body);
    let (Some(Value::String(app)), Some(Value::Bool(on))) = (body.get("app"), body.get("attached"))
    else {
        return refused(
            ErrorCode::Invalid,
            "app is an app id and attached is true or false",
        );
    };
    match apps.catalogue.set_attached(&id, app, *on, caller.principal) {
        Ok(record) => Json(record).into_response(),
        Err(e) => refused(ErrorCode::Refused, e),
    }
}

async fn revoke(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
) -> Response {
    if apps.catalogue.record(&id).is_none() {
        return not_found(&id);
    }
    match apps.catalogue.revoke(&id, caller.principal) {
        Ok(()) => Json(json!({ "revoked": true })).into_response(),
        Err(e) => fault(e),
    }
}

async fn remove(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
) -> Response {
    if apps.catalogue.record(&id).is_none() {
        return not_found(&id);
    }
    match apps.catalogue.remove(&id, caller.principal).await {
        Ok(()) => Json(json!({ "removed": true })).into_response(),
        Err(e) => refused(ErrorCode::Refused, e),
    }
}

async fn settings(State(apps): State<Shared>, Path(id): Path<String>) -> Response {
    answer(apps.settings.values(&id))
}

async fn set_settings(State(apps): State<Shared>, Path(id): Path<String>, body: Bytes) -> Response {
    let body = body_of(&body);
    answer(apps.settings.set(&id, &body))
}

async fn settings_tool(
    State(apps): State<Shared>,
    Path((id, tool)): Path<(String, String)>,
) -> Response {
    answer(apps.calls.settings_tool(&id, &tool).await)
}

async fn setting_options(
    State(apps): State<Shared>,
    Path((id, setting)): Path<(String, String)>,
) -> Response {
    answer(apps.calls.setting_options(&id, &setting).await)
}

async fn recommended_models(
    State(apps): State<Shared>,
    Path((id, kind)): Path<(String, String)>,
    Json(input): Json<serde_json::Map<String, serde_json::Value>>,
) -> Response {
    answer(apps.calls.recommended_models(&id, &kind, input).await)
}

async fn quick_action(
    State(apps): State<Shared>,
    Path((id, index)): Path<(String, String)>,
) -> Response {
    answer(apps.calls.quick_action(&id, &index).await)
}

#[derive(Deserialize)]
struct AppQuery {
    app: Option<String>,
}

async fn capabilities(State(apps): State<Shared>, Query(query): Query<AppQuery>) -> Response {
    match query.app.filter(|a| !a.is_empty()) {
        Some(app) => Json(apps.capabilities.entries_for(&app)).into_response(),
        None => refused(ErrorCode::Invalid, "app is required"),
    }
}

async fn capability_call(
    State(apps): State<Shared>,
    Path((app, name)): Path<(String, String)>,
    body: Bytes,
) -> Response {
    let input = match body_of(&body).get("input") {
        Some(Value::Object(input)) => input.clone(),
        _ => Map::new(),
    };
    answer(apps.calls.capability(&app, &name, input).await)
}

async fn projects(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Query(query): Query<AppQuery>,
) -> Response {
    let app = match caller.view {
        Some(view) => Some(view.app),
        None => query.app.filter(|a| !a.is_empty()),
    };
    Json(apps.projects.list(app.as_deref())).into_response()
}

async fn create_project(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let app = match body.get("app") {
        Some(Value::String(app)) if !app.is_empty() => app.clone(),
        _ => return refused(ErrorCode::Invalid, "app is required"),
    };
    let name = match body.get("name") {
        Some(Value::String(name)) if !blank(name) => toolkit::js::trim(name).to_string(),
        _ => return refused(ErrorCode::Invalid, "name is required"),
    };
    if let Err(no) = caller.own_app(&app) {
        return no.into_response();
    }
    let manifest = apps.catalogue.manifest(&app);
    let files = manifest
        .as_ref()
        .and_then(|m| m.agent.as_ref())
        .and_then(|a| a.projects)
        .unwrap_or(false);
    if !files {
        let shown = manifest.map_or_else(|| app.clone(), |m| m.name);
        return refused(
            ErrorCode::Refused,
            format!("{shown} does not file sessions into projects"),
        );
    }
    match apps.projects.create(&app, &name) {
        Ok(project) => {
            (apps.emit)(PlatformEvent::ProjectChanged);
            (StatusCode::CREATED, Json(project)).into_response()
        }
        Err(e) => refused(ErrorCode::Invalid, e),
    }
}

async fn patch_project(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(Named { id }): Path<Named>,
    body: Bytes,
) -> Response {
    let Some(project) = apps.projects.get(&id) else {
        return refused(ErrorCode::NotFound, "no such project");
    };
    if let Err(no) = caller.own_app(&project.app) {
        return no.into_response();
    }
    let body = body_of(&body);
    let name = match body.get("name") {
        None => None,
        Some(Value::String(name)) if !blank(name) => Some(toolkit::js::trim(name).to_string()),
        Some(_) => return refused(ErrorCode::Invalid, "name is a string"),
    };
    let instructions = match body.get("instructions") {
        None => None,
        Some(Value::String(text)) => Some(text.clone()),
        Some(_) => return refused(ErrorCode::Invalid, "instructions is a string"),
    };
    let rank = match body.get("rank") {
        None => None,
        Some(Value::Number(rank)) => rank.as_f64(),
        Some(_) => return refused(ErrorCode::Invalid, "rank is a number"),
    };
    let changed = (|| {
        if let Some(name) = &name {
            apps.projects.rename(&id, name)?;
        }
        if instructions.is_some() || rank.is_some() {
            return apps.projects.update(&id, instructions, rank);
        }
        apps.projects
            .get(&id)
            .ok_or_else(|| "no such project".to_string())
    })();
    match changed {
        Ok(project) => {
            (apps.emit)(PlatformEvent::ProjectChanged);
            Json(project).into_response()
        }
        Err(e) => refused(ErrorCode::Invalid, e),
    }
}

/// A deleted project's conversations stay, filed under no project.
async fn delete_project(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(Named { id }): Path<Named>,
) -> Response {
    let Some(project) = apps.projects.get(&id) else {
        return refused(ErrorCode::NotFound, "no such project");
    };
    if let Err(no) = caller.own_app(&project.app) {
        return no.into_response();
    }
    let members = match apps
        .store
        .list_all(Some(project.app.clone()), SpawnedBy::None)
    {
        Ok(all) => all,
        Err(e) => return fault(e.to_string()),
    };
    for session in members
        .into_iter()
        .filter(|s| s.project.as_deref() == Some(id.as_str()))
    {
        let entry = apps.store.append(
            &session.id,
            EntryBody::SessionFiling {
                project: None,
                pinned: session.pinned,
                archived: session.archived,
                rank: session.rank,
            },
            AppendOptions {
                by: caller.principal.clone(),
                origin: caller.origin(),
                fsync: false,
            },
        );
        match entry {
            Ok(entry) => (apps.emit)(PlatformEvent::Entry {
                entry: Box::new(entry),
            }),
            Err(e) => return fault(e.to_string()),
        }
        (apps.emit)(PlatformEvent::SessionChanged {
            session: session.id.clone(),
        });
    }
    if let Err(e) = apps.projects.delete(&id) {
        return fault(e);
    }
    (apps.emit)(PlatformEvent::ProjectChanged);
    Json(json!({ "deleted": true })).into_response()
}

async fn readers(State(apps): State<Shared>) -> Response {
    Json(apps.readers.claims(apps.backends.as_ref())).into_response()
}

/// A claim a promote or a demote names: an app and an extension with its
/// dot.
fn claim(body: &Bytes) -> Result<(String, String), Refusal> {
    let body = body_of(body);
    let app = match body.get("app") {
        Some(Value::String(app)) if !app.is_empty() => app.clone(),
        _ => return Err(Refusal::new(ErrorCode::Invalid, "app is required")),
    };
    match body.get("extension") {
        Some(Value::String(extension)) if extension.starts_with('.') => {
            Ok((app, extension.clone()))
        }
        _ => Err(Refusal::new(
            ErrorCode::Invalid,
            "extension is required, with its dot",
        )),
    }
}

async fn promote(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let (app, extension) = match claim(&body) {
        Ok(claim) => claim,
        Err(e) => return e.into_response(),
    };
    match apps.readers.promote(&app, &extension, caller.principal) {
        Ok(()) => Json(json!({ "promoted": true })).into_response(),
        Err(e) => refused(ErrorCode::Invalid, e),
    }
}

async fn demote(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let (app, extension) = match claim(&body) {
        Ok(claim) => claim,
        Err(e) => return e.into_response(),
    };
    match apps.readers.demote(&app, &extension, caller.principal) {
        Ok(()) => Json(json!({ "promoted": false })).into_response(),
        Err(e) => fault(e),
    }
}

async fn market(State(apps): State<Shared>) -> Response {
    Json(apps.market.list()).into_response()
}

async fn refresh(State(apps): State<Shared>) -> Response {
    match apps.market.refresh().await {
        Ok(answer) => Json(answer).into_response(),
        Err(e) => refused(ErrorCode::Refused, e),
    }
}

/// `enable: false` lands the package without enabling it: the install a
/// person accepted from an agent's suggestion, whose facts they have not
/// seen, waits on its enable card. The install runs to its end on its own,
/// also when the request that started it is gone.
async fn install(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let recommends: Vec<String> = match body.get("recommends") {
        Some(Value::Array(ids)) => ids
            .iter()
            .filter_map(|r| r.as_str().map(String::from))
            .collect(),
        _ => Vec::new(),
    };
    let enable = body.get("enable") != Some(&Value::Bool(false));
    let market = apps.market.clone();
    let installing = tokio::spawn(async move {
        market
            .install(&id, caller.principal, &recommends, enable)
            .await
    });
    match installing.await {
        Ok(Ok(())) => Json(json!({ "installed": true })).into_response(),
        Ok(Err(e)) if e == "market.busy" => refused(ErrorCode::Busy, e),
        Ok(Err(e)) => refused(ErrorCode::Refused, e),
        Err(e) => fault(e.to_string()),
    }
}

#[derive(Deserialize)]
struct MentionQuery {
    q: Option<String>,
}

async fn mentions(State(apps): State<Shared>, Query(query): Query<MentionQuery>) -> Response {
    Json(apps.calls.mentions(&query.q.unwrap_or_default()).await).into_response()
}

async fn open(State(apps): State<Shared>, body: Bytes) -> Response {
    let body = body_of(&body);
    answer(apps.opens.open(&body))
}

async fn link(State(apps): State<Shared>, body: Bytes) -> Response {
    let body = body_of(&body);
    answer(apps.opens.link(&body))
}

async fn picked(State(apps): State<Shared>, body: Bytes) -> Response {
    let body = body_of(&body);
    answer(apps.opens.picked(&body))
}

async fn system(State(apps): State<Shared>, body: Bytes) -> Response {
    let body = body_of(&body);
    answer(apps.opens.system(&body))
}

/// `POST /opens/hand`: a view hands another app a file or an asset its
/// own app holds, to open in a view surface of that app.
async fn hand(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    answer(planned(&apps, &caller, &body).and_then(|plan| apps.hands.make(plan)))
}

/// `POST /opens/hand/check`: what `POST /opens/hand` would open, with
/// nothing handed, so the window opens the surface before the hand-off
/// is made.
async fn hand_check(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    answer(planned(&apps, &caller, &body).map(|plan| plan.opened))
}

/// The hand-off a view's request plans, from its own app.
fn planned(apps: &Apps, caller: &Caller, body: &[u8]) -> Result<Plan, Refusal> {
    let Some(view) = &caller.view else {
        return Err(Refusal::new(
            ErrorCode::Scope,
            "a view hands a file or an asset of its own app",
        ));
    };
    let request: HandRequest = serde_json::from_slice(body).map_err(|_| {
        Refusal::new(
            ErrorCode::Invalid,
            "the body is { app, surface?, file?, asset? }",
        )
    })?;
    let handed = match (&request.file, &request.asset) {
        (Some(file), None) if std::path::Path::new(file).is_absolute() => {
            Handed::File(std::path::Path::new(file))
        }
        (None, Some(asset)) => Handed::Asset(asset),
        _ => {
            return Err(Refusal::new(
                ErrorCode::Invalid,
                "a hand-off names a file by its absolute path, or an asset",
            ));
        }
    };
    apps.hands.plan(
        &view.app,
        &request.app,
        request.surface.as_deref(),
        handed,
        &apps.backends.mounts_of(&view.app),
    )
}

/// `POST /opens/asset`: the person opens an asset in an app whose view
/// opens its kind.
async fn open_asset(
    State(apps): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    if caller.view.is_some() {
        return refused(
            ErrorCode::Scope,
            "a view hands an asset with POST /opens/hand",
        );
    }
    match serde_json::from_slice::<AssetOpen>(&body) {
        Ok(open) => answer(apps.hands.asset(&open.asset, &open.name, &open.app)),
        Err(_) => refused(ErrorCode::Invalid, "the body is { asset, app, name }"),
    }
}

/// A file of the kit with its type and a tag of its content, checked again
/// on every use; a request that already holds the tag is answered 304.
fn tagged(bytes: Vec<u8>, name: &str, asked: &HeaderMap) -> Response {
    let digest = hex(&Sha256::digest(&bytes));
    let etag = format!("\"{}\"", &digest[..32]);
    if asked
        .get(header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        == Some(etag.as_str())
    {
        return StatusCode::NOT_MODIFIED.into_response();
    }
    let mut response = (StatusCode::OK, bytes).into_response();
    let headers = response.headers_mut();
    if let Ok(kind) = HeaderValue::from_str(toolkit::kinds::media_type_of(name)) {
        headers.insert(header::CONTENT_TYPE, kind);
    }
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    if let Ok(tag) = HeaderValue::from_str(&etag) {
        headers.insert(header::ETAG, tag);
    }
    response
}

/// The fixed names an app's package serves: its icons and the files under
/// `assets`, streamed from the disk with byte ranges and the conditional
/// requests a cache makes, so a large sound or picture plays and seeks
/// without being read whole. A cache asks again at every load, as the
/// file under a name changes whenever the package does.
async fn file(
    State(catalogue): State<Arc<Catalogue>>,
    Path((id, name)): Path<(String, String)>,
    request: Request,
) -> Response {
    let dir = crate::manifest::is_app_id(&id)
        .then(|| catalogue.dir_of(&id))
        .flatten();
    let Some(dir) = dir else {
        return refused(ErrorCode::NotFound, "no such app");
    };
    let allowed = name == "icon.svg" || name == "icon.png" || name.starts_with("assets/");
    let path = allowed.then(|| path_under(&dir, &name)).flatten();
    let Some(path) = path else {
        return refused(ErrorCode::NotFound, "no such file");
    };
    match ServeFile::new(path).try_call(request).await {
        Ok(served) => {
            let mut response = served.map(Body::new);
            response
                .headers_mut()
                .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
            response
        }
        Err(e) => fault(e.to_string()),
    }
}

/// The kit a view loads: the design system's sheets, fonts and marks, and
/// the MCP Apps SDK's browser build.
async fn kit_file(
    State(kit): State<Arc<PathBuf>>,
    Path(name): Path<String>,
    headers: HeaderMap,
) -> Response {
    let served = name.ends_with(".css")
        || name.ends_with(".woff2")
        || name.ends_with(".svg")
        || name == "mcp-apps.js";
    let bytes = served.then(|| file_under(&kit, &name)).flatten();
    let Some(bytes) = bytes else {
        return refused(ErrorCode::NotFound, "no such file");
    };
    tagged(bytes, &name, &headers)
}

/// A file under a folder, resolved and confined; none for one outside.
pub fn file_under(root: &std::path::Path, name: &str) -> Option<Vec<u8>> {
    std::fs::read(path_under(root, name)?).ok()
}

/// The path of a file under a folder, resolved and confined; none for one
/// outside, by its name or by a link it leads through.
pub fn path_under(root: &std::path::Path, name: &str) -> Option<PathBuf> {
    if name.contains("..") || name.contains('\0') {
        return None;
    }
    let base = dunce::canonicalize(root).ok()?;
    let target = dunce::canonicalize(base.join(name)).ok()?;
    toolkit::paths::is_inside(&target, &base).then_some(target)
}
