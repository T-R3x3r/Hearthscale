//! The computers that reach this Server over iroh: who is connected, who
//! is allowed, and who has dialled without being allowed yet.

use anyhow::Result;
use clap::Subcommand;
use serde_json::{json, Value};

use super::out;
use super::{get, post, print_json, text};

#[derive(Subcommand)]
pub enum Command {
    /// The computers connected now.
    List {
        #[arg(long)]
        json: bool,
    },
    /// The computers allowed to reach this Server.
    Allowed {
        #[arg(long)]
        json: bool,
    },
    /// Who has dialled, and how each dial was answered.
    Knocks {
        #[arg(long)]
        json: bool,
    },
    /// Allow a computer, which answers a knock it has made.
    Allow { endpoint: String },
    /// Refuse a knock, allowing nothing.
    Refuse { endpoint: String },
    /// Take an allowance back and end the connection.
    Revoke { endpoint: String },
}

pub async fn run(command: Command) -> Result<()> {
    match command {
        Command::List { json } => list(json).await,
        Command::Allowed { json } => allowed(json).await,
        Command::Knocks { json } => knocks(json).await,
        Command::Allow { endpoint } => {
            let endpoint = resolve(&endpoint).await?;
            post(
                &format!("/local/knocks/{endpoint}"),
                json!({ "approve": true }),
            )
            .await?;
            println!("{} {endpoint} may reach this Server.", out::good("✓"));
            Ok(())
        }
        Command::Refuse { endpoint } => {
            let endpoint = resolve(&endpoint).await?;
            post(
                &format!("/local/knocks/{endpoint}"),
                json!({ "approve": false }),
            )
            .await?;
            println!("{} {endpoint} was refused.", out::good("✓"));
            Ok(())
        }
        Command::Revoke { endpoint } => {
            let endpoint = resolve(&endpoint).await?;
            post("/local/revoke", json!({ "id": endpoint })).await?;
            println!(
                "{} {endpoint} may no longer reach this Server.",
                out::good("✓")
            );
            Ok(())
        }
    }
}

/// The whole endpoint id a typed prefix names, where this Server has seen
/// it; anything else is passed on as it was typed, and the daemon judges
/// whether it is an endpoint id at all.
async fn resolve(endpoint: &str) -> Result<String> {
    let (allowed, knocked) = tokio::try_join!(get("/local/grants"), get("/local/knocks"))?;
    let known = allowed
        .as_array()
        .into_iter()
        .flatten()
        .map(|id| text(id).to_owned())
        .chain(
            knocked
                .as_array()
                .into_iter()
                .flatten()
                .map(|knock| text(&knock["endpointId"]).to_owned()),
        );
    let mut matches: Vec<String> = known.filter(|id| id.starts_with(endpoint)).collect();
    matches.sort();
    matches.dedup();
    match matches.as_slice() {
        [one] => Ok(one.clone()),
        [] => Ok(endpoint.to_owned()),
        many => anyhow::bail!(
            "{} computers start with {endpoint}. Name more of it.",
            many.len()
        ),
    }
}

async fn list(json: bool) -> Result<()> {
    let peers = get("/local/peers").await?;
    if json {
        return print_json(&peers);
    }
    let rows: Vec<&Value> = peers.as_array().into_iter().flatten().collect();
    if rows.is_empty() {
        println!("No computer is connected.");
        return Ok(());
    }
    let table: Vec<Vec<String>> = rows
        .iter()
        .map(|peer| {
            vec![
                text(&peer["id"]).to_owned(),
                out::dim(&format!(
                    "since {}",
                    out::seconds(since(peer["connectedAt"].as_u64().unwrap_or_default()))
                )),
            ]
        })
        .collect();
    out::table(&["COMPUTER", ""], &table);
    Ok(())
}

/// Seconds since a Unix-seconds stamp.
fn since(stamp: u64) -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|now| now.as_secs().saturating_sub(stamp))
        .unwrap_or_default()
}

async fn allowed(json: bool) -> Result<()> {
    let grants = get("/local/grants").await?;
    if json {
        return print_json(&grants);
    }
    let rows: Vec<&Value> = grants.as_array().into_iter().flatten().collect();
    if rows.is_empty() {
        println!("No computer is allowed to reach this Server.");
        return Ok(());
    }
    for id in rows {
        println!("{}", text(id));
    }
    Ok(())
}

async fn knocks(json: bool) -> Result<()> {
    let knocks = get("/local/knocks").await?;
    if json {
        return print_json(&knocks);
    }
    let rows: Vec<&Value> = knocks.as_array().into_iter().flatten().collect();
    if rows.is_empty() {
        println!("No computer has dialled this Server.");
        return Ok(());
    }
    let table: Vec<Vec<String>> = rows
        .iter()
        .map(|knock| {
            let answer = match knock["approved"].as_bool() {
                Some(true) => out::good("allowed"),
                Some(false) => out::bad("refused"),
                None => out::warn("waiting for you"),
            };
            vec![
                text(&knock["endpointId"]).to_owned(),
                knock["dials"].as_u64().unwrap_or_default().to_string(),
                out::dim(&format!(
                    "last {} ago",
                    out::seconds(since(knock["lastSeen"].as_u64().unwrap_or_default()))
                )),
                answer,
            ]
        })
        .collect();
    out::table(&["COMPUTER", "DIALS", "", "ANSWER"], &table);
    Ok(())
}
