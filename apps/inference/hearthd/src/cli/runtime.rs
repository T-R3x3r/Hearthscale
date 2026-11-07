//! The runtime families and their builds: what this computer carries,
//! which build each family uses, and the install that fetches another.
//! The dashboard's Runtime page shows the same rows and takes the same
//! actions.

use std::collections::BTreeMap;

use anyhow::{anyhow, bail, Result};
use clap::Subcommand;
use serde::de::IgnoredAny;
use serde_json::json;

use hearthd::engines::selection_name;
use hearthd::runtime_catalog::RefreshSummary;
use hearthd::server::{EngineListing, Runtimes};
use hearthd::updates::RuntimeUpdate;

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
    /// Install a build as its family's build, in place of the one it uses,
    /// which is removed; without one, pick it.
    Install {
        /// A build as `list` prints it, `<name>@<build>`.
        build: Option<String>,
    },
    /// Remove an installed build; without one, pick it.
    Remove {
        build: Option<String>,
        /// Remove without asking.
        #[arg(short = 'y', long)]
        yes: bool,
    },
    /// Check for updates: read every family's releases again, or one
    /// family's.
    Check {
        /// A family, as `list` prints it.
        family: Option<String>,
    },
    /// Install a family's newer build in place of the one it uses; without
    /// a family, pick it.
    Update { family: Option<String> },
    /// Stop a family's install or update under way; the build it uses
    /// stays.
    Cancel {
        /// A family, as `list` prints it.
        family: String,
    },
}

pub async fn run(command: Command) -> Result<()> {
    match command {
        Command::List { all, json } => list(all, json).await,
        Command::Install { build } => {
            let build = named_or_picked(build, "Install which build?", installable).await?;
            install(&build).await
        }
        Command::Remove { build, yes } => {
            let build =
                named_or_picked(build, "Remove which build?", |_, row| removable(row)).await?;
            let (row, _) = row_of(&build).await?;
            if !out::agreed(yes, &format!("Remove {build}?"))? {
                return Ok(());
            }
            println!("{} {}", out::good("✓"), remove(&row).await?);
            Ok(())
        }
        Command::Check { family } => {
            println!(
                "{}",
                out::dim(match family {
                    Some(_) => "Checking the family's releases…",
                    None => "Checking each family's releases…",
                })
            );
            let (summary, failures) = check(family.as_deref()).await?;
            println!("{} {summary}", out::good("✓"));
            for failure in failures {
                println!("  {} {failure}", out::warn("!"));
            }
            Ok(())
        }
        Command::Update { family } => {
            let family = match family {
                Some(family) => family,
                None => {
                    let runtimes: Runtimes = get("/local/engines").await?;
                    let newer: Vec<&EngineListing> = runtimes
                        .engines
                        .iter()
                        .filter(|row| newer_of(&runtimes, row).is_some())
                        .collect();
                    out::pick(
                        "Update which family?",
                        &newer,
                        |row| cells(&runtimes, row),
                        "No family has a newer build. Check with `hearthd runtime check`.",
                        "Name the family, as `hearthd runtime list` prints it.",
                    )?
                    .row
                    .spec
                    .engine
                    .clone()
                }
            };
            let to = update(&family).await?;
            let mut meter = Meter::default();
            let outcome = follow_update(&family, &to, &mut meter).await;
            meter.clear();
            outcome?;
            println!("{} {family} uses {to}.", out::good("✓"));
            Ok(())
        }
        Command::Cancel { family } => {
            println!("{} {}", out::good("✓"), cancel(&family).await?);
            Ok(())
        }
    }
}

/// The newer build of the family whose selected build the row is.
pub fn newer_of<'a>(runtimes: &'a Runtimes, row: &EngineListing) -> Option<&'a RuntimeUpdate> {
    runtimes
        .updates
        .get(&row.row.spec.engine)
        .filter(|update| update.from == name_of(row))
}

/// Whether the row is the build its family uses.
fn active(runtimes: &Runtimes, row: &EngineListing) -> bool {
    runtimes.selected.get(&row.row.spec.engine) == Some(&name_of(row))
}

/// A build its family does not use and nothing installs now: one to
/// install in place of the build the family uses.
pub fn installable(runtimes: &Runtimes, row: &EngineListing) -> bool {
    !active(runtimes, row) && row.row.installing.is_none()
}

/// An installed build nothing installs now.
pub fn removable(row: &EngineListing) -> bool {
    row.row.installed && row.row.installing.is_none()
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
        "No runtime build on this device matches.",
        "Name the build, as `hearthd runtime list --all` prints it.",
    )?;
    Ok(name_of(picked))
}

/// How `list` names a build, and what `install` and `remove` take:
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
    if let Some(update) = newer_of(runtimes, row) {
        state.push(span(format!(" {} available", update.build), Tone::Warn));
        if let Some(error) = &update.error {
            state.push(span(format!(" {error}"), Tone::Bad));
        }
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
    if !runtimes.kinds_off.is_empty() {
        let kinds: Vec<&str> = runtimes.kinds_off.iter().map(String::as_str).collect();
        println!();
        println!(
            "{}",
            out::warn(&format!(
                "No runtime has a build for this system yet, so these are off: {}",
                kinds.join(", ")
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

/// Starts installing a build as its family's build; its row carries the
/// progress and each step.
pub async fn fetch(build: &str) -> Result<String> {
    post::<IgnoredAny>("/local/engines/install", json!({ "name": build })).await?;
    Ok(format!("Installing {build}"))
}

async fn install(build: &str) -> Result<()> {
    let (row, active) = row_of(build).await?;
    if active {
        println!("{} already uses {build}.", row.row.spec.engine);
        return Ok(());
    }
    fetch(build).await?;
    let mut meter = Meter::default();
    let outcome = follow(build, &mut meter).await;
    meter.clear();
    outcome?;
    println!("{} {} uses {build}.", out::good("✓"), row.row.spec.engine);
    Ok(())
}

/// Draws a build's install and switch until its family uses it, or the
/// row says why not.
async fn follow(build: &str, meter: &mut Meter) -> Result<()> {
    loop {
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        let (row, active) = row_of(build).await?;
        if active {
            return Ok(());
        }
        if let Some(error) = row.row.install_error {
            bail!("{error}");
        }
        match row.row.installing {
            Some(progress) => match &progress.phase {
                Some(phase) => meter.message(&format!("{build}: {phase}…")),
                None => meter.draw(build, progress.received_bytes, progress.total_bytes),
            },
            None if row.row.installed => meter.message(&format!("{build}…")),
            None => bail!("The install stopped."),
        }
    }
}

pub async fn remove(row: &EngineListing) -> Result<String> {
    post::<IgnoredAny>(
        "/local/engines/remove",
        json!({ "engine": row.row.spec.engine, "name": name_of(row) }),
    )
    .await?;
    Ok(format!("Removed {}", name_of(row)))
}

/// Reads every family's releases again, or one family's: what was found
/// with each family's newer build, and each family whose releases could
/// not be read.
pub async fn check(family: Option<&str>) -> Result<(String, Vec<String>)> {
    let summary: RefreshSummary =
        post("/local/engines/refresh", json!({ "engine": family })).await?;
    let updates: BTreeMap<String, RuntimeUpdate> = get("/local/engines/updates").await?;
    let newer: Vec<String> = updates
        .iter()
        .filter(|(kind, _)| family.is_none_or(|family| family == kind.as_str()))
        .map(|(kind, update)| format!("{kind} {}", update.build))
        .collect();
    let found = format!("{} builds, {} new.", summary.total, summary.added);
    Ok((
        if newer.is_empty() {
            format!("{found} No newer build.")
        } else {
            format!(
                "{found} Newer: {}. Install with `hearthd runtime update`.",
                newer.join(", ")
            )
        },
        summary
            .failures
            .into_iter()
            .map(|failure| format!("{}: {}", failure.engine, failure.error))
            .collect(),
    ))
}

/// Starts putting a family's newer build in the place of the one it uses;
/// answers the newer build.
pub async fn update(family: &str) -> Result<String> {
    #[derive(serde::Deserialize)]
    struct Started {
        to: String,
    }
    let started: Started = post("/local/engines/update", json!({ "engine": family })).await?;
    Ok(started.to)
}

/// Stops a family's install or update under way before its switch.
pub async fn cancel(family: &str) -> Result<String> {
    post::<IgnoredAny>("/local/engines/cancel", json!({ "engine": family })).await?;
    Ok(format!(
        "{family} stops its switch and keeps the build it uses."
    ))
}

/// Draws a family's update until the newer build is in use, or the update
/// says why the build it used stays.
async fn follow_update(family: &str, to: &str, meter: &mut Meter) -> Result<()> {
    loop {
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        let runtimes: Runtimes = get("/local/engines").await?;
        let update = runtimes.updates.get(family);
        if !update.is_some_and(|update| update.installing && update.to == to) {
            if let Some(error) = update.and_then(|update| update.error.as_ref()) {
                bail!("{error}");
            }
            let using = runtimes.selected.get(family);
            if using.map(String::as_str) == Some(to) {
                return Ok(());
            }
            bail!(
                "The update stopped; {family} uses {}.",
                using.map_or("no build", String::as_str)
            );
        }
        match runtimes
            .engines
            .iter()
            .find(|row| name_of(row) == to)
            .and_then(|row| row.row.installing.as_ref())
        {
            Some(progress) => match &progress.phase {
                Some(phase) => meter.message(&format!("{to}: {phase}…")),
                None => meter.draw(to, progress.received_bytes, progress.total_bytes),
            },
            None => meter.message(&format!("{to}…")),
        }
    }
}
