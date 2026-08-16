mod client;
mod contract;
mod download;
mod engine;
mod grants;
mod iroh_srv;
mod manifest;
mod paths;
mod probe;
mod server;
mod state;

use anyhow::Result;
use clap::{Parser, Subcommand};

use crate::state::Slot;

#[derive(Parser)]
#[command(name = "hearthd", about = "Hearthscale inference client")]
struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Run the inference daemon (the default).
    Run,
    /// Print this device's endpoint id (--client for the dialing identity).
    Id {
        #[arg(long)]
        client: bool,
    },
    /// Grant an endpoint id access over iroh.
    Grant { endpoint_id: String },
    /// Revoke a granted endpoint id.
    Revoke { endpoint_id: String },
    /// List granted endpoint ids.
    Grants,
    /// Handshake with a device (loopback, or --node for iroh).
    Hello {
        #[arg(long)]
        node: Option<String>,
    },
    /// Send one chat prompt and stream the answer.
    Chat {
        #[arg(long)]
        node: Option<String>,
        #[arg(long, default_value = "qwen3-4b")]
        model: String,
        prompt: String,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "hearthd=info".into()),
        )
        .init();
    paths::ensure_dirs()?;

    match Cli::parse().command.unwrap_or(Command::Run) {
        Command::Run => run().await,
        Command::Id { client } => {
            let key = if client {
                iroh_srv::client_secret_key()?
            } else {
                iroh_srv::secret_key()?
            };
            println!("{}", key.public());
            Ok(())
        }
        Command::Grant { endpoint_id } => {
            grants::add(&endpoint_id)?;
            println!("granted {endpoint_id}");
            Ok(())
        }
        Command::Revoke { endpoint_id } => {
            grants::remove(&endpoint_id)?;
            println!("revoked {endpoint_id}");
            Ok(())
        }
        Command::Grants => {
            for g in grants::list() {
                println!("{g}");
            }
            Ok(())
        }
        Command::Hello { node } => client::hello(node.as_deref()).await,
        Command::Chat {
            node,
            model,
            prompt,
        } => client::chat(node.as_deref(), &model, &prompt).await,
    }
}

async fn run() -> Result<()> {
    let probe = probe::probe();
    tracing::info!("hardware: {probe:?}");

    let key = iroh_srv::secret_key()?;
    let manifest = manifest::load();
    let state = state::AppState::new(manifest, probe, key.public());

    start_downloads(&state).await;

    let router = server::router(state.clone());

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

    let iroh_task = tokio::spawn(iroh_srv::serve(endpoint.clone(), router.clone()));
    let http_task = tokio::spawn(async move { axum::serve(listener, router).await });

    tokio::signal::ctrl_c().await?;
    tracing::info!("shutting down");
    state.shutdown().await;
    endpoint.close().await;
    iroh_task.abort();
    http_task.abort();
    Ok(())
}

/// Engine install and model downloads run in the background; a model's
/// slot leaves `Downloading` only after its file is checksum-verified.
async fn start_downloads(state: &state::SharedState) {
    {
        let mut slots = state.slots.lock().await;
        for model in &state.manifest.models {
            slots.insert(model.id.clone(), Slot::Downloading);
        }
    }

    let st = state.clone();
    tokio::spawn(async move {
        if let Err(e) = engine::ensure_installed(&st.http, st.probe.backend).await {
            tracing::error!("engine install failed: {e:#}");
        } else {
            tracing::info!("engine ready");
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
