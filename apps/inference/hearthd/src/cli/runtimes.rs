//! The runtime families and their builds: what this computer carries,
//! which build each family runs, and the install that fetches another.
//! The dashboard shows the same rows and takes the same actions.

use anyhow::{bail, Result};
use clap::Subcommand;
use serde_json::{json, Value};

use super::out::{self, cell, span, Meter, Span, Tone};
use super::{get, post, print_json, text};

#[derive(Subcommand)]
pub enum Command {
    /// The builds this computer carries, and the one each family runs.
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
    /// Run a family on one of its builds; without one, pick it.
    Select { build: Option<String> },
    /// Delete an installed build; without one, pick it.
    Remove {
        build: Option<String>,
        /// Delete without asking.
        #[arg(short = 'y', long)]
        yes: bool,
    },
    /// Read every family's releases again.
    Refresh,
}

pub async fn run(command: Command) -> Result<()> {
    match command {
        Command::List { all, json } => list(all, json).await,
        Command::Install { build } => {
            let build =
                named_or_picked(build, "Install which build?", |_, row| installable(row)).await?;
            install(&build).await
        }
        Command::Select { build } => {
            let build = named_or_picked(build, "Run which build?", idle).await?;
            let row = row_of(&build).await?;
            if !installed(&row) {
                bail!(
                    "{build} is not installed. Fetch it with `hearthd runtimes install {build}`."
                );
            }
            println!("{} {}", out::good("✓"), select(&row).await?);
            Ok(())
        }
        Command::Remove { build, yes } => {
            let build = named_or_picked(build, "Delete which build?", idle).await?;
            let row = row_of(&build).await?;
            if !out::agreed(yes, &format!("Delete {build}?"))? {
                return Ok(());
            }
            println!("{} {}", out::good("✓"), remove(&row).await?);
            Ok(())
        }
        Command::Refresh => {
            println!("{}", out::dim("Reading each family's releases…"));
            let (summary, failures) = refresh().await?;
            println!("{} {summary}", out::good("✓"));
            for failure in failures {
                println!("  {} {failure}", out::warn("!"));
            }
            Ok(())
        }
    }
}

pub fn installed(row: &Value) -> bool {
    row["installed"].as_bool().unwrap_or_default()
}

/// Whether the row is the build its family runs.
pub fn selected(runtimes: &Value, row: &Value) -> bool {
    text(&runtimes["selected"][text(&row["engine"])]) == name_of(row)
}

/// A build this computer neither holds nor is fetching.
pub fn installable(row: &Value) -> bool {
    !installed(row) && !row["installing"].is_object()
}

/// An installed build its family does not run: one to switch to, or to
/// delete.
pub fn idle(runtimes: &Value, row: &Value) -> bool {
    installed(row) && !selected(runtimes, row)
}

/// Whether this computer holds the build, or is fetching it.
pub fn carried(row: &Value) -> bool {
    installed(row) || row["installing"].is_object()
}

/// The build the command line names, or the one a person picks from those
/// `fits` keeps.
async fn named_or_picked(
    build: Option<String>,
    question: &str,
    fits: impl Fn(&Value, &Value) -> bool,
) -> Result<String> {
    if let Some(build) = build {
        return Ok(build);
    }
    let runtimes = get("/local/engines").await?;
    let rows: Vec<&Value> = runtimes["engines"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|row| fits(&runtimes, row))
        .collect();
    let labels: Vec<Vec<Vec<Span>>> = rows.iter().map(|row| cells(&runtimes, row)).collect();
    let index = out::choose(
        question,
        out::aligned(&labels),
        "No runtime build on this computer fits.",
        "Name the build, as `hearthd runtimes list --all` prints it.",
    )?;
    Ok(name_of(rows[index]))
}

/// How `list` names a build, and what `install`, `select` and `remove`
/// take: the row's name and the release it came from.
pub fn name_of(row: &Value) -> String {
    format!("{}@{}", text(&row["name"]), text(&row["build"]))
}

pub const HEADINGS: [&str; 5] = ["BUILD", "FAMILY", "RUNS ON", "SIZE", "STATE"];

/// A build's row: its name, family, framework, its size on disk or to
/// fetch, and how its state reads.
pub fn cells(runtimes: &Value, row: &Value) -> Vec<Vec<Span>> {
    let installed = installed(row);
    let mut state = vec![if selected(runtimes, row) {
        span("selected", Tone::Good)
    } else if row["installing"].is_object() {
        let progress = &row["installing"];
        let share = out::share(
            progress["receivedBytes"].as_u64().unwrap_or_default(),
            progress["totalBytes"].as_u64().unwrap_or_default(),
        );
        span(
            format!("installing {} {share}%", out::bar(share, 10)),
            Tone::Warn,
        )
    } else if installed {
        span("installed", Tone::Plain)
    } else {
        span("not installed", Tone::Dim)
    }];
    // Until a build is on disk nothing has surveyed it, so only an
    // installed row carries a verdict on this machine's hardware.
    if installed && text(&row["status"]["state"]) != "compatible" {
        state.push(span(
            format!(" {}", camel_words(text(&row["status"]["state"]))),
            Tone::Bad,
        ));
    }
    if row["unused"].as_bool().unwrap_or_default() {
        state.push(span(" unused", Tone::Dim));
    }
    if let Some(error) = row["installError"].as_str() {
        state.push(span(format!(" {error}"), Tone::Bad));
    }
    let size = if installed {
        row["installedBytes"].as_u64().unwrap_or_default()
    } else {
        row["fetchBytes"].as_u64().unwrap_or_default()
    };
    vec![
        cell(name_of(row)),
        cell(text(&row["engine"])),
        cell(text(&row["gpu"]["framework"])),
        cell(out::bytes(size)),
        state,
    ]
}

async fn list(all: bool, json: bool) -> Result<()> {
    let runtimes = get("/local/engines").await?;
    if json {
        return print_json(&runtimes);
    }
    let every: Vec<&Value> = runtimes["engines"]
        .as_array()
        .into_iter()
        .flatten()
        .collect();
    let shown: Vec<Vec<Vec<Span>>> = every
        .iter()
        .filter(|row| all || carried(row))
        .map(|row| cells(&runtimes, row))
        .collect();
    out::table(&HEADINGS, &shown);
    let rest = every.len() - shown.len();
    if rest > 0 {
        println!();
        println!(
            "{}",
            out::dim(&format!(
                "{rest} more builds these families publish — hearthd runtimes list --all"
            ))
        );
    }
    Ok(())
}

/// A serialized verdict as a sentence: `noSupportedGpus` reads
/// `no supported gpus`.
fn camel_words(verdict: &str) -> String {
    let mut words = String::new();
    for c in verdict.chars() {
        if c.is_ascii_uppercase() {
            words.push(' ');
            words.push(c.to_ascii_lowercase());
        } else {
            words.push(c);
        }
    }
    words
}

/// The row a build name picks out, with the family it belongs to.
async fn row_of(build: &str) -> Result<Value> {
    let runtimes = get("/local/engines").await?;
    runtimes["engines"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|row| name_of(row) == build)
        .cloned()
        .ok_or_else(|| {
            anyhow::anyhow!("No runtime build is named {build}. Run `hearthd runtimes list`.")
        })
}

/// Starts fetching a build; its row carries the progress.
pub async fn fetch(build: &str) -> Result<String> {
    post("/local/engines/install", json!({ "name": build })).await?;
    Ok(format!("Installing {build}"))
}

async fn install(build: &str) -> Result<()> {
    if installed(&row_of(build).await?) {
        println!("{build} is already installed.");
        return Ok(());
    }
    fetch(build).await?;
    let mut meter = Meter::new();
    loop {
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        let row = row_of(build).await?;
        if let Some(error) = row["installError"].as_str() {
            meter.clear();
            bail!("{error}");
        }
        if installed(&row) {
            meter.clear();
            println!(
                "{} Installed {build}. Run it with `hearthd runtimes select {build}`.",
                out::good("✓")
            );
            return Ok(());
        }
        match row["installing"].as_object() {
            Some(progress) => meter.draw(
                build,
                progress["receivedBytes"].as_u64().unwrap_or_default(),
                progress["totalBytes"].as_u64().unwrap_or_default(),
            ),
            None => meter.message("Starting…"),
        }
    }
}

pub async fn select(row: &Value) -> Result<String> {
    post(
        "/local/engines/select",
        json!({ "engine": text(&row["engine"]), "name": name_of(row) }),
    )
    .await?;
    Ok(format!(
        "{} runs on {}.",
        text(&row["engine"]),
        name_of(row)
    ))
}

pub async fn remove(row: &Value) -> Result<String> {
    post(
        "/local/engines/remove",
        json!({ "engine": text(&row["engine"]), "name": name_of(row) }),
    )
    .await?;
    Ok(format!("Deleted {}", name_of(row)))
}

/// Reads every family's releases again: what was found, and each family
/// whose releases could not be read.
pub async fn refresh() -> Result<(String, Vec<String>)> {
    let summary = post("/local/engines/refresh", Value::Null).await?;
    let failures = summary["failures"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|failure| format!("{}: {}", text(&failure["engine"]), text(&failure["error"])))
        .collect();
    Ok((
        format!(
            "{} builds, {} new.",
            summary["total"].as_u64().unwrap_or_default(),
            summary["added"].as_u64().unwrap_or_default()
        ),
        failures,
    ))
}
