//! Daemon assembly: the token, the engine set, the library, the router,
//! the sweeper, the loopback server and the iroh endpoint, started as
//! background tasks. The caller owns shutdown.
//!
//! Two principals, decided by the channel: on loopback every request on
//! either plane carries the install's bearer token, and a browser page
//! reaches nothing because only the dashboard's own origin passes CORS;
//! over iroh the granted endpoint id is the principal and no token is
//! sent, and only the contract plane is served there.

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

use crate::state::SharedState;
use crate::{contract, engines, iroh_srv, library, paths, server, settings, state, token};

pub struct Daemon {
    pub state: SharedState,
    pub endpoint: iroh::Endpoint,
}

/// Bring the whole daemon up.
pub async fn start() -> Result<Daemon> {
    paths::ensure_dirs()?;
    #[cfg(windows)]
    crate::supervise::fail_critical_errors();
    crate::supervise::sweep();
    let key = iroh_srv::secret_key()?;
    let token = token::token().context("the install's bearer token")?;
    let settings = settings::load()?;
    let (engines, recorded) = engines::load().await?;
    let catalog = library::catalog().context("the release's catalogue")?;
    let models = library::load(&catalog);
    let state = state::AppState::new(&catalog, models, engines, settings, token, key.clone())?;

    // A family keeps one build on disk: before any family starts, a build
    // no family selects and no waiting or installing plan names is removed;
    // a start whose record could not be read removes nothing.
    if recorded {
        state.retire_unselected();
    }
    // What was started is finished. A first boot has no engine on disk:
    // this machine's default rows are fetched into the data root first,
    // and the server families start on them; a build asked for and cut off
    // part way follows, and becomes its family's build unless a plan
    // installs it. A model pull cut off part way resumes from the part
    // files it left. `server_started` names the graphics devices the
    // selected language runtime lists, so it waits for the default rows.
    let pending = state.engines.lock().unwrap().pending();
    let defaults_missing = pending.iter().any(|s| s.is_default);
    if !defaults_missing {
        state.router_start_all().await;
        crate::telemetry::started(&state);
    }
    if !pending.is_empty() {
        let st = state.clone();
        tokio::spawn(async move {
            let mut started = !defaults_missing;
            for spec in pending {
                let name = engines::selection_name(&spec);
                if st
                    .install_engine(spec.clone(), &std::sync::atomic::AtomicBool::new(false))
                    .await
                    && !st.held_by_plan(&name)
                {
                    // Where the build does not take over, its row says why.
                    let _ = st.adopt_runtime(&spec, true).await;
                }
                if !started
                    && !st
                        .engines
                        .lock()
                        .unwrap()
                        .pending()
                        .iter()
                        .any(|s| s.is_default)
                {
                    started = true;
                    st.router_start_all().await;
                }
            }
            if defaults_missing {
                crate::telemetry::started(&st);
            }
        });
    }
    state.resume_downloads()?;
    crate::plans::resume(&state);
    let st = state.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(15)).await;
            st.sweep().await;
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
    tokio::spawn(crate::model_identity::refresh_models(state.clone()));
    tokio::spawn(crate::reports::run(state.clone()));
    tokio::spawn(crate::telemetry::run(state.clone()));
    tokio::spawn(crate::reads::run(state.clone()));
    tokio::spawn(crate::updates::run(state.clone()));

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
        .layer(axum::middleware::from_fn_with_state(
            Arc::new(state.token.clone()),
            require_token,
        ))
        .layer(cors);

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

    let endpoint = iroh_srv::bind(key).await?;
    tracing::info!("endpoint id: {}", endpoint.id());

    tokio::spawn(iroh_srv::serve(endpoint.clone(), router, state.clone()));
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
    (
        StatusCode::UNAUTHORIZED,
        Json(json!({ "error": { "code": "not_approved", "message": "this route needs the install's bearer token" } })),
    )
        .into_response()
}

impl Daemon {
    pub async fn shutdown(&self) {
        tracing::info!("shutting down");
        crate::telemetry::quit(&self.state).await;
        self.state.shutdown().await;
        self.endpoint.close().await;
    }
}
