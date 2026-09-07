//! The two planes. The contract plane — served on loopback and to granted
//! iroh peers — reads the catalogue and uses models. The local plane —
//! loopback only — changes the host: engines, loads, pulls, settings,
//! grants, knocks.

use std::convert::Infallible;

use axum::body::Body;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::json;

use crate::contract::{ControlEvent, HelloRequest, HelloResponse, CONTRACT_VERSION};
use crate::events::LocalEvent;
use crate::fail::fail;
use crate::state::SharedState;

pub fn router(state: SharedState) -> Router {
    Router::new()
        .route("/hello", post(hello))
        .route("/control/models", get(control_models))
        .route("/control/events", get(control_events))
        .route("/control/health", get(health))
        .route("/control/endpoint", get(endpoint_info))
        .route("/v1/models", get(v1_models))
        .route("/v1/chat/completions", post(chat))
        .route("/v1/images/generations", post(images))
        .route("/control/renders", get(render_list))
        .route("/control/renders/{job_id}", get(render_status))
        .route("/control/renders/{job_id}/cancel", post(render_cancel))
        .with_state(state)
}

/// Management routes for the shell UI, the platform and the CLI. Served on
/// loopback only — never over iroh: a granted peer may use models, not
/// administer them.
pub fn local_router(state: SharedState) -> Router {
    Router::new()
        .route("/local/host", get(host))
        .route("/local/survey", get(local_survey))
        .route("/local/engines", get(local_engines))
        .route("/local/engines/install", post(local_engines_install))
        .route("/local/engines/select", post(local_engines_select))
        .route("/local/models/load", post(local_models_load))
        .route("/local/models/unload", post(local_models_unload))
        .route("/local/models/pull", post(local_models_pull))
        .route("/local/models/estimate", post(local_models_estimate))
        .route("/local/settings", get(local_settings).patch(local_settings_patch))
        .route("/local/knocks", get(local_knocks))
        .route("/local/knocks/{endpoint_id}", post(local_knock_answer))
        .route("/local/events", get(local_events))
        .route("/local/appearance", get(local_appearance))
        .route("/local/grants", get(local_grants))
        .route("/local/revoke", post(local_revoke))
        .route("/local/peers", get(local_peers))
        .route("/local/quit", post(local_quit))
        .route("/local/account", get(local_account))
        .route("/local/link", post(local_link))
        .route("/local/unlink", post(local_unlink))
        .route("/local/directory", get(local_directory))
        .with_state(state)
}

async fn hello(Json(req): Json<HelloRequest>) -> Json<HelloResponse> {
    let outdated = (req.contract_version.split('.').next()
        != CONTRACT_VERSION.split('.').next())
    .then(|| {
        format!(
            "contract {} is not {}; update this requester",
            req.contract_version, CONTRACT_VERSION
        )
    });
    Json(HelloResponse {
        contract_version: CONTRACT_VERSION,
        outdated,
    })
}

async fn control_models(State(state): State<SharedState>) -> Response {
    Json(state.catalog_document().await).into_response()
}

/// One SSE frame per broadcast event; a subscriber that falls behind
/// misses frames and refetches the document.
fn sse_of<T: serde::Serialize + Clone + Send + 'static>(
    rx: tokio::sync::broadcast::Receiver<T>,
) -> Response {
    let stream = futures_util::stream::unfold(rx, |mut rx| async move {
        loop {
            match rx.recv().await {
                Ok(event) => {
                    let data = serde_json::to_string(&event).expect("event serialises");
                    return Some((Ok::<Event, Infallible>(Event::default().data(data)), rx));
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(tokio::sync::broadcast::error::RecvError::Closed) => return None,
            }
        }
    });
    Sse::new(stream).keep_alive(KeepAlive::default()).into_response()
}

async fn control_events(State(state): State<SharedState>) -> Response {
    sse_of(state.events.control.subscribe())
}

async fn local_events(State(state): State<SharedState>) -> Response {
    sse_of(state.events.local.subscribe())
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

/// Loads a model the way a turn would, and lets it go at once; the sweeper
/// unloads it after the keep-alive like any turn-loaded model.
async fn local_models_load(State(state): State<SharedState>, Json(m): Json<ModelRef>) -> Response {
    match state.ensure_loaded(&m.id).await {
        Ok(()) => {
            state.release(&m.id);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => error(StatusCode::CONFLICT, e),
    }
}

#[derive(serde::Deserialize)]
struct UnloadRequest {
    id: String,
    #[serde(default)]
    force: bool,
}

async fn local_models_unload(
    State(state): State<SharedState>,
    Json(req): Json<UnloadRequest>,
) -> Response {
    match state.unload(&req.id, req.force).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::CONFLICT, e),
    }
}

#[derive(serde::Deserialize)]
struct PullRequest {
    catalogue: String,
}

/// Starts downloading a catalogue row. Answers as soon as the task is
/// spawned; progress rides the residency frame. The only gate beyond the
/// caller's consent is actual free disk space.
async fn local_models_pull(
    State(state): State<SharedState>,
    Json(req): Json<PullRequest>,
) -> Response {
    let Some(model) = state.model(&req.catalogue) else {
        return error(
            StatusCode::NOT_FOUND,
            fail("model_unknown", format!("no model named {}", req.catalogue)),
        );
    };
    if crate::library::present(&model) {
        return StatusCode::NO_CONTENT.into_response();
    }
    if state
        .runtime
        .lock()
        .unwrap()
        .get(&model.id)
        .is_some_and(|r| r.downloading.is_some())
    {
        return StatusCode::ACCEPTED.into_response();
    }
    let needed: u64 = model.files.iter().map(|f| f.size_bytes).sum();
    if let Ok(free) = fs4::available_space(crate::paths::models_dir()) {
        if free < needed {
            return error(
                StatusCode::INSUFFICIENT_STORAGE,
                fail(
                    "disk_full",
                    format!("{} needs {needed} bytes; {free} free", model.id),
                ),
            );
        }
    }
    state.pull(model);
    StatusCode::ACCEPTED.into_response()
}

async fn v1_models(State(state): State<SharedState>) -> Response {
    let data: Vec<_> = state
        .models()
        .iter()
        .map(|m| json!({ "id": m.id, "object": "model", "owned_by": "hearthscale" }))
        .collect();
    Json(json!({ "object": "list", "data": data })).into_response()
}

/// Proxy a chat completion to the router, loading the model first if
/// needed. The engine's response streams through untouched, except that
/// its final timings are read for the catalogue; the model's active count
/// drops when the stream ends. The engine's own overflow answer becomes
/// `context_overflow`.
async fn chat(State(state): State<SharedState>, body: axum::body::Bytes) -> Response {
    let Ok(req) = serde_json::from_slice::<serde_json::Value>(&body) else {
        return error(StatusCode::BAD_REQUEST, anyhow::anyhow!("body is not JSON"));
    };
    let Some(model) = req.get("model").and_then(|m| m.as_str()).map(String::from) else {
        return error(StatusCode::BAD_REQUEST, anyhow::anyhow!("missing model field"));
    };

    if let Err(e) = state.ensure_loaded(&model).await {
        return error(StatusCode::CONFLICT, e);
    }
    let guard = ReleaseGuard {
        state: state.clone(),
        model: model.clone(),
    };
    let (url, bearer) = {
        let router = state.router.lock().await;
        let router = router.as_ref().expect("ensure_loaded started the router");
        (router.url("/v1/chat/completions"), router.bearer())
    };

    let upstream = state
        .http
        .post(url)
        .header("content-type", "application/json")
        .header("authorization", bearer)
        .body(body)
        .send()
        .await;

    let resp = match upstream {
        Ok(resp) => resp,
        Err(e) => return error(StatusCode::BAD_GATEWAY, e.into()),
    };

    let status = resp.status();
    if !status.is_success() {
        let text = resp.text().await.unwrap_or_default();
        let engine: serde_json::Value = serde_json::from_str(&text).unwrap_or_default();
        let kind = engine.pointer("/error/type").and_then(|t| t.as_str()).unwrap_or("");
        let message = engine
            .pointer("/error/message")
            .and_then(|m| m.as_str())
            .unwrap_or(&text)
            .to_string();
        return if kind == "exceed_context_size_error" {
            error(StatusCode::BAD_REQUEST, fail("context_overflow", message))
        } else {
            error(StatusCode::BAD_GATEWAY, fail("engine_failed", message))
        };
    }
    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/json")
        .to_string();

    let stream = futures_util::stream::unfold(
        (resp, Some(guard)),
        |(mut resp, guard)| async move {
            match resp.chunk().await {
                Ok(Some(chunk)) => {
                    if let Some(guard) = guard.as_ref() {
                        if let Some(tps) = predicted_per_second(&chunk) {
                            guard.state.touch(&guard.model, |r| r.tokens_per_second = Some(tps));
                        }
                    }
                    Some((Ok::<_, std::io::Error>(chunk), (resp, guard)))
                }
                _ => {
                    drop(guard);
                    None
                }
            }
        },
    );

    Response::builder()
        .status(status)
        .header("content-type", content_type)
        .body(Body::from_stream(stream))
        .unwrap()
}

/// The engine's own `predicted_per_second`, where a chunk carries the
/// final timings.
fn predicted_per_second(chunk: &[u8]) -> Option<f64> {
    let text = std::str::from_utf8(chunk).ok()?;
    let rest = &text[text.rfind("\"predicted_per_second\":")? + "\"predicted_per_second\":".len()..];
    let end = rest.find(|c: char| !(c.is_ascii_digit() || c == '.' || c == 'e' || c == '-'))?;
    rest[..end].parse().ok()
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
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
}

/// OpenAI images shape, answered with a job id at once; the render runs
/// from the queue and `/control/renders/:jobId` carries its outcome.
async fn images(State(state): State<SharedState>, Json(req): Json<ImageRequest>) -> Response {
    let model = match req.model.as_deref() {
        Some(id) => state.model(id),
        None => state.models().into_iter().find(|m| m.role == "image"),
    };
    let Some(model) = model.filter(|m| m.engine == "stable-diffusion.cpp") else {
        return error(StatusCode::BAD_REQUEST, fail("model_unknown", "no image model"));
    };
    if !crate::library::present(&model) {
        return error(
            StatusCode::CONFLICT,
            fail("model_unavailable", format!("{} is not downloaded", model.id)),
        );
    }
    if let Err(e) = state.engines.lock().unwrap().selected_binary("stable-diffusion.cpp") {
        return error(StatusCode::CONFLICT, e);
    }
    let (width, height) = req
        .size
        .as_deref()
        .and_then(|s| s.split_once('x'))
        .and_then(|(w, h)| Some((w.parse().ok()?, h.parse().ok()?)))
        .unwrap_or((512, 512));
    let job_id = state.renders.submit(crate::render::Job {
        submitted: 0,
        model: model.id,
        prompt: req.prompt,
        negative: req.negative_prompt.unwrap_or_default(),
        width,
        height,
        steps: req.steps.unwrap_or(20),
        seed: req.seed.unwrap_or(-1),
        state: crate::render::JobState::Queued,
        png: None,
        cancel: false,
    });
    Json(json!({ "jobId": job_id })).into_response()
}

/// Every render that has not ended.
async fn render_list(State(state): State<SharedState>) -> Response {
    Json(state.renders.active()).into_response()
}

/// A render job's state, and its image once done.
async fn render_status(
    State(state): State<SharedState>,
    axum::extract::Path(job_id): axum::extract::Path<String>,
) -> Response {
    let jobs = state.renders.jobs.lock().unwrap();
    let Some(job) = jobs.get(&job_id) else {
        return error(StatusCode::NOT_FOUND, fail("invalid_request", format!("no render {job_id}")));
    };
    let mut body = serde_json::to_value(&job.state).unwrap_or_default();
    if let Some(png) = &job.png {
        use base64::Engine;
        body["data"] = json!([{ "b64Json": base64::engine::general_purpose::STANDARD.encode(png) }]);
    }
    Json(body).into_response()
}

async fn render_cancel(
    State(state): State<SharedState>,
    axum::extract::Path(job_id): axum::extract::Path<String>,
) -> Response {
    match state.renders.cancel(&job_id) {
        Some(cancelled) => Json(json!({ "cancelled": cancelled })).into_response(),
        None => error(StatusCode::NOT_FOUND, fail("invalid_request", format!("no render {job_id}"))),
    }
}

async fn host(State(state): State<SharedState>) -> Response {
    let engines = state.engine_states().await;
    let devices = state.engines.lock().unwrap().devices.clone();
    Json(json!({
        "endpointId": state.endpoint_id.to_string(),
        "version": env!("CARGO_PKG_VERSION"),
        "tier": state.tier,
        "catalogVersion": state.catalog_version,
        "engines": engines,
        "devices": devices,
    }))
    .into_response()
}

/// The engine set as this install holds it, with the selection per kind.
async fn local_engines(State(state): State<SharedState>) -> Response {
    let engines = state.engines.lock().unwrap();
    Json(json!({ "engines": engines.rows, "selected": engines.selected }))
        .into_response()
}

/// Re-runs the hardware survey and answers the devices and each row's
/// compatibility.
async fn local_survey(State(state): State<SharedState>) -> Response {
    let mut engines = {
        let guard = state.engines.lock().unwrap();
        crate::engines::Engines {
            rows: guard.rows.clone(),
            selected: guard.selected.clone(),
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
        guard.rows = engines.rows;
        guard.devices = engines.devices;
        guard.save();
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

/// Records a selection. The router restarts on the new text engine, which
/// unloads every resident model.
async fn local_engines_select(
    State(state): State<SharedState>,
    Json(pick): Json<EngineSelect>,
) -> Response {
    let result = state.engines.lock().unwrap().select(&pick.engine, &pick.name);
    if let Err(e) = result {
        return error(StatusCode::BAD_REQUEST, e);
    }
    if pick.engine == "llama.cpp" {
        state.router_stop().await;
        if let Err(e) = state.router_start().await {
            tracing::warn!("text engine not started: {e:#}");
        }
    } else {
        state.events.control(ControlEvent::EngineState {
            engines: state.engine_states().await,
        });
    }
    StatusCode::NO_CONTENT.into_response()
}

#[derive(serde::Deserialize)]
struct EngineRef {
    name: String,
}

/// Downloads an optional pack into the data root. Answers as soon as the
/// task is spawned; `installing` on the row carries the progress, and the
/// row is surveyed again once every asset has landed.
async fn local_engines_install(
    State(state): State<SharedState>,
    Json(pick): Json<EngineRef>,
) -> Response {
    let spec = {
        let mut engines = state.engines.lock().unwrap();
        let Some(row) = engines.rows.iter_mut().find(|r| r.spec.name == pick.name) else {
            return error(StatusCode::NOT_FOUND, anyhow::anyhow!("no engine named {}", pick.name));
        };
        if row.spec.root != crate::engines::Root::Data {
            return error(
                StatusCode::BAD_REQUEST,
                anyhow::anyhow!("{} ships in the bundle and is not installed on demand", pick.name),
            );
        }
        if row.installing.is_some() {
            return StatusCode::ACCEPTED.into_response();
        }
        let total = row.spec.assets.iter().map(|a| a.bytes).sum();
        row.installing = Some(crate::engines::Progress {
            received_bytes: 0,
            total_bytes: total,
        });
        row.spec.clone()
    };
    let st = state.clone();
    tokio::spawn(async move {
        let name = spec.name.clone();
        let result = crate::engines::install(&st.http, &spec, |got| {
            let mut engines = st.engines.lock().unwrap();
            if let Some(row) = engines.rows.iter_mut().find(|r| r.spec.name == name) {
                if let Some(p) = row.installing.as_mut() {
                    p.received_bytes = got;
                }
            }
        })
        .await;
        let (status, _) = crate::engines::survey(&spec).await;
        {
            let mut engines = st.engines.lock().unwrap();
            if let Some(row) = engines.rows.iter_mut().find(|r| r.spec.name == name) {
                row.installing = None;
                row.installed = crate::engines::binary(&spec).exists();
                row.status = status;
            }
            engines.save();
        }
        match result {
            Ok(()) => tracing::info!("engine {name} installed"),
            Err(e) => tracing::error!("engine {name} install failed: {e:#}"),
        }
        st.events.control(ControlEvent::EngineState {
            engines: st.engine_states().await,
        });
    });
    StatusCode::ACCEPTED.into_response()
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct EstimateConfig {
    #[serde(default)]
    context_length: Option<u32>,
}

#[derive(serde::Deserialize)]
struct EstimateRequest {
    id: String,
    #[serde(default)]
    config: Option<EstimateConfig>,
}

/// Runs the engine's own fit estimator for a model and a context length
/// and answers what it projects: whether the whole model fits on the
/// device at that context, the device bytes it would take, the free bytes
/// it saw, and the arguments it settled on.
async fn local_models_estimate(
    State(state): State<SharedState>,
    Json(req): Json<EstimateRequest>,
) -> Response {
    let Some(model) = state.model(&req.id) else {
        return error(StatusCode::NOT_FOUND, fail("model_unknown", format!("no model named {}", req.id)));
    };
    let Some(weights) = crate::library::weights_path(&model).filter(|p| p.exists()) else {
        return error(
            StatusCode::CONFLICT,
            fail("model_unavailable", format!("{} is not downloaded", model.id)),
        );
    };
    let exe = match state.engines.lock().unwrap().selected_binary("llama.cpp") {
        Ok(exe) => exe.with_file_name(format!("llama-fit-params{}", std::env::consts::EXE_SUFFIX)),
        Err(e) => return error(StatusCode::CONFLICT, e),
    };
    let ctx = req
        .config
        .and_then(|c| c.context_length)
        .or(model.defaults.load.context_length)
        .unwrap_or(0);
    let output = tokio::process::Command::new(&exe)
        .current_dir(exe.parent().unwrap_or(std::path::Path::new(".")))
        .args(["-m", weights.to_str().unwrap_or(""), "-c", &ctx.to_string(), "--fit-target", "1536", "--verbose"])
        .output()
        .await;
    let output = match output {
        Ok(output) => output,
        Err(e) => return error(StatusCode::INTERNAL_SERVER_ERROR, e.into()),
    };
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let args: Vec<&str> = stdout.split_whitespace().collect();
    let mib_after = |marker: &str| -> Option<u64> {
        stderr
            .lines()
            .find(|l| l.contains(marker))
            .and_then(|l| l.split(marker).nth(1))
            .and_then(|rest| rest.split_whitespace().next())
            .and_then(|n| n.parse().ok())
    };
    let projected = mib_after("projected to use ");
    let free = mib_after("MiB of device memory vs. ");
    let fits = output.status.success() && stderr.contains("no changes needed");
    Json(json!({
        "fits": fits,
        "gpuBytes": projected.map(|m| m * 1024 * 1024),
        "freeBytes": free.map(|m| m * 1024 * 1024),
        "args": args,
    }))
    .into_response()
}

async fn local_settings(State(state): State<SharedState>) -> Response {
    Json(state.settings.read().unwrap().clone()).into_response()
}

/// Merges the given fields into the settings and writes them. The
/// resident count and the cache size reach the router at its next start.
/// The catalogue document states the vision model and each row's
/// keep-alive, so a settings change is a catalogue change and says so on
/// the stream.
async fn local_settings_patch(
    State(state): State<SharedState>,
    Json(patch): Json<serde_json::Value>,
) -> Response {
    let merged = {
        let current = state.settings.read().unwrap().clone();
        let mut value = serde_json::to_value(&current).expect("settings serialise");
        let Some(object) = value.as_object_mut() else { unreachable!() };
        let Some(fields) = patch.as_object() else {
            return error(StatusCode::BAD_REQUEST, anyhow::anyhow!("body is not an object"));
        };
        for (k, v) in fields {
            if !object.contains_key(k) {
                return error(StatusCode::BAD_REQUEST, anyhow::anyhow!("no setting named {k}"));
            }
            object.insert(k.clone(), v.clone());
        }
        match serde_json::from_value::<crate::settings::Settings>(value) {
            Ok(settings) => settings,
            Err(e) => return error(StatusCode::BAD_REQUEST, e.into()),
        }
    };
    crate::settings::save(&merged);
    *state.settings.write().unwrap() = merged.clone();
    state.events.control(ControlEvent::CatalogChanged);
    Json(merged).into_response()
}

async fn local_knocks() -> Response {
    Json(crate::knocks::list()).into_response()
}

#[derive(serde::Deserialize)]
struct KnockAnswer {
    approve: bool,
}

/// The one answer to one knock: approval writes the standing grant,
/// refusal is recorded; either way the frame tells every surface.
async fn local_knock_answer(
    State(state): State<SharedState>,
    axum::extract::Path(endpoint_id): axum::extract::Path<String>,
    Json(answer): Json<KnockAnswer>,
) -> Response {
    match crate::knocks::answer(&endpoint_id, answer.approve) {
        Ok(knock) => {
            state.events.local(LocalEvent::PeerKnock { knock: knock.clone() });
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

/// The machine-shared appearance preference with the selected colourway's
/// two palettes, for the shell UI. Mirrors the desktop app's reader: the
/// shared file first, this app's own data-dir file overriding per field. A
/// colourway is a folder under the shared themes directory holding
/// `manifest.json` (its name), `light.css` and `dark.css`.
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
    let sheet = |folder: Option<String>, file: &str| -> Option<String> {
        let dir = shared.join("themes").join(folder?);
        read_json_file(&dir.join("manifest.json")).get("name")?.as_str()?;
        std::fs::read_to_string(dir.join(file)).ok()
    };
    let light = sheet(light_name, "light.css");
    let dark = sheet(dark_name, "dark.css");
    Json(json!({ "scheme": scheme, "light": light, "dark": dark })).into_response()
}

async fn local_grants() -> Response {
    Json(crate::grants::list()).into_response()
}

#[derive(serde::Deserialize)]
struct GrantRef {
    id: String,
}

async fn local_revoke(Json(g): Json<GrantRef>) -> Response {
    match crate::grants::remove(&g.id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}

async fn local_peers(State(state): State<SharedState>) -> Response {
    let peers: Vec<_> = state
        .peers
        .lock()
        .unwrap()
        .iter()
        .map(|(id, connected)| json!({ "id": id, "connectedAt": connected }))
        .collect();
    Json(peers).into_response()
}

async fn local_quit(State(state): State<SharedState>) -> Response {
    state.quit.notify_waiters();
    StatusCode::NO_CONTENT.into_response()
}

async fn local_account(State(state): State<SharedState>) -> Response {
    let linking = state.linking.lock().unwrap().clone();
    Json(json!({
        "linked": crate::link::stored_token().is_some(),
        "linking": linking,
    }))
    .into_response()
}

/// Kick off the browser link flow; the approval URL lands in `linking` and
/// is also returned once known. A flow already in progress is answered with
/// its URL instead of a second browser tab.
async fn local_link(State(state): State<SharedState>) -> Response {
    if crate::link::stored_token().is_some() {
        return error(StatusCode::CONFLICT, anyhow::anyhow!("already linked"));
    }
    if let Some(url) = state.linking.lock().unwrap().clone() {
        return Json(json!({ "url": url })).into_response();
    }

    let (url_tx, url_rx) = tokio::sync::oneshot::channel::<String>();
    let st = state.clone();
    tokio::spawn(async move {
        let result = crate::link::link(&st.http, &st.key, |url| {
            *st.linking.lock().unwrap() = Some(url.clone());
            let _ = url_tx.send(url);
        })
        .await;
        if let Err(e) = result {
            tracing::warn!("link flow ended: {e:#}");
        }
        *st.linking.lock().unwrap() = None;
    });

    match tokio::time::timeout(std::time::Duration::from_secs(15), url_rx).await {
        Ok(Ok(url)) => Json(json!({ "url": url })).into_response(),
        _ => error(
            StatusCode::BAD_GATEWAY,
            anyhow::anyhow!("could not reach the Hearthscale api"),
        ),
    }
}

async fn local_unlink(State(state): State<SharedState>) -> Response {
    crate::link::unlink(&state.http).await;
    StatusCode::NO_CONTENT.into_response()
}

async fn local_directory(State(state): State<SharedState>) -> Response {
    match crate::link::directory(&state.http).await {
        Ok(devices) => Json(devices).into_response(),
        Err(e) => error(StatusCode::CONFLICT, e),
    }
}

/// Drops the model's active count once the proxied stream finishes or the
/// client disconnects.
struct ReleaseGuard {
    state: SharedState,
    model: String,
}

impl Drop for ReleaseGuard {
    fn drop(&mut self) {
        self.state.release(&self.model);
    }
}

/// `{ error: { code, message } }`: the code a `Fail` carries, or the one
/// the status implies for an error raised without one.
fn error(status: StatusCode, e: anyhow::Error) -> Response {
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
    (status, Json(json!({ "error": { "code": code, "message": message } }))).into_response()
}
