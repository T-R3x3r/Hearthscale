//! The two planes. The contract plane — served on loopback and to granted
//! iroh peers — reads the catalogue, its publishers' pictures and the
//! public Hugging Face repositories the runtimes here run, and uses
//! models. The local plane changes the host: engines, loads, pulls,
//! settings, grants, knocks, and reads Hugging Face with the person's own
//! token on loopback. Its management routes are also served over iroh to
//! the peers that manage this Server; the routes that act on this computer
//! stay loopback.

use std::collections::{HashMap, HashSet};
use std::convert::Infallible;

use axum::body::Body;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use serde_json::{json, Map, Value};

use crate::contract::{
    ControlEvent, HelloRequest, HelloResponse, InferenceError, InferenceErrorBody, CONTRACT_VERSION,
};
use crate::events::LocalEvent;
use crate::fail::fail;
use crate::huggingface::Reach;
use crate::load::LoadConfig;
use crate::state::SharedState;

/// The granted peer a contract-plane request arrived from, put on the
/// request by the iroh transport. A request without one came over
/// loopback, where the principal is this machine's platform.
#[derive(Clone)]
pub struct Peer(pub String);

/// The largest JSON body a route of the contract plane reads, axum's own
/// limit: a media job's files arrive before it as uploads.
const MAX_REQUEST_BYTES: usize = 2 * 1024 * 1024;

/// The largest body of a chat request, which carries its pictures inline
/// in base64 as OpenAI's and Anthropic's forms do: the 50 MB of pictures
/// and text one request to OpenAI's chat completions holds.
const MAX_CHAT_BYTES: usize = 50 * 1024 * 1024;

/// The most a route's JSON body holds, and the words that refuse a larger
/// one.
pub(crate) fn body_limit(path: &str) -> (usize, String) {
    let mib = |bytes: usize| bytes / (1024 * 1024);
    if let Some(route) = ChatRoute::at(path) {
        (
            MAX_CHAT_BYTES,
            format!(
                "The request is larger than the Server reads: {}, its pictures in base64 among it, holds at most {} MiB.",
                route.body,
                mib(MAX_CHAT_BYTES)
            ),
        )
    } else {
        (
            MAX_REQUEST_BYTES,
            format!(
                "The request is larger than the Server reads: its body holds at most {} MiB, and a job's files go first as uploads.",
                mib(MAX_REQUEST_BYTES)
            ),
        )
    }
}

/// How long a chat that the router answered with a server error waits to
/// learn whether the model's process ended.
const ENDED_WITHIN: std::time::Duration = std::time::Duration::from_secs(2);

/// The room for a chat answer whose request names no length, in tokens,
/// beside a prompt that a model is loaded again to hold.
const ANSWER_ROOM: u32 = 4096;

/// llama.cpp's words for requests that filled the context its slots share.
const SHARED_OVERFLOW: &str = "Context size has been exceeded.";

/// Who asked, for the surfaces list.
pub(crate) fn principal_of(peer: &Option<axum::Extension<Peer>>) -> (&str, &'static str) {
    match peer {
        Some(axum::Extension(peer)) => (peer.0.as_str(), "peer"),
        None => ("loopback", "platform"),
    }
}

pub fn router(state: SharedState) -> Router {
    Router::new()
        .route("/hello", post(hello))
        .route("/control/models", get(control_models))
        .route(
            "/control/models/{publisher}/{model}/warm",
            post(control_model_warm),
        )
        .route("/control/events", get(control_events))
        .route("/control/health", get(health))
        .route("/control/endpoint", get(endpoint_info))
        .route("/v1/models", get(v1_models))
        .merge(ChatRoute::router())
        .route("/v1/images/generations", post(images))
        .route("/v1/videos/generations", post(videos))
        .route("/v1/publishers/{owner}/picture", get(publisher_picture))
        .route("/control/uploads", post(crate::uploads::upload))
        .route("/control/uploads/{id}", delete(crate::uploads::delete))
        .route("/control/renders", get(render_list).post(render_submit))
        .route("/control/renders/{job_id}", get(render_status))
        .route(
            "/control/renders/{job_id}/outputs/{index}",
            get(render_output),
        )
        .route("/control/renders/{job_id}/preview", get(render_preview))
        .route("/control/renders/{job_id}/cancel", post(render_cancel))
        .route("/control/plans", get(control_plans))
        .route("/control/plans/prepare", post(control_plans_prepare))
        .route(
            "/control/plans/{digest}",
            get(control_plan).delete(control_plan_discard),
        )
        .route("/control/plans/{digest}/submit", post(control_plan_submit))
        .route("/control/plans/{digest}/cancel", post(control_plan_cancel))
        .route("/control/discover", get(public_discover))
        .route(
            "/control/discover/{owner}/{repo}",
            get(public_discover_repo),
        )
        .merge(crate::audio::router())
        .merge(crate::streams::router())
        .merge(crate::tokens::router())
        .merge(crate::vectors::router())
        .layer(axum::middleware::from_fn(crate::diagnostics::audit))
        .with_state(state)
}

/// Served over iroh too, so only to a peer that manages this Server.
pub fn manage_router(state: SharedState) -> Router {
    Router::new()
        .route("/local/host", get(host))
        .route("/local/logs", get(local_logs).delete(local_logs_clear))
        .route("/local/survey", get(local_survey))
        .route("/local/engines", get(local_engines))
        .route("/local/engines/install", post(local_engines_install))
        .route("/local/engines/refresh", post(local_engines_refresh))
        .route("/local/engines/update", post(local_engines_update))
        .route("/local/engines/cancel", post(local_engines_cancel))
        .route("/local/engines/updates", get(local_engines_updates))
        .route(
            "/local/engines/updates/seen",
            post(local_engines_updates_seen),
        )
        .route("/local/engines/remove", post(local_engines_remove))
        .route("/local/engines/forks", post(local_engines_fork_add))
        .route(
            "/local/engines/forks/{engine}/{owner}/{name}",
            delete(local_engines_fork_remove),
        )
        .route("/local/plans", get(local_plans))
        .route("/local/plans/prepare", post(local_plans_prepare))
        .route("/local/plans/{digest}/approve", post(local_plans_approve))
        .route("/local/plans/{digest}/cancel", post(local_plans_cancel))
        .route("/local/plans/{digest}/deny", post(local_plans_deny))
        .route("/local/plans/{digest}", delete(local_plans_discard))
        .route("/local/renders", get(local_renders))
        .route("/local/renders/{job_id}/cancel", post(local_render_cancel))
        .route("/local/models/load", post(local_models_load))
        .route("/local/models/installed", get(local_models_installed))
        .route("/local/models/unload", post(local_models_unload))
        .route("/local/models/pull", post(local_models_pull))
        .route("/local/models/cancel", post(local_models_cancel))
        .route(
            "/local/models/folder",
            get(local_models_folder).post(local_models_folder_change),
        )
        .route(
            "/local/models/{publisher}/{model}",
            delete(local_models_delete),
        )
        .route("/local/models/estimate", post(local_models_estimate))
        .route(
            "/local/models/{publisher}/{model}/settings",
            get(local_model_settings)
                .put(local_model_settings_put)
                .delete(local_model_settings_reset),
        )
        .route(
            "/local/models/{publisher}/{model}/pin",
            post(local_models_pin),
        )
        .route(
            "/local/models/recommendations",
            post(local_models_recommendations),
        )
        .route("/local/discover", get(local_discover))
        .route("/local/model-packs", get(local_model_packs))
        .route("/local/model-packs/pull", post(local_model_pack_pull))
        .route("/local/discover/{owner}/{repo}", get(local_discover_repo))
        .route("/local/discover/{owner}/{repo}/related", get(local_related))
        .route(
            "/local/discover/{owner}/{repo}/files",
            get(local_companion_files),
        )
        .route(
            "/local/discover/{owner}/{repo}/readme",
            get(local_discover_readme),
        )
        .route(
            "/local/hf-token",
            get(local_hf_token_stored).post(local_hf_token),
        )
        .route("/local/surfaces", get(local_surfaces))
        .route("/local/memory", get(local_memory))
        .route("/local/telemetry", get(local_telemetry))
        .route("/local/telemetry/sharing", put(local_telemetry_sharing))
        .route(
            "/local/settings",
            get(local_settings).patch(local_settings_patch),
        )
        .route("/local/knocks", get(local_knocks))
        .route("/local/knocks/{endpoint_id}", post(local_knock_answer))
        .route("/local/events", get(local_events))
        .route("/local/grants/{endpoint_id}/manage", put(local_manager))
        .route("/local/revoke", post(local_revoke))
        .route("/local/manage", get(local_manage))
        .route("/local/server-update", get(local_server_update))
        .route(
            "/local/server-update/check",
            post(local_server_update_check),
        )
        .route(
            "/local/server-update/install",
            post(local_server_update_install),
        )
        .route("/local/restart", post(local_restart))
        .route("/local/account", get(local_account))
        .route("/local/directory", get(local_directory))
        .route_layer(axum::middleware::from_fn_with_state(
            state.clone(),
            require_manager,
        ))
        .layer(axum::middleware::from_fn(crate::diagnostics::audit))
        .with_state(state)
}

/// Loopback only.
pub fn local_router(state: SharedState) -> Router {
    manage_router(state.clone()).merge(
        Router::new()
            .route("/local/logs/open", post(local_logs_open))
            .route("/local/models/import", post(local_models_import))
            .route("/local/models/elsewhere", get(local_models_elsewhere))
            .route("/local/models/link", post(local_models_link))
            .route(
                "/local/models/folder/check",
                post(local_models_folder_check),
            )
            .route("/local/open", post(local_open))
            .route(
                "/local/telemetry/installation",
                put(local_telemetry_installation),
            )
            .route("/local/appearance", get(local_appearance))
            .route("/local/peers", get(local_peers))
            .route("/local/quit", post(local_quit))
            .route("/local/link", post(local_link))
            .route(
                "/local/link/companion",
                post(local_link_companion).delete(local_link_companion_end),
            )
            .route("/local/link/approve", post(local_link_approve))
            .route("/local/unlink", post(local_unlink))
            .layer(axum::middleware::from_fn(crate::diagnostics::audit))
            .with_state(state),
    )
}

async fn require_manager(
    State(state): State<SharedState>,
    req: axum::extract::Request,
    next: axum::middleware::Next,
) -> Response {
    let refused = req
        .extensions()
        .get::<Peer>()
        .is_some_and(|peer| !crate::link::manages(&state, &peer.0));
    if refused {
        return error(
            StatusCode::FORBIDDEN,
            fail("not_approved", "This device cannot manage this Server."),
        );
    }
    next.run(req).await
}

fn here_only(peer: &Option<axum::Extension<Peer>>, words: &str) -> Option<Response> {
    peer.as_ref().map(|_| {
        error(
            StatusCode::FORBIDDEN,
            fail("not_approved", words.to_owned()),
        )
    })
}

fn reach_of(peer: &Option<axum::Extension<Peer>>) -> Reach {
    match peer {
        Some(_) => Reach::Public,
        None => Reach::Person,
    }
}

fn owner_chose(state: &SharedState, spec: &crate::engines::EngineSpec) -> bool {
    crate::engines::Engines::upstreams()
        .get(&spec.engine)
        .is_none_or(|upstream| *upstream == spec.repo)
        || state
            .engines
            .lock()
            .unwrap()
            .forks
            .get(&spec.engine)
            .is_some_and(|forks| forks.contains(&spec.repo))
}

fn source_here_only(
    state: &SharedState,
    peer: &Option<axum::Extension<Peer>>,
    spec: &crate::engines::EngineSpec,
) -> Option<Response> {
    if owner_chose(state, spec) {
        return None;
    }
    here_only(
        peer,
        &format!(
            "Only the Server's own device can install a runtime from {}.",
            spec.repo
        ),
    )
}

async fn local_manage() -> Response {
    StatusCode::NO_CONTENT.into_response()
}

async fn local_server_update(State(state): State<SharedState>) -> Response {
    Json(state.server_update.shown()).into_response()
}

async fn local_server_update_check(State(state): State<SharedState>) -> Response {
    match crate::server_update::check(&state).await {
        Ok(()) => Json(state.server_update.shown()).into_response(),
        Err(e) => error(StatusCode::BAD_GATEWAY, e),
    }
}

async fn local_server_update_install(State(state): State<SharedState>) -> Response {
    match crate::server_update::install(&state) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::CONFLICT, e),
    }
}

async fn local_restart(State(state): State<SharedState>) -> Response {
    if state.server_update.shown().installing.is_some() {
        return error(
            StatusCode::CONFLICT,
            fail("invalid_request", "The Server is installing an update."),
        );
    }
    state
        .restart
        .lock()
        .unwrap()
        .get_or_insert(crate::state::Restart::Again);
    state.ask_quit();
    StatusCode::NO_CONTENT.into_response()
}

async fn hello(
    State(state): State<SharedState>,
    Json(req): Json<HelloRequest>,
) -> Json<HelloResponse> {
    let outdated = (req.contract_version.split('.').next() != CONTRACT_VERSION.split('.').next())
        .then(|| {
            format!(
                "contract {} is not {}; update this requester",
                req.contract_version, CONTRACT_VERSION
            )
        });
    Json(HelloResponse {
        contract_version: CONTRACT_VERSION.to_owned(),
        outdated,
        server_id: state.telemetry.server_id(),
    })
}

async fn control_models(State(state): State<SharedState>) -> Response {
    Json(state.catalog_document().await).into_response()
}

/// What a warm-up states of the request it comes before.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct WarmRequest {
    /// The least context the request will need, as a chat request's
    /// `context_tokens` states it.
    context_tokens: Option<u32>,
}

/// Loads a model as a chat request would, and keeps it no longer than one:
/// a requester asks while the person writes, so the load runs before the
/// message is sent, with the context the body says the message will need.
/// Answers at once; the load shows on `/control/events`, and a load that
/// fails records why in the catalogue.
async fn control_model_warm(
    State(state): State<SharedState>,
    axum::extract::Path((publisher, model)): axum::extract::Path<(String, String)>,
    body: Option<Json<WarmRequest>>,
) -> Response {
    let id = format!("{publisher}/{model}");
    if state.model(&id).is_none() {
        return error(
            StatusCode::NOT_FOUND,
            fail("model_unknown", format!("no model named {id}")),
        );
    }
    let least = body.and_then(|Json(warm)| warm.context_tokens);
    tokio::spawn(async move {
        if let Err(e) = state
            .serve(&id, crate::state::Asked { least, wish: None })
            .await
        {
            tracing::warn!("warming {id}: {e:#}");
        }
    });
    StatusCode::ACCEPTED.into_response()
}

/// The picture of a Hugging Face user or organisation, the owner a
/// model's `identity.repository` names first, as `publisher_pictures`
/// keeps it.
async fn publisher_picture(
    State(state): State<SharedState>,
    axum::extract::Path(owner): axum::extract::Path<String>,
) -> Response {
    picture_of(&state, &owner).await
}

/// A publisher's picture as an answer, for every listener that serves one.
pub(crate) async fn picture_of(state: &SharedState, owner: &str) -> Response {
    if !crate::model_identity::valid_name(owner) {
        return error(
            StatusCode::BAD_REQUEST,
            fail(
                "invalid_request",
                format!("{owner:?} is not the name of a Hugging Face user or organisation."),
            ),
        );
    }
    match crate::publisher_pictures::picture(&state.http, owner).await {
        Some(picture) => (
            [
                (axum::http::header::CONTENT_TYPE, picture.media_type),
                (
                    axum::http::header::CACHE_CONTROL,
                    "max-age=86400".to_owned(),
                ),
            ],
            picture.bytes,
        )
            .into_response(),
        None => error(
            StatusCode::NOT_FOUND,
            fail(
                "invalid_request",
                format!("No picture is known for the publisher {owner}."),
            ),
        ),
    }
}

/// One SSE frame per broadcast event the reader admits; a subscriber that
/// falls behind misses frames and refetches the document.
fn sse_of<T: serde::Serialize + Clone + Send + 'static>(
    rx: tokio::sync::broadcast::Receiver<T>,
    admits: impl Fn(&T) -> bool + Send + 'static,
    open: impl Fn() -> bool + Send + 'static,
) -> Response {
    let stream =
        futures_util::stream::unfold((rx, admits, open), |(mut rx, admits, open)| async move {
            loop {
                let received = rx.recv().await;
                if !open() {
                    return None;
                }
                match received {
                    Ok(event) if admits(&event) => {
                        let data = serde_json::to_string(&event).expect("event serialises");
                        return Some((
                            Ok::<Event, Infallible>(Event::default().data(data)),
                            (rx, admits, open),
                        ));
                    }
                    Ok(_) | Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(tokio::sync::broadcast::error::RecvError::Closed) => return None,
                }
            }
        });
    Sse::new(stream)
        .keep_alive(KeepAlive::default())
        .into_response()
}

/// The contract stream. A plan's frame and a render job's reach the
/// requester that made the plan or asked for the job and nobody else, so
/// a peer learns nothing of another's work.
async fn control_events(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
) -> Response {
    let principal = principal_of(&peer).0.to_owned();
    sse_of(
        state.events.control.subscribe(),
        move |event| match event {
            ControlEvent::PlanChanged { requester, .. }
            | ControlEvent::RenderProgress { requester, .. } => *requester == principal,
            _ => true,
        },
        || true,
    )
}

async fn local_events(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
) -> Response {
    let rx = state.events.local.subscribe();
    sse_of(
        rx,
        |_| true,
        move || {
            peer.as_ref()
                .is_none_or(|peer| crate::link::manages(&state, &peer.0 .0))
        },
    )
}

// ---- Plans on the contract plane: a requester's own, by the channel ----

async fn control_plans(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
) -> Response {
    let requester = principal_of(&peer).0;
    Json(json!({ "plans": crate::plans::list_for(&state, requester) })).into_response()
}

/// Prepares a plan for the caller, who is the requester the channel
/// names. Nothing is installed by this: a plan is committed on loopback by
/// the local administrator, and from another computer by this Server's
/// own window once it is submitted.
async fn control_plans_prepare(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(req): Json<PrepareRequest>,
) -> Response {
    let requester = principal_of(&peer).0.to_owned();
    prepare_plan(&state, &requester, reach_of(&peer), req).await
}

async fn control_plan(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(digest): axum::extract::Path<String>,
) -> Response {
    match crate::plans::owned(&state, principal_of(&peer).0, &digest) {
        Ok(plan) => Json(plan).into_response(),
        Err(e) => refuse(e),
    }
}

async fn control_plan_submit(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(digest): axum::extract::Path<String>,
) -> Response {
    match crate::plans::submit(&state, principal_of(&peer).0, &digest) {
        Ok(plan) => Json(plan).into_response(),
        Err(e) => refuse(e),
    }
}

async fn control_plan_cancel(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(digest): axum::extract::Path<String>,
) -> Response {
    match crate::plans::cancel(&state, &digest, Some(principal_of(&peer).0)) {
        Ok(plan) => Json(plan).into_response(),
        Err(e) => refuse(e),
    }
}

async fn control_plan_discard(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(digest): axum::extract::Path<String>,
) -> Response {
    match crate::plans::discard(&state, &digest, Some(principal_of(&peer).0)) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => refuse(e),
    }
}

async fn health(State(state): State<SharedState>) -> Response {
    Json(state.health().await).into_response()
}

async fn endpoint_info(State(state): State<SharedState>) -> Response {
    Json(json!({ "endpointId": state.endpoint_id.to_string() })).into_response()
}

#[derive(serde::Deserialize)]
struct ModelRef {
    id: String,
}

#[derive(serde::Deserialize)]
struct LoadRequest {
    id: String,
    #[serde(default)]
    config: LoadConfig,
}

/// The model files installed independently of runtime availability, the
/// imported rows, and the rows that run another app's file in place.
async fn local_models_installed(State(state): State<SharedState>) -> Response {
    let models = state.models();
    let ids = |keep: fn(&crate::library::ModelRecord) -> bool| -> Vec<&str> {
        models
            .iter()
            .filter(|model| keep(model))
            .map(|model| model.id.as_str())
            .collect()
    };
    Json(json!({
        "ids": ids(crate::library::present),
        "pendingIds": state.pending_download_ids(),
        "importIds": ids(|model| model.source.kind == "local"),
        "linkedIds": ids(crate::elsewhere::linked),
    }))
    .into_response()
}

/// The model an import writes into the library.
#[derive(serde::Serialize, serde::Deserialize)]
pub struct Imported {
    pub id: String,
}

async fn local_models_import(
    State(state): State<SharedState>,
    Json(request): Json<crate::local_import::Request>,
) -> Response {
    let (model, sources) =
        match tokio::task::spawn_blocking(move || crate::local_import::prepare(request)).await {
            Ok(Ok(prepared)) => prepared,
            Ok(Err(e)) => return error(StatusCode::BAD_REQUEST, e),
            Err(e) => return error(StatusCode::INTERNAL_SERVER_ERROR, e.into()),
        };
    let id = model.id.clone();
    match state.import(model, sources).await {
        Ok(()) => (StatusCode::ACCEPTED, Json(Imported { id })).into_response(),
        Err(e) => refuse(e),
    }
}

/// The language models other apps keep on this computer.
async fn local_models_elsewhere(State(state): State<SharedState>) -> Response {
    match tokio::task::spawn_blocking(move || crate::elsewhere::found(&state.models())).await {
        Ok(Ok(found)) => Json(found).into_response(),
        Ok(Err(e)) => error(StatusCode::INTERNAL_SERVER_ERROR, e),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e.into()),
    }
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct LinkRequest {
    path: std::path::PathBuf,
}

/// Adds a model another app keeps to the library, run where it lies.
async fn local_models_link(
    State(state): State<SharedState>,
    Json(request): Json<LinkRequest>,
) -> Response {
    match tokio::task::spawn_blocking(move || state.link(&request.path)).await {
        Ok(Ok(record)) => (StatusCode::CREATED, Json(Imported { id: record.id })).into_response(),
        Ok(Err(e)) => error(StatusCode::BAD_REQUEST, e),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e.into()),
    }
}

/// Loads and pins a model, returning the effective configuration.
async fn local_models_load(
    State(state): State<SharedState>,
    Json(req): Json<LoadRequest>,
) -> Response {
    match state
        .ensure_loaded(&req.id, Some(&req.config), crate::state::Asked::default())
        .await
    {
        Ok((resolved, lease)) => {
            let _plan = state.residency.lock().await;
            let pinned = state.set_pinned(&req.id, true);
            drop(lease);
            match pinned {
                Ok(()) => Json(resolved).into_response(),
                Err(e) => refuse(e),
            }
        }
        Err(e) => refuse(e),
    }
}

/// A model's settings as a route answers them, with the graphics devices its
/// runtime names.
async fn settings_answer(
    state: &SharedState,
    id: &str,
    document: anyhow::Result<crate::model_settings::ModelSettingsDocument>,
) -> Response {
    match document {
        Ok(mut document) => {
            if let Some(model) = state.model(id) {
                document.hardware = crate::transcribe_host::devices_of(state, &model).await;
            }
            Json(document).into_response()
        }
        Err(e) => refuse(e),
    }
}

/// Model overrides with their inherited and currently loaded settings.
async fn local_model_settings(
    State(state): State<SharedState>,
    axum::extract::Path((publisher, model)): axum::extract::Path<(String, String)>,
) -> Response {
    let id = format!("{publisher}/{model}");
    settings_answer(&state, &id, state.settings_document(&id)).await
}

/// Replaces the model's overrides after validating their effective values.
async fn local_model_settings_put(
    State(state): State<SharedState>,
    axum::extract::Path((publisher, model)): axum::extract::Path<(String, String)>,
    Json(config): Json<crate::model_settings::ModelSettings>,
) -> Response {
    let id = format!("{publisher}/{model}");
    let document = {
        let _plan = state.residency.lock().await;
        state.set_model_settings(&id, config)
    };
    settings_answer(&state, &id, document).await
}

async fn local_model_settings_reset(
    State(state): State<SharedState>,
    axum::extract::Path((publisher, model)): axum::extract::Path<(String, String)>,
) -> Response {
    let id = format!("{publisher}/{model}");
    let document = {
        let _plan = state.residency.lock().await;
        state.set_model_settings(&id, Default::default())
    };
    settings_answer(&state, &id, document).await
}

#[derive(serde::Deserialize)]
struct PinRequest {
    pinned: bool,
}

/// Pins a model resident, or lets the sweeper have it again.
async fn local_models_pin(
    State(state): State<SharedState>,
    axum::extract::Path((publisher, model)): axum::extract::Path<(String, String)>,
    Json(req): Json<PinRequest>,
) -> Response {
    let _plan = state.residency.lock().await;
    match state.set_pinned(&format!("{publisher}/{model}"), req.pinned) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct UnloadRequest {
    id: String,
}

async fn local_models_unload(
    State(state): State<SharedState>,
    Json(req): Json<UnloadRequest>,
) -> Response {
    match state.unload(&req.id).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct PullRequest {
    catalogue: Option<String>,
    hf: Option<HuggingFaceRef>,
    /// The newer files the recommendation names, over the record on disk.
    #[serde(default)]
    update: bool,
}

#[derive(serde::Deserialize)]
struct HuggingFaceRef {
    repo: String,
    file: String,
    projector: Option<String>,
    #[serde(default)]
    companions: Vec<crate::huggingface::Companion>,
}

/// The model a pull or a plan names: a row of this Server's catalogue, a
/// packed row with its archive, or a Hugging Face file.
#[allow(clippy::result_large_err)]
async fn requested_model(
    state: &SharedState,
    reach: Reach,
    catalogue: Option<String>,
    hf: Option<HuggingFaceRef>,
) -> Result<crate::library::ModelRecord, Response> {
    let model = match (catalogue, hf) {
        (Some(id), None) => state.model(&id).ok_or_else(|| {
            error(
                StatusCode::NOT_FOUND,
                fail("model_unknown", format!("no model named {id}")),
            )
        })?,
        (None, Some(hf)) => crate::huggingface::record(
            &state.http,
            reach,
            &hf.repo,
            &hf.file,
            hf.projector.as_deref(),
            &hf.companions,
            pipelines(state).as_deref(),
            &state.models(),
            &state.recommended.usual_parts(),
        )
        .await
        .map_err(refuse)?,
        _ => {
            return Err(error(
                StatusCode::BAD_REQUEST,
                fail(
                    "model_unknown",
                    "a request names a catalogue row or a Hugging Face file",
                ),
            ))
        }
    };
    if model.source.kind == "github-release"
        && !model.files.iter().any(|file| file.part == "archive")
    {
        return crate::model_packs::record(&state.http, &model.id)
            .await
            .map_err(refuse);
    }
    Ok(model)
}

/// Starts downloading a catalogue row or a Hugging Face file. Answers the
/// row the catalogue document carries, as soon as the task is spawned;
/// progress rides the residency frame. Every file requires a published
/// checksum and enough free disk space before its download starts.
async fn local_models_pull(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(req): Json<PullRequest>,
) -> Response {
    if req.update {
        let offer = req
            .catalogue
            .as_deref()
            .and_then(|id| state.recommended.offer(id));
        return match offer {
            Some(model) => start_model_pull(&state, model).await,
            None => error(
                StatusCode::NOT_FOUND,
                fail(
                    "model_unknown",
                    "no recommendation names newer files for this model",
                ),
            ),
        };
    }
    match requested_model(&state, reach_of(&peer), req.catalogue, req.hf).await {
        Ok(model) => start_model_pull(&state, model).await,
        Err(refused) => refused,
    }
}

/// Asks Hearthscale's api again now, and answers what this Server holds once
/// the first install has settled. The document states a failed question in
/// words.
async fn local_models_recommendations(State(state): State<SharedState>) -> Response {
    crate::recommend::ask(&state).await;
    Json(state.recommended.document()).into_response()
}

async fn local_model_packs(State(state): State<SharedState>) -> Response {
    match crate::model_packs::list(&state.http).await {
        Ok(packs) => Json(json!({ "packs": packs })).into_response(),
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct PackRequest {
    id: String,
}

async fn local_model_pack_pull(
    State(state): State<SharedState>,
    Json(req): Json<PackRequest>,
) -> Response {
    if state
        .model(&req.id)
        .is_some_and(|m| crate::library::present(&m))
    {
        return row_of(&state, &req.id, StatusCode::OK).await;
    }
    match crate::model_packs::record(&state.http, &req.id).await {
        Ok(model) => start_model_pull(&state, model).await,
        Err(e) => refuse(e),
    }
}

async fn start_model_pull(state: &SharedState, model: crate::library::ModelRecord) -> Response {
    let id = model.id.clone();
    let present = crate::library::committed(&model);
    if let Err(e) = state.runtime_for(&model) {
        return refuse(e);
    }
    if let Err(e) = state.pull(model).await {
        return refuse(e);
    }
    let status = if present {
        StatusCode::OK
    } else {
        StatusCode::ACCEPTED
    };
    row_of(state, &id, status).await
}

async fn local_models_folder(State(state): State<SharedState>) -> Response {
    Json(crate::models_folder::document(&state)).into_response()
}

async fn local_models_folder_check(
    State(state): State<SharedState>,
    Json(selection): Json<crate::contract::ModelsFolderCheck>,
) -> Response {
    match tokio::task::spawn_blocking(move || crate::models_folder::check(&state, selection)).await
    {
        Ok(Ok(())) => Json(serde_json::json!({})).into_response(),
        Ok(Err(e)) => error(
            StatusCode::BAD_REQUEST,
            fail("invalid_request", e.to_string()),
        ),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e.into()),
    }
}

/// Moves the models to another folder: 202 once the move is under way,
/// and 400 with the reason a person can act on where it cannot start.
async fn local_models_folder_change(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    body: Result<
        Json<crate::contract::ModelsFolderChange>,
        axum::extract::rejection::JsonRejection,
    >,
) -> Response {
    if let Some(refused) = here_only(
        &peer,
        "Only the Server's own device can move the models to another folder.",
    ) {
        return refused;
    }
    let Json(change) = match body {
        Ok(body) => body,
        Err(rejection) => {
            return error(
                StatusCode::BAD_REQUEST,
                fail("invalid_request", rejection.body_text()),
            )
        }
    };
    match crate::models_folder::change(&state, &change.path).await {
        Ok(folder) => (StatusCode::ACCEPTED, Json(folder)).into_response(),
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}

/// Stops a running download. Its part files stay, so the next pull of the
/// same model carries on from where this one stopped.
async fn local_models_cancel(
    State(state): State<SharedState>,
    Json(m): Json<ModelRef>,
) -> Response {
    if state.model(&m.id).is_none() {
        return error(
            StatusCode::NOT_FOUND,
            fail("model_unknown", format!("no model named {}", m.id)),
        );
    }
    match state.cancel_pull(&m.id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => refuse(e),
    }
}

/// Removes a model's weights from disk. A model id is
/// `<publisher>/<model>`, which is two path segments.
async fn local_models_delete(
    State(state): State<SharedState>,
    axum::extract::Path((publisher, model)): axum::extract::Path<(String, String)>,
) -> Response {
    let id = format!("{publisher}/{model}");
    match state.delete(&id).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => refuse(e),
    }
}

/// The catalogue row a mutation left, so its caller reads the state the
/// document carries.
async fn row_of(state: &SharedState, id: &str, status: StatusCode) -> Response {
    match state.row(id).await {
        Some(row) => (status, Json(row)).into_response(),
        None => error(
            StatusCode::NOT_FOUND,
            fail("model_unknown", format!("no model named {id}")),
        ),
    }
}

/// The answer to a refused operation, with the status the error's code
/// implies. An error raised without a code is a conflict with the host's
/// state.
pub(crate) fn refuse(e: anyhow::Error) -> Response {
    let status = match e.downcast_ref::<crate::fail::Fail>().map(|f| f.code) {
        Some("model_unknown" | "plan_unknown" | "stream_unknown") => StatusCode::NOT_FOUND,
        Some("invalid_request" | "invalid_config" | "checksum_unavailable") => {
            StatusCode::BAD_REQUEST
        }
        Some("disk_full") => StatusCode::INSUFFICIENT_STORAGE,
        Some("engine_failed") => StatusCode::BAD_GATEWAY,
        Some("engine_absent") => StatusCode::SERVICE_UNAVAILABLE,
        _ => StatusCode::CONFLICT,
    };
    error(status, e)
}

/// The ids of the models on this computer that a request may name: every
/// downloaded model but draft weights.
async fn v1_models(State(state): State<SharedState>) -> Response {
    let data: Vec<_> = state
        .models()
        .iter()
        .filter(|model| crate::library::present(model) && !crate::library::is_auxiliary(model))
        .map(|m| json!({ "id": m.id, "object": "model", "owned_by": "hearthscale" }))
        .collect();
    Json(json!({ "object": "list", "data": data })).into_response()
}

/// A route that generates with a chat model, and the shape of its requests
/// and answers. The router answers each route in its own shape. It makes a
/// chat completion of a Messages request, Anthropic's shape, and of a
/// Responses request, OpenAI's: a few of their fields become a chat
/// completion's under other names, and their `extra_params` carry any other
/// parameter of the router, merged over what it made.
struct ChatRoute {
    path: &'static str,
    api: Api,
    /// What the route answers, and a request of it, in words a person reads.
    serves: &'static str,
    body: &'static str,
    /// The field that lists a request's turns, and the type of a text part
    /// of a turn.
    turns: &'static str,
    text: &'static str,
    /// The field of a request's own that holds its system prompt; a chat
    /// completion holds it as its first turn.
    system: Option<&'static str>,
    /// Whether a system message first among the turns opens the chat; the
    /// turns of a Messages request hold no system prompt of Anthropic's API.
    system_in_turns: bool,
    /// The start of the line that opens the event closing a stream, and of
    /// the line that marks an error event of the runtime's.
    closing: &'static str,
    error: &'static str,
}

/// The API whose shape a chat route takes.
#[derive(Clone, Copy, PartialEq)]
enum Api {
    Chat,
    Anthropic,
    Responses,
}

const MESSAGES: ChatRoute = ChatRoute {
    path: "/v1/messages",
    api: Api::Anthropic,
    serves: "Anthropic's Messages API",
    body: "a Messages request's body",
    turns: "messages",
    text: "text",
    system: Some("system"),
    system_in_turns: false,
    closing: "event: message_stop",
    error: "event: error",
};

static CHAT_ROUTES: [ChatRoute; 4] = [
    ChatRoute {
        path: "/v1/chat/completions",
        api: Api::Chat,
        serves: "chat completions",
        body: "a chat completion's body",
        turns: "messages",
        text: "text",
        system: None,
        system_in_turns: true,
        closing: "data: [DONE]",
        error: "data: {\"error\"",
    },
    MESSAGES,
    ChatRoute {
        path: "/v1/messages/count_tokens",
        ..MESSAGES
    },
    ChatRoute {
        path: "/v1/responses",
        api: Api::Responses,
        serves: "OpenAI's Responses API",
        body: "a Responses request's body",
        turns: "input",
        text: "input_text",
        system: Some("instructions"),
        system_in_turns: true,
        closing: "event: response.completed",
        error: "data: {\"error\"",
    },
];

impl ChatRoute {
    fn at(path: &str) -> Option<&'static ChatRoute> {
        CHAT_ROUTES.iter().find(|route| route.path == path)
    }

    /// Every route, each reading a body as large as a chat request's.
    fn router() -> Router<SharedState> {
        CHAT_ROUTES.iter().fold(Router::new(), |router, route| {
            router.route(
                route.path,
                post(
                    move |state: State<SharedState>,
                          peer: Option<axum::Extension<Peer>>,
                          body: axum::body::Bytes| {
                        generate(route, state, peer, body)
                    },
                )
                .layer(axum::extract::DefaultBodyLimit::max(MAX_CHAT_BYTES)),
            )
        })
    }

    /// The thinking level a request names, with the field that names it:
    /// a chat completion's `reasoning_effort` and a Responses request's
    /// `reasoning.effort`, which leave the request, and on a Messages
    /// request Anthropic's `thinking` and `output_config.effort`. There
    /// `disabled` is `none` whatever the effort; otherwise the effort names
    /// the level, and without one `enabled` is `max` within the budget it
    /// states and `adaptive` is the level the model's settings name.
    fn effort(&self, request: &mut Map<String, Value>) -> (&'static str, Option<Value>) {
        match self.api {
            Api::Chat => ("reasoning_effort", request.remove("reasoning_effort")),
            Api::Responses => (
                "reasoning.effort",
                request
                    .get_mut("reasoning")
                    .and_then(Value::as_object_mut)
                    .and_then(|reasoning| reasoning.remove("effort")),
            ),
            Api::Anthropic => {
                let effort = nested(request, "output_config", "effort").cloned();
                (
                    "output_config.effort",
                    match nested(request, "thinking", "type").and_then(Value::as_str) {
                        Some("disabled") => Some(json!("none")),
                        _ if effort.is_some() => effort,
                        Some("enabled") => Some(json!("max")),
                        _ => None,
                    },
                )
            }
        }
    }

    /// Why the API whose shape the route takes refuses a request that the
    /// router would not refuse as a request's fault: Anthropic's requires
    /// `messages`, whose absence the router answers as a fault of its own,
    /// and a budget with `thinking` enabled, where the router sets one.
    fn refused(&self, request: &Map<String, Value>) -> Option<&'static str> {
        if self.api != Api::Anthropic {
            return None;
        }
        if !request.get("messages").is_some_and(Value::is_array) {
            return Some("messages is required, as a list of turns.");
        }
        let unbudgeted = nested(request, "thinking", "type").and_then(Value::as_str)
            == Some("enabled")
            && nested(request, "thinking", "budget_tokens").is_none();
        unbudgeted.then_some("thinking.budget_tokens is required when thinking is enabled.")
    }

    /// Whether a system message first among the turns comes after the
    /// start of the chat: on a route whose turns hold no system prompt, or
    /// after a system field the request names, which llama.cpp makes a
    /// system message of even where it is null.
    fn leads(&self, request: &Map<String, Value>) -> bool {
        !self.system_in_turns || self.system.is_some_and(|field| request.contains_key(field))
    }

    /// Whether the request states a system prompt of its own, in its field
    /// or among its turns: a system message that opens the chat, or one
    /// after its start that has content.
    fn has_system(&self, request: &Map<String, Value>) -> bool {
        let opening = usize::from(!self.leads(request));
        self.system
            .and_then(|field| request.get(field))
            .is_some_and(|prompt| !prompt.is_null())
            || request
                .get(self.turns)
                .and_then(Value::as_array)
                .is_some_and(|items| {
                    items.iter().enumerate().any(|(at, item)| {
                        is_system(item)
                            && (at < opening
                                || !content_parts(item.get("content"), self.text).is_empty())
                    })
                })
    }

    /// Makes each run of system messages after the start of the chat part
    /// of the user turn it belongs to: the user message right after the
    /// run, else the user message right before it, else a user message of
    /// its own; runs that go to one user message keep their order, and a
    /// run with no text goes. Many chat templates take a system message
    /// only first. The runs' text goes before the user's own text, so the
    /// model reads it as the context of the request, and the turn stays
    /// the same from request to request, so the runtime's cache of it
    /// holds.
    fn fold_late_system(&self, request: &mut Map<String, Value>) {
        let leads = self.leads(request);
        let Some(items) = request.get_mut(self.turns).and_then(Value::as_array_mut) else {
            return;
        };
        let is_user = |item: &Value| item.get("role").and_then(Value::as_str) == Some("user");
        let mut opens: HashMap<usize, Vec<Value>> = HashMap::new();
        let mut alone: HashMap<usize, Vec<Value>> = HashMap::new();
        let mut late = vec![false; items.len()];
        let mut at = usize::from(!leads && items.first().is_some_and(is_system));
        while at < items.len() {
            if !is_system(&items[at]) {
                at += 1;
                continue;
            }
            let end = items[at..]
                .iter()
                .position(|item| !is_system(item))
                .map_or(items.len(), |length| at + length);
            late[at..end].fill(true);
            let run: Vec<Value> = items[at..end]
                .iter()
                .flat_map(|item| content_parts(item.get("content"), self.text))
                .collect();
            if !run.is_empty() {
                if items.get(end).is_some_and(is_user) {
                    opens.entry(end).or_default().extend(run);
                } else if at > 0 && is_user(&items[at - 1]) {
                    opens.entry(at - 1).or_default().extend(run);
                } else {
                    alone.insert(at, run);
                }
            }
            at = end;
        }
        for (index, mut turn) in std::mem::take(items).into_iter().enumerate() {
            if let Some(run) = alone.remove(&index) {
                items.push(json!({ "role": "user", "content": run }));
            }
            if late[index] {
                continue;
            }
            if let Some(mut content) = opens.remove(&index) {
                content.extend(content_parts(turn.get("content"), self.text));
                turn["content"] = Value::Array(content);
            }
            items.push(turn);
        }
    }

    /// The router's parameters a request sets, by a chat completion's
    /// names; its `messages` holds only a system message, where the request
    /// states a system prompt of its own.
    fn params(&self, request: &Map<String, Value>, system: bool) -> Map<String, Value> {
        let mut params = Map::new();
        match self.api {
            Api::Chat => {
                for (key, value) in request.iter().filter(|(key, _)| *key != "messages") {
                    params.insert(key.clone(), value.clone());
                }
            }
            Api::Anthropic => {
                for (from, to) in [
                    ("temperature", "temperature"),
                    ("top_p", "top_p"),
                    ("top_k", "top_k"),
                    ("max_tokens", "max_tokens"),
                    ("chat_template_kwargs", "chat_template_kwargs"),
                    ("stop_sequences", "stop"),
                ] {
                    if let Some(value) = request.get(from) {
                        params.insert(to.into(), value.clone());
                    }
                }
                if nested(request, "thinking", "type").and_then(Value::as_str) == Some("enabled") {
                    if let Some(budget) = nested(request, "thinking", "budget_tokens") {
                        params.insert("thinking_budget_tokens".into(), budget.clone());
                    }
                }
            }
            Api::Responses => {
                for (key, value) in request.iter().filter(|(key, _)| {
                    !matches!(
                        key.as_str(),
                        "input"
                            | "instructions"
                            | "tools"
                            | "max_output_tokens"
                            | "reasoning"
                            | "text"
                            | "extra_params"
                    )
                }) {
                    params.insert(key.clone(), value.clone());
                }
                if let Some(tokens) = request.get("max_output_tokens") {
                    params.insert("max_tokens".into(), tokens.clone());
                }
                if let Some(format) = nested(request, "text", "format") {
                    params.insert("response_format".into(), format.clone());
                }
            }
        }
        if self.api != Api::Chat {
            if let Some(extra) = request.get("extra_params").and_then(Value::as_object) {
                params.extend(extra.clone());
            }
        }
        let messages = if system {
            vec![json!({ "role": "system" })]
        } else {
            Vec::new()
        };
        params.insert("messages".into(), Value::Array(messages));
        params
    }

    /// Where the router reads its parameters in a request: a chat
    /// completion's top level, and the other shapes' `extra_params`.
    fn parameters<'a>(
        &self,
        request: &'a mut Map<String, Value>,
    ) -> anyhow::Result<&'a mut Map<String, Value>> {
        if self.api == Api::Chat {
            return Ok(request);
        }
        request
            .entry("extra_params")
            .or_insert_with(|| json!({}))
            .as_object_mut()
            .ok_or_else(|| fail("invalid_request", "extra_params must be an object"))
    }

    /// Puts into the request each of `params` that differs from `own`, the
    /// parameters the request set itself: a system message in the request's
    /// own system field, or first among a chat completion's turns, and the
    /// rest where the router reads its parameters.
    fn write(
        &self,
        request: &mut Map<String, Value>,
        own: &Map<String, Value>,
        params: Map<String, Value>,
    ) -> anyhow::Result<()> {
        for (key, value) in params {
            if own.get(&key) == Some(&value) {
                continue;
            }
            if key != "messages" {
                self.parameters(request)?.insert(key, value);
                continue;
            }
            let Some(message) = value.get(0) else {
                continue;
            };
            match self.system {
                Some(field) => {
                    request.insert(field.into(), message["content"].clone());
                }
                None => request
                    .get_mut(self.turns)
                    .and_then(Value::as_array_mut)
                    .ok_or_else(|| fail("invalid_request", "messages must be an array"))?
                    .insert(0, message.clone()),
            }
        }
        Ok(())
    }

    /// A refusal in the shape of the route's API: the Server's own on a
    /// chat completion; Anthropic's on Messages, with the Server's code
    /// beside Anthropic's type; OpenAI's on Responses. A context overflow
    /// reads as each API states one, on which its clients shorten the
    /// conversation.
    fn error_body(&self, status: StatusCode, refusal: &InferenceErrorBody) -> Value {
        match self.api {
            Api::Chat => json!({ "error": refusal }),
            Api::Anthropic => json!({
                "type": "error",
                "error": {
                    "type": anthropic_type(status),
                    "code": refusal.code,
                    "message": refusal.anthropic_words(),
                }
            }),
            Api::Responses => json!({
                "error": {
                    "type": if status.is_server_error() {
                        "server_error"
                    } else {
                        "invalid_request_error"
                    },
                    "code": refusal.openai_code(),
                    "message": refusal.message,
                    "param": null,
                }
            }),
        }
    }

    /// An event that ends a stream with a refusal, as the route's API ends
    /// one.
    fn failure(&self, status: StatusCode, refusal: &InferenceErrorBody) -> String {
        let body = self.error_body(status, refusal);
        match self.api {
            Api::Chat => format!("data: {body}\n\n"),
            Api::Anthropic => format!("event: error\ndata: {body}\n\n"),
            Api::Responses => {
                let failed = json!({
                    "type": "response.failed",
                    "response": {
                        "status": "failed",
                        "error": {
                            "code": body["error"]["code"],
                            "message": body["error"]["message"],
                        },
                    },
                });
                format!("event: response.failed\ndata: {failed}\n\n")
            }
        }
    }

    /// An answer of the route with its refusal in the shape of the route's
    /// API, where the Server's own error body states one; a streamed
    /// Responses request learns of an overflow from a failed response in a
    /// stream, as OpenAI's streams state one. Any other answer passes as it
    /// is.
    async fn shape(&self, response: Response, streamed: bool) -> Response {
        if self.api == Api::Chat || response.status().is_success() {
            return response;
        }
        let (parts, body) = response.into_parts();
        let bytes = axum::body::to_bytes(body, MAX_REQUEST_BYTES)
            .await
            .unwrap_or_default();
        let Ok(InferenceError { error: refusal }) = serde_json::from_slice(&bytes) else {
            return Response::from_parts(parts, Body::from(bytes));
        };
        if streamed && self.api == Api::Responses && refusal.overflows() {
            return (
                [(axum::http::header::CONTENT_TYPE, "text/event-stream")],
                self.failure(parts.status, &refusal),
            )
                .into_response();
        }
        (parts.status, Json(self.error_body(parts.status, &refusal))).into_response()
    }
}

/// A refusal of a chat route's own layers, such as a body larger than the
/// route reads, in the shape of the route's API; any other answer passes as
/// it is.
pub(crate) async fn shaped(path: &str, response: Response) -> Response {
    match ChatRoute::at(path) {
        Some(route) => route.shape(response, false).await,
        None => response,
    }
}

impl From<&anyhow::Error> for InferenceErrorBody {
    fn from(error: &anyhow::Error) -> InferenceErrorBody {
        InferenceErrorBody {
            code: crate::fail::code(error).to_owned(),
            message: crate::fail::message(error),
            request_tokens: None,
            context_tokens: None,
        }
    }
}

impl InferenceErrorBody {
    fn overflows(&self) -> bool {
        self.code == "context_overflow"
    }

    /// The message in Anthropic's words, which state an overflow as a
    /// prompt too long, with its tokens and the most the model reads where
    /// the runtime counts them.
    fn anthropic_words(&self) -> String {
        if !self.overflows() {
            return self.message.clone();
        }
        match (self.request_tokens, self.context_tokens) {
            (Some(request), Some(context)) => {
                format!("prompt is too long: {request} tokens > {context} maximum")
            }
            _ => format!("prompt is too long: {}", self.message),
        }
    }

    /// The code in OpenAI's words, where OpenAI's API names the refusal.
    fn openai_code(&self) -> &str {
        match self.code.as_str() {
            "context_overflow" => "context_length_exceeded",
            "model_unknown" => "model_not_found",
            code => code,
        }
    }
}

/// Anthropic's type of an error with this status.
fn anthropic_type(status: StatusCode) -> &'static str {
    match status {
        StatusCode::UNAUTHORIZED => "authentication_error",
        StatusCode::FORBIDDEN => "permission_error",
        StatusCode::NOT_FOUND => "not_found_error",
        StatusCode::PAYLOAD_TOO_LARGE => "request_too_large",
        StatusCode::TOO_MANY_REQUESTS => "rate_limit_error",
        status if status.is_server_error() => "api_error",
        _ => "invalid_request_error",
    }
}

/// The value at `inner` in the object a request holds at `key`.
fn nested<'a>(request: &'a Map<String, Value>, key: &str, inner: &str) -> Option<&'a Value> {
    request.get(key)?.get(inner)
}

/// Whether a turn is a system message, which the runtime reads a
/// developer message as.
fn is_system(turn: &Value) -> bool {
    matches!(
        turn.get("role").and_then(Value::as_str),
        Some("system" | "developer")
    )
}

/// A turn's content as a list of parts, a text as one part of type `part`.
fn content_parts(content: Option<&Value>, part: &str) -> Vec<Value> {
    match content {
        Some(Value::String(text)) => vec![json!({ "type": part, "text": text })],
        Some(Value::Array(parts)) => parts.clone(),
        _ => Vec::new(),
    }
}

/// Answers a chat request as `answer` runs it, with a refusal of the
/// Server's in the shape of the route's API.
async fn generate(
    route: &'static ChatRoute,
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    body: axum::body::Bytes,
) -> Response {
    let Ok(req) = serde_json::from_slice::<Value>(&body) else {
        let refused = error(StatusCode::BAD_REQUEST, anyhow::anyhow!("body is not JSON"));
        return route.shape(refused, false).await;
    };
    let streamed = req.get("stream").and_then(Value::as_bool) == Some(true);
    route
        .shape(answer(route, state, peer, req).await, streamed)
        .await
}

/// Proxy a chat request to the router, loading the model first if needed.
/// The engine's response streams through untouched, except that what it
/// states of its tokens is read for the catalogue and the usage counts,
/// and an error event of the runtime's own ends the stream as the route's
/// API ends one; the model's active count drops when the stream ends. The
/// engine's own overflow answer becomes `context_overflow`, with the sizes
/// the engine states, and a request the engine refuses as the request's
/// fault, while the model is loaded, keeps the engine's status. A runtime
/// that stops before it answers fails in words a person reads, and an
/// event stream it ends part way closes with that failure as its last
/// event. A thinking level, in Hearthscale's words or OpenAI's, runs at the
/// nearest level the model has, over the model's thinking settings, and
/// `auto` at the level those settings name; an `enable_thinking` in the
/// request's own template parameters and a budget of its own still win.
/// The model's settings fill what the request leaves out.
async fn answer(
    route: &'static ChatRoute,
    state: SharedState,
    peer: Option<axum::Extension<Peer>>,
    mut req: Value,
) -> Response {
    let Some(model) = req.get("model").and_then(|m| m.as_str()).map(String::from) else {
        return error(
            StatusCode::BAD_REQUEST,
            anyhow::anyhow!("missing model field"),
        );
    };
    let Some(record) = state.model(&model) else {
        return error(
            StatusCode::NOT_FOUND,
            fail("model_unknown", format!("no model named {model}")),
        );
    };
    if !matches!(record.role.as_str(), "chat" | "utility" | "vision") {
        return error(
            StatusCode::BAD_REQUEST,
            fail(
                "invalid_request",
                format!("{model} does not serve {}", route.serves),
            ),
        );
    }
    let mut settings = state.resolved_settings(&record);
    let request = req.as_object_mut().expect("model field requires an object");
    if let Some(words) = route.refused(request) {
        return error(StatusCode::BAD_REQUEST, fail("invalid_request", words));
    }
    let system = route.has_system(request);
    route.fold_late_system(request);
    let batch = request.remove("priority").as_ref().and_then(|p| p.as_str()) == Some("batch");
    let least = request
        .remove("context_tokens")
        .and_then(|tokens| tokens.as_u64())
        .map(|tokens| u32::try_from(tokens).unwrap_or(u32::MAX));
    let (field, effort) = route.effort(request);
    let own = route.params(request, system);
    let mut params = own.clone();
    // `auto` asks for the level the model's settings name, as no word does.
    if let Some(word) = effort.filter(|word| !word.is_null() && word != "auto") {
        let Some(level) = word.as_str().and_then(crate::thinking::level_of) else {
            return error(
                StatusCode::BAD_REQUEST,
                fail(
                    "invalid_request",
                    format!("{field} is none, minimal, low, medium, high, xhigh, max or auto"),
                ),
            );
        };
        let (thinking, levels, _) = state.reasoning_of(&record, &settings.prompt);
        if let Some(at) = crate::thinking::nearest(&levels, level) {
            if let Err(e) = crate::thinking::apply(at, &thinking, &mut settings, &mut params) {
                return error(StatusCode::BAD_REQUEST, e);
            }
        }
    }
    settings.generation.apply(&mut params);
    if let Err(e) = settings.prompt.apply(&mut params) {
        return error(StatusCode::BAD_REQUEST, e);
    }
    let answer_room = ["max_tokens", "max_completion_tokens"]
        .iter()
        .find_map(|key| params.get(*key).and_then(Value::as_u64))
        .map_or(ANSWER_ROOM, |tokens| {
            u32::try_from(tokens).unwrap_or(u32::MAX)
        });
    if let Err(e) = route.write(request, &own, params) {
        return error(StatusCode::BAD_REQUEST, e);
    }

    let turn = state
        .turns
        .begin(&model, batch.then_some(crate::turns::Yield::Model))
        .await;
    let (principal, kind) = principal_of(&peer);
    state.note_surface(principal, kind, &model);
    let origin = if peer.is_some() {
        crate::telemetry::Origin::AnotherComputer
    } else {
        crate::telemetry::Origin::ThisComputer
    };
    let label = state.label(&record);
    // A prompt longer than the context the model is loaded with loads the
    // model again, once; the runtime's overflow answer that led to it
    // stays for a load that memory does not hold.
    let mut asked = crate::state::Asked { least, wish: None };
    let mut overflowed = None;
    let (resp, lease) = loop {
        let lease = match state.serve(&model, asked).await {
            Ok(lease) => lease,
            Err(e) => {
                let holds = e.downcast_ref::<crate::state::Holds>().map(|holds| holds.0);
                return match (overflowed, holds) {
                    (Some((engine, message)), Some(holds)) => overflow(
                        &engine,
                        &label,
                        message,
                        record.max_context_length,
                        Some(holds),
                    ),
                    _ => refuse(e),
                };
            }
        };
        // llama.cpp takes each request's adapter weights by the order of the load.
        let loras = state.loaded_loras(&model);
        if !loras.is_empty() && !own.contains_key("lora") {
            let weights = loras
                .iter()
                .enumerate()
                .map(|(id, lora)| json!({ "id": id, "scale": lora.weight }))
                .collect();
            let request = req.as_object_mut().expect("model field requires an object");
            match route.parameters(request) {
                Ok(parameters) => parameters.insert("lora".into(), Value::Array(weights)),
                Err(e) => return error(StatusCode::BAD_REQUEST, e),
            };
        }
        let (url, bearer) = match state.router_target(&record.engine, route.path).await {
            Ok(target) => target,
            Err(e) => return refuse(e),
        };
        let upstream = state
            .loopback
            .post(url)
            .header("content-type", "application/json")
            .header("authorization", bearer)
            .json(&req)
            .send()
            .await;
        let resp = match upstream {
            Ok(resp) => resp,
            Err(e) => return error(StatusCode::BAD_GATEWAY, crate::router::stopped(e)),
        };
        let status = resp.status();
        if status.is_success() {
            break (resp, lease);
        }
        let text = resp.text().await.unwrap_or_default();
        let engine: serde_json::Value = serde_json::from_str(&text).unwrap_or_default();
        let kind = engine
            .pointer("/error/type")
            .and_then(|t| t.as_str())
            .unwrap_or("");
        let message = engine
            .pointer("/error/message")
            .and_then(|m| m.as_str())
            .unwrap_or(&text)
            .to_string();
        if kind == "exceed_context_size_error" {
            let prompt = engine
                .pointer("/error/n_prompt_tokens")
                .and_then(serde_json::Value::as_u64)
                .map(|tokens| u32::try_from(tokens).unwrap_or(u32::MAX));
            // The load must hold the prompt and one token of its answer;
            // the room the answer asks for, up to the longest context the
            // model states, is a wish the load takes where memory holds it,
            // and an answer that finds less ends at the context. A prompt
            // the model cannot read at all loads nothing.
            let most = record.max_context_length.unwrap_or(u32::MAX);
            if let Some(prompt) = prompt.filter(|prompt| overflowed.is_none() && *prompt < most) {
                drop(lease);
                asked = crate::state::Asked {
                    least: Some(prompt.saturating_add(1).max(least.unwrap_or_default())),
                    wish: record
                        .max_context_length
                        .map(|most| prompt.saturating_add(answer_room).min(most)),
                };
                overflowed = Some((engine, message));
                continue;
            }
            return overflow(&engine, &label, message, record.max_context_length, None);
        }
        if message == SHARED_OVERFLOW {
            return shared_overflow(&label, state.loaded_context(&model));
        }
        // A model whose process has ended is no longer loaded, and the
        // router refuses a request of it as the request's fault.
        let within = if status.is_server_error() {
            ENDED_WITHIN
        } else {
            std::time::Duration::ZERO
        };
        return if state.model_ended(&record.engine, &model, within).await {
            error(
                StatusCode::BAD_GATEWAY,
                crate::router::stopped(anyhow::anyhow!(message)),
            )
        } else if status.is_client_error() {
            error(status, fail("invalid_request", message))
        } else {
            error(StatusCode::BAD_GATEWAY, fail("engine_failed", message))
        };
    };
    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/json")
        .to_string();
    let events = content_type.starts_with("text/event-stream");
    let status = resp.status();

    let stream = futures_util::stream::unfold(
        Some((resp, (lease, turn), state, model, Meter::new(route, events))),
        move |open| {
            let label = label.clone();
            async move {
                let (mut resp, held, state, model, mut meter) = open?;
                let (status, refusal) = match resp.chunk().await {
                    Ok(Some(chunk)) => match meter.feed(chunk) {
                        Passed::Bytes(bytes) => {
                            if meter.closed {
                                meter.record(&state, &model, origin);
                            }
                            return Some((
                                Ok::<_, std::io::Error>(bytes),
                                Some((resp, held, state, model, meter)),
                            ));
                        }
                        Passed::Failed(mut bytes, words) => {
                            // The runtime ends a stream whose requests
                            // filled the shared context in its own words;
                            // the requester gets the overflow instead.
                            let (status, refusal) = if words == SHARED_OVERFLOW {
                                let window = state.loaded_context(&model);
                                (StatusCode::BAD_REQUEST, filled_error(&label, window))
                            } else {
                                (
                                    StatusCode::BAD_GATEWAY,
                                    InferenceErrorBody::from(&fail("engine_failed", words)),
                                )
                            };
                            bytes.extend_from_slice(route.failure(status, &refusal).as_bytes());
                            return Some((Ok(bytes.into()), None));
                        }
                    },
                    Ok(None) if meter.closed || !events => {
                        meter.record(&state, &model, origin);
                        return None;
                    }
                    Ok(None) => (
                        StatusCode::BAD_GATEWAY,
                        InferenceErrorBody::from(&crate::router::stopped(anyhow::anyhow!(
                            "the event stream ended before its closing event"
                        ))),
                    ),
                    Err(_) if !events => return None,
                    Err(e) => (
                        StatusCode::BAD_GATEWAY,
                        InferenceErrorBody::from(&crate::router::stopped(e)),
                    ),
                };
                Some((Ok(route.failure(status, &refusal).into()), None))
            }
        },
    );

    Response::builder()
        .status(status)
        .header("content-type", content_type)
        .body(Body::from_stream(stream))
        .unwrap()
}

/// The engine's own timings of a completion: `prompt_n` counts the prompt
/// tokens it read, and `cache_n` those it took from its cache instead.
#[derive(serde::Deserialize)]
struct Timings {
    #[serde(default)]
    cache_n: u32,
    prompt_n: u32,
    prompt_ms: f64,
    prompt_per_second: f64,
    predicted_n: u32,
    predicted_per_second: f64,
}

/// Reads a chat answer as it passes. A stream it reads event by event: the
/// engine's timings and the usage of the route's API, the event that
/// closes the stream, and an error event of the runtime's own, which it
/// holds back. A line break never stands inside a JSON string, so the start
/// of a line marks what an event is. An answer that is not a stream it
/// reads whole once it has ended. The engine's timings, where the answer
/// carries them, as a chat completion and a streamed Responses answer do,
/// state its tokens; elsewhere the usage of the route's API states them,
/// with no speeds.
struct Meter {
    route: &'static ChatRoute,
    events: bool,
    /// The answer's bytes not read yet: the rest of an event, each line end
    /// as LF, or the whole body of an answer that is not a stream.
    pending: Vec<u8>,
    /// Whether the stream's last byte was a CR, whose LF may come next.
    after_cr: bool,
    closed: bool,
    recorded: bool,
    timings: Option<Timings>,
    prompt_tokens: Option<u32>,
    cached_tokens: u32,
    answer_tokens: Option<u32>,
}

/// What a chunk of an answer passes on.
enum Passed {
    Bytes(axum::body::Bytes),
    /// The events before an error event of the runtime's, and its words.
    Failed(Vec<u8>, String),
}

impl Meter {
    fn new(route: &'static ChatRoute, events: bool) -> Meter {
        Meter {
            route,
            events,
            pending: Vec::new(),
            after_cr: false,
            closed: false,
            recorded: false,
            timings: None,
            prompt_tokens: None,
            cached_tokens: 0,
            answer_tokens: None,
        }
    }

    /// The whole events a chunk completes, which pass on with each line end
    /// as LF, up to an error event of the runtime's.
    fn feed(&mut self, chunk: axum::body::Bytes) -> Passed {
        if !self.events {
            self.pending.extend_from_slice(&chunk);
            return Passed::Bytes(chunk);
        }
        for &byte in chunk.iter() {
            match byte {
                b'\n' if self.after_cr => {}
                b'\r' => self.pending.push(b'\n'),
                _ => self.pending.push(byte),
            }
            self.after_cr = byte == b'\r';
        }
        let mut passed = Vec::new();
        while let Some(cut) = self.pending.windows(2).position(|pair| pair == b"\n\n") {
            let event: Vec<u8> = self.pending.drain(..cut + 2).collect();
            let text = String::from_utf8_lossy(&event);
            if text.lines().any(|line| line.starts_with(self.route.error)) {
                return Passed::Failed(passed, runtime_words(&text));
            }
            self.closed |= text
                .lines()
                .any(|line| line.starts_with(self.route.closing));
            for value in text
                .lines()
                .filter_map(|line| serde_json::from_str::<Value>(line.strip_prefix("data: ")?).ok())
            {
                self.read(&value);
            }
            passed.extend_from_slice(&event);
        }
        Passed::Bytes(passed.into())
    }

    /// Reads the timings and the usage an event or a body states. A
    /// Messages answer counts the prompt tokens read from the cache apart
    /// from its input tokens; OpenAI's shapes count them among the prompt's.
    fn read(&mut self, value: &Value) {
        if let Some(timings) = value
            .get("timings")
            .and_then(|timings| serde_json::from_value(timings.clone()).ok())
        {
            self.timings = Some(timings);
        }
        let Some(usage) = ["/usage", "/message/usage", "/response/usage"]
            .into_iter()
            .find_map(|path| value.pointer(path))
        else {
            return;
        };
        let tokens = |path: &str| {
            usage
                .pointer(path)
                .and_then(Value::as_u64)
                .map(|tokens| u32::try_from(tokens).unwrap_or(u32::MAX))
        };
        let cached = tokens("/cache_read_input_tokens")
            .or_else(|| tokens("/input_tokens_details/cached_tokens"))
            .or_else(|| tokens("/prompt_tokens_details/cached_tokens"));
        if let Some(cached) = cached {
            self.cached_tokens = cached;
        }
        let prompt = match self.route.api {
            Api::Anthropic => tokens("/input_tokens")
                .map(|input| input.saturating_add(cached.unwrap_or_default())),
            Api::Responses => tokens("/input_tokens"),
            Api::Chat => tokens("/prompt_tokens"),
        };
        if let Some(prompt) = prompt {
            self.prompt_tokens = Some(prompt);
        }
        if let Some(answer) = tokens("/output_tokens").or_else(|| tokens("/completion_tokens")) {
            self.answer_tokens = Some(answer);
        }
    }

    /// Records the completion the answer stated, once: at its closing event
    /// or, for an answer that is not a stream, at its end.
    fn record(&mut self, state: &SharedState, model: &str, origin: crate::telemetry::Origin) {
        if std::mem::replace(&mut self.recorded, true) {
            return;
        }
        if !self.events {
            let body = std::mem::take(&mut self.pending);
            if let Ok(value) = serde_json::from_slice::<Value>(&body) {
                self.read(&value);
            }
        }
        let completion = match &self.timings {
            Some(timings) => {
                state.touch(model, |r| {
                    r.tokens_per_second = Some(timings.predicted_per_second)
                });
                crate::measurements::Record::Completion {
                    at: crate::clock::unix_now(),
                    model: model.to_owned(),
                    prompt_tokens: timings.prompt_n.saturating_add(timings.cache_n),
                    cached_tokens: timings.cache_n,
                    prompt_per_second: Some(timings.prompt_per_second),
                    answer_tokens: timings.predicted_n,
                    answer_per_second: Some(timings.predicted_per_second),
                    first_token_ms: Some(timings.prompt_ms),
                }
            }
            None => {
                let (Some(prompt_tokens), Some(answer_tokens)) =
                    (self.prompt_tokens, self.answer_tokens)
                else {
                    return;
                };
                crate::measurements::Record::Completion {
                    at: crate::clock::unix_now(),
                    model: model.to_owned(),
                    prompt_tokens,
                    cached_tokens: self.cached_tokens,
                    prompt_per_second: None,
                    answer_tokens,
                    answer_per_second: None,
                    first_token_ms: None,
                }
            }
        };
        crate::measurements::append(&completion);
        crate::telemetry::count(state, origin, &completion);
    }
}

/// The words of an error event of the runtime's: llama.cpp states them in
/// its error object's `message`, at the top of a Messages event's data and
/// under `error` elsewhere; an event that states none is its own words.
fn runtime_words(event: &str) -> String {
    event
        .lines()
        .filter_map(|line| serde_json::from_str::<Value>(line.strip_prefix("data: ")?).ok())
        .find_map(|value| {
            value
                .pointer("/error/message")
                .or_else(|| value.get("message"))
                .and_then(Value::as_str)
                .map(str::to_owned)
        })
        .unwrap_or_else(|| event.trim().to_owned())
}

#[derive(serde::Deserialize)]
struct ImageRequest {
    #[serde(default)]
    model: Option<String>,
    prompt: String,
    #[serde(default)]
    negative_prompt: Option<String>,
    #[serde(default)]
    size: Option<String>,
    #[serde(default)]
    steps: Option<u32>,
    #[serde(default)]
    seed: Option<i64>,
    #[serde(default)]
    cfg_scale: Option<f64>,
    #[serde(default)]
    sampler: Option<String>,
    #[serde(default)]
    scheduler: Option<String>,
}

/// OpenAI images shape, answered with a job id at once: an image job of
/// the request's fields, with no model named the first downloaded image
/// model's. The render runs from the queue, `/control/renders/:jobId`
/// carries its state and `/control/renders/:jobId/outputs/0` its image.
async fn images(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(req): Json<ImageRequest>,
) -> Response {
    match image_job(&state, principal_of(&peer).0, req).await {
        Ok(job_id) => Json(json!({ "jobId": job_id })).into_response(),
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct VideoRequest {
    #[serde(default)]
    model: Option<String>,
    prompt: String,
    #[serde(default)]
    negative_prompt: Option<String>,
    #[serde(default)]
    size: Option<String>,
    #[serde(default)]
    frames: Option<u32>,
    #[serde(default)]
    frame_rate: Option<u32>,
    #[serde(default)]
    steps: Option<u32>,
    #[serde(default)]
    seed: Option<i64>,
    #[serde(default)]
    cfg_scale: Option<f64>,
    #[serde(default)]
    sampler: Option<String>,
    #[serde(default)]
    scheduler: Option<String>,
}

/// The images route's shape for video, answered with a job id at once: a
/// video job of the model it names, or of the first video model downloaded.
async fn videos(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(req): Json<VideoRequest>,
) -> Response {
    match video_job(&state, principal_of(&peer).0, req).await {
        Ok(job_id) => Json(json!({ "jobId": job_id })).into_response(),
        Err(e) => refuse(e),
    }
}

async fn video_job(
    state: &SharedState,
    requester: &str,
    req: VideoRequest,
) -> anyhow::Result<String> {
    let model = match req.model {
        Some(id) => id,
        None => {
            state
                .models()
                .into_iter()
                .find(|m| m.role == "video" && crate::library::present(m))
                .ok_or_else(|| fail("model_unknown", "no video model is downloaded"))?
                .id
        }
    };
    let mut input = serde_json::Map::new();
    input.insert("prompt".into(), json!(req.prompt));
    if let Some(size) = req.size {
        let (width, height) = size_of_request(&size)?;
        input.insert("width".into(), json!(width));
        input.insert("height".into(), json!(height));
    }
    for (field, value) in [
        ("negativePrompt", req.negative_prompt.map(|v| json!(v))),
        ("frames", req.frames.map(|v| json!(v))),
        ("frameRate", req.frame_rate.map(|v| json!(v))),
        ("steps", req.steps.map(|v| json!(v))),
        (
            "seed",
            req.seed
                .map(|seed| {
                    if seed < 0 {
                        crate::sd::drawn_seed()
                    } else {
                        seed
                    }
                })
                .map(|v| json!(v)),
        ),
        ("guidance", req.cfg_scale.map(|v| json!(v))),
        ("sampler", req.sampler.map(|v| json!(v))),
        ("scheduler", req.scheduler.map(|v| json!(v))),
    ] {
        if let Some(value) = value {
            input.insert(field.into(), value);
        }
    }
    crate::adapters::submit(
        state,
        requester,
        "video",
        &model,
        serde_json::Value::Object(input),
        crate::render::Priority::Interactive,
    )
    .await
}

/// A request's `WIDTHxHEIGHT`.
fn size_of_request(size: &str) -> anyhow::Result<(u32, u32)> {
    size.split_once('x')
        .and_then(|(w, h)| Some((w.parse::<u32>().ok()?, h.parse::<u32>().ok()?)))
        .ok_or_else(|| fail("invalid_config", "A size must be WIDTHxHEIGHT"))
}

/// An image job of an images request. A negative seed draws a new one, in
/// the place of the seed the model's settings save.
async fn image_job(
    state: &SharedState,
    requester: &str,
    req: ImageRequest,
) -> anyhow::Result<String> {
    let model = match req.model {
        Some(id) => id,
        None => {
            state
                .models()
                .into_iter()
                .find(|m| m.role == "image" && crate::library::present(m))
                .ok_or_else(|| fail("model_unknown", "no image model is downloaded"))?
                .id
        }
    };
    let mut input = serde_json::Map::new();
    input.insert("prompt".into(), json!(req.prompt));
    if let Some(size) = req.size {
        let (width, height) = size
            .split_once('x')
            .and_then(|(w, h)| Some((w.parse::<u32>().ok()?, h.parse::<u32>().ok()?)))
            .ok_or_else(|| fail("invalid_config", "Image size must be WIDTHxHEIGHT"))?;
        input.insert("width".into(), json!(width));
        input.insert("height".into(), json!(height));
    }
    for (field, value) in [
        ("negativePrompt", req.negative_prompt.map(|v| json!(v))),
        ("steps", req.steps.map(|v| json!(v))),
        (
            "seed",
            req.seed
                .map(|seed| {
                    if seed < 0 {
                        crate::sd::drawn_seed()
                    } else {
                        seed
                    }
                })
                .map(|v| json!(v)),
        ),
        ("guidance", req.cfg_scale.map(|v| json!(v))),
        ("sampler", req.sampler.map(|v| json!(v))),
        ("scheduler", req.scheduler.map(|v| json!(v))),
    ] {
        if let Some(value) = value {
            input.insert(field.into(), value);
        }
    }
    crate::adapters::submit(
        state,
        requester,
        "image",
        &model,
        serde_json::Value::Object(input),
        crate::render::Priority::Interactive,
    )
    .await
}

/// Queues one media job of any kind and answers its id at once. The job
/// is followed on `/control/renders/:jobId` and the `render/progress`
/// frame, and its outputs are read from
/// `/control/renders/:jobId/outputs/:index`.
async fn render_submit(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    body: axum::body::Bytes,
) -> Response {
    let request = match serde_json::from_slice::<crate::contract::RenderRequest>(&body) {
        Ok(request) => request,
        Err(e) => {
            return refuse(fail(
                "invalid_request",
                format!("The media job request is not valid: {e}"),
            ))
        }
    };
    let (principal, kind) = principal_of(&peer);
    let submitted = crate::adapters::submit(
        &state,
        principal,
        &request.kind,
        &request.model,
        request.input,
        request.priority,
    )
    .await;
    match submitted {
        Ok(job_id) => {
            state.note_surface(principal, kind, &request.model);
            Json(json!({ "jobId": job_id })).into_response()
        }
        Err(e) => refuse(e),
    }
}

/// The caller's renders that have not ended.
async fn render_list(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
) -> Response {
    Json(state.renders.active(Some(principal_of(&peer).0))).into_response()
}

/// Every render that has not ended, whoever asked for it, for the
/// Server's own window.
async fn local_renders(State(state): State<SharedState>) -> Response {
    Json(state.renders.active(None)).into_response()
}

/// The refusal of a render the caller did not ask for, or that is not
/// held.
fn no_render(job_id: &str) -> Response {
    error(
        StatusCode::NOT_FOUND,
        fail("invalid_request", format!("no render {job_id}")),
    )
}

/// A render job's state.
async fn render_status(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(job_id): axum::extract::Path<String>,
) -> Response {
    let jobs = state.renders.jobs.lock().unwrap();
    match jobs
        .get(&job_id)
        .filter(|job| job.requester == principal_of(&peer).0)
    {
        Some(job) => Json(&job.state).into_response(),
        None => no_render(&job_id),
    }
}

/// One output of a completed render job, handed over once and streamed
/// from its file, as its media type.
async fn render_output(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path((job_id, index)): axum::extract::Path<(String, usize)>,
) -> Response {
    let mut jobs = state.renders.jobs.lock().unwrap();
    let Some(job) = jobs
        .get_mut(&job_id)
        .filter(|job| job.requester == principal_of(&peer).0)
    else {
        return no_render(&job_id);
    };
    let media_type = match &job.state {
        crate::render::JobState::Completed { outputs, .. } => match outputs.get(index) {
            Some(output) => output.media_type,
            None => {
                return error(
                    StatusCode::NOT_FOUND,
                    fail(
                        "invalid_request",
                        format!("render {job_id} has no output {index}"),
                    ),
                )
            }
        },
        crate::render::JobState::Failed { error: reason, .. } => {
            return error(
                StatusCode::CONFLICT,
                fail(
                    "invalid_request",
                    format!("render {job_id} failed and has no output: {reason}"),
                ),
            )
        }
        crate::render::JobState::Cancelled => {
            return error(
                StatusCode::CONFLICT,
                fail(
                    "invalid_request",
                    format!("render {job_id} was cancelled and has no output"),
                ),
            )
        }
        _ => {
            return error(
                StatusCode::CONFLICT,
                fail(
                    "invalid_request",
                    format!("render {job_id} has not completed yet"),
                ),
            )
        }
    };
    let Some(file) = job.outputs.get_mut(index).and_then(Option::take) else {
        return error(
            StatusCode::GONE,
            fail(
                "invalid_request",
                format!("output {index} of render {job_id} was already read"),
            ),
        );
    };
    drop(jobs);
    // The output's file goes as it is taken; the file opened here reads on
    // until the answer has sent it.
    let opened = std::fs::File::open(&file);
    drop(file);
    match opened.and_then(|opened| streamed(opened, media_type)) {
        Ok(answer) => answer,
        Err(e) => error(
            StatusCode::INTERNAL_SERVER_ERROR,
            anyhow::anyhow!("output {index} of render {job_id}: {e}"),
        ),
    }
}

/// An open file's bytes as an answer of its media type, read as they go.
fn streamed(file: std::fs::File, media_type: &'static str) -> std::io::Result<Response> {
    use tokio::io::AsyncReadExt as _;
    let length = file.metadata()?.len();
    let parts =
        futures_util::stream::try_unfold(tokio::fs::File::from_std(file), |mut file| async move {
            let mut part = vec![0u8; 256 * 1024];
            let read = file.read(&mut part).await?;
            if read == 0 {
                return Ok::<_, std::io::Error>(None);
            }
            part.truncate(read);
            Ok(Some((axum::body::Bytes::from(part), file)))
        });
    Ok((
        [
            (axum::http::header::CONTENT_TYPE, media_type.to_owned()),
            (axum::http::header::CACHE_CONTROL, "no-store".to_owned()),
            (axum::http::header::CONTENT_LENGTH, length.to_string()),
        ],
        Body::from_stream(parts),
    )
        .into_response())
}

/// The latest preview picture of a running render job, as its media type.
async fn render_preview(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(job_id): axum::extract::Path<String>,
) -> Response {
    let jobs = state.renders.jobs.lock().unwrap();
    let Some(job) = jobs
        .get(&job_id)
        .filter(|job| job.requester == principal_of(&peer).0)
    else {
        return no_render(&job_id);
    };
    match &job.preview {
        Some((media_type, bytes)) => (
            [
                (axum::http::header::CONTENT_TYPE, *media_type),
                (axum::http::header::CACHE_CONTROL, "no-store"),
            ],
            bytes.clone(),
        )
            .into_response(),
        None => error(
            StatusCode::NOT_FOUND,
            fail(
                "invalid_request",
                format!("render {job_id} has no preview now"),
            ),
        ),
    }
}

/// Cancels a render job the caller asked for.
async fn render_cancel(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(job_id): axum::extract::Path<String>,
) -> Response {
    let asked = state
        .renders
        .jobs
        .lock()
        .unwrap()
        .get(&job_id)
        .is_some_and(|job| job.requester == principal_of(&peer).0);
    if !asked {
        return no_render(&job_id);
    }
    cancelled(&state, &job_id)
}

/// Cancels any render job, for the Server's own window.
async fn local_render_cancel(
    State(state): State<SharedState>,
    axum::extract::Path(job_id): axum::extract::Path<String>,
) -> Response {
    cancelled(&state, &job_id)
}

fn cancelled(state: &SharedState, job_id: &str) -> Response {
    match state.renders.cancel(job_id) {
        Some(cancelled) => Json(json!({ "cancelled": cancelled })).into_response(),
        None => no_render(job_id),
    }
}

/// This Server: who it is, what it runs on, and where it keeps its models.
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Host {
    pub endpoint_id: String,
    pub started_at: u64,
    pub version: String,
    pub engines: Vec<crate::contract::EngineState>,
    pub devices: Vec<crate::engines::Device>,
    pub memory_mib: u64,
    /// The computer as the recommendations' question states it, which every
    /// model's fit is weighed against.
    pub computer: crate::recommend::Computer,
    pub models_dir: std::path::PathBuf,
    pub platform_discovery_file: std::path::PathBuf,
}

/// The host, with each device's free memory as the system reads it now.
async fn host(State(state): State<SharedState>) -> Response {
    let engines = state.engine_states().await;
    let listed = state.engines.lock().unwrap().devices.clone();
    let snapshot = crate::memory::probe::snapshot(&listed);
    let devices = snapshot
        .devices
        .into_iter()
        .map(|d| crate::engines::Device {
            id: d.id,
            name: d.name,
            total_mib: d.total_mib,
            free_mib: d.free_mib,
        })
        .collect();
    Json(Host {
        endpoint_id: state.endpoint_id.to_string(),
        started_at: state.started_at,
        version: env!("CARGO_PKG_VERSION").to_owned(),
        engines,
        devices,
        memory_mib: snapshot.system.total_mib,
        computer: crate::recommend::computer_of(&state),
        models_dir: crate::paths::models_dir(),
        platform_discovery_file: crate::paths::platform_discovery_file(),
    })
    .into_response()
}

/// Every build this computer can run, the one each family uses, where
/// each family's builds come from, each family's newer build, each
/// family's switch to another build under way, the kinds of model no
/// runtime has a build for here, and whether the engine set names a faster
/// build for this device's graphics card.
#[derive(serde::Serialize, serde::Deserialize)]
pub struct Runtimes {
    pub engines: Vec<EngineListing>,
    pub selected: std::collections::BTreeMap<String, String>,
    pub upstream: std::collections::BTreeMap<String, String>,
    pub forks: std::collections::BTreeMap<String, std::collections::BTreeSet<String>>,
    pub updates: std::collections::BTreeMap<String, crate::updates::RuntimeUpdate>,
    pub switches: std::collections::BTreeMap<String, SwitchListing>,
    #[serde(rename = "kindsOff", default)]
    pub kinds_off: std::collections::BTreeSet<String>,
    pub upgradable: bool,
}

/// A family's switch to another build under way: the build it puts in
/// place, by selection name, whether an update started it, and whether
/// the switch itself has begun, which no cancel stops.
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwitchListing {
    pub to: String,
    pub update: bool,
    pub switching: bool,
}

/// An engine row as the Runtime page lists it: with what its install
/// holds on disk, and whether its family is unused — installed,
/// recommended to this host by no default row, and named by no model
/// record and no live plan.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineListing {
    #[serde(flatten)]
    pub row: crate::engines::EngineRow,
    pub unused: bool,
    pub installed_bytes: u64,
}

async fn local_engines(State(state): State<SharedState>) -> Response {
    let plans = crate::plans::list(&state);
    let models = state.models();
    let updates = crate::updates::listing(&state);
    let switches = state
        .switches
        .lock()
        .unwrap()
        .iter()
        .map(|(kind, switch)| {
            let listing = SwitchListing {
                to: switch.to.clone(),
                update: switch.update,
                switching: switch.switching,
            };
            (kind.clone(), listing)
        })
        .collect();
    let engines = state.engines.lock().unwrap();
    let named: HashSet<&str> = models
        .iter()
        .map(|m| m.engine.as_str())
        .chain(
            plans
                .iter()
                .filter(|p| p.state.live())
                .map(|p| p.runtime.engine.as_str()),
        )
        .collect();
    let recommended: HashSet<&str> = engines
        .rows
        .iter()
        .filter(|r| r.spec.is_default && crate::engines::ensure_host(&r.spec).is_ok())
        .map(|r| r.spec.engine.as_str())
        .collect();
    let rows: Vec<EngineListing> = engines
        .rows
        .iter()
        .map(|row| {
            let kind = row.spec.engine.as_str();
            EngineListing {
                row: row.clone(),
                unused: row.installed && !named.contains(kind) && !recommended.contains(kind),
                installed_bytes: row.installed_bytes,
            }
        })
        .collect();
    Json(Runtimes {
        kinds_off: crate::engines::kinds_off(&engines.rows),
        upgradable: engines.upgradable(),
        engines: rows,
        selected: engines.selected.clone(),
        upstream: crate::engines::Engines::upstreams(),
        forks: engines.forks.clone(),
        updates,
        switches,
    })
    .into_response()
}

#[derive(serde::Deserialize)]
struct ForkRef {
    engine: String,
    repo: String,
}

/// The upstream repository of a family that takes forks, for a
/// repository named in the form GitHub uses.
fn fork_family(kind: &str, repo: &str) -> Result<String, anyhow::Error> {
    if !crate::engines::valid_repo(repo) {
        return Err(fail(
            "invalid_request",
            "Enter the repository as owner/name",
        ));
    }
    crate::engines::Engines::upstreams()
        .remove(kind)
        .ok_or_else(|| {
            fail(
                "invalid_request",
                format!("{kind} is not a runtime family that takes forks"),
            )
        })
}

/// Adds a fork of a family: its repository's releases are read in the
/// family's layout and the builds for this host join the family's list.
async fn local_engines_fork_add(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(fork): Json<ForkRef>,
) -> Response {
    if let Some(refused) = here_only(
        &peer,
        "Only the Server's own device can add a source of runtime builds.",
    ) {
        return refused;
    }
    match fork_family(&fork.engine, &fork.repo) {
        Ok(upstream) if upstream == fork.repo => {
            return error(
                StatusCode::BAD_REQUEST,
                anyhow::anyhow!("{} is the upstream of {}", fork.repo, fork.engine),
            )
        }
        Ok(_) => {}
        Err(e) => return refuse(e),
    }
    let rows = match crate::runtime_catalog::releases(&state.http, &fork.engine, &fork.repo).await {
        Ok(rows) => rows,
        Err(e) => return error(StatusCode::BAD_GATEWAY, e),
    };
    let added = state
        .engines
        .lock()
        .unwrap()
        .add_fork(&fork.engine, &fork.repo, rows);
    match added {
        Ok(added) => {
            state.events.control(ControlEvent::CatalogChanged);
            Json(json!({ "added": added })).into_response()
        }
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}

/// Removes a fork and every build it brought; the family stops first
/// when it runs on one of them.
async fn local_engines_fork_remove(
    State(state): State<SharedState>,
    axum::extract::Path((engine, owner, name)): axum::extract::Path<(String, String, String)>,
) -> Response {
    let repo = format!("{owner}/{name}");
    let _plan = state.residency.lock().await;
    if let Err(e) = state.ensure_runtime_idle(&engine) {
        return refuse(e);
    }
    if state.engines.lock().unwrap().fork_selected(&engine, &repo) {
        state.stop_family(&engine).await;
    }
    let result = state.engines.lock().unwrap().remove_fork(&engine, &repo);
    match result {
        Ok(()) => {
            state.events.control(ControlEvent::CatalogChanged);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}

/// Re-runs the hardware survey and answers the devices and each row's
/// compatibility.
async fn local_survey(State(state): State<SharedState>) -> Response {
    let mut engines = {
        let guard = state.engines.lock().unwrap();
        crate::engines::Engines {
            rows: guard.rows.clone(),
            selected: guard.selected.clone(),
            wanted: guard.wanted.clone(),
            forks: guard.forks.clone(),
            devices: Vec::new(),
        }
    };
    engines.resurvey().await;
    let (platform, arch) = crate::engines::host();
    let body = json!({
        "platform": platform,
        "arch": arch,
        "devices": engines.devices,
        "engines": engines.rows.iter().map(|r| json!({
            "name": r.spec.name,
            "installed": r.installed,
            "status": r.status,
        })).collect::<Vec<_>>(),
    });
    {
        let mut guard = state.engines.lock().unwrap();
        for surveyed in engines.rows {
            if let Some(row) = guard.rows.iter_mut().find(|r| {
                crate::engines::selection_name(&r.spec)
                    == crate::engines::selection_name(&surveyed.spec)
            }) {
                row.status = surveyed.status;
                row.supported_options = surveyed.supported_options;
                row.supported_values = surveyed.supported_values;
                row.checkpoint_spacing = surveyed.checkpoint_spacing;
            }
        }
        guard.devices = engines.devices;
        if let Err(e) = guard.save() {
            return error(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
    }
    state.events.control(ControlEvent::EngineState {
        engines: state.engine_states().await,
    });
    Json(body).into_response()
}

#[derive(serde::Deserialize)]
struct EngineSelect {
    engine: String,
    name: String,
}

#[derive(serde::Deserialize)]
struct Refresh {
    /// The family whose sources are read; every family's when absent.
    engine: Option<String>,
}

/// Reads the releases of a family's sources, or of every family's, and
/// lists what they carry; nothing is downloaded.
async fn local_engines_refresh(
    State(state): State<SharedState>,
    Json(refresh): Json<Refresh>,
) -> Response {
    match crate::updates::check(&state, refresh.engine.as_deref()).await {
        Ok(summary) => Json(summary).into_response(),
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct Family {
    engine: String,
}

/// Starts putting a family's newer build in its selected build's place.
async fn local_engines_update(
    State(state): State<SharedState>,
    Json(family): Json<Family>,
) -> Response {
    match crate::updates::install(&state, &family.engine) {
        Ok(to) => (StatusCode::ACCEPTED, Json(json!({ "to": to }))).into_response(),
        Err(e) => refuse(e),
    }
}

/// Stops a family's install or update under way before its switch
/// begins; the build in use stays, and a build it downloaded is removed
/// where nothing else holds it.
async fn local_engines_cancel(
    State(state): State<SharedState>,
    Json(family): Json<Family>,
) -> Response {
    match state.cancel_switch(&family.engine) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => refuse(e),
    }
}

/// Each family's newer build, by family.
async fn local_engines_updates(State(state): State<SharedState>) -> Response {
    Json(crate::updates::listing(&state)).into_response()
}

/// Marks every notice of a newer build seen.
async fn local_engines_updates_seen(State(state): State<SharedState>) -> Response {
    crate::updates::seen(&state);
    StatusCode::NO_CONTENT.into_response()
}

async fn local_engines_remove(
    State(state): State<SharedState>,
    Json(pick): Json<EngineSelect>,
) -> Response {
    let _plan = state.residency.lock().await;
    if let Err(e) = state.ensure_runtime_idle(&pick.engine) {
        return refuse(e);
    }
    let selected = state
        .engines
        .lock()
        .unwrap()
        .selected
        .get(&pick.engine)
        .is_some_and(|s| s == &pick.name);
    if selected {
        state.stop_family(&pick.engine).await;
    }
    match state
        .engines
        .lock()
        .unwrap()
        .remove(&pick.engine, &pick.name)
    {
        Ok(()) => {
            state.events.control(ControlEvent::CatalogChanged);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct EngineRef {
    name: String,
}

/// Makes a row its family's build: downloads it into the data root where
/// it is not on disk, then switches to it once the family is idle and
/// removes the build it replaces. Answers as soon as the task is spawned;
/// `installing` on the row carries the progress and each step, and
/// `installError` the words where it does not take over. The family's
/// build is then the person's choice, which no upgrade to a faster build
/// changes.
async fn local_engines_install(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(pick): Json<EngineRef>,
) -> Response {
    let row = state
        .engines
        .lock()
        .unwrap()
        .row(&pick.name)
        .map(|r| (r.spec.clone(), r.installed));
    let Some((spec, installed)) = row else {
        return error(
            StatusCode::NOT_FOUND,
            anyhow::anyhow!("no engine named {}", pick.name),
        );
    };
    let kind = spec.engine.clone();
    let started = if installed {
        state.use_build(spec)
    } else {
        if let Some(refused) = source_here_only(&state, &peer, &spec) {
            return refused;
        }
        state.request_engine(spec, true)
    };
    match started {
        Ok(()) => {
            crate::updates::settle(&state, &kind);
            StatusCode::ACCEPTED.into_response()
        }
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct PrepareRequest {
    /// Who the plan is for; the user's library when absent.
    owner: Option<crate::plans::Owner>,
    /// The build of the model's family the owner needs; the family's
    /// selected or default build when absent.
    runtime: Option<crate::plans::RuntimeRef>,
    /// A row of this Server's catalogue; a Hugging Face file when absent.
    catalogue: Option<String>,
    hf: Option<HuggingFaceRef>,
}

/// The plan for a catalogue row or a Hugging Face file on this machine:
/// the runtime that runs it, whether that runtime must be installed, and
/// what the whole of it costs. Nothing is written until the plan is
/// approved.
async fn local_plans_prepare(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    Json(req): Json<PrepareRequest>,
) -> Response {
    prepare_plan(&state, principal_of(&peer).0, reach_of(&peer), req).await
}

async fn prepare_plan(
    state: &SharedState,
    requester: &str,
    reach: Reach,
    req: PrepareRequest,
) -> Response {
    let model = match requested_model(state, reach, req.catalogue, req.hf).await {
        Ok(model) => model,
        Err(refused) => return refused,
    };
    if let Some(runtime) = &req.runtime {
        if let Err(e) = list_build(state, &model.engine, runtime).await {
            return refuse(e);
        }
    }
    let owner = req.owner.unwrap_or(crate::plans::Owner::Library);
    match crate::plans::prepare(state, requester, owner, model, req.runtime.as_ref()) {
        Ok(plan) => Json(plan).into_response(),
        Err(e) => refuse(e),
    }
}

/// Lists a build an owner names where the family does not list it yet:
/// the repository's releases are read in the family's layout and its
/// builds for this host join the list. The repository is recorded as a
/// fork only by the approval that installs from it.
async fn list_build(
    state: &SharedState,
    kind: &str,
    runtime: &crate::plans::RuntimeRef,
) -> Result<(), anyhow::Error> {
    fork_family(kind, &runtime.repo)?;
    let listed = state.engines.lock().unwrap().rows.iter().any(|row| {
        row.spec.engine == kind && row.spec.repo == runtime.repo && row.spec.build == runtime.build
    });
    if listed {
        return Ok(());
    }
    let rows = crate::runtime_catalog::releases(&state.http, kind, &runtime.repo)
        .await
        .map_err(|e| fail("engine_absent", format!("{}: {e:#}", runtime.repo)))?;
    state.engines.lock().unwrap().list_rows(rows)?;
    Ok(())
}

async fn local_plans_deny(
    State(state): State<SharedState>,
    axum::extract::Path(digest): axum::extract::Path<String>,
) -> Response {
    match crate::plans::deny(&state, &digest) {
        Ok(plan) => Json(plan).into_response(),
        Err(e) => refuse(e),
    }
}

/// Every plan this Server holds.
#[derive(serde::Serialize, serde::Deserialize)]
pub struct Plans {
    pub plans: Vec<crate::plans::Plan>,
}

async fn local_plans(State(state): State<SharedState>) -> Response {
    Json(Plans {
        plans: crate::plans::list(&state),
    })
    .into_response()
}

async fn local_plans_approve(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(digest): axum::extract::Path<String>,
) -> Response {
    let installs = state
        .plans
        .lock()
        .unwrap()
        .get(&digest)
        .filter(|plan| plan.install)
        .map(|plan| plan.runtime.clone());
    if let Some(refused) = installs.and_then(|runtime| source_here_only(&state, &peer, &runtime)) {
        return refused;
    }
    match crate::plans::approve(&state, &digest).await {
        Ok(plan) => Json(plan).into_response(),
        Err(e) => refuse(e),
    }
}

async fn local_plans_cancel(
    State(state): State<SharedState>,
    axum::extract::Path(digest): axum::extract::Path<String>,
) -> Response {
    match crate::plans::cancel(&state, &digest, None) {
        Ok(plan) => Json(plan).into_response(),
        Err(e) => refuse(e),
    }
}

async fn local_plans_discard(
    State(state): State<SharedState>,
    axum::extract::Path(digest): axum::extract::Path<String>,
) -> Response {
    match crate::plans::discard(&state, &digest, None) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => refuse(e),
    }
}

/// The plan of a model's load under the settings the resolution order
/// gives it, from the build's fit tool, against the memory as it stands
/// with the model itself unloaded: the plan the catalogue states for the
/// model's saved settings, for the settings the person is editing.
async fn local_models_estimate(
    State(state): State<SharedState>,
    Json(req): Json<LoadRequest>,
) -> Response {
    let Some(model) = state.model(&req.id) else {
        return error(
            StatusCode::NOT_FOUND,
            fail("model_unknown", format!("no model named {}", req.id)),
        );
    };
    if !crate::library::weights_path(&model).is_some_and(|p| p.exists()) {
        return error(
            StatusCode::CONFLICT,
            fail(
                "model_unavailable",
                format!("{} is not downloaded", model.id),
            ),
        );
    }
    if let Err(e) = state.engines.lock().unwrap().selected_binary(&model.engine) {
        return error(StatusCode::CONFLICT, e);
    }
    let config = state.resolved_config(&model, &req.config);
    let library = state.models();
    let validation = {
        let engines = state.engines.lock().unwrap();
        crate::load::validate_supported(
            &config,
            &model,
            &library,
            &engines.selected_options(&model.engine),
            &engines.selected_values(&model.engine),
        )
    };
    if let Err(e) = validation {
        return refuse(e);
    }
    if config.draft_model.is_some() {
        return error(
            StatusCode::BAD_REQUEST,
            fail(
                "invalid_config",
                "This runtime's fit tool cannot estimate the target and draft models together",
            ),
        );
    }
    let args = match crate::load::estimate_args(&config, &model, &library) {
        Ok(args) => args,
        Err(e) => return error(StatusCode::CONFLICT, e),
    };
    let estimate = match crate::reads::estimate(&state, &model, &args).await {
        Ok(estimate) => estimate,
        Err(e) => return refuse(e),
    };
    let snapshot = crate::memory::probe::snapshot(&estimate.listed);
    let settings = state.settings.read().unwrap().clone();
    let holders: Vec<crate::memory::Holder> = state
        .memory_holders()
        .await
        .into_iter()
        .filter(|holder| holder.id != model.id)
        .collect();
    let asked = state.asked(&model.id);
    match state.memory_plan(
        &model, &config, asked, &estimate, &snapshot, &holders, &settings,
    ) {
        Some(plan) => Json(plan).into_response(),
        None => error(
            StatusCode::CONFLICT,
            fail(
                "engine_absent",
                format!("No usable {} build is selected", model.engine),
            ),
        ),
    }
}

/// The memory view: every device and system memory as the system reads
/// them now, what the Server keeps free, what each loaded model holds,
/// what a new load could take, and the broker's recent decisions.
async fn local_memory(State(state): State<SharedState>) -> Response {
    let listed = state.engines.lock().unwrap().devices.clone();
    let snapshot = crate::memory::probe::snapshot(&listed);
    let settings = state.settings.read().unwrap().clone();
    let limits = crate::memory::limits(&settings);
    let holders = state.memory_holders().await;
    let headroom = crate::memory::headroom(&snapshot, &limits, &holders);
    let spills = state.spills().await;
    let models: Vec<serde_json::Value> = holders
        .iter()
        .map(|holder| {
            let spilled = spills.get(&holder.id).copied().unwrap_or(0);
            json!({
                "id": holder.id,
                "name": holder.name,
                "claim": holder.claim,
                "busy": holder.busy,
                "pinned": holder.pinned,
                "spilledMib": if spilled > crate::state::SPILL_MIB { spilled } else { 0 },
            })
        })
        .collect();
    Json(json!({
        "devices": snapshot.devices,
        "system": snapshot.system,
        "reserveMib": limits.reserve_mib,
        "systemReserveMib": limits.system_reserve_mib,
        "headroom": headroom,
        "models": models,
        "decisions": state.journal.entries(),
    }))
    .into_response()
}

async fn local_telemetry(State(state): State<SharedState>) -> Response {
    Json(crate::telemetry::state(&state)).into_response()
}

#[derive(serde::Deserialize)]
struct Sharing {
    on: bool,
}

async fn local_telemetry_sharing(
    State(state): State<SharedState>,
    Json(sharing): Json<Sharing>,
) -> Response {
    match crate::telemetry::share(&state, sharing.on).await {
        Ok(telemetry) => Json(telemetry).into_response(),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Installation {
    installation_id: String,
}

/// The installation id of this computer's desktop client, which its
/// events carry from now on, as the contract's events check it: an RFC
/// 9562 UUID.
async fn local_telemetry_installation(
    State(state): State<SharedState>,
    Json(installation): Json<Installation>,
) -> Response {
    let id = uuid::Uuid::parse_str(&installation.installation_id)
        .ok()
        .filter(|id| {
            id.get_variant() == uuid::Variant::RFC4122 && (1..=8).contains(&id.get_version_num())
        });
    let Some(id) = id else {
        return error(
            StatusCode::BAD_REQUEST,
            fail("invalid_request", "installationId is a UUID"),
        );
    };
    match crate::telemetry::tell_installation(&state, id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn local_settings(State(state): State<SharedState>) -> Response {
    Json(state.settings.read().unwrap().clone()).into_response()
}

/// Applies settings immediately, restarting an idle router when necessary.
async fn local_settings_patch(
    State(state): State<SharedState>,
    Json(patch): Json<serde_json::Value>,
) -> Response {
    let _plan = state.residency.lock().await;
    let previous = state.settings.read().unwrap().clone();
    let merged = {
        let current = state.settings.read().unwrap().clone();
        let mut value = serde_json::to_value(&current).expect("settings serialise");
        let Some(object) = value.as_object_mut() else {
            unreachable!()
        };
        let Some(fields) = patch.as_object() else {
            return error(
                StatusCode::BAD_REQUEST,
                anyhow::anyhow!("body is not an object"),
            );
        };
        for (k, v) in fields {
            if k == "modelsFolder" {
                return error(
                    StatusCode::BAD_REQUEST,
                    fail(
                        "invalid_request",
                        "The models folder changes through /local/models/folder, which moves the models",
                    ),
                );
            }
            if !object.contains_key(k) {
                return error(
                    StatusCode::BAD_REQUEST,
                    anyhow::anyhow!("no setting named {k}"),
                );
            }
            object.insert(k.clone(), v.clone());
        }
        match serde_json::from_value::<crate::settings::Settings>(value) {
            Ok(settings) => settings,
            Err(e) => return error(StatusCode::BAD_REQUEST, e.into()),
        }
    };
    if let Err(e) = merged.validate() {
        return error(StatusCode::BAD_REQUEST, e);
    }
    if let Some(id) = &merged.vision_model {
        if !state
            .model(id)
            .is_some_and(|m| m.capabilities.vision && crate::library::present(&m))
        {
            return error(
                StatusCode::BAD_REQUEST,
                fail(
                    "invalid_config",
                    "Vision model must name a downloaded model with vision support",
                ),
            );
        }
    }
    // The count is on the router's command line and the minimum context in
    // the preset every model inherits; the memory limits apply per load.
    let restart = previous.max_loaded != merged.max_loaded
        || previous.fit_min_context != merged.fit_min_context;
    if restart {
        for kind in state.engines.lock().unwrap().server_kinds() {
            if let Err(e) = state.ensure_runtime_idle(&kind) {
                return refuse(e);
            }
        }
    }
    if previous.render_mode != merged.render_mode && !state.renders.active(None).is_empty() {
        return error(
            StatusCode::CONFLICT,
            fail(
                "no_capacity",
                "Wait for media jobs to finish before changing concurrency",
            ),
        );
    }
    let merged = {
        let mut current = state.settings.write().unwrap();
        let merged = crate::settings::Settings {
            models_folder: current.models_folder.clone(),
            ..merged
        };
        if let Err(e) = crate::settings::save(&merged) {
            return error(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
        *current = merged.clone();
        merged
    };
    crate::diagnostics::configure(merged.verbose_logs, merged.redact_logs);
    match (previous.upgrade_runtimes, merged.upgrade_runtimes) {
        (true, false) => crate::updates::stop_upgrade(&state),
        (false, true) => crate::updates::wake_upgrade(&state),
        _ => {}
    }
    if restart {
        let running: Vec<String> = state.routers.lock().await.keys().cloned().collect();
        for kind in running {
            state.stop_family(&kind).await;
            if let Err(e) = state.router_start(&kind).await {
                return refuse(e);
            }
        }
    }
    state.events.control(ControlEvent::CatalogChanged);
    Json(merged).into_response()
}

#[derive(serde::Deserialize)]
struct DiscoverQuery {
    #[serde(default)]
    q: String,
    #[serde(default)]
    sort: String,
    task: String,
    /// The short codes of the languages a speech model must hear, with commas
    /// between them.
    #[serde(default)]
    language: String,
}

impl DiscoverQuery {
    fn languages(&self) -> std::result::Result<Vec<String>, anyhow::Error> {
        self.language
            .split(',')
            .filter(|code| !code.is_empty())
            .map(|code| {
                if crate::huggingface::is_language_code(code) {
                    Ok(code.to_owned())
                } else {
                    Err(fail(
                        "invalid_request",
                        format!("\"{code}\" is not a language code"),
                    ))
                }
            })
            .collect()
    }
}

/// The repositories a Hugging Face listing names among the models of one
/// task: a search where `q` has text, the whole set otherwise, in the
/// order `sort` asks for. Every read here answers a person's own act, on
/// this computer or on a paired one: nothing reads Hugging Face on a
/// timer.
async fn discover(state: &SharedState, reach: Reach, query: DiscoverQuery) -> Response {
    let languages = match query.languages() {
        Ok(languages) => languages,
        Err(e) => return refuse(e),
    };
    match crate::huggingface::search(
        &state.http,
        reach,
        query.q.trim(),
        &query.sort,
        &query.task,
        &languages,
    )
    .await
    {
        Ok(found) => {
            state.learn_speech(&found);
            Json(found).into_response()
        }
        Err(e) => refuse(e),
    }
}

/// Discover's search for the person on this computer, with the token they
/// stored.
async fn local_discover(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Query(query): axum::extract::Query<DiscoverQuery>,
) -> Response {
    discover(&state, reach_of(&peer), query).await
}

/// Discover's search for an app or a paired computer, which reaches the
/// public repositories alone.
async fn public_discover(
    State(state): State<SharedState>,
    axum::extract::Query(query): axum::extract::Query<DiscoverQuery>,
) -> Response {
    discover(&state, Reach::Public, query).await
}

/// One repository's model card, as markdown.
async fn local_discover_readme(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path((owner, repo)): axum::extract::Path<(String, String)>,
) -> Response {
    match crate::huggingface::readme(&state.http, reach_of(&peer), &format!("{owner}/{repo}")).await
    {
        Ok(text) => (
            [(
                axum::http::header::CONTENT_TYPE,
                "text/markdown; charset=utf-8",
            )],
            text,
        )
            .into_response(),
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct OpenBody {
    url: String,
}

/// Opens a web page in the user's browser, for the dashboard, which has
/// no browser of its own. Only an `https:` address is opened.
async fn local_open(Json(body): Json<OpenBody>) -> Response {
    let url = match reqwest::Url::parse(&body.url) {
        Ok(url) if url.scheme() == "https" && url.host_str().is_some() => url,
        _ => {
            return error(
                StatusCode::BAD_REQUEST,
                anyhow::anyhow!("only an https: address is opened"),
            )
        }
    };
    match open::that(url.as_str()) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e.into()),
    }
}

/// The pipelines the selected Python runtime exports, which decide the
/// Diffusers repositories Explore offers; none while no such runtime is
/// installed.
fn pipelines(state: &SharedState) -> Option<Vec<String>> {
    state
        .engines
        .lock()
        .unwrap()
        .selected_values("diffusers")
        .remove("pipelines")
}

/// The files of one repository a pull could name, each with the bytes it
/// would write, whether its checksum is published and the companion files
/// it needs beside it.
async fn discover_repo(state: &SharedState, reach: Reach, repo: &str) -> Response {
    match crate::huggingface::candidates(
        &state.http,
        reach,
        repo,
        pipelines(state).as_deref(),
        &state.models(),
        &state.recommended.usual_parts(),
    )
    .await
    {
        Ok(listing) => Json(listing).into_response(),
        Err(e) => refuse(e),
    }
}

/// One repository's files for the person on this computer, with the token
/// they stored.
async fn local_discover_repo(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path((owner, repo)): axum::extract::Path<(String, String)>,
) -> Response {
    discover_repo(&state, reach_of(&peer), &format!("{owner}/{repo}")).await
}

/// One public repository's files for an app or a paired computer.
async fn public_discover_repo(
    State(state): State<SharedState>,
    axum::extract::Path((owner, repo)): axum::extract::Path<(String, String)>,
) -> Response {
    discover_repo(&state, Reach::Public, &format!("{owner}/{repo}")).await
}

#[derive(serde::Deserialize)]
struct RelatedQuery {
    relation: String,
    cursor: Option<String>,
}

async fn local_related(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path((owner, repo)): axum::extract::Path<(String, String)>,
    axum::extract::Query(query): axum::extract::Query<RelatedQuery>,
) -> Response {
    match crate::huggingface::related(
        &state.http,
        reach_of(&peer),
        &format!("{owner}/{repo}"),
        &query.relation,
        query.cursor.as_deref(),
    )
    .await
    {
        Ok(rows) => Json(rows).into_response(),
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct RoleQuery {
    role: String,
}

/// The weights files of a repository that could fill a companion role of
/// a model whose own repository lacks it.
async fn local_companion_files(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path((owner, repo)): axum::extract::Path<(String, String)>,
    axum::extract::Query(query): axum::extract::Query<RoleQuery>,
) -> Response {
    match crate::huggingface::companion_files(
        &state.http,
        reach_of(&peer),
        &format!("{owner}/{repo}"),
        &query.role,
    )
    .await
    {
        Ok(files) => Json(json!({ "files": files })).into_response(),
        Err(e) => refuse(e),
    }
}

#[derive(serde::Deserialize)]
struct HfToken {
    token: String,
}

/// Whether a Hugging Face token is held, which is all a surface may know
/// of it.
#[derive(serde::Serialize, serde::Deserialize)]
pub struct TokenHeld {
    pub stored: bool,
}

async fn local_hf_token_stored() -> Response {
    Json(TokenHeld {
        stored: crate::huggingface::stored_token().is_some(),
    })
    .into_response()
}

/// Writes the Hugging Face token a gated repository needs into the
/// operating system's keychain. No route reads it back: the pull presents
/// it and nothing else ever sees it. An empty string clears it.
async fn local_hf_token(
    peer: Option<axum::Extension<Peer>>,
    Json(body): Json<HfToken>,
) -> Response {
    if let Some(refused) = here_only(
        &peer,
        "Only the Server's own device can save the Hugging Face token.",
    ) {
        return refused;
    }
    match crate::huggingface::save_token(body.token.trim()) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

/// Who may let a computer manage this Server: its own computer, or any
/// manager of a headless Server, which has no person at it.
fn lets_manage(state: &SharedState, peer: &Option<axum::Extension<Peer>>) -> bool {
    peer.is_none() || state.headless
}

/// How the asker can change a computer's management.
#[derive(Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Switch {
    Any,
    /// Only the Server's own computer switches it on.
    Off,
    /// Hearthscale on the account of a headless Server always manages it.
    Account,
    /// A headless Server with no Hearthscale on its account keeps the one
    /// computer that manages it.
    Only,
}

impl Switch {
    pub fn changes(self) -> bool {
        matches!(self, Switch::Any | Switch::Off)
    }
}

fn kept(state: &SharedState, id: &str, on_account: bool) -> Option<Switch> {
    if !state.headless {
        None
    } else if on_account {
        Some(Switch::Account)
    } else {
        (state.account.computers().is_empty() && crate::grants::managers() == [id])
            .then_some(Switch::Only)
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceRow {
    pub kind: String,
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub connected: bool,
    pub since: Option<u64>,
    pub models: Vec<String>,
    pub manages: bool,
    pub switch: Option<Switch>,
}

/// A grant that asked for nothing still has a row: its revoke sits on it.
async fn local_surfaces(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
) -> Response {
    let free = if lets_manage(&state, &peer) {
        Switch::Any
    } else {
        Switch::Off
    };
    let resident = state.resident_ids().await;
    let models = state.models();
    let connected: HashMap<String, u64> = state
        .peers
        .lock()
        .unwrap()
        .iter()
        .map(|(id, link)| (id.clone(), link.since))
        .collect();
    let surfaces = state.surfaces.lock().unwrap();
    let holding = |principal: &str| -> Vec<String> {
        surfaces
            .get(principal)
            .map(|s| {
                let mut held: Vec<String> = s
                    .models
                    .keys()
                    .filter(|id| resident.contains(id))
                    .filter_map(|id| models.iter().find(|model| model.id == *id))
                    .map(|model| state.label(model))
                    .collect();
                held.sort();
                held
            })
            .unwrap_or_default()
    };
    let mut rows: Vec<SurfaceRow> = Vec::new();
    if let Some(platform) = surfaces.get("loopback") {
        rows.push(SurfaceRow {
            kind: platform.kind.to_owned(),
            id: "loopback".to_owned(),
            name: None,
            connected: true,
            since: Some(platform.since),
            models: holding("loopback"),
            manages: true,
            switch: None,
        });
    }
    let grants = crate::grants::list();
    let account = state.account.computers();
    for id in &grants {
        let on_account = account.iter().any(|device| device.endpoint_id == *id);
        rows.push(SurfaceRow {
            kind: "peer".to_owned(),
            id: id.clone(),
            name: None,
            connected: connected.contains_key(id),
            since: connected
                .get(id)
                .copied()
                .or(surfaces.get(id).map(|s| s.since)),
            models: holding(id),
            manages: crate::link::manages(&state, id),
            switch: Some(kept(&state, id, on_account).unwrap_or(free)),
        });
    }
    for device in account {
        let id = device.endpoint_id;
        if grants.contains(&id) {
            continue;
        }
        rows.push(SurfaceRow {
            kind: "account".to_owned(),
            name: Some(device.name),
            connected: connected.contains_key(&id),
            since: connected.get(&id).copied(),
            models: holding(&id),
            manages: crate::link::manages(&state, &id),
            switch: Some(kept(&state, &id, true).unwrap_or(free)),
            id,
        });
    }
    Json(rows).into_response()
}

async fn local_knocks() -> Response {
    Json(crate::knocks::list()).into_response()
}

#[derive(serde::Deserialize)]
struct KnockAnswer {
    approve: bool,
    manage: bool,
}

/// The one answer to one knock: approval writes the standing grant,
/// refusal is recorded; either way the frame tells every surface.
async fn local_knock_answer(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(endpoint_id): axum::extract::Path<String>,
    Json(answer): Json<KnockAnswer>,
) -> Response {
    if answer.manage && !lets_manage(&state, &peer) {
        return error(StatusCode::FORBIDDEN, fail("not_approved", LET_MANAGE_HERE));
    }
    match crate::knocks::answer(&endpoint_id, answer.approve, answer.manage) {
        Ok(knock) => {
            state.events.local(LocalEvent::KnocksChanged);
            Json(knock).into_response()
        }
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}

fn read_json_file(path: &std::path::Path) -> serde_json::Value {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str(t.trim_start_matches('\u{feff}')).ok())
        .unwrap_or(serde_json::Value::Null)
}

/// The machine-shared appearance preference for the shell UI: the scheme,
/// and for each scheme the colourway folder it names, with that scheme's
/// sheet where the shared themes directory holds the folder. Mirrors the
/// desktop app's reader: the shared file first, this app's own data-dir
/// file overriding per field. A colourway there is a folder holding
/// `manifest.json` (its name), `light.css` and `dark.css`; a colourway
/// that ships with the client is not there, and the UI wears it from the
/// client's own folder of them.
async fn local_appearance() -> Response {
    let shared = crate::paths::shared_dir();
    let mut scheme = "system".to_string();
    let mut light_name: Option<String> = None;
    let mut dark_name: Option<String> = None;
    for path in [
        shared.join("appearance.json"),
        crate::paths::data_dir().join("appearance.json"),
    ] {
        let v = read_json_file(&path);
        if let Some(s) = v.get("scheme").and_then(|s| s.as_str()) {
            if matches!(s, "system" | "light" | "dark") {
                scheme = s.to_string();
            }
        }
        if let Some(t) = v.get("light") {
            light_name = t.as_str().map(String::from);
        }
        if let Some(t) = v.get("dark") {
            dark_name = t.as_str().map(String::from);
        }
    }
    // Each scheme wears its own colourway's sheet for that scheme.
    let worn = |folder: Option<String>, file: &str| -> serde_json::Value {
        let Some(folder) = folder else {
            return serde_json::Value::Null;
        };
        let dir = shared.join("themes").join(&folder);
        let sheet = read_json_file(&dir.join("manifest.json"))
            .get("name")
            .and_then(|name| name.as_str())
            .and_then(|_| std::fs::read_to_string(dir.join(file)).ok());
        json!({ "folder": folder, "sheet": sheet })
    };
    let light = worn(light_name, "light.css");
    let dark = worn(dark_name, "dark.css");
    Json(json!({ "scheme": scheme, "light": light, "dark": dark })).into_response()
}

#[derive(serde::Deserialize)]
struct GrantRef {
    id: String,
}

#[derive(serde::Deserialize)]
struct Manages {
    manage: bool,
}

const LET_MANAGE_HERE: &str = "Only the Server's own device can let another device manage it.";
const KEPT_ACCOUNT: &str =
    "Hearthscale on the Server's account always manages a Server that has a setup page.";
const KEPT_ONLY: &str = "A Server that has a setup page keeps one device that can manage it.";

/// Held across each check of who keeps managing and the change it allows.
static MANAGERS: std::sync::Mutex<()> = std::sync::Mutex::new(());

async fn local_manager(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Path(endpoint_id): axum::extract::Path<String>,
    Json(body): Json<Manages>,
) -> Response {
    let endpoint_id = match crate::grants::normal(&endpoint_id) {
        Ok(id) => id,
        Err(e) => return error(StatusCode::BAD_REQUEST, e),
    };
    let on_account = state
        .account
        .computers()
        .iter()
        .any(|device| device.endpoint_id == endpoint_id);
    let _turn = MANAGERS.lock().unwrap_or_else(|e| e.into_inner());
    let kept = kept(&state, &endpoint_id, on_account).filter(|_| !body.manage);
    if let Some(kept) = kept {
        let words = if kept == Switch::Account {
            KEPT_ACCOUNT
        } else {
            KEPT_ONLY
        };
        return error(StatusCode::CONFLICT, fail("invalid_request", words));
    }
    if body.manage && !lets_manage(&state, &peer) {
        return error(StatusCode::FORBIDDEN, fail("not_approved", LET_MANAGE_HERE));
    }
    match crate::grants::set_manages(&endpoint_id, body.manage, on_account) {
        Ok(()) => {
            state.events.local(LocalEvent::GrantsChanged);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}

/// Revokes a grant and ends the peer's connection with it.
async fn local_revoke(State(state): State<SharedState>, Json(g): Json<GrantRef>) -> Response {
    let id = match crate::grants::normal(&g.id) {
        Ok(id) => id,
        Err(e) => return error(StatusCode::BAD_REQUEST, e),
    };
    let _turn = MANAGERS.lock().unwrap_or_else(|e| e.into_inner());
    if kept(&state, &id, false) == Some(Switch::Only) {
        return error(StatusCode::CONFLICT, fail("invalid_request", KEPT_ONLY));
    }
    match crate::grants::remove(&id) {
        Ok(()) => {
            state.drop_peer(&id);
            if let Err(e) = crate::knocks::answer(&id, false, false) {
                tracing::warn!("the revoked {id} was not recorded as refused: {e:#}");
            }
            state.events.local(LocalEvent::GrantsChanged);
            state.events.local(LocalEvent::KnocksChanged);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    pub id: String,
    pub connected_at: u64,
    pub account: bool,
}

async fn local_peers(State(state): State<SharedState>) -> Response {
    let connected: Vec<(String, u64)> = state
        .peers
        .lock()
        .unwrap()
        .iter()
        .map(|(id, link)| (id.clone(), link.since))
        .collect();
    let peers: Vec<Connection> = connected
        .into_iter()
        .map(|(id, connected_at)| Connection {
            account: state.account.device(&id).is_some(),
            id,
            connected_at,
        })
        .collect();
    Json(peers).into_response()
}

async fn local_quit(State(state): State<SharedState>) -> Response {
    state.ask_quit();
    StatusCode::NO_CONTENT.into_response()
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Account {
    pub linked: bool,
    pub linking: Option<String>,
    pub api: String,
    pub partner: Option<String>,
    pub companion: bool,
    pub proof: Option<String>,
}

#[derive(serde::Deserialize)]
struct AccountQuery {
    challenge: Option<String>,
}

async fn local_account(
    State(state): State<SharedState>,
    peer: Option<axum::Extension<Peer>>,
    axum::extract::Query(query): axum::extract::Query<AccountQuery>,
) -> Response {
    if query.challenge.is_some() {
        if let Some(refused) = here_only(
            &peer,
            "Only the client on the Server's own device can ask for the proof.",
        ) {
            return refused;
        }
    }
    let proof = match query.challenge {
        Some(challenge) => match crate::link::prove(&state, &challenge) {
            Some(proof) => Some(proof),
            None => {
                return error(
                    StatusCode::BAD_REQUEST,
                    anyhow::anyhow!("the challenge is not 64 lowercase hex digits"),
                )
            }
        },
        None => None,
    };
    let stored = crate::link::stored_token();
    Json(Account {
        linked: stored.is_some(),
        linking: peer
            .is_none()
            .then(|| state.account.approval_page())
            .flatten(),
        api: stored
            .as_ref()
            .map_or_else(crate::link::api_base, |stored| stored.api_base.clone()),
        partner: stored.and_then(|stored| stored.partner),
        companion: state.account.companion_waits(),
        proof,
    })
    .into_response()
}

/// The page a link is approved at.
#[derive(serde::Serialize, serde::Deserialize)]
pub struct LinkPage {
    pub url: String,
}

async fn local_link(State(state): State<SharedState>) -> Response {
    match crate::link::in_browser(&state).await {
        Ok(Some(url)) => Json(LinkPage { url }).into_response(),
        Ok(None) => error(StatusCode::CONFLICT, anyhow::anyhow!("already linked")),
        Err(e) => error(StatusCode::BAD_GATEWAY, e),
    }
}

#[derive(serde::Deserialize)]
struct Partner {
    partner: String,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionLink {
    pub link_id: String,
}

async fn local_link_companion(
    State(state): State<SharedState>,
    Json(body): Json<Partner>,
) -> Response {
    use crate::link::Companion;
    let partner = match body.partner.parse::<iroh::EndpointId>() {
        Ok(partner) => partner.to_string(),
        Err(e) => {
            return error(
                StatusCode::BAD_REQUEST,
                anyhow::anyhow!("the partner is not an endpoint id: {e}"),
            )
        }
    };
    match crate::link::as_companion(&state, &partner).await {
        Ok(Companion::Waits(link_id)) => Json(CompanionLink { link_id }).into_response(),
        Ok(Companion::BrowserWaits) => error(
            StatusCode::CONFLICT,
            anyhow::anyhow!("A link of this Server waits for its approval in the browser."),
        ),
        Ok(Companion::Linked) => error(
            StatusCode::CONFLICT,
            anyhow::anyhow!("already linked with this partner"),
        ),
        Err(e) => error(StatusCode::BAD_GATEWAY, e),
    }
}

async fn local_link_companion_end(State(state): State<SharedState>) -> Response {
    crate::link::end_companion(&state).await;
    StatusCode::NO_CONTENT.into_response()
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Joining {
    link_id: String,
    endpoint_id: String,
}

async fn local_link_approve(
    State(state): State<SharedState>,
    Json(link): Json<Joining>,
) -> Response {
    use crate::link::Approval;
    let endpoint_id = match link.endpoint_id.parse::<iroh::EndpointId>() {
        Ok(endpoint_id) => endpoint_id.to_string(),
        Err(e) => {
            return error(
                StatusCode::BAD_REQUEST,
                anyhow::anyhow!("the endpoint id is not one: {e}"),
            )
        }
    };
    match crate::link::approve(&state, &link.link_id, &endpoint_id).await {
        Ok(Approval::Approved) => StatusCode::NO_CONTENT.into_response(),
        Ok(Approval::NotLinked) => error(
            StatusCode::CONFLICT,
            fail("not_approved", "This Server is not linked to an account."),
        ),
        Ok(Approval::Refused { status, words }) => error(
            StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY),
            fail("not_approved", words),
        ),
        Err(e) => error(StatusCode::BAD_GATEWAY, e),
    }
}

async fn local_unlink(State(state): State<SharedState>) -> Response {
    match crate::link::unlink(&state).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::BAD_GATEWAY, e),
    }
}

#[derive(serde::Deserialize)]
struct DirectoryQuery {
    kept: Option<u8>,
}

async fn local_directory(
    State(state): State<SharedState>,
    axum::Extension(endpoint): axum::Extension<iroh::Endpoint>,
    axum::extract::Query(query): axum::extract::Query<DirectoryQuery>,
) -> Response {
    match crate::link::listing(&state, &endpoint, query.kept == Some(1)).await {
        Ok(listing) => Json(listing).into_response(),
        Err(e) => error(StatusCode::CONFLICT, e),
    }
}

/// `{ error: { code, message } }`: the code a `Fail` carries, or the one
/// the status implies for an error raised without one.
pub(crate) fn error(status: StatusCode, e: anyhow::Error) -> Response {
    let (code, message) = match e.downcast_ref::<crate::fail::Fail>() {
        Some(fail) => (fail.code, fail.message.clone()),
        None => (
            match status {
                StatusCode::NOT_FOUND => "model_unknown",
                StatusCode::BAD_REQUEST => "invalid_request",
                StatusCode::INSUFFICIENT_STORAGE => "disk_full",
                _ => "engine_failed",
            },
            e.to_string(),
        ),
    };
    (
        status,
        Json(InferenceError {
            error: InferenceErrorBody {
                code: code.to_owned(),
                message,
                request_tokens: None,
                context_tokens: None,
            },
        }),
    )
        .into_response()
}

/// The answer to a request longer than the window its model loaded with:
/// `context_overflow`, with the runtime's words and the sizes its own
/// error states, `n_prompt_tokens` and `n_ctx` in llama.cpp's. A request
/// longer than `most`, the longest context the model reads, states that
/// context, since no load of the model holds the request; one whose load
/// memory does not hold states `holds`, the longest context of one slot
/// that memory holds.
fn overflow(
    engine: &serde_json::Value,
    label: &str,
    message: String,
    most: Option<u32>,
    holds: Option<u32>,
) -> Response {
    let size = |key: &str| {
        engine
            .get("error")
            .and_then(|error| error.get(key))
            .and_then(serde_json::Value::as_u64)
    };
    let request_tokens = size("n_prompt_tokens");
    let longest = most
        .map(u64::from)
        .filter(|most| request_tokens.is_some_and(|request| request >= *most));
    let context_tokens = longest.or(holds.map(u64::from)).or_else(|| size("n_ctx"));
    let message = match (request_tokens, context_tokens) {
        (Some(request), Some(window)) => format!(
            "The request takes {} tokens, more than the {} tokens of context {}.",
            crate::memory::grouped(request),
            crate::memory::grouped(window),
            if longest.is_some() {
                format!("{label} reads at most")
            } else if holds.is_some() {
                format!("the memory free holds for {label}")
            } else {
                format!("{label} is loaded with")
            }
        ),
        _ => message,
    };
    (
        StatusCode::BAD_REQUEST,
        Json(InferenceError {
            error: InferenceErrorBody {
                code: "context_overflow".to_owned(),
                message,
                request_tokens,
                context_tokens,
            },
        }),
    )
        .into_response()
}

/// The answer to a request the runtime refused because the requests that
/// run at once on the model filled the context its slots share.
fn shared_overflow(label: &str, window: Option<u32>) -> Response {
    let error = filled_error(label, window);
    (StatusCode::BAD_REQUEST, Json(InferenceError { error })).into_response()
}

/// The `context_overflow` of requests that filled the context a model's
/// slots share, in words that name the model and its context.
fn filled_error(label: &str, window: Option<u32>) -> InferenceErrorBody {
    let context = window.map_or_else(
        || "the context".to_owned(),
        |window| {
            format!(
                "the {} tokens of context",
                crate::memory::grouped(window.into())
            )
        },
    );
    InferenceErrorBody {
        code: "context_overflow".to_owned(),
        message: format!(
            "The requests that run at once on {label} filled {context} it is loaded with."
        ),
        request_tokens: None,
        context_tokens: window.map(u64::from),
    }
}

#[derive(serde::Deserialize)]
struct LogQuery {
    #[serde(default)]
    after: u64,
}

/// The captured log entries after a cursor, for the live viewer.
async fn local_logs(
    axum::extract::Query(query): axum::extract::Query<LogQuery>,
) -> Json<crate::diagnostics::Page> {
    Json(crate::diagnostics::read(query.after))
}

async fn local_logs_clear() -> StatusCode {
    crate::diagnostics::clear();
    StatusCode::NO_CONTENT
}

async fn local_logs_open() -> Response {
    match open::that(crate::log::dir()) {
        Ok(_) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e.into()),
    }
}
