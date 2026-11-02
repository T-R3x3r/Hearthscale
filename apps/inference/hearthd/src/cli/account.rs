//! This computer's Hearthscale account: whether it is linked, the
//! computers the account carries, and the link a person approves in a
//! browser on any computer.

use anyhow::Result;
use clap::Subcommand;
use serde::de::IgnoredAny;
use serde_json::Value;

use hearthd::link::{DirectoryDevice, Listing};
use hearthd::server::{Account, LinkPage};

use super::out::{self, cell, span, Span, Tone};
use super::{get, post};

/// What a link that stopped waiting without an approval is told.
pub const UNAPPROVED: &str = "The link ended without an approval.";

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
    let account: Account = get("/local/account").await?;
    if !account.linked {
        println!("This computer is not linked. Link it with `hearthd account link`.");
        return Ok(());
    }
    let listing: Listing = get("/local/directory").await?;
    println!("Linked to {}.", listing.account.name);
    println!();
    // A computer is a pair of partners, named by the lower of the two
    // endpoint ids, or a device with no partner alone.
    let computer = |device: &DirectoryDevice| -> String {
        match &device.partner {
            Some(partner) if *partner < device.endpoint_id => partner.clone(),
            _ => device.endpoint_id.clone(),
        }
    };
    let here = listing
        .devices
        .iter()
        .find(|listed| listed.device.is_self)
        .map(|listed| computer(&listed.device));
    let mut devices = listing.devices;
    devices.sort_by_key(|listed| {
        let key = computer(&listed.device);
        (
            Some(&key) != here.as_ref(),
            key,
            listed.device.kind == "inference",
        )
    });
    let rows: Vec<Vec<Vec<Span>>> = devices
        .into_iter()
        .map(|listed| {
            let device = listed.device;
            let on_here = Some(computer(&device)) == here;
            let models = match (device.kind.as_str(), listed.models.flatten()) {
                ("inference", Some(models)) if models.is_empty() => {
                    vec![span("none", Tone::Dim)]
                }
                ("inference", Some(models)) => cell(
                    models
                        .into_iter()
                        .map(|model| model.label)
                        .collect::<Vec<_>>()
                        .join(", "),
                ),
                ("inference", None) => vec![span("not available", Tone::Dim)],
                _ => Vec::new(),
            };
            vec![
                cell(if on_here {
                    "This computer".to_owned()
                } else {
                    device.name
                }),
                cell(if device.kind == "inference" {
                    "Server"
                } else {
                    "Hearthscale"
                }),
                match (listed.online, listed.connected) {
                    (Some(true), _) => vec![span("online", Tone::Good)],
                    (Some(false), _) => vec![span("offline", Tone::Dim)],
                    (None, Some(true)) => vec![span("connected", Tone::Good)],
                    _ => Vec::new(),
                },
                models,
                vec![span(device.endpoint_id, Tone::Dim)],
            ]
        })
        .collect();
    out::table(
        &["COMPUTER", "PROGRAM", "STATE", "MODELS", "ENDPOINT ID"],
        &rows,
    );
    Ok(())
}

/// Starts the link and answers the address a person approves it at; the
/// account reads linked once they have.
pub async fn begin_link() -> Result<String> {
    let page: LinkPage = post("/local/link", Value::Null).await?;
    Ok(page.url)
}

pub async fn unlink() -> Result<String> {
    post::<IgnoredAny>("/local/unlink", Value::Null).await?;
    Ok("This computer is unlinked.".to_owned())
}

async fn link() -> Result<()> {
    let url = begin_link().await?;
    println!();
    println!("  Approve this computer at {}", out::bold(&url));
    println!("  {}", out::dim("Waiting for the approval…"));
    loop {
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        let account: Account = get("/local/account").await?;
        if account.linked {
            println!("{} Linked.", out::good("✓"));
            return Ok(());
        }
        if account.linking.is_none() {
            anyhow::bail!(UNAPPROVED);
        }
    }
}
