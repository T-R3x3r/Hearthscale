//! This computer's Hearthscale account: whether it is linked, the
//! computers the account carries, and the link a person approves in a
//! browser on any computer.

use anyhow::Result;
use clap::Subcommand;
use serde_json::Value;

use super::out::{self, cell, span, Span, Tone};
use super::{get, post, text};

#[derive(Subcommand)]
pub enum Command {
    /// Link this computer to a Hearthscale account.
    Link,
    /// Unlink this computer.
    Unlink,
}

pub async fn run(command: Option<Command>) -> Result<()> {
    match command {
        None => show().await,
        Some(Command::Link) => link().await,
        Some(Command::Unlink) => {
            println!("{} {}", out::good("✓"), unlink().await?);
            Ok(())
        }
    }
}

async fn show() -> Result<()> {
    let account = get("/local/account").await?;
    if !account["linked"].as_bool().unwrap_or_default() {
        println!("This computer is not linked. Link it with `hearthd account link`.");
        return Ok(());
    }
    let directory = get("/local/directory").await?;
    println!("Linked to {}.", text(&directory["account"]["name"]));
    println!();
    let rows: Vec<Vec<Vec<Span>>> = directory["devices"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|device| {
            vec![
                cell(text(&device["endpointId"])),
                cell(text(&device["kind"])),
                cell(text(&device["name"])),
                if device["self"].as_bool().unwrap_or_default() {
                    vec![span("this computer", Tone::Dim)]
                } else {
                    Vec::new()
                },
            ]
        })
        .collect();
    out::table(&["COMPUTER", "PART", "NAME", ""], &rows);
    Ok(())
}

/// Starts the link and answers the address a person approves it at; the
/// account reads linked once they have.
pub async fn begin_link() -> Result<String> {
    let started = post("/local/link", Value::Null).await?;
    Ok(text(&started["url"]).to_owned())
}

pub async fn unlink() -> Result<String> {
    post("/local/unlink", Value::Null).await?;
    Ok("This computer is unlinked.".to_owned())
}

async fn link() -> Result<()> {
    let url = begin_link().await?;
    println!();
    println!("  Approve this computer at {}", out::bold(&url));
    println!("  {}", out::dim("Waiting for the approval…"));
    loop {
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        let account = get("/local/account").await?;
        if account["linked"].as_bool().unwrap_or_default() {
            println!("{} Linked.", out::good("✓"));
            return Ok(());
        }
        if account["linking"].is_null() {
            anyhow::bail!("The link ended without an approval.");
        }
    }
}
