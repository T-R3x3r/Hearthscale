//! The runtime families and their builds: what this computer carries,
//! which build each family runs, and the install that fetches another.

use anyhow::{bail, Result};
use clap::Subcommand;
use serde_json::{json, Value};

use super::out::{self, Meter};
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
            let build = named_or_picked(build, "Install which build?", |row, _| {
                !row["installed"].as_bool().unwrap_or_default()
            })
            .await?;
            install(&build).await
        }
        Command::Select { build } => {
            let build = named_or_picked(build, "Run which build?", |row, selected| {
                row["installed"].as_bool().unwrap_or_default() && !selected
            })
            .await?;
            select(&build).await
        }
        Command::Remove { build, yes } => {
            let build = named_or_picked(build, "Delete which build?", |row, selected| {
                row["installed"].as_bool().unwrap_or_default() && !selected
            })
            .await?;
            remove(&build, yes).await
        }
        Command::Refresh => refresh().await,
    }
}

/// The build the command line names, or the one a person picks from those
/// `fits` keeps, told whether each is the one its family runs.
async fn named_or_picked(
    build: Option<String>,
    question: &str,
    fits: impl Fn(&Value, bool) -> bool,
) -> Result<String> {
    if let Some(build) = build {
        return Ok(build);
    }
    let runtimes = get("/local/engines").await?;
    let rows: Vec<&Value> = runtimes["engines"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|row| {
            fits(
                row,
                text(&runtimes["selected"][text(&row["engine"])]) == name_of(row),
            )
        })
        .collect();
    let labels = rows
        .iter()
        .map(|row| {
            format!(
                "{}  {}",
                name_of(row),
                out::dim(&format!(
                    "{} · {}",
                    text(&row["gpu"]["framework"]),
                    out::bytes(row["fetchBytes"].as_u64().unwrap_or_default())
                ))
            )
        })
        .collect();
    let index = out::choose(
        question,
        labels,
        "No runtime build on this computer fits.",
        "Name the build, as `hearthd runtimes list --all` prints it.",
    )?;
    Ok(name_of(rows[index]))
}

/// How `list` names a build, and what `install`, `select` and `remove`
/// take: the row's name and the release it came from.
fn name_of(row: &Value) -> String {
    format!("{}@{}", text(&row["name"]), text(&row["build"]))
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
    let shown: Vec<&Value> = every
        .iter()
        .copied()
        .filter(|row| all || carried(row))
        .collect();
    let table: Vec<Vec<String>> = shown
        .iter()
        .map(|row| {
            let installed = row["installed"].as_bool().unwrap_or_default();
            let mut state = if text(&runtimes["selected"][text(&row["engine"])]) == name_of(row) {
                out::good("selected")
            } else if row["installing"].is_object() {
                let progress = &row["installing"];
                let share = out::share(
                    progress["receivedBytes"].as_u64().unwrap_or_default(),
                    progress["totalBytes"].as_u64().unwrap_or_default(),
                );
                out::warn(&format!("installing {share}%"))
            } else if installed {
                "installed".to_owned()
            } else {
                out::dim("not installed")
            };
            // Until a build is on disk nothing has surveyed it, so only an
            // installed row carries a verdict on this machine's hardware.
            if installed && text(&row["status"]["state"]) != "compatible" {
                state = format!(
                    "{state} {}",
                    out::bad(&camel_words(text(&row["status"]["state"])))
                );
            }
            if row["unused"].as_bool().unwrap_or_default() {
                state = format!("{state} {}", out::dim("unused"));
            }
            if let Some(error) = row["installError"].as_str() {
                state = format!("{state} {}", out::bad(error));
            }
            let size = if installed {
                row["installedBytes"].as_u64().unwrap_or_default()
            } else {
                row["fetchBytes"].as_u64().unwrap_or_default()
            };
            vec![
                name_of(row),
                text(&row["engine"]).to_owned(),
                text(&row["gpu"]["framework"]).to_owned(),
                out::bytes(size),
                state,
            ]
        })
        .collect();
    out::table(&["BUILD", "FAMILY", "RUNS ON", "SIZE", "STATE"], &table);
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

/// Whether this computer holds the build, or is fetching it.
fn carried(row: &Value) -> bool {
    row["installed"].as_bool().unwrap_or_default() || row["installing"].is_object()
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

async fn install(build: &str) -> Result<()> {
    let row = row_of(build).await?;
    if row["installed"].as_bool().unwrap_or_default() {
        println!("{build} is already installed.");
        return Ok(());
    }
    post("/local/engines/install", json!({ "name": build })).await?;
    let mut meter = Meter::new();
    loop {
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        let row = row_of(build).await?;
        if let Some(error) = row["installError"].as_str() {
            meter.clear();
            bail!("{error}");
        }
        if row["installed"].as_bool().unwrap_or_default() {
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

async fn select(build: &str) -> Result<()> {
    let row = row_of(build).await?;
    if !row["installed"].as_bool().unwrap_or_default() {
        bail!("{build} is not installed. Fetch it with `hearthd runtimes install {build}`.");
    }
    post(
        "/local/engines/select",
        json!({ "engine": text(&row["engine"]), "name": build }),
    )
    .await?;
    println!(
        "{} {} runs on {build}.",
        out::good("✓"),
        text(&row["engine"])
    );
    Ok(())
}

async fn remove(build: &str, yes: bool) -> Result<()> {
    let row = row_of(build).await?;
    if !out::agreed(yes, &format!("Delete {build}?"))? {
        return Ok(());
    }
    post(
        "/local/engines/remove",
        json!({ "engine": text(&row["engine"]), "name": build }),
    )
    .await?;
    println!("{} Deleted {build}", out::good("✓"));
    Ok(())
}

async fn refresh() -> Result<()> {
    println!("{}", out::dim("Reading each family's releases…"));
    let summary = post("/local/engines/refresh", Value::Null).await?;
    println!(
        "{} {} builds, {} new.",
        out::good("✓"),
        summary["total"].as_u64().unwrap_or_default(),
        summary["added"].as_u64().unwrap_or_default()
    );
    for failure in summary["failures"].as_array().into_iter().flatten() {
        println!(
            "  {} {}: {}",
            out::warn("!"),
            text(&failure["engine"]),
            text(&failure["error"])
        );
    }
    Ok(())
}
