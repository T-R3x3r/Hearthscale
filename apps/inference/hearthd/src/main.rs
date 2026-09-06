use anyhow::Result;
use clap::{Parser, Subcommand};

use hearthd::{client, daemon, grants, iroh_srv};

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
    /// Grant an endpoint id access over iroh; answers its knock if one is pending.
    Grant { endpoint_id: String },
    /// List the recorded knocks: the ungranted peers that dialled, and how each was answered.
    Knocks,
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
        #[arg(long, default_value = "hearthscale/qwen3-4b")]
        model: String,
        prompt: String,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    hearthd::paths::ensure_dirs()?;
    hearthd::log::init(true)?;

    match Cli::parse().command.unwrap_or(Command::Run) {
        Command::Run => {
            if client::running().await {
                println!(
                    "hearthd is already running on http://127.0.0.1:{}",
                    hearthd::contract::LOOPBACK_PORT
                );
                return Ok(());
            }
            let daemon = daemon::start().await?;
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = daemon.state.quit.notified() => {}
            }
            daemon.shutdown().await;
            Ok(())
        }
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
            hearthd::knocks::answer(&endpoint_id, true)?;
            println!("granted {endpoint_id}");
            Ok(())
        }
        Command::Knocks => {
            for k in hearthd::knocks::list() {
                let answer = match k.approved {
                    None => "pending",
                    Some(true) => "approved",
                    Some(false) => "refused",
                };
                println!(
                    "{} {answer} dials={} first={} last={}",
                    k.endpoint_id, k.dials, k.first_seen, k.last_seen
                );
            }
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
