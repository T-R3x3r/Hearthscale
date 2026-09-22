//! Installation plans: what this computer, or an app on a computer
//! paired with it, has asked this Server to install, and the decision
//! that lets it go ahead.

use anyhow::{bail, Result};
use clap::Subcommand;
use serde_json::Value;

use super::out;
use super::{delete, get, post, print_json, text};

#[derive(Subcommand)]
pub enum Command {
    /// What is waiting, and what was decided.
    List {
        #[arg(long)]
        json: bool,
    },
    /// Let an installation go ahead.
    Approve { plan: String },
    /// Refuse an installation another computer asked for.
    Deny { plan: String },
    /// Stop an installation.
    Cancel { plan: String },
    /// Forget a plan that is over.
    Rm { plan: String },
}

pub async fn run(command: Command) -> Result<()> {
    match command {
        Command::List { json } => list(json).await,
        Command::Approve { plan } => decide(&plan, "approve", "Approved").await,
        Command::Deny { plan } => decide(&plan, "deny", "Denied").await,
        Command::Cancel { plan } => decide(&plan, "cancel", "Cancelled").await,
        Command::Rm { plan } => forget(&plan).await,
    }
}

/// How a plan is named on screen and on the command line: the first
/// characters of its digest, which is enough to pick it out.
fn short(plan: &Value) -> String {
    text(&plan["digest"]).chars().take(12).collect()
}

/// Who the plan installs for.
fn owner_of(plan: &Value) -> String {
    let owner = &plan["owner"];
    match text(&owner["kind"]) {
        "app" => format!("{} · {}", text(&owner["app"]), text(&owner["slot"])),
        _ => "this computer".to_owned(),
    }
}

fn state_of(plan: &Value) -> String {
    match text(&plan["state"]) {
        "prepared" => out::warn("waiting"),
        "awaiting_approval" => out::warn("waiting for you"),
        "installing" => out::warn("installing"),
        "ready" => out::good("installed"),
        "failed" => format!("{} {}", out::bad("failed"), out::dim(text(&plan["reason"]))),
        other => out::dim(other),
    }
}

async fn list(json: bool) -> Result<()> {
    let plans = get("/local/plans").await?;
    if json {
        return print_json(&plans["plans"]);
    }
    let rows: Vec<&Value> = plans["plans"].as_array().into_iter().flatten().collect();
    if rows.is_empty() {
        println!("No installation is waiting on this computer.");
        return Ok(());
    }
    let table: Vec<Vec<String>> = rows
        .iter()
        .map(|plan| {
            vec![
                short(plan),
                owner_of(plan),
                text(&plan["model"]["id"]).to_owned(),
                format!(
                    "{} {}",
                    text(&plan["runtime"]["engine"]),
                    out::dim(text(&plan["runtime"]["build"]))
                ),
                out::bytes(plan["cost"]["fetchBytes"].as_u64().unwrap_or_default()),
                state_of(plan),
            ]
        })
        .collect();
    out::table(
        &["PLAN", "FOR", "MODEL", "RUNTIME", "DOWNLOAD", "STATE"],
        &table,
    );
    Ok(())
}

/// The one plan a typed prefix names.
async fn named(plan: &str) -> Result<Value> {
    let plans = get("/local/plans").await?;
    let matches: Vec<&Value> = plans["plans"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|candidate| text(&candidate["digest"]).starts_with(plan))
        .collect();
    match matches.as_slice() {
        [one] => Ok((*one).clone()),
        [] => bail!("No plan starts with {plan}. Run `hearthd plans list`."),
        many => bail!("{} plans start with {plan}. Name more of it.", many.len()),
    }
}

async fn decide(plan: &str, decision: &str, done: &str) -> Result<()> {
    let found = named(plan).await?;
    let digest = text(&found["digest"]);
    post(&format!("/local/plans/{digest}/{decision}"), Value::Null).await?;
    println!(
        "{} {done} {} for {}.",
        out::good("✓"),
        text(&found["model"]["id"]),
        owner_of(&found)
    );
    Ok(())
}

async fn forget(plan: &str) -> Result<()> {
    let found = named(plan).await?;
    delete(&format!("/local/plans/{}", text(&found["digest"]))).await?;
    println!("{} Forgot {}", out::good("✓"), short(&found));
    Ok(())
}
