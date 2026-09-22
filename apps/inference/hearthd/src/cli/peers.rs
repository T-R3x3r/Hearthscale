//! The computers that reach this Server over iroh: who is connected, who
//! is allowed, and who has dialled without being allowed yet. The
//! dashboard gives the same answers.

use anyhow::Result;
use clap::Subcommand;
use serde_json::{json, Value};

use super::out::{self, cell, span, Span, Tone};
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
    /// Allow a computer, which answers a knock it has made; without one,
    /// pick a knock.
    Allow { endpoint: Option<String> },
    /// Refuse a knock, allowing nothing; without one, pick it.
    Refuse { endpoint: Option<String> },
    /// Take an allowance back and end the connection; without one, pick
    /// it.
    Revoke { endpoint: Option<String> },
}

pub async fn run(command: Command) -> Result<()> {
    match command {
        Command::List { json } => list(json).await,
        Command::Allowed { json } => allowed(json).await,
        Command::Knocks { json } => knocks(json).await,
        Command::Allow { endpoint } => {
            let endpoint = match endpoint {
                Some(endpoint) => resolve(&endpoint).await?,
                None => knock("Allow which computer?").await?,
            };
            println!("{} {}", out::good("✓"), answer(&endpoint, true).await?);
            Ok(())
        }
        Command::Refuse { endpoint } => {
            let endpoint = match endpoint {
                Some(endpoint) => resolve(&endpoint).await?,
                None => knock("Refuse which computer?").await?,
            };
            println!("{} {}", out::good("✓"), answer(&endpoint, false).await?);
            Ok(())
        }
        Command::Revoke { endpoint } => {
            let endpoint = match endpoint {
                Some(endpoint) => resolve(&endpoint).await?,
                None => allowance().await?,
            };
            println!("{} {}", out::good("✓"), revoke(&endpoint).await?);
            Ok(())
        }
    }
}

/// A computer that dialled and waits for an answer.
pub fn waiting(knock: &Value) -> bool {
    knock["approved"].is_null()
}

/// How a knock was answered.
pub fn answer_of(knock: &Value) -> Span {
    match knock["approved"].as_bool() {
        Some(true) => span("allowed", Tone::Good),
        Some(false) => span("refused", Tone::Bad),
        None => span("waiting for you", Tone::Warn),
    }
}

/// Answers a knock: allowing the computer lets it reach this Server,
/// refusing allows nothing.
pub async fn answer(endpoint: &str, allow: bool) -> Result<String> {
    post(
        &format!("/local/knocks/{endpoint}"),
        json!({ "approve": allow }),
    )
    .await?;
    Ok(if allow {
        format!("{endpoint} may reach this Server.")
    } else {
        format!("{endpoint} was refused.")
    })
}

/// Takes an allowance back, which also ends the computer's connection.
pub async fn revoke(endpoint: &str) -> Result<String> {
    post("/local/revoke", json!({ "id": endpoint })).await?;
    Ok(format!("{endpoint} may no longer reach this Server."))
}

/// The computer a person picks among those that dialled and wait for an
/// answer.
async fn knock(question: &str) -> Result<String> {
    let knocks = get("/local/knocks").await?;
    let waiting: Vec<&Value> = knocks
        .as_array()
        .into_iter()
        .flatten()
        .filter(|knock| waiting(knock))
        .collect();
    let labels = waiting
        .iter()
        .map(|knock| {
            format!(
                "{}  {}",
                text(&knock["endpointId"]),
                out::dim(&format!(
                    "{} dials · last {} ago",
                    knock["dials"].as_u64().unwrap_or_default(),
                    out::seconds(since(knock["lastSeen"].as_u64().unwrap_or_default()))
                ))
            )
        })
        .collect();
    let index = out::choose(
        question,
        labels,
        "No computer is waiting for an answer.",
        "Name the computer, as `hearthd peers knocks` prints it.",
    )?;
    Ok(text(&waiting[index]["endpointId"]).to_owned())
}

/// The computer a person picks among those allowed to reach this Server.
async fn allowance() -> Result<String> {
    let allowed = get("/local/grants").await?;
    let ids: Vec<String> = allowed
        .as_array()
        .into_iter()
        .flatten()
        .map(|id| text(id).to_owned())
        .collect();
    let index = out::choose(
        "Take which computer's allowance back?",
        ids.clone(),
        "No computer is allowed to reach this Server.",
        "Name the computer, as `hearthd peers allowed` prints it.",
    )?;
    Ok(ids[index].clone())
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
    let table: Vec<Vec<Vec<Span>>> = rows
        .iter()
        .map(|peer| {
            vec![
                cell(text(&peer["id"])),
                vec![span(
                    format!(
                        "since {}",
                        out::seconds(since(peer["connectedAt"].as_u64().unwrap_or_default()))
                    ),
                    Tone::Dim,
                )],
            ]
        })
        .collect();
    out::table(&["COMPUTER", ""], &table);
    Ok(())
}

/// Seconds since a Unix-seconds stamp.
pub fn since(stamp: u64) -> u64 {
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
    let table: Vec<Vec<Vec<Span>>> = rows
        .iter()
        .map(|knock| {
            vec![
                cell(text(&knock["endpointId"])),
                cell(knock["dials"].as_u64().unwrap_or_default().to_string()),
                vec![span(
                    format!(
                        "last {} ago",
                        out::seconds(since(knock["lastSeen"].as_u64().unwrap_or_default()))
                    ),
                    Tone::Dim,
                )],
                vec![answer_of(knock)],
            ]
        })
        .collect();
    out::table(&["COMPUTER", "DIALS", "", "ANSWER"], &table);
    Ok(())
}
