//! The Hugging Face token a gated repository asks for. The daemon holds
//! it in the operating system's keychain and answers no caller with it,
//! so the command line and the dashboard set it and forget it.

use std::io::{IsTerminal, Read};

use anyhow::Result;
use clap::Subcommand;
use serde_json::{json, Value};

use super::out;
use super::{get, post};

#[derive(Subcommand)]
pub enum Command {
    /// Hold a token for this computer, read from the terminal or from
    /// whatever is piped in.
    Set,
    /// Forget the token.
    Clear,
}

pub async fn run(command: Option<Command>) -> Result<()> {
    match command {
        None => {
            if held(&get("/local/hf-token").await?) {
                println!("A Hugging Face token is held for this computer.");
            } else {
                println!(
                    "No Hugging Face token is held. Add one with `hearthd huggingface set` to install from a gated repository."
                );
            }
            Ok(())
        }
        Some(Command::Set) => {
            println!("{} {}", out::good("✓"), hold(&read_token()?).await?);
            Ok(())
        }
        Some(Command::Clear) => {
            println!("{} {}", out::good("✓"), forget().await?);
            Ok(())
        }
    }
}

pub fn held(state: &Value) -> bool {
    state["stored"].as_bool().unwrap_or_default()
}

pub async fn hold(token: &str) -> Result<String> {
    if token.is_empty() {
        anyhow::bail!("No token was given.");
    }
    post("/local/hf-token", json!({ "token": token })).await?;
    Ok("The token is held for this computer.".to_owned())
}

pub async fn forget() -> Result<String> {
    post("/local/hf-token", json!({ "token": "" })).await?;
    Ok("The token is forgotten.".to_owned())
}

/// The token as it was typed or piped.
fn read_token() -> Result<String> {
    if std::io::stdin().is_terminal() {
        return out::secret("Paste a Hugging Face token:");
    }
    let mut piped = String::new();
    std::io::stdin().read_to_string(&mut piped)?;
    Ok(piped.trim().to_owned())
}
