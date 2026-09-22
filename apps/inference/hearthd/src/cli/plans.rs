//! Installation plans: what this computer, or an app on a computer
//! paired with it, has asked this Server to install, and the decision
//! that lets it go ahead. The dashboard shows the same rows and takes the
//! same decisions.

use anyhow::{bail, Result};
use clap::Subcommand;
use serde_json::Value;

use super::out::{self, cell, span, Span, Tone};
use super::{delete, get, post, print_json, text};

#[derive(Subcommand)]
pub enum Command {
    /// What is waiting, and what was decided.
    List {
        #[arg(long)]
        json: bool,
    },
    /// Let an installation go ahead; without a plan, pick it.
    Approve { plan: Option<String> },
    /// Refuse an installation another computer asked for; without a plan,
    /// pick it.
    Deny { plan: Option<String> },
    /// Stop an installation; without a plan, pick it.
    Cancel { plan: Option<String> },
    /// Forget a plan that is over; without a plan, pick it.
    Rm { plan: Option<String> },
}

/// The states each decision applies in.
pub const OPEN: &[&str] = &["prepared", "awaiting_approval"];
pub const ASKED: &[&str] = &["awaiting_approval"];
pub const LIVE: &[&str] = &["prepared", "awaiting_approval", "installing"];
pub const OVER: &[&str] = &["ready", "failed", "cancelled", "denied", "expired"];

pub async fn run(command: Command) -> Result<()> {
    match command {
        Command::List { json } => list(json).await,
        Command::Approve { plan } => {
            let plan = named_or_picked(plan, "Approve which installation?", OPEN).await?;
            println!(
                "{} {}",
                out::good("✓"),
                answer(&plan, "approve", "Approved").await?
            );
            Ok(())
        }
        Command::Deny { plan } => {
            let plan = named_or_picked(plan, "Deny which installation?", ASKED).await?;
            println!(
                "{} {}",
                out::good("✓"),
                answer(&plan, "deny", "Denied").await?
            );
            Ok(())
        }
        Command::Cancel { plan } => {
            let plan = named_or_picked(plan, "Cancel which installation?", LIVE).await?;
            println!(
                "{} {}",
                out::good("✓"),
                answer(&plan, "cancel", "Cancelled").await?
            );
            Ok(())
        }
        Command::Rm { plan } => {
            let plan = named_or_picked(plan, "Forget which plan?", OVER).await?;
            println!("{} {}", out::good("✓"), forget(&plan).await?);
            Ok(())
        }
    }
}

pub fn in_state(plan: &Value, states: &[&str]) -> bool {
    states.contains(&text(&plan["state"]))
}

/// The plan a typed prefix names, or the one a person picks from those in
/// one of `states`.
async fn named_or_picked(plan: Option<String>, question: &str, states: &[&str]) -> Result<Value> {
    let plans = get("/local/plans").await?;
    let every = plans["plans"].as_array().cloned().unwrap_or_default();
    if let Some(prefix) = plan {
        let matches: Vec<&Value> = every
            .iter()
            .filter(|candidate| text(&candidate["digest"]).starts_with(&prefix))
            .collect();
        return match matches.as_slice() {
            [one] => Ok((*one).clone()),
            [] => bail!("No plan starts with {prefix}. Run `hearthd plans list`."),
            many => bail!("{} plans start with {prefix}. Name more of it.", many.len()),
        };
    }
    let fitting: Vec<&Value> = every.iter().filter(|plan| in_state(plan, states)).collect();
    let rows: Vec<Vec<Vec<Span>>> = fitting.iter().map(|plan| cells(plan)).collect();
    let index = out::choose(
        question,
        out::aligned(&rows),
        "No plan fits.",
        "Name the plan, as `hearthd plans list` prints it.",
    )?;
    Ok(fitting[index].clone())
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

pub const HEADINGS: [&str; 6] = ["PLAN", "FOR", "MODEL", "RUNTIME", "DOWNLOAD", "STATE"];

/// A plan's row: its short digest, who it installs for, what, on which
/// runtime, what it downloads, and how its state reads.
pub fn cells(plan: &Value) -> Vec<Vec<Span>> {
    let state = match text(&plan["state"]) {
        "prepared" => vec![span("waiting", Tone::Warn)],
        "awaiting_approval" => vec![span("waiting for you", Tone::Warn)],
        "installing" => vec![span("installing", Tone::Warn)],
        "ready" => vec![span("installed", Tone::Good)],
        "failed" => vec![
            span("failed", Tone::Bad),
            span(format!(" {}", text(&plan["reason"])), Tone::Dim),
        ],
        other => vec![span(other, Tone::Dim)],
    };
    vec![
        cell(short(plan)),
        cell(owner_of(plan)),
        cell(text(&plan["model"]["id"])),
        cell(text(&plan["runtime"]["engine"])),
        cell(out::bytes(
            plan["cost"]["fetchBytes"].as_u64().unwrap_or_default(),
        )),
        state,
    ]
}

async fn list(json: bool) -> Result<()> {
    let plans = get("/local/plans").await?;
    if json {
        return print_json(&plans["plans"]);
    }
    let rows: Vec<Vec<Vec<Span>>> = plans["plans"]
        .as_array()
        .into_iter()
        .flatten()
        .map(cells)
        .collect();
    if rows.is_empty() {
        println!("No installation is waiting on this computer.");
        return Ok(());
    }
    out::table(&HEADINGS, &rows);
    Ok(())
}

/// Takes a decision on a plan, `approve`, `deny` or `cancel`, and says
/// what was `done`.
pub async fn answer(plan: &Value, decision: &str, done: &str) -> Result<String> {
    post(
        &format!("/local/plans/{}/{decision}", text(&plan["digest"])),
        Value::Null,
    )
    .await?;
    Ok(format!(
        "{done} {} for {}.",
        text(&plan["model"]["id"]),
        owner_of(plan)
    ))
}

pub async fn forget(plan: &Value) -> Result<String> {
    delete(&format!("/local/plans/{}", text(&plan["digest"]))).await?;
    Ok(format!("Forgot {}", short(plan)))
}
