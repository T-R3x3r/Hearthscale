//! Daemon assembly: probe, downloads, loopback server and iroh endpoint,
//! started as background tasks. The caller owns shutdown.

use anyhow::Result;

use crate::iroh_srv::ConsentTx;
use crate::state::{SharedState, Slot};
use crate::{contract, download, engine, iroh_srv, manifest, paths, probe, sd, server, state};

pub struct Daemon {
    pub state: SharedState,
    pub endpoint: iroh::Endpoint,
}

/// Bring the whole daemon up. With a consent channel, an ungranted iroh
/// peer becomes an approval question; without one it is refused outright.
pub async fn start(consent: Option<ConsentTx>) -> Result<Daemon> {
    paths::ensure_dirs()?;
    let probe = probe::probe();
    tracing::info!("hardware: {probe:?}");

    let key = iroh_srv::secret_key()?;
    let manifest = manifest::load();
    let state = state::AppState::new(manifest, probe, key.public());

    start_downloads(&state).await;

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

/// Engine install and model downloads run in the background; a model's
/// slot leaves `Downloading` only after its file is checksum-verified.
async fn start_downloads(state: &SharedState) {
    {
        let mut slots = state.slots.lock().await;
        for model in &state.manifest.models {
            slots.insert(model.id.clone(), Slot::Downloading);
        }
    }

    let st = state.clone();
    tokio::spawn(async move {
        let llama = engine::ensure_installed(&st.http, st.probe.backend).await;
        let sd = sd::ensure_installed(&st.http, st.probe.backend).await;
        match llama.and(sd) {
            Ok(()) => {
                st.engine_ready
                    .store(true, std::sync::atomic::Ordering::Relaxed);
                tracing::info!("engines ready");
            }
            Err(e) => tracing::error!("engine install failed: {e:#}"),
        }
    });

    for model in state.manifest.models.clone() {
        let st = state.clone();
        tokio::spawn(async move {
            let dest = paths::models_dir().join(&model.file);
            let mut last_logged = 0u64;
            let result = download::fetch(&st.http, &model.url, &dest, &model.sha256, |got| {
                if got - last_logged > 200_000_000 {
                    last_logged = got;
                    tracing::info!(
                        "downloading {}: {got}/{} bytes",
                        model.id,
                        model.size_bytes
                    );
                }
                st.downloads
                    .lock()
                    .unwrap()
                    .insert(model.id.clone(), (got, model.size_bytes));
            })
            .await;
            match result {
                Ok(()) => {
                    st.slots.lock().await.insert(model.id.clone(), Slot::Cold);
                    st.downloads.lock().unwrap().remove(&model.id);
                    tracing::info!("model {} ready", model.id);
                }
                Err(e) => tracing::error!("download of {} failed: {e:#}", model.id),
            }
        });
    }
}
