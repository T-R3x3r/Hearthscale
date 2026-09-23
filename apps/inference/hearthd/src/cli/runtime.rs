//! The runtime families and their builds: what this computer carries,
//! which build each family uses, and the install that fetches another.
//! The dashboard's Runtime page shows the same rows and takes the same
//! actions.

use anyhow::{anyhow, bail, Result};
use clap::Subcommand;
use serde::de::IgnoredAny;
use serde_json::{json, Value};

use hearthd::engines::{selection_name, Compat};
use hearthd::runtime_catalog::RefreshSummary;
use hearthd::server::{EngineListing, Runtimes};

use super::out::{self, cell, span, Meter, Span, Tone};
use super::{get, post, print_json};

#[derive(Subcommand)]
pub enum Command {
    /// The builds this computer carries, and the one each family uses.
    List {
        /// Include every build the families publish for this computer.
        #[arg(long)]
        all: bool,
        #[arg(long)]
        json: bool,
    },
    /// Fetch a build onto this computer; without one, pick it.
    Install {
        /// A build as `list` prints it, `<name>@<build>`.
        build: Option<String>,
    },
    /// Use a build for its family; without one, pick it.
    Use { build: Option<String> },
    /// Remove an installed build; without one, pick it.
    Remove {
        build: Option<String>,
        /// Remove without asking.
        #[arg(short = 'y', long)]
        yes: bool,
    },
    /// Check for updates: read every family's releases again.
    Check,
}

pub async fn run(command: Command) -> Result<()> {
    match command {
        Command::List { all, json } => list(all, json).await,
        Command::Install { build } => {
            let build =
                named_or_picked(build, "Install which build?", |_, row| installable(row)).await?;
            install(&build).await
        }
        Command::Use { build } => {
            let build = named_or_picked(build, "Use which build?", usable).await?;
            let (row, active) = row_of(&build).await?;
            if active {
                println!("{} already uses {build}.", row.row.spec.engine);
                return Ok(());
            }
            if !row.row.installed {
                bail!("{build} is not installed. Fetch it with `hearthd runtime install {build}`.");
            }
            println!("{} {}", out::good("✓"), activate(&row).await?);
            Ok(())
        }
        Command::Remove { build, yes } => {
            let build = named_or_picked(build, "Remove which build?", idle).await?;
            let (row, _) = row_of(&build).await?;
            if !out::agreed(yes, &format!("Remove {build}?"))? {
                return Ok(());
            }
            println!("{} {}", out::good("✓"), remove(&row).await?);
            Ok(())
        }
        Command::Check => {
            println!("{}", out::dim("Checking each family's releases…"));
            let (summary, failures) = check().await?;
            println!("{} {summary}", out::good("✓"));
            for failure in failures {
                println!("  {} {failure}", out::warn("!"));
            }
            Ok(())
        }
    }
}

/// Whether the row is the build its family uses.
fn active(runtimes: &Runtimes, row: &EngineListing) -> bool {
    runtimes.selected.get(&row.row.spec.engine) == Some(&name_of(row))
}

/// A build this computer neither holds nor is fetching.
pub fn installable(row: &EngineListing) -> bool {
    !row.row.installed && row.row.installing.is_none()
}

/// An installed build its family does not use: one to switch to, or to
/// remove.
pub fn idle(runtimes: &Runtimes, row: &EngineListing) -> bool {
    row.row.installed && !active(runtimes, row)
}

/// An idle build this computer's hardware runs.
pub fn usable(runtimes: &Runtimes, row: &EngineListing) -> bool {
    idle(runtimes, row) && row.row.status.state == Compat::Compatible
}

/// Whether this computer holds the build, or is fetching it.
pub fn carried(row: &EngineListing) -> bool {
    row.row.installed || row.row.installing.is_some()
}

/// The build the command line names, or the one a person picks from those
/// `fits` keeps.
async fn named_or_picked(
    build: Option<String>,
    question: &str,
    fits: fn(&Runtimes, &EngineListing) -> bool,
) -> Result<String> {
    if let Some(build) = build {
        return Ok(build);
    }
    let runtimes: Runtimes = get("/local/engines").await?;
    let fitting: Vec<&EngineListing> = runtimes
        .engines
        .iter()
        .filter(|row| fits(&runtimes, row))
        .collect();
    let picked = out::pick(
        question,
        &fitting,
        |row| cells(&runtimes, row),
        "No runtime build on this computer fits.",
        "Name the build, as `hearthd runtime list --all` prints it.",
    )?;
    Ok(name_of(picked))
}

/// How `list` names a build, and what `install`, `use` and `remove` take:
/// the row's name and the release it came from.
pub fn name_of(row: &EngineListing) -> String {
    selection_name(&row.row.spec)
}

pub const HEADINGS: [&str; 5] = ["BUILD", "FAMILY", "RUNS ON", "SIZE", "STATE"];

/// A build's row: its name, family, framework, its size on disk or to
/// fetch, and how its state reads.
pub fn cells(runtimes: &Runtimes, row: &EngineListing) -> Vec<Vec<Span>> {
    let build = &row.row;
    let mut state = vec![if active(runtimes, row) {
        span("active", Tone::Good)
    } else if let Some(progress) = &build.installing {
        out::progress("installing", progress.received_bytes, progress.total_bytes)
    } else if build.installed {
        span("installed", Tone::Plain)
    } else {
        span("available", Tone::Dim)
    }];
    // Until a build is on disk nothing has surveyed it, so only an
    // installed row carries a verdict on this machine's hardware.
    if build.installed {
        if let Some(reason) = &build.status.reason {
            state.push(span(format!(" {reason}"), Tone::Bad));
        }
    }
    if row.unused {
        state.push(span(" unused", Tone::Dim));
    }
    if let Some(error) = &build.install_error {
        state.push(span(format!(" {error}"), Tone::Bad));
    }
    let size = if build.installed {
        row.installed_bytes
    } else {
        build.fetch_bytes
    };
    vec![
        cell(name_of(row)),
        cell(build.spec.engine.clone()),
        cell(build.spec.gpu.framework.clone()),
        cell(out::bytes(size)),
        state,
    ]
}

async fn list(all: bool, json: bool) -> Result<()> {
    let runtimes: Runtimes = get("/local/engines").await?;
    if json {
        return print_json(&runtimes);
    }
    let shown: Vec<Vec<Vec<Span>>> = runtimes
        .engines
        .iter()
        .filter(|row| all || carried(row))
        .map(|row| cells(&runtimes, row))
        .collect();
    out::table(&HEADINGS, &shown);
    let rest = runtimes.engines.len() - shown.len();
    if rest > 0 {
        println!();
        println!(
            "{}",
            out::dim(&format!(
                "{rest} more builds these families publish — hearthd runtime list --all"
            ))
        );
    }
    Ok(())
}

/// The row a build name picks out, and whether its family uses it.
async fn row_of(build: &str) -> Result<(EngineListing, bool)> {
    let mut runtimes: Runtimes = get("/local/engines").await?;
    let index = runtimes
        .engines
        .iter()
        .position(|row| name_of(row) == build)
        .ok_or_else(|| {
            anyhow!("No runtime build is named {build}. Run `hearthd runtime list --all`.")
        })?;
    let active = active(&runtimes, &runtimes.engines[index]);
    Ok((runtimes.engines.swap_remove(index), active))
}

/// Starts fetching a build; its row carries the progress.
pub async fn fetch(build: &str) -> Result<String> {
    post::<IgnoredAny>("/local/engines/install", json!({ "name": build })).await?;
    Ok(format!("Installing {build}"))
}

async fn install(build: &str) -> Result<()> {
    if row_of(build).await?.0.row.installed {
        println!("{build} is already installed.");
        return Ok(());
    }
    fetch(build).await?;
    let mut meter = Meter::default();
    let outcome = follow(build, &mut meter).await;
    meter.clear();
    outcome?;
    println!(
        "{} Installed {build}. Use it with `hearthd runtime use {build}`.",
        out::good("✓")
    );
    Ok(())
}

/// Draws a build's install until it is on disk, or fails.
async fn follow(build: &str, meter: &mut Meter) -> Result<()> {
    loop {
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        let (row, _) = row_of(build).await?;
        if let Some(error) = row.row.install_error {
            bail!("{error}");
        }
        if row.row.installed {
            return Ok(());
        }
        let Some(progress) = row.row.installing else {
            bail!("The install stopped.");
        };
        meter.draw(build, progress.received_bytes, progress.total_bytes);
    }
}

pub async fn activate(row: &EngineListing) -> Result<String> {
    post::<IgnoredAny>(
        "/local/engines/select",
        json!({ "engine": row.row.spec.engine, "name": name_of(row) }),
    )
    .await?;
    Ok(format!("{} uses {}.", row.row.spec.engine, name_of(row)))
}

pub async fn remove(row: &EngineListing) -> Result<String> {
    post::<IgnoredAny>(
        "/local/engines/remove",
        json!({ "engine": row.row.spec.engine, "name": name_of(row) }),
    )
    .await?;
    Ok(format!("Removed {}", name_of(row)))
}

/// Reads every family's releases again: what was found, and each family
/// whose releases could not be read.
pub async fn check() -> Result<(String, Vec<String>)> {
    let summary: RefreshSummary = post("/local/engines/refresh", Value::Null).await?;
    Ok((
        format!("{} builds, {} new.", summary.total, summary.added),
        summary
            .failures
            .into_iter()
            .map(|failure| format!("{}: {}", failure.engine, failure.error))
            .collect(),
    ))
}
