//! This computer's Hearthscale account: whether it is linked, the
//! computers the account carries, and the link a person approves in a
//! browser on any computer.

use anyhow::Result;
use clap::Subcommand;
use serde_json::Value;

use super::out;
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
            post("/local/unlink", Value::Null).await?;
            println!("{} This computer is unlinked.", out::good("✓"));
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
    let rows: Vec<Vec<String>> = directory["devices"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|device| {
            vec![
                text(&device["endpointId"]).to_owned(),
                text(&device["kind"]).to_owned(),
                text(&device["name"]).to_owned(),
                if device["self"].as_bool().unwrap_or_default() {
                    out::dim("this computer")
                } else {
                    String::new()
                },
            ]
        })
        .collect();
    out::table(&["COMPUTER", "PART", "NAME", ""], &rows);
    Ok(())
}

async fn link() -> Result<()> {
    let started = post("/local/link", Value::Null).await?;
    println!();
    println!(
        "  Approve this computer at {}",
        out::bold(text(&started["url"]))
    );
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
