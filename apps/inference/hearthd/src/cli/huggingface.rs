//! The Hugging Face token a gated repository asks for. The daemon holds
//! it in the operating system's keychain and answers no caller with it,
//! so the command line sets it and forgets it.

use std::io::{IsTerminal, Read};

use anyhow::Result;
use clap::Subcommand;
use serde_json::json;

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
            let held = get("/local/hf-token").await?;
            if held["stored"].as_bool().unwrap_or_default() {
                println!("A Hugging Face token is held for this computer.");
            } else {
                println!(
                    "No Hugging Face token is held. Add one with `hearthd huggingface set` to install from a gated repository."
                );
            }
            Ok(())
        }
        Some(Command::Set) => {
            let token = read_token()?;
            if token.is_empty() {
                anyhow::bail!("No token was given.");
            }
            post("/local/hf-token", json!({ "token": token })).await?;
            println!("{} The token is held for this computer.", out::good("✓"));
            Ok(())
        }
        Some(Command::Clear) => {
            post("/local/hf-token", json!({ "token": "" })).await?;
            println!("{} The token is forgotten.", out::good("✓"));
            Ok(())
        }
    }
}

/// The token as it was typed or piped. A terminal takes it without
/// echoing, so a pasted secret never stands on screen.
fn read_token() -> Result<String> {
    if std::io::stdin().is_terminal() {
        return Ok(rpassword::prompt_password("Paste a Hugging Face token: ")?
            .trim()
            .to_owned());
    }
    let mut piped = String::new();
    std::io::stdin().read_to_string(&mut piped)?;
    Ok(piped.trim().to_owned())
}
