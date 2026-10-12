//! The Hugging Face token a gated repository asks for. The daemon holds
//! it and answers no caller with it, so the command line and the
//! dashboard set it and forget it.

use std::io::{IsTerminal, Read};

use anyhow::Result;
use clap::Subcommand;
use serde::de::IgnoredAny;
use serde_json::json;

use hearthd::server::TokenHeld;

use super::out;
use super::{get, post};

#[derive(Subcommand)]
pub enum Command {
    /// Save a token for this computer, read from the terminal or from
    /// whatever is piped in.
    Set,
    /// Forget the token.
    Clear,
}

pub async fn run(command: Option<Command>) -> Result<()> {
    match command {
        None => {
            if get::<TokenHeld>("/local/hf-token").await?.stored {
                println!("A Hugging Face token is saved for this computer.");
            } else {
                println!("No Hugging Face token is saved. `hearthd huggingface set` saves one.");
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

pub async fn hold(token: &str) -> Result<String> {
    if token.is_empty() {
        anyhow::bail!("No token was given.");
    }
    post::<IgnoredAny>("/local/hf-token", json!({ "token": token })).await?;
    Ok("The token is saved for this computer.".to_owned())
}

pub async fn forget() -> Result<String> {
    post::<IgnoredAny>("/local/hf-token", json!({ "token": "" })).await?;
    Ok("The token is forgotten.".to_owned())
}

/// The token as it was typed or piped. A shell that pipes UTF-8 may put a
/// byte order mark in front, which `trim` leaves.
fn read_token() -> Result<String> {
    if std::io::stdin().is_terminal() {
        return out::secret("Paste a Hugging Face token:");
    }
    let mut piped = String::new();
    std::io::stdin().read_to_string(&mut piped)?;
    Ok(piped.trim_start_matches('\u{feff}').trim().to_owned())
}
