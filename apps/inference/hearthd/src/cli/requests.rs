//! Requests: the installations asked of this Server, by this computer's
//! own installs or by an app on a computer paired with it, and the
//! decision that lets each go ahead. The daemon calls each one a plan;
//! the dashboard shows the ones another computer asked for on My models.

use anyhow::{bail, Result};
use clap::Subcommand;
use serde::de::IgnoredAny;
use serde_json::Value;

use hearthd::plans::{Owner, Plan, PlanState};
use hearthd::server::Plans;

use super::out::{self, cell, span, Span, Tone};
use super::{delete, get, post, print_json};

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

pub async fn run(command: Command) -> Result<()> {
    let said = match command {
        Command::List { json } => return list(json).await,
        Command::Approve { request } => {
            approve(&named_or_picked(request, "Approve which installation?", approvable).await?)
                .await?
        }
        Command::Deny { request } => {
            deny(&named_or_picked(request, "Deny which installation?", asked).await?).await?
        }
        Command::Cancel { request } => {
            cancel(&named_or_picked(request, "Cancel which installation?", cancellable).await?)
                .await?
        }
        Command::Forget { request } => {
            forget(&named_or_picked(request, "Forget which request?", over).await?).await?
        }
    };
    println!("{} {said}", out::good("✓"));
    Ok(())
}

/// A request that waits for a decision, or that failed and may be tried
/// again.
fn approvable(plan: &Plan) -> bool {
    plan.state.open() || matches!(plan.state, PlanState::Failed { .. })
}

/// An installation another computer asked for, waiting for this one's
/// answer.
pub fn asked(plan: &Plan) -> bool {
    matches!(plan.state, PlanState::AwaitingApproval)
}

fn cancellable(plan: &Plan) -> bool {
    plan.state.open() || matches!(plan.state, PlanState::Installing)
}

/// A request nothing more happens to.
fn over(plan: &Plan) -> bool {
    !cancellable(plan)
}

/// The request a typed prefix names, or the one a person picks from those
/// `fits` keeps.
async fn named_or_picked(
    request: Option<String>,
    question: &str,
    fits: fn(&Plan) -> bool,
) -> Result<Plan> {
    let plans: Plans = get("/local/plans").await?;
    if let Some(prefix) = request {
        return match out::prefixed(
            &plans.plans,
            &prefix,
            |plan| plan.digest.as_str(),
            "requests",
        )? {
            Some(plan) => Ok(plan.clone()),
            None => bail!("No request starts with {prefix}. Run `hearthd requests list`."),
        };
    }
    let fitting: Vec<&Plan> = plans.plans.iter().filter(|plan| fits(plan)).collect();
    let picked = out::pick(
        question,
        &fitting,
        |plan| cells(plan),
        "No request fits.",
        "Name the request, as `hearthd requests list` prints it.",
    )?;
    Ok((*picked).clone())
}

/// How a request is named on screen and on the command line: the first
/// characters of its digest, which is enough to pick it out.
fn short(plan: &Plan) -> String {
    plan.digest.chars().take(12).collect()
}

/// Who the request installs for.
fn owner_of(plan: &Plan) -> String {
    match &plan.owner {
        Owner::Library => "this computer".to_owned(),
        Owner::App { app, slot, .. } => format!("{app} ({slot})"),
    }
}

pub const HEADINGS: [&str; 6] = ["REQUEST", "FOR", "MODEL", "RUNTIME", "DOWNLOAD", "STATE"];

/// A request's row: its short digest, who it installs for, what, on which
/// runtime, what it downloads, and how its state reads.
pub fn cells(plan: &Plan) -> Vec<Vec<Span>> {
    let state = match &plan.state {
        PlanState::Prepared => vec![span("not approved", Tone::Warn)],
        PlanState::AwaitingApproval => vec![span("waiting for you", Tone::Warn)],
        PlanState::Installing => vec![span("installing", Tone::Warn)],
        PlanState::Ready => vec![span("installed", Tone::Good)],
        PlanState::Failed { reason } => vec![
            span("failed", Tone::Bad),
            span(format!(" {reason}"), Tone::Dim),
        ],
        PlanState::Cancelled => vec![span("cancelled", Tone::Dim)],
        PlanState::Denied => vec![span("denied", Tone::Dim)],
        PlanState::Expired => vec![span("expired", Tone::Dim)],
    };
    vec![
        cell(short(plan)),
        cell(owner_of(plan)),
        cell(plan.model.id.clone()),
        cell(plan.runtime.engine.clone()),
        cell(out::bytes(plan.cost.fetch_bytes)),
        state,
    ]
}

async fn list(json: bool) -> Result<()> {
    let plans: Plans = get("/local/plans").await?;
    if json {
        return print_json(&plans.plans);
    }
    if plans.plans.is_empty() {
        println!("No installation is waiting on this computer.");
        return Ok(());
    }
    let rows: Vec<Vec<Vec<Span>>> = plans.plans.iter().map(cells).collect();
    out::table(&HEADINGS, &rows);
    Ok(())
}

/// Takes a decision on a request and says what was done.
async fn decide(plan: &Plan, decision: &str, done: &str) -> Result<String> {
    post::<IgnoredAny>(
        &format!("/local/plans/{}/{decision}", plan.digest),
        Value::Null,
    )
    .await?;
    Ok(format!("{done} {} for {}.", plan.model.id, owner_of(plan)))
}

pub async fn approve(plan: &Plan) -> Result<String> {
    decide(plan, "approve", "Approved").await
}

pub async fn deny(plan: &Plan) -> Result<String> {
    decide(plan, "deny", "Denied").await
}

async fn cancel(plan: &Plan) -> Result<String> {
    decide(plan, "cancel", "Cancelled").await
}

async fn forget(plan: &Plan) -> Result<String> {
    delete(&format!("/local/plans/{}", plan.digest)).await?;
    Ok(format!("Forgot {}", short(plan)))
}
