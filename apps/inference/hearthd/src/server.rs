//! The contract router: control routes answered from supervisor state,
//! generation routes proxied to the engine router for the requested model.
//! The same router serves loopback HTTP and iroh streams.

use axum::body::Body;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::json;

use crate::contract::{HealthStatus, HelloRequest, HelloResponse, ModelInfo, TierBundle, CONTRACT_VERSION};
use crate::state::SharedState;

pub fn router(state: SharedState) -> Router {
    Router::new()
        .route("/hello", post(hello))
        .route("/control/bundle", get(bundle))
        .route("/control/models", get(models))
        .route("/control/downloads", get(downloads))
        .route("/control/health", get(health))
        .route("/control/endpoint", get(endpoint_info))
        .route("/control/load", post(load))
        .route("/control/evict", post(evict))
        .route("/control/pull", post(pull))
        .route("/v1/models", get(v1_models))
        .route("/v1/chat/completions", post(chat))
        .route("/v1/images/generations", post(images))
        .with_state(state)
}

/// Management routes for the shell UI and CLI. Served on loopback only —
/// never over iroh: a granted peer may use models, not administer them.
pub fn local_router(state: SharedState) -> Router {
    Router::new()
        .route("/local/host", get(host))
        .route("/local/survey", get(local_survey))
        .route("/local/engines", get(local_engines))
        .route("/local/engines/install", post(local_engines_install))
        .route("/local/engines/select", post(local_engines_select))
        .route("/local/models/unload", post(local_models_unload))
        .route("/local/models/estimate", post(local_models_estimate))
        .route("/local/settings", get(local_settings).patch(local_settings_patch))
        .route("/local/appearance", get(local_appearance))
        .route("/local/plugins", get(local_plugins))
        .route("/local/plugins/{id}/{file}", get(local_plugin_file))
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

/// The library as a bundle: every row, with the context length the
/// catalogue asks the engine to allocate.
async fn bundle(State(state): State<SharedState>) -> Response {
    let models = state
        .models()
        .iter()
        .map(|m| ModelInfo {
            id: m.id.clone(),
            name: m.name.clone(),
            role: m.role.clone(),
            tool_call_format: if m.capabilities.tools { "native" } else { "none" }.to_string(),
            context_length: m
                .defaults
                .load
                .context_length
                .or(m.max_context_length)
                .unwrap_or(0),
            location: None,
        })
        .collect();
    Json(TierBundle {
        tier: state.tier.clone(),
        version: state.catalog_version.clone(),
        models,
    })
    .into_response()
}

/// Start downloading a model. Answers as soon as the download task is
/// spawned; progress is on /control/downloads. The only gate beyond the
/// caller's consent is actual free disk space.
async fn pull(State(state): State<SharedState>, Json(m): Json<ModelRef>) -> Response {
    let Some(model) = state.model(&m.id) else {
        return error(StatusCode::NOT_FOUND, anyhow::anyhow!("unknown model: {}", m.id));
    };
    if crate::library::present(&model) {
        return StatusCode::NO_CONTENT.into_response();
    }
    if state
        .runtime
        .lock()
        .unwrap()
        .get(&m.id)
        .is_some_and(|r| r.downloading.is_some())
    {
        return StatusCode::ACCEPTED.into_response();
    }
    let needed: u64 = model.files.iter().map(|f| f.size_bytes).sum();
    if let Ok(free) = fs4::available_space(crate::paths::models_dir()) {
        if free < needed {
            return error(
                StatusCode::INSUFFICIENT_STORAGE,
                crate::fail::fail(
                    "disk_full",
                    format!("{} needs {needed} bytes; {free} free", model.id),
                ),
            );
        }
    }
    state.pull(model);
    StatusCode::ACCEPTED.into_response()
}

async fn models(State(state): State<SharedState>) -> Response {
    Json(state.statuses().await).into_response()
}

async fn downloads(State(state): State<SharedState>) -> Response {
    Json(state.download_progress()).into_response()
}

async fn health() -> Json<HealthStatus> {
    Json(HealthStatus {
        ok: true,
        detail: Some(format!("hearthd {}", env!("CARGO_PKG_VERSION"))),
    })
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
async fn load(State(state): State<SharedState>, Json(m): Json<ModelRef>) -> Response {
    match state.ensure_loaded(&m.id).await {
        Ok(()) => {
            state.release(&m.id);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => error(StatusCode::CONFLICT, e),
    }
}

/// The dashboard's Stop: never forced, so a model answering a request
/// stays until the request ends.
async fn evict(State(state): State<SharedState>, Json(m): Json<ModelRef>) -> Response {
    match state.unload(&m.id, false).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => error(StatusCode::CONFLICT, e),
    }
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
/// needed. The engine's response streams through untouched; the model's
/// active count drops when the stream ends.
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
                Ok(Some(chunk)) => Some((Ok::<_, std::io::Error>(chunk), (resp, guard))),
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

#[derive(serde::Deserialize)]
struct ImageRequest {
    #[serde(default)]
    model: Option<String>,
    prompt: String,
    #[serde(default)]
    size: Option<String>,
}

/// OpenAI images shape, one image per request, rendered by the selected
/// image engine one at a time.
async fn images(State(state): State<SharedState>, Json(req): Json<ImageRequest>) -> Response {
    let model = match req.model.as_deref() {
        Some(id) => state.model(id),
        None => state.models().into_iter().find(|m| m.role == "image"),
    };
    let Some(model) = model.filter(|m| m.engine == "stable-diffusion.cpp") else {
        return error(StatusCode::BAD_REQUEST, anyhow::anyhow!("no image model"));
    };
    let Some(weights) = crate::library::weights_path(&model).filter(|p| p.exists()) else {
        return error(
            StatusCode::CONFLICT,
            crate::fail::fail("model_unavailable", format!("{} is not downloaded", model.id)),
        );
    };

    let (w, h) = req
        .size
        .as_deref()
        .and_then(|s| s.split_once('x'))
        .and_then(|(w, h)| Some((w.parse().ok()?, h.parse().ok()?)))
        .unwrap_or((512, 512));

    let exe = match state.engines.lock().unwrap().selected_binary("stable-diffusion.cpp") {
        Ok(exe) => exe,
        Err(e) => return error(StatusCode::CONFLICT, e),
    };
    let _serial = state.image_lock.lock().await;
    match crate::sd::generate(&exe, &weights, &req.prompt, w, h).await {
        Ok(png) => {
            use base64::Engine;
            let b64 = base64::engine::general_purpose::STANDARD.encode(png);
            Json(json!({
                "created": std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0),
                "data": [{ "b64_json": b64 }],
            }))
            .into_response()
        }
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn host(State(state): State<SharedState>) -> Response {
    let engines = state.engines.lock().unwrap();
    let selected: Vec<_> = engines
        .selected
        .iter()
        .map(|(kind, name)| json!({ "engine": kind, "name": name }))
        .collect();
    Json(json!({
        "endpointId": state.endpoint_id.to_string(),
        "version": env!("CARGO_PKG_VERSION"),
        "tier": state.tier,
        "catalogVersion": state.catalog_version,
        "engines": selected,
        "devices": engines.devices,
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
    let mut guard = state.engines.lock().unwrap();
    guard.rows = engines.rows;
    guard.devices = engines.devices;
    guard.save();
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
        let mut engines = st.engines.lock().unwrap();
        if let Some(row) = engines.rows.iter_mut().find(|r| r.spec.name == name) {
            row.installing = None;
            row.installed = crate::engines::binary(&spec).exists();
            row.status = status;
        }
        engines.save();
        match result {
            Ok(()) => tracing::info!("engine {name} installed"),
            Err(e) => tracing::error!("engine {name} install failed: {e:#}"),
        }
    });
    StatusCode::ACCEPTED.into_response()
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
        return error(StatusCode::NOT_FOUND, anyhow::anyhow!("unknown model: {}", req.id));
    };
    let Some(weights) = crate::library::weights_path(&model).filter(|p| p.exists()) else {
        return error(
            StatusCode::CONFLICT,
            crate::fail::fail("model_unavailable", format!("{} is not downloaded", model.id)),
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
    Json(merged).into_response()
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

/// The enabled plugin ids, from the machine-shared plugins.json that
/// lives beside the plugins folder.
fn enabled_plugins(plugins_dir: &std::path::Path) -> Vec<String> {
    plugins_dir
        .parent()
        .and_then(|shared| std::fs::read_to_string(shared.join("plugins.json")).ok())
        .and_then(|text| {
            serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}')).ok()
        })
        .and_then(|v| serde_json::from_value(v.get("enabled")?.clone()).ok())
        .unwrap_or_default()
}

/// The plugin catalog as the shell UI needs it: raw manifests, enabled
/// state, and which loadable files each folder ships.
async fn local_plugins() -> Response {
    let dir = crate::paths::plugins_dir();
    let enabled = enabled_plugins(&dir);
    let mut list = Vec::new();
    let Ok(folders) = std::fs::read_dir(&dir) else {
        return Json(list).into_response();
    };
    for folder in folders.flatten() {
        let manifest = read_json_file(&folder.path().join("manifest.json"));
        if manifest.is_null() {
            continue;
        }
        let name = folder.file_name().to_string_lossy().to_string();
        list.push(json!({
            "manifest": manifest,
            "enabled": enabled.contains(&name),
            "hasRenderer": folder.path().join("renderer.js").exists(),
            "hasStyles": folder.path().join("styles.css").exists(),
        }));
    }
    Json(list).into_response()
}

async fn local_plugin_file(
    axum::extract::Path((id, file)): axum::extract::Path<(String, String)>,
) -> Response {
    if !matches!(file.as_str(), "renderer.js" | "styles.css")
        || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return error(StatusCode::NOT_FOUND, anyhow::anyhow!("no such file"));
    }
    match std::fs::read_to_string(crate::paths::plugins_dir().join(&id).join(&file)) {
        Ok(text) => {
            let kind = if file.ends_with(".js") { "text/javascript" } else { "text/css" };
            Response::builder()
                .status(StatusCode::OK)
                .header("content-type", kind)
                .body(Body::from(text))
                .unwrap()
        }
        Err(_) => error(StatusCode::NOT_FOUND, anyhow::anyhow!("no such file")),
    }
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
