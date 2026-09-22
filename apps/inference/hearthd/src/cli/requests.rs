//! Requests: the installations asked of this Server, by this computer's
//! own installs or by an app on a computer paired with it, and the
//! decision that lets each go ahead. The daemon calls each one a plan;
//! the dashboard shows the ones another computer asked for on My models.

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
    /// Let an installation go ahead; without a request, pick it.
    Approve { request: Option<String> },
    /// Refuse an installation another computer asked for; without a
    /// request, pick it.
    Deny { request: Option<String> },
    /// Stop an installation; without a request, pick it.
    Cancel { request: Option<String> },
    /// Forget a request that is over; without one, pick it.
    Forget { request: Option<String> },
}

/// The states each decision applies in.
pub const OPEN: &[&str] = &["prepared", "awaiting_approval"];
pub const ASKED: &[&str] = &["awaiting_approval"];
pub const LIVE: &[&str] = &["prepared", "awaiting_approval", "installing"];
pub const OVER: &[&str] = &["ready", "failed", "cancelled", "denied", "expired"];

pub async fn run(command: Command) -> Result<()> {
    let said = match command {
        Command::List { json } => return list(json).await,
        Command::Approve { request } => {
            let request = named_or_picked(request, "Approve which installation?", OPEN).await?;
            answer(&request, "approve", "Approved").await?
        }
        Command::Deny { request } => {
            let request = named_or_picked(request, "Deny which installation?", ASKED).await?;
            answer(&request, "deny", "Denied").await?
        }
        Command::Cancel { request } => {
            let request = named_or_picked(request, "Cancel which installation?", LIVE).await?;
            answer(&request, "cancel", "Cancelled").await?
        }
        Command::Forget { request } => {
            let request = named_or_picked(request, "Forget which request?", OVER).await?;
            forget(&request).await?
        }
    };
    println!("{} {said}", out::good("✓"));
    Ok(())
}

pub fn in_state(request: &Value, states: &[&str]) -> bool {
    states.contains(&text(&request["state"]))
}

/// The request a typed prefix names, or the one a person picks from those
/// in one of `states`.
async fn named_or_picked(
    request: Option<String>,
    question: &str,
    states: &[&str],
) -> Result<Value> {
    let requests = get("/local/plans").await?;
    let every = requests["plans"].as_array().cloned().unwrap_or_default();
    if let Some(prefix) = request {
        let matches: Vec<&Value> = every
            .iter()
            .filter(|candidate| text(&candidate["digest"]).starts_with(&prefix))
            .collect();
        return match matches.as_slice() {
            [one] => Ok((*one).clone()),
            [] => bail!("No request starts with {prefix}. Run `hearthd requests list`."),
            many => bail!(
                "{} requests start with {prefix}. Name more of it.",
                many.len()
            ),
        };
    }
    let fitting: Vec<&Value> = every
        .iter()
        .filter(|request| in_state(request, states))
        .collect();
    let rows: Vec<Vec<Vec<Span>>> = fitting.iter().map(|request| cells(request)).collect();
    let index = out::choose(
        question,
        out::aligned(&rows),
        "No request fits.",
        "Name the request, as `hearthd requests list` prints it.",
    )?;
    Ok(fitting[index].clone())
}

/// How a request is named on screen and on the command line: the first
/// characters of its digest, which is enough to pick it out.
fn short(request: &Value) -> String {
    text(&request["digest"]).chars().take(12).collect()
}

/// Who the request installs for.
fn owner_of(request: &Value) -> String {
    let owner = &request["owner"];
    match text(&owner["kind"]) {
        "app" => format!("{} · {}", text(&owner["app"]), text(&owner["slot"])),
        _ => "this computer".to_owned(),
    }
}

pub const HEADINGS: [&str; 6] = ["REQUEST", "FOR", "MODEL", "RUNTIME", "DOWNLOAD", "STATE"];

/// A request's row: its short digest, who it installs for, what, on which
/// runtime, what it downloads, and how its state reads.
pub fn cells(request: &Value) -> Vec<Vec<Span>> {
    let state = match text(&request["state"]) {
        "prepared" => vec![span("not approved", Tone::Warn)],
        "awaiting_approval" => vec![span("waiting for you", Tone::Warn)],
        "installing" => vec![span("installing", Tone::Warn)],
        "ready" => vec![span("installed", Tone::Good)],
        "failed" => vec![
            span("failed", Tone::Bad),
            span(format!(" {}", text(&request["reason"])), Tone::Dim),
        ],
        other => vec![span(other, Tone::Dim)],
    };
    vec![
        cell(short(request)),
        cell(owner_of(request)),
        cell(text(&request["model"]["id"])),
        cell(text(&request["runtime"]["engine"])),
        cell(out::bytes(
            request["cost"]["fetchBytes"].as_u64().unwrap_or_default(),
        )),
        state,
    ]
}

async fn list(json: bool) -> Result<()> {
    let requests = get("/local/plans").await?;
    if json {
        return print_json(&requests["plans"]);
    }
    let rows: Vec<Vec<Vec<Span>>> = requests["plans"]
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

/// Takes a decision on a request, `approve`, `deny` or `cancel`, and says
/// what was `done`.
pub async fn answer(request: &Value, decision: &str, done: &str) -> Result<String> {
    post(
        &format!("/local/plans/{}/{decision}", text(&request["digest"])),
        Value::Null,
    )
    .await?;
    Ok(format!(
        "{done} {} for {}.",
        text(&request["model"]["id"]),
        owner_of(request)
    ))
}

pub async fn forget(request: &Value) -> Result<String> {
    delete(&format!("/local/plans/{}", text(&request["digest"]))).await?;
    Ok(format!("Forgot {}", short(request)))
}
