//! Daemon assembly: the engine set, the library, the router, the sweeper,
//! the loopback server and the iroh endpoint, started as background tasks.
//! The caller owns shutdown.

use std::time::Duration;

use anyhow::{Context, Result};

use crate::iroh_srv::ConsentTx;
use crate::state::SharedState;
use crate::{contract, engines, iroh_srv, library, paths, server, settings, state};

pub struct Daemon {
    pub state: SharedState,
    pub endpoint: iroh::Endpoint,
}

/// Bring the whole daemon up. With a consent channel, an ungranted iroh
/// peer becomes an approval question; without one it is refused outright.
pub async fn start(consent: Option<ConsentTx>) -> Result<Daemon> {
    paths::ensure_dirs()?;
    let key = iroh_srv::secret_key()?;
    let settings = settings::load();
    let engines = engines::load().await;
    let catalog = library::catalog().context("the release's catalogue")?;
    let models = library::load(&catalog);
    let state = state::AppState::new(&catalog, models, engines, settings, key.clone());

    if let Err(e) = state.router_start().await {
        tracing::warn!("text engine not started: {e:#}");
    }
    let st = state.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(15)).await;
            st.sweep().await;
        }
    });

    let router = server::router(state.clone());
    // The shell UI's webview is a different origin than the loopback
    // server; management stays local by binding, not by origin checks.
    let local = router
        .clone()
        .merge(server::local_router(state.clone()))
        .layer(tower_http::cors::CorsLayer::permissive());

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", contract::LOOPBACK_PORT))
        .await
        .map_err(|e| {
            anyhow::anyhow!(
                "cannot bind port {}: {e} — is another hearthd already running?",
                contract::LOOPBACK_PORT
            )
        })?;
    tracing::info!("loopback: http://127.0.0.1:{}", contract::LOOPBACK_PORT);

    let endpoint = iroh_srv::bind(key).await?;
    tracing::info!("endpoint id: {}", endpoint.id());

    tokio::spawn(iroh_srv::serve(
        endpoint.clone(),
        router,
        state.clone(),
        consent,
    ));
    tokio::spawn(async move { axum::serve(listener, local).await });

    Ok(Daemon { state, endpoint })
}

impl Daemon {
    pub async fn shutdown(&self) {
        tracing::info!("shutting down");
        self.state.shutdown().await;
        self.endpoint.close().await;
    }
}
