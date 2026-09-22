//! The models on this computer: what is installed, what the Hub offers,
//! and the install that brings one down with the runtime it needs.

use std::path::PathBuf;

use anyhow::{bail, Result};
use clap::Subcommand;
use serde_json::{json, Value};

use super::out::{self, Meter};
use super::{delete, get, post, print_json, text};

#[derive(Subcommand)]
pub enum Command {
    /// What this computer holds.
    List {
        /// Include the curated models that are not installed.
        #[arg(long)]
        all: bool,
        #[arg(long)]
        json: bool,
    },
    /// Search the Hugging Face Hub.
    Search {
        query: String,
        /// text, vision, image, speech, transcription, embedding or rerank.
        #[arg(long, default_value = "text")]
        task: String,
        #[arg(long, default_value_t = 20)]
        limit: usize,
        #[arg(long)]
        json: bool,
    },
    /// Install a curated model by id, or a Hugging Face repository.
    Install {
        /// A curated id, or `owner/repository` on the Hub.
        model: String,
        /// Which file of the repository: its quantization or its path.
        #[arg(long)]
        file: Option<String>,
        /// Which vision projector, where the repository offers several.
        #[arg(long)]
        projector: Option<String>,
        /// Install without asking.
        #[arg(short = 'y', long)]
        yes: bool,
    },
    /// Import a GGUF file that is already on this computer.
    Import {
        path: PathBuf,
        #[arg(long)]
        projector: Option<PathBuf>,
    },
    /// Load a model and keep it in memory; without an id, pick one.
    Load { id: Option<String> },
    /// Unload a model; without an id, pick one.
    Unload { id: Option<String> },
    /// Stop a download; without an id, pick one.
    Cancel { id: Option<String> },
    /// Delete a model's files; without an id, pick one.
    Rm {
        id: Option<String>,
        /// Delete without asking.
        #[arg(short = 'y', long)]
        yes: bool,
    },
}

pub async fn run(command: Command) -> Result<()> {
    match command {
        Command::List { all, json } => list(all, json).await,
        Command::Search {
            query,
            task,
            limit,
            json,
        } => search(&query, &task, limit, json).await,
        Command::Install {
            model,
            file,
            projector,
            yes,
        } => install(&model, file.as_deref(), projector.as_deref(), yes).await,
        Command::Import { path, projector } => import(path, projector).await,
        Command::Load { id } => {
            // Draft weights load only beside the model they speed up.
            let id = named_or_picked(id, "Load which model?", |m| {
                text(&m["state"]) == "present" && !text(&m["role"]).starts_with("draft-")
            })
            .await?;
            let loaded = post("/local/models/load", json!({ "id": id })).await?;
            println!(
                "{} Loaded {id} {}",
                out::good("✓"),
                out::dim(&format!(
                    "{} context",
                    loaded["contextLength"].as_u64().unwrap_or_default()
                ))
            );
            Ok(())
        }
        Command::Unload { id } => {
            let id =
                named_or_picked(id, "Unload which model?", |m| m["instance"].is_object()).await?;
            post("/local/models/unload", json!({ "id": id })).await?;
            println!("{} Unloaded {id}", out::good("✓"));
            Ok(())
        }
        Command::Cancel { id } => {
            let id = named_or_picked(id, "Stop which download?", |m| {
                text(&m["state"]) == "downloading"
            })
            .await?;
            post("/local/models/cancel", json!({ "id": id })).await?;
            println!("{} Stopped downloading {id}", out::good("✓"));
            Ok(())
        }
        Command::Rm { id, yes } => {
            let id = named_or_picked(id, "Delete which model?", |m| text(&m["state"]) != "absent")
                .await?;
            remove(&id, yes).await
        }
    }
}

/// The model the command line names, or the one a person picks from those
/// `fits` keeps.
async fn named_or_picked(
    id: Option<String>,
    question: &str,
    fits: impl Fn(&Value) -> bool,
) -> Result<String> {
    if let Some(id) = id {
        return Ok(id);
    }
    let catalogue = get("/control/models").await?;
    let models: Vec<&Value> = catalogue["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|model| fits(model))
        .collect();
    let labels = models
        .iter()
        .map(|model| {
            format!(
                "{}  {}",
                text(&model["id"]),
                out::dim(&format!(
                    "{} · {}",
                    text(&model["role"]),
                    out::bytes(model["sizeBytes"].as_u64().unwrap_or_default())
                ))
            )
        })
        .collect();
    let index = out::choose(
        question,
        labels,
        "No model on this computer fits.",
        "Name the model, as `hearthd models list` prints it.",
    )?;
    Ok(text(&models[index]["id"]).to_owned())
}

/// How a model's state reads, with what a download has fetched so far.
fn state_of(model: &Value) -> String {
    let progress = &model["progress"];
    match text(&model["state"]) {
        "absent" => out::dim("not installed"),
        "downloading" => {
            let share = out::share(
                progress["receivedBytes"].as_u64().unwrap_or_default(),
                progress["totalBytes"].as_u64().unwrap_or_default(),
            );
            out::warn(&format!("downloading {share}%"))
        }
        "present" => "installed".to_owned(),
        "loading" => out::warn("loading"),
        "resident" => out::good("loaded"),
        "failed" => out::bad("failed"),
        other => out::dim(other),
    }
}

async fn list(all: bool, json: bool) -> Result<()> {
    let catalogue = get("/control/models").await?;
    if json {
        return print_json(&catalogue);
    }
    let rows: Vec<&Value> = catalogue["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|model| all || text(&model["state"]) != "absent")
        .collect();
    if rows.is_empty() {
        println!("No models on this computer. Find one with `hearthd models search <what>`.");
        return Ok(());
    }
    let table: Vec<Vec<String>> = rows
        .iter()
        .map(|model| {
            let note = model["reason"]
                .as_str()
                .map(|reason| out::dim(&format!(" — {reason}")))
                .unwrap_or_default();
            vec![
                text(&model["id"]).to_owned(),
                text(&model["role"]).to_owned(),
                out::bytes(model["sizeBytes"].as_u64().unwrap_or_default()),
                format!("{}{note}", state_of(model)),
            ]
        })
        .collect();
    out::table(&["MODEL", "ROLE", "SIZE", "STATE"], &table);
    Ok(())
}

/// A count as the Hub's own pages abbreviate it.
fn count(n: u64) -> String {
    match n {
        0..=999 => n.to_string(),
        1_000..=999_999 => format!("{:.0}k", n as f64 / 1e3),
        _ => format!("{:.1}M", n as f64 / 1e6),
    }
}

async fn search(query: &str, task: &str, limit: usize, json: bool) -> Result<()> {
    let found = get(&query_path(
        "/local/discover",
        &[("q", query), ("task", task), ("sort", "trending")],
    ))
    .await?;
    if json {
        return print_json(&found);
    }
    let rows: Vec<&Value> = found.as_array().into_iter().flatten().take(limit).collect();
    if rows.is_empty() {
        println!("Nothing on the Hub matches {query}.");
        return Ok(());
    }
    let table: Vec<Vec<String>> = rows
        .iter()
        .map(|model| {
            let mut notes = Vec::new();
            for (flag, label) in [
                ("vision", "vision"),
                ("tools", "tools"),
                ("reasoning", "reasoning"),
            ] {
                if model[flag].as_bool().unwrap_or_default() {
                    notes.push(label.to_owned());
                }
            }
            if model["gated"].as_bool().unwrap_or_default() {
                notes.push(out::warn("gated"));
            }
            vec![
                text(&model["repo"]).to_owned(),
                model["params"]
                    .as_u64()
                    .map(|p| format!("{:.1}B", p as f64 / 1e9))
                    .unwrap_or_default(),
                count(model["downloads"].as_u64().unwrap_or_default()),
                out::dim(&notes.join(" ")),
            ]
        })
        .collect();
    out::table(&["REPOSITORY", "PARAMS", "DOWNLOADS", ""], &table);
    println!();
    println!(
        "{}",
        out::dim("Install one with `hearthd models install <repository>`.")
    );
    Ok(())
}

/// A path with a query string, escaped as the Hub expects to read it.
fn query_path(path: &str, pairs: &[(&str, &str)]) -> String {
    let mut url = reqwest::Url::parse("http://server")
        .expect("a static address")
        .join(path)
        .expect("a static path");
    url.query_pairs_mut().extend_pairs(pairs);
    format!("{}?{}", url.path(), url.query().unwrap_or_default())
}

async fn install(
    model: &str,
    file: Option<&str>,
    projector: Option<&str>,
    yes: bool,
) -> Result<()> {
    let catalogue = get("/control/models").await?;
    let curated = catalogue["models"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|row| text(&row["id"]) == model && row["curated"].as_bool().unwrap_or_default())
        .cloned();
    match curated {
        Some(row) => curated_install(row, yes).await,
        None => hub_install(model, file, projector, yes).await,
    }
}

/// A curated model needs no plan: its runtime is the family's own and the
/// catalogue states its size.
async fn curated_install(model: Value, yes: bool) -> Result<()> {
    let id = text(&model["id"]).to_owned();
    match text(&model["state"]) {
        "present" | "resident" | "loading" => {
            println!("{id} is already installed.");
            return Ok(());
        }
        "downloading" => {
            println!("{id} is already downloading.");
            return watch(&id, None).await;
        }
        _ => {}
    }
    let size = model["sizeBytes"].as_u64().unwrap_or_default();
    println!();
    println!("  {}  {}", out::bold(text(&model["name"])), out::dim(&id));
    println!("  {} to download", out::bytes(size));
    println!();
    if !out::agreed(yes, &format!("Install {id}?"))? {
        return Ok(());
    }
    post("/local/models/pull", json!({ "catalogue": id })).await?;
    watch(&id, None).await
}

/// A Hub model rides an installation plan: the runtime it needs, what the
/// whole of it costs, and nothing written until this computer agrees.
async fn hub_install(
    repo: &str,
    file: Option<&str>,
    projector: Option<&str>,
    yes: bool,
) -> Result<()> {
    if repo.split('/').count() != 2 || repo.split('/').any(str::is_empty) {
        bail!("Name the model as `owner/repository`, or a curated id from `hearthd models list --all`.");
    }
    let listing = get(&format!("/local/discover/{repo}")).await?;
    let runnable: Vec<&Value> = listing["candidates"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|candidate| candidate["reason"].is_null())
        .collect();
    if runnable.is_empty() {
        bail!("No file in {repo} runs on this computer's runtimes.");
    }

    let candidate = match file {
        Some(wanted) => runnable
            .iter()
            .find(|c| {
                text(&c["path"]) == wanted || text(&c["quantization"]).eq_ignore_ascii_case(wanted)
            })
            .ok_or_else(|| {
                anyhow::anyhow!(
                    "{repo} publishes no file {wanted}. Run the install without --file to list them."
                )
            })?,
        None if out::interactive() => {
            let labels = runnable
                .iter()
                .map(|c| {
                    format!(
                        "{:<10} {:>8}  {}",
                        text(&c["quantization"]),
                        out::bytes(c["sizeBytes"].as_u64().unwrap_or_default()),
                        out::dim(&format!("{} · {}", text(&c["role"]), text(&c["path"])))
                    )
                })
                .collect();
            let index = out::choose(
                &format!("Which file of {repo}?"),
                labels,
                &format!("No file in {repo} runs on this computer's runtimes."),
                &format!("Choose one with `hearthd models install {repo} --file <quantization>`."),
            )?;
            runnable[index]
        }
        None => {
            list_files(repo, &runnable);
            bail!("Choose one with `hearthd models install {repo} --file <quantization>`.");
        }
    };

    let options: Vec<&Value> = candidate["projectorOptions"]
        .as_array()
        .into_iter()
        .flatten()
        .collect();
    let projector = match (projector, options.len()) {
        (Some(named), _) => Some(
            options
                .iter()
                .find(|o| text(&o["path"]) == named || text(&o["id"]).eq_ignore_ascii_case(named))
                .map(|o| text(&o["path"]).to_owned())
                .ok_or_else(|| anyhow::anyhow!("{repo} publishes no projector {named}."))?,
        ),
        (None, 1) => Some(text(&options[0]["path"]).to_owned()),
        (None, 0) => None,
        (None, _) => {
            let labels = options
                .iter()
                .map(|option| {
                    format!(
                        "{}  {}",
                        text(&option["path"]),
                        out::dim(&out::bytes(
                            option["sizeBytes"].as_u64().unwrap_or_default()
                        ))
                    )
                })
                .collect();
            let index = out::choose(
                "This model sees pictures through a projector. Which one?",
                labels,
                &format!("{repo} publishes no projector."),
                "This model sees pictures through a projector. Choose one with --projector <file>.",
            )?;
            Some(text(&options[index]["path"]).to_owned())
        }
    };

    let companions: Vec<Value> = candidate["requires"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|requirement| {
            let option = requirement["options"].as_array()?.first()?;
            Some(json!({
                "role": text(&requirement["role"]),
                "repo": text(&option["repo"]),
                "file": text(&option["path"]),
            }))
        })
        .collect();

    let plan = post(
        "/local/plans/prepare",
        json!({
            "repo": repo,
            "file": text(&candidate["path"]),
            "projector": projector,
            "companions": companions,
        }),
    )
    .await?;

    if text(&plan["state"]) == "ready" {
        println!("{} is already installed.", text(&plan["model"]["id"]));
        return Ok(());
    }
    let runtime = &plan["runtime"];
    let cost = &plan["cost"];
    println!();
    println!(
        "  {}  {}",
        out::bold(text(&plan["model"]["name"])),
        out::dim(text(&plan["model"]["id"]))
    );
    println!(
        "  Runtime   {} {}{}",
        text(&runtime["engine"]),
        text(&runtime["build"]),
        if plan["install"].as_bool().unwrap_or_default() {
            out::warn(" — to be installed")
        } else {
            String::new()
        }
    );
    let fetch = cost["fetchBytes"].as_u64().unwrap_or_default();
    let free = cost["freeBytes"].as_u64().unwrap_or_default();
    println!(
        "  Download  {}   {}",
        out::bytes(fetch),
        out::dim(&format!(
            "{} on disk when it is done · {} free now",
            out::bytes(cost["storeBytes"].as_u64().unwrap_or_default()),
            out::bytes(free)
        ))
    );
    println!();
    if !out::agreed(yes, "Install it?")? {
        return Ok(());
    }
    let digest = text(&plan["digest"]).to_owned();
    post(&format!("/local/plans/{digest}/approve"), Value::Null).await?;
    watch(text(&plan["model"]["id"]), Some(&digest)).await
}

/// A repository's files that run here, for a stream no person reads: it
/// cannot pick one, so it is shown them all and told to name one.
fn list_files(repo: &str, runnable: &[&Value]) {
    println!();
    println!("  {}", out::bold(repo));
    println!();
    let table: Vec<Vec<String>> = runnable
        .iter()
        .map(|c| {
            vec![
                text(&c["quantization"]).to_owned(),
                out::bytes(c["sizeBytes"].as_u64().unwrap_or_default()),
                text(&c["role"]).to_owned(),
                out::dim(text(&c["path"])),
            ]
        })
        .collect();
    out::table(&["QUANTIZATION", "SIZE", "ROLE", "FILE"], &table);
    println!();
}

/// Follows the work until the model is on disk, or the plan that carries
/// it ends. Leaving early leaves the daemon downloading.
async fn watch(id: &str, digest: Option<&str>) -> Result<()> {
    let mut meter = Meter::new();
    let mut installing_runtime = false;
    let mut started = false;
    loop {
        let step = async {
            tokio::time::sleep(std::time::Duration::from_millis(700)).await;
            if let Some(digest) = digest {
                let plans = get("/local/plans").await?;
                let plan = plans["plans"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .find(|plan| text(&plan["digest"]) == digest)
                    .cloned()
                    .unwrap_or(Value::Null);
                installing_runtime = plan["install"].as_bool().unwrap_or_default();
                match text(&plan["state"]) {
                    "failed" => {
                        meter.clear();
                        bail!("{}", text(&plan["reason"]));
                    }
                    "cancelled" | "denied" | "expired" => {
                        meter.clear();
                        bail!("The installation was {}.", text(&plan["state"]));
                    }
                    _ => {}
                }
            }
            let catalogue = get("/control/models").await?;
            let model = catalogue["models"]
                .as_array()
                .into_iter()
                .flatten()
                .find(|model| text(&model["id"]) == id)
                .cloned()
                .unwrap_or(Value::Null);
            match text(&model["state"]) {
                "present" | "resident" | "loading" => {
                    meter.clear();
                    println!(
                        "{} Installed {id}. Load it with `hearthd models load {id}`.",
                        out::good("✓")
                    );
                    return Ok(true);
                }
                "failed" => {
                    meter.clear();
                    bail!(
                        "{}",
                        model["reason"].as_str().unwrap_or("the download failed")
                    );
                }
                "downloading" => {
                    started = true;
                    let progress = &model["progress"];
                    meter.draw(
                        id,
                        progress["receivedBytes"].as_u64().unwrap_or_default(),
                        progress["totalBytes"].as_u64().unwrap_or_default(),
                    );
                }
                // Nothing is fetching what was fetching a moment ago, so
                // the download was stopped from somewhere else.
                _ if started => {
                    meter.clear();
                    println!("The download stopped.");
                    return Ok(true);
                }
                _ if installing_runtime => meter.message("Installing the runtime…"),
                _ => meter.message("Starting…"),
            }
            Ok(false)
        };
        tokio::select! {
            outcome = step => if outcome? { return Ok(()) },
            _ = tokio::signal::ctrl_c() => {
                meter.clear();
                println!("The download carries on. Watch it with `hearthd models list`.");
                return Ok(());
            }
        }
    }
}

async fn import(path: PathBuf, projector: Option<PathBuf>) -> Result<()> {
    let started = post(
        "/local/models/import",
        json!({ "path": path, "projector": projector }),
    )
    .await?;
    let id = text(&started["id"]).to_owned();
    watch(&id, None).await
}

async fn remove(id: &str, yes: bool) -> Result<()> {
    if id.split('/').count() != 2 || id.split('/').any(str::is_empty) {
        bail!("Name the model as `publisher/model`, as `hearthd models list` prints it.");
    }
    if !out::agreed(yes, &format!("Delete {id} and its files?"))? {
        return Ok(());
    }
    delete(&format!("/local/models/{id}")).await?;
    println!("{} Deleted {id}", out::good("✓"));
    Ok(())
}
