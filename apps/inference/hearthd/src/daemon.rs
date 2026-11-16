//! Daemon assembly: the token, the engine set, the library, the router,
//! the sweeper, the loopback server and the iroh endpoint, started as
//! background tasks. The caller owns shutdown.
//!
//! Two principals, decided by the channel: on loopback every request on
//! either plane carries the install's bearer token, and a browser page
//! reaches nothing because only the dashboard's own origin passes CORS;
//! over iroh the endpoint id, granted or a device of the account, is the
//! principal and no token is sent, and the contract plane and the
//! management routes are served there.

use std::collections::BTreeSet;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result};
use axum::extract::{Request, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;
use tower_http::cors::{AllowOrigin, Any, CorsLayer};

use crate::engines::Shape;
use crate::state::SharedState;
use crate::{contract, engines, iroh_srv, library, paths, server, settings, state, token};

pub struct Daemon {
    pub state: SharedState,
    pub endpoint: iroh::Endpoint,
}

/// Bring the whole daemon up.
pub async fn start(package: crate::server_update::Package, headless: bool) -> Result<Daemon> {
    paths::ensure_dirs()?;
    #[cfg(windows)]
    crate::supervise::fail_critical_errors();
    crate::supervise::sweep();
    let key = iroh_srv::secret_key()?;
    let token = token::token().context("the install's bearer token")?;
    let settings = settings::load()?;
    paths::set_models_dir(settings.models_folder.clone());
    crate::models_folder::initialize();
    let (engines, recorded) = engines::load().await?;
    let recommended = crate::recommend::Recommender::load();
    let models = library::load(&recommended.rows());
    let state = state::AppState::new(
        recommended,
        models,
        engines,
        settings,
        token,
        key.clone(),
        package,
        headless,
    )?;
    if crate::models_folder::available().is_ok() {
        if let Err(error) = crate::shared_files::discard_interrupted_copies() {
            tracing::warn!("Removing interrupted shared copies: {error:#}");
        }
        state.collect_shared();
    }

    // A family keeps one build on disk: before any family starts, a build
    // no family selects and no waiting or installing plan names is removed;
    // a start whose record could not be read removes nothing.
    if recorded {
        state.retire_unselected();
    }
    // What was started is finished. A first boot has no engine on disk:
    // each family's first default row for this machine is fetched into the
    // data root, the text engine's first, whose devices the question about
    // models states. The other families follow once the first install of
    // that question has settled, so a person chooses models while they
    // download, the server families' first. A row whose survey finds it
    // cannot run here gives its place to the family's next default, which is
    // fetched in turn. A server family starts once its own build is on disk.
    // A build asked for and cut off part way follows, and becomes its
    // family's build unless a plan installs it. A model pull cut off part way
    // resumes from the part files it left. `server_started` names the
    // graphics devices the text engine's build lists, so it waits for that
    // build's fetch.
    state.router_start_all().await;
    tokio::spawn(crate::recommend::watch(state.clone()));
    let st = state.clone();
    tokio::spawn(async move {
        let mut fetched = BTreeSet::new();
        let mut started = false;
        let mut asked = false;
        loop {
            // A row a request or a plan installs is left to it.
            let (next, text_waits) = {
                let runtimes = st.engines.lock().unwrap();
                let next = runtimes
                    .pending()
                    .into_iter()
                    .filter(|spec| {
                        let name = engines::selection_name(spec);
                        !fetched.contains(&name)
                            && runtimes
                                .row(&name)
                                .is_some_and(|row| row.installing.is_none())
                    })
                    .min_by_key(|spec| (spec.engine != "llama.cpp", spec.shape != Shape::Server));
                let text_waits = runtimes.selected_row("llama.cpp").is_some_and(|row| {
                    !row.installed && !fetched.contains(&engines::selection_name(&row.spec))
                });
                (next, text_waits)
            };
            if !started && (!text_waits || next.is_none()) {
                started = true;
                crate::telemetry::started(&st);
            }
            let Some(spec) = next else {
                break;
            };
            if !asked && !text_waits && spec.engine != "llama.cpp" {
                st.recommended.asked().await;
                asked = true;
                continue;
            }
            let name = engines::selection_name(&spec);
            fetched.insert(name.clone());
            if st
                .install_engine(spec.clone(), &AtomicBool::new(false), true)
                .await
                .is_ok()
                && !st.held_by_plan(&name)
            {
                // Where the build does not take over, its row says why.
                let _ = st.adopt_runtime(&spec, true).await;
            }
            if spec.shape == Shape::Server {
                st.router_start_all().await;
            }
        }
    });
    state.resume_downloads().await?;
    crate::plans::resume(&state);
    let st = state.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(15)).await;
            st.sweep().await;
            st.collect_idle_shared().await;
        }
    });
    tokio::spawn(crate::render::worker(
        state.clone(),
        crate::render::Lane::Device,
    ));
    tokio::spawn(crate::render::worker(
        state.clone(),
        crate::render::Lane::Cpu,
    ));
    tokio::spawn(crate::render::worker(
        state.clone(),
        crate::render::Lane::Engine,
    ));
    tokio::spawn(crate::model_identity::refresh_models(state.clone()));
    tokio::spawn(crate::reports::run(state.clone()));
    tokio::spawn(crate::telemetry::run(state.clone()));
    tokio::spawn(crate::reads::run(state.clone()));
    tokio::spawn(crate::updates::run(state.clone()));
    tokio::spawn(crate::server_update::run(state.clone()));
    tokio::spawn(crate::link::heartbeat(state.clone()));

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", contract::LOOPBACK_PORT))
        .await
        .map_err(|e| {
            anyhow::anyhow!(
                "cannot bind port {}: {e} — is another hearthd already running?",
                contract::LOOPBACK_PORT
            )
        })?;
    tracing::info!("loopback: http://127.0.0.1:{}", contract::LOOPBACK_PORT);
    // An earlier run's uploads and job files go once this run holds the
    // port, so a second start that cannot bind it removes none of a
    // running one's.
    crate::uploads::clear();
    crate::render::clear();
    crate::updates::follow_release(&state);
    tokio::spawn(crate::updates::upgrade(state.clone()));

    let endpoint = iroh_srv::bind(key).await?;
    tracing::info!("endpoint id: {}", endpoint.id());

    let router = server::router(state.clone());
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list([
            HeaderValue::from_static("http://tauri.localhost"),
            HeaderValue::from_static("tauri://localhost"),
        ]))
        .allow_methods(Any)
        .allow_headers(Any);
    let local = router
        .clone()
        .merge(server::local_router(state.clone()))
        .layer(axum::Extension(endpoint.clone()))
        .layer(axum::middleware::from_fn_with_state(
            Arc::new(state.token.clone()),
            require_token,
        ))
        .layer(cors);

    let over_iroh = router
        .merge(server::manage_router(state.clone()))
        .layer(axum::Extension(endpoint.clone()));
    tokio::spawn(iroh_srv::serve(endpoint.clone(), over_iroh, state.clone()));
    tokio::spawn(async move { axum::serve(listener, local).await });

    Ok(Daemon { state, endpoint })
}

/// Every loopback request presents the install's token.
async fn require_token(State(token): State<Arc<String>>, req: Request, next: Next) -> Response {
    let presented = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "));
    if presented == Some(token.as_str()) {
        return next.run(req).await;
    }
    let refused = (
        StatusCode::UNAUTHORIZED,
        Json(json!({ "error": { "code": "not_approved", "message": "this route needs the install's bearer token" } })),
    )
        .into_response();
    server::shaped(req.uri().path(), refused).await
}

impl Daemon {
    pub async fn shutdown(&self) {
        tracing::info!("shutting down");
        self.state.shutdown().await;
        crate::telemetry::quit(&self.state).await;
        self.endpoint.close().await;
    }
}
