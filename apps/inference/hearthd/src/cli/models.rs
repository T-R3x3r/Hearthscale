//! The models on this computer: what is installed, what the Hub offers,
//! and the install that brings one down with the runtime it needs. The
//! dashboard shows the same rows and takes the same actions.

use std::path::PathBuf;

use anyhow::{bail, Result};
use clap::Subcommand;
use serde_json::{json, Value};

use super::out::{self, cell, span, Meter, Span, Tone};
use super::{delete, get, post, print_json, text};

/// The kinds of model the Hub is searched for, as the daemon names them
/// and as the Server window labels them.
pub const TASKS: [(&str, &str); 9] = [
    ("all", "All models"),
    ("text", "Language & vision"),
    ("embedding", "Embeddings"),
    ("rerank", "Reranking"),
    ("image", "Image generation"),
    ("transcription", "Transcription"),
    ("speech", "Speech synthesis"),
    ("music", "Music generation"),
    ("draft", "Draft weights"),
];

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
        #[arg(
            long,
            default_value = "all",
            value_parser = clap::builder::PossibleValuesParser::new(TASKS.map(|(task, _)| task))
        )]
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
    /// Delete a model and its files; without an id, pick one.
    Delete {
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
            let id = named_or_picked(id, "Load which model?", loadable).await?;
            println!("{} {}", out::good("✓"), load(&id).await?);
            Ok(())
        }
        Command::Unload { id } => {
            let id = named_or_picked(id, "Unload which model?", unloadable).await?;
            println!("{} {}", out::good("✓"), unload(&id).await?);
            Ok(())
        }
        Command::Cancel { id } => {
            let id = named_or_picked(id, "Stop which download?", downloading).await?;
            println!("{} {}", out::good("✓"), cancel(&id).await?);
            Ok(())
        }
        Command::Delete { id, yes } => {
            let id = named_or_picked(id, "Delete which model?", removable).await?;
            if id.split('/').count() != 2 || id.split('/').any(str::is_empty) {
                bail!("Name the model as `publisher/model`, as `hearthd models list` prints it.");
            }
            if !out::agreed(yes, &format!("Delete {id} and its files?"))? {
                return Ok(());
            }
            println!("{} {}", out::good("✓"), remove(&id).await?);
            Ok(())
        }
    }
}

/// Draft weights load only beside the model they speed up.
pub fn loadable(model: &Value) -> bool {
    text(&model["state"]) == "present" && !text(&model["role"]).starts_with("draft-")
}

pub fn unloadable(model: &Value) -> bool {
    model["instance"].is_object()
}

pub fn downloading(model: &Value) -> bool {
    text(&model["state"]) == "downloading"
}

pub fn removable(model: &Value) -> bool {
    text(&model["state"]) != "absent"
}

/// A curated model this computer does not hold yet.
pub fn installable(model: &Value) -> bool {
    text(&model["state"]) == "absent" && model["curated"].as_bool().unwrap_or_default()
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
    let rows: Vec<Vec<Vec<Span>>> = models.iter().map(|model| cells(model)).collect();
    let index = out::choose(
        question,
        out::aligned(&rows),
        "No model on this computer fits.",
        "Name the model, as `hearthd models list` prints it.",
    )?;
    Ok(text(&models[index]["id"]).to_owned())
}

pub const HEADINGS: [&str; 4] = ["MODEL", "ROLE", "SIZE", "STATE"];

/// A model's row: its id, role, size, and how its state reads, with what
/// a download has fetched so far.
pub fn cells(model: &Value) -> Vec<Vec<Span>> {
    let progress = &model["progress"];
    let state = match text(&model["state"]) {
        "absent" => span("not installed", Tone::Dim),
        "downloading" => {
            let share = out::share(
                progress["receivedBytes"].as_u64().unwrap_or_default(),
                progress["totalBytes"].as_u64().unwrap_or_default(),
            );
            span(
                format!("downloading {} {share}%", out::bar(share, 10)),
                Tone::Warn,
            )
        }
        "present" => span("installed", Tone::Plain),
        "loading" => span("loading", Tone::Warn),
        "resident" => span("loaded", Tone::Good),
        "failed" => span("failed", Tone::Bad),
        other => span(other, Tone::Dim),
    };
    let mut state = vec![state];
    if let Some(reason) = model["reason"].as_str() {
        state.push(span(format!(" — {reason}"), Tone::Dim));
    }
    vec![
        cell(text(&model["id"])),
        cell(text(&model["role"])),
        cell(out::bytes(model["sizeBytes"].as_u64().unwrap_or_default())),
        state,
    ]
}

async fn list(all: bool, json: bool) -> Result<()> {
    let catalogue = get("/control/models").await?;
    if json {
        return print_json(&catalogue);
    }
    let rows: Vec<Vec<Vec<Span>>> = catalogue["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|model| all || removable(model))
        .map(cells)
        .collect();
    if rows.is_empty() {
        println!("No models on this computer. Find one with `hearthd models search <what>`.");
        return Ok(());
    }
    out::table(&HEADINGS, &rows);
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

/// What the Hub offers for a query, the trending first.
pub async fn search_hub(query: &str, task: &str) -> Result<Vec<Value>> {
    let found = get(&query_path(
        "/local/discover",
        &[("q", query), ("task", task), ("sort", "trending")],
    ))
    .await?;
    Ok(found.as_array().cloned().unwrap_or_default())
}

pub const HIT_HEADINGS: [&str; 4] = ["REPOSITORY", "PARAMS", "DOWNLOADS", ""];

/// A repository the Hub offers: its size in parameters, its downloads, and
/// what it can do.
pub fn hit_cells(model: &Value) -> Vec<Vec<Span>> {
    let mut notes: Vec<Span> = ["vision", "tools", "reasoning"]
        .into_iter()
        .filter(|flag| model[*flag].as_bool().unwrap_or_default())
        .map(|flag| span(format!("{flag} "), Tone::Dim))
        .collect();
    if model["gated"].as_bool().unwrap_or_default() {
        notes.push(span("gated", Tone::Warn));
    }
    vec![
        cell(text(&model["repo"])),
        cell(
            model["params"]
                .as_u64()
                .filter(|params| *params > 0)
                .map(|params| match params as f64 {
                    n if n >= 1e8 => format!("{:.1}B", n / 1e9),
                    n => format!("{:.0}M", n / 1e6),
                })
                .unwrap_or_default(),
        ),
        cell(count(model["downloads"].as_u64().unwrap_or_default())),
        notes,
    ]
}

async fn search(query: &str, task: &str, limit: usize, json: bool) -> Result<()> {
    let found = search_hub(query, task).await?;
    if json {
        return print_json(&Value::Array(found));
    }
    let rows: Vec<Vec<Vec<Span>>> = found.iter().take(limit).map(hit_cells).collect();
    if rows.is_empty() {
        println!("Nothing on the Hub matches {query}.");
        return Ok(());
    }
    out::table(&HIT_HEADINGS, &rows);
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

/// What installing a curated model costs.
pub fn curated_lines(model: &Value) -> Vec<Vec<Span>> {
    vec![
        vec![
            span(text(&model["name"]), Tone::Bold),
            span(format!("  {}", text(&model["id"])), Tone::Dim),
        ],
        cell(format!(
            "{} to download",
            out::bytes(model["sizeBytes"].as_u64().unwrap_or_default())
        )),
    ]
}

/// Starts downloading a curated model. It needs no plan: its runtime is
/// the family's own and the catalogue states its size.
pub async fn pull(id: &str) -> Result<String> {
    post("/local/models/pull", json!({ "catalogue": id })).await?;
    Ok(format!("Downloading {id}"))
}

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
    print_lines(&curated_lines(&model));
    if !out::agreed(yes, &format!("Install {id}?"))? {
        return Ok(());
    }
    pull(&id).await?;
    watch(&id, None).await
}

/// Lines set off by a blank line above and below.
fn print_lines(lines: &[Vec<Span>]) {
    println!();
    for line in lines {
        println!("  {}", out::painted(line));
    }
    println!();
}

/// The files of a Hub repository this computer's runtimes can run.
pub async fn runnable(repo: &str) -> Result<Vec<Value>> {
    if repo.split('/').count() != 2 || repo.split('/').any(str::is_empty) {
        bail!("Name the model as `owner/repository`, or a curated id from `hearthd models list --all`.");
    }
    let listing = get(&format!("/local/discover/{repo}")).await?;
    let runnable: Vec<Value> = listing["candidates"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|candidate| candidate["reason"].is_null())
        .cloned()
        .collect();
    if runnable.is_empty() {
        bail!("No file in {repo} runs on this computer's runtimes.");
    }
    Ok(runnable)
}

pub const FILE_HEADINGS: [&str; 4] = ["QUANTIZATION", "SIZE", "ROLE", "FILE"];

pub fn file_cells(candidate: &Value) -> Vec<Vec<Span>> {
    vec![
        cell(text(&candidate["quantization"])),
        cell(out::bytes(
            candidate["sizeBytes"].as_u64().unwrap_or_default(),
        )),
        cell(text(&candidate["role"])),
        vec![span(text(&candidate["path"]), Tone::Dim)],
    ]
}

/// The vision projectors a file sees pictures through.
pub fn projectors(candidate: &Value) -> Vec<Value> {
    candidate["projectorOptions"]
        .as_array()
        .cloned()
        .unwrap_or_default()
}

pub fn projector_cells(option: &Value) -> Vec<Vec<Span>> {
    vec![
        cell(text(&option["path"])),
        vec![span(
            out::bytes(option["sizeBytes"].as_u64().unwrap_or_default()),
            Tone::Dim,
        )],
    ]
}

/// The plan that installs one file of a repository with the runtime and
/// the companions it needs. Nothing is written until this computer
/// approves it.
pub async fn prepare(repo: &str, candidate: &Value, projector: Option<&str>) -> Result<Value> {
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
    post(
        "/local/plans/prepare",
        json!({
            "repo": repo,
            "file": text(&candidate["path"]),
            "projector": projector,
            "companions": companions,
        }),
    )
    .await
}

/// What a plan installs, the runtime it runs on, and what it costs.
pub fn plan_lines(plan: &Value) -> Vec<Vec<Span>> {
    let runtime = &plan["runtime"];
    let cost = &plan["cost"];
    let mut runtime_line = vec![span(
        format!(
            "Runtime   {} {}",
            text(&runtime["engine"]),
            text(&runtime["build"])
        ),
        Tone::Plain,
    )];
    if plan["install"].as_bool().unwrap_or_default() {
        runtime_line.push(span(" — to be installed", Tone::Warn));
    }
    vec![
        vec![
            span(text(&plan["model"]["name"]), Tone::Bold),
            span(format!("  {}", text(&plan["model"]["id"])), Tone::Dim),
        ],
        runtime_line,
        vec![
            span(
                format!(
                    "Download  {}",
                    out::bytes(cost["fetchBytes"].as_u64().unwrap_or_default())
                ),
                Tone::Plain,
            ),
            span(
                format!(
                    "   {} on disk when it is done · {} free now",
                    out::bytes(cost["storeBytes"].as_u64().unwrap_or_default()),
                    out::bytes(cost["freeBytes"].as_u64().unwrap_or_default())
                ),
                Tone::Dim,
            ),
        ],
    ]
}

/// A Hub model rides an installation plan: the runtime it needs, what the
/// whole of it costs, and nothing written until this computer agrees.
async fn hub_install(
    repo: &str,
    file: Option<&str>,
    projector: Option<&str>,
    yes: bool,
) -> Result<()> {
    let runnable = runnable(repo).await?;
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
            let rows: Vec<Vec<Vec<Span>>> = runnable.iter().map(file_cells).collect();
            let index = out::choose(
                &format!("Which file of {repo}?"),
                out::aligned(&rows),
                &format!("No file in {repo} runs on this computer's runtimes."),
                &format!("Choose one with `hearthd models install {repo} --file <quantization>`."),
            )?;
            &runnable[index]
        }
        None => {
            println!();
            println!("  {}", out::bold(repo));
            println!();
            let rows: Vec<Vec<Vec<Span>>> = runnable.iter().map(file_cells).collect();
            out::table(&FILE_HEADINGS, &rows);
            println!();
            bail!("Choose one with `hearthd models install {repo} --file <quantization>`.");
        }
    };

    let options = projectors(candidate);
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
            let rows: Vec<Vec<Vec<Span>>> = options.iter().map(projector_cells).collect();
            let index = out::choose(
                "This model sees pictures through a projector. Which one?",
                out::aligned(&rows),
                &format!("{repo} publishes no projector."),
                "This model sees pictures through a projector. Choose one with --projector <file>.",
            )?;
            Some(text(&options[index]["path"]).to_owned())
        }
    };

    let plan = prepare(repo, candidate, projector.as_deref()).await?;
    if text(&plan["state"]) == "ready" {
        println!("{} is already installed.", text(&plan["model"]["id"]));
        return Ok(());
    }
    print_lines(&plan_lines(&plan));
    if !out::agreed(yes, "Install it?")? {
        return Ok(());
    }
    super::requests::answer(&plan, "approve", "Approved").await?;
    watch(text(&plan["model"]["id"]), Some(text(&plan["digest"]))).await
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

pub async fn load(id: &str) -> Result<String> {
    let loaded = post("/local/models/load", json!({ "id": id })).await?;
    Ok(format!(
        "Loaded {id} with {} context",
        loaded["contextLength"].as_u64().unwrap_or_default()
    ))
}

pub async fn unload(id: &str) -> Result<String> {
    post("/local/models/unload", json!({ "id": id })).await?;
    Ok(format!("Unloaded {id}"))
}

pub async fn cancel(id: &str) -> Result<String> {
    post("/local/models/cancel", json!({ "id": id })).await?;
    Ok(format!("Stopped downloading {id}"))
}

pub async fn remove(id: &str) -> Result<String> {
    delete(&format!("/local/models/{id}")).await?;
    Ok(format!("Deleted {id}"))
}
