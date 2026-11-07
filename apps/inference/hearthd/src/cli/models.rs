//! The models on this computer: what is installed, what the Hub offers,
//! and the install that brings one down with the runtime it needs. The
//! dashboard shows the same rows and takes the same actions.

use std::path::PathBuf;

use anyhow::{bail, Result};
use clap::Subcommand;
use serde::de::IgnoredAny;
use serde_json::json;

use hearthd::contract::{CatalogModel, CatalogModelState as State, ModelCatalog, ModelsFolder};
use hearthd::huggingface::{Candidate, Found, Listing, ProjectorOption};
use hearthd::load::LoadConfig;
use hearthd::plans::{Plan, PlanState};
use hearthd::server::{Imported, Plans};

use super::out::{self, cell, span, Meter, Span, Tone};
use super::{delete, get, post, print_json};

/// The kinds of model the Hub is searched for, as the daemon names them
/// and as the Server window labels them.
pub const TASKS: [(&str, &str); 10] = [
    ("all", "All models"),
    ("text", "Language & vision"),
    ("embedding", "Embeddings"),
    ("rerank", "Reranking"),
    ("image", "Image generation"),
    ("video", "Video generation"),
    ("transcription", "Transcription"),
    ("speech", "Speech synthesis"),
    ("music", "Music generation"),
    ("draft", "Draft weights"),
];

#[derive(Subcommand)]
pub enum Command {
    /// What this computer holds.
    List {
        /// Include the recommended models that are not installed.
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
    /// Install a recommended model by id, or a Hugging Face repository.
    Install {
        /// A recommended id, or `owner/repository` on the Hub.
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
    /// Where the models live; with a folder, move them there.
    Folder {
        /// The folder to move the models to, by its full path.
        path: Option<PathBuf>,
        #[arg(long)]
        json: bool,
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
        Command::Import { path, projector } => import(&path, projector.as_deref()).await,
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
            if !well_formed(&id) {
                bail!("Name the model as `publisher/model`, as `hearthd models list` prints it.");
            }
            if !out::agreed(yes, &format!("Delete {id} and its files?"))? {
                return Ok(());
            }
            println!("{} {}", out::good("✓"), remove(&id).await?);
            Ok(())
        }
        Command::Folder { path, json } => folder(path.as_deref(), json).await,
    }
}

/// A model on this computer, or on its way to it.
pub fn held(model: &CatalogModel) -> bool {
    model.state != State::Absent
}

/// A model whose files are whole on this computer.
pub fn installed(model: &CatalogModel) -> bool {
    !matches!(model.state, State::Absent | State::Downloading)
}

/// A language model that is not in memory. Draft weights and LoRA
/// adapters load only beside the model they serve.
pub fn loadable(model: &CatalogModel) -> bool {
    matches!(model.state, State::Present | State::Failed)
        && hearthd::library::text_role(&model.role)
        && !model.role.starts_with("draft-")
        && model.role != "adapter"
}

pub fn unloadable(model: &CatalogModel) -> bool {
    model.instance.is_some()
}

pub fn downloading(model: &CatalogModel) -> bool {
    model.state == State::Downloading
}

/// A model whose files can be deleted: one that is not being written.
pub fn removable(model: &CatalogModel) -> bool {
    held(model) && !downloading(model)
}

/// A curated model this computer does not hold yet.
pub fn installable(model: &CatalogModel) -> bool {
    model.state == State::Absent && model.curated
}

/// Whether an id has the `owner/name` shape the daemon's routes take, each
/// part a name a file may carry.
fn well_formed(id: &str) -> bool {
    let mut parts = id.split('/');
    matches!(
        (parts.next(), parts.next(), parts.next()),
        (Some(owner), Some(name), None)
            if hearthd::library::safe_segment(owner) && hearthd::library::safe_segment(name)
    )
}

/// The model the command line names, or the one a person picks from those
/// `fits` keeps.
async fn named_or_picked(
    id: Option<String>,
    question: &str,
    fits: fn(&CatalogModel) -> bool,
) -> Result<String> {
    if let Some(id) = id {
        return Ok(id);
    }
    let catalog: ModelCatalog = get("/control/models").await?;
    let fitting: Vec<&CatalogModel> = catalog.models.iter().filter(|m| fits(m)).collect();
    let picked = out::pick(
        question,
        &fitting,
        |model| cells(model),
        "No model on this device matches.",
        "Name the model, as `hearthd models list` prints it.",
    )?;
    Ok(picked.id.clone())
}

pub const HEADINGS: [&str; 4] = ["MODEL", "ROLE", "SIZE", "STATE"];

/// A model's row: its id, role, size, and how its state reads, with what
/// a download has fetched or a load has read so far.
pub fn cells(model: &CatalogModel) -> Vec<Vec<Span>> {
    let mut state = vec![match model.state {
        State::Absent => span("not installed", Tone::Dim),
        State::Downloading => {
            let (received, total) = model
                .progress
                .map_or((0, 0), |p| (p.received_bytes, p.total_bytes));
            out::progress("downloading", received, total)
        }
        State::Present => span("installed", Tone::Plain),
        State::Loading => match model.load {
            Some(load) => out::progress("loading", (load * 100.0).round() as u64, 100),
            None => span("loading", Tone::Warn),
        },
        State::Resident => span("loaded", Tone::Good),
        State::Failed => span("failed", Tone::Bad),
        State::Unavailable => span("unavailable", Tone::Dim),
    }];
    if let Some(reason) = &model.reason {
        state.push(span(format!(" — {reason}"), Tone::Dim));
    }
    vec![
        cell(model.id.clone()),
        cell(model.role.clone()),
        cell(out::bytes(model.size_bytes)),
        state,
    ]
}

async fn list(all: bool, json: bool) -> Result<()> {
    let catalog: ModelCatalog = get("/control/models").await?;
    if json {
        return print_json(&catalog);
    }
    let rows: Vec<Vec<Vec<Span>>> = catalog
        .models
        .iter()
        .filter(|model| all || held(model))
        .map(cells)
        .collect();
    if rows.is_empty() {
        println!("No models on this device. Find one with `hearthd models search <what>`.");
        return Ok(());
    }
    out::table(&HEADINGS, &rows);
    Ok(())
}

/// A count as the Server window's Explore page shortens it.
fn compact(n: u64) -> String {
    let n = n as f64;
    if n >= 1e6 {
        format!("{:.*}M", usize::from(n < 1e7), n / 1e6)
    } else if n >= 1e3 {
        format!("{:.*}K", usize::from(n < 1e4), n / 1e3)
    } else {
        n.to_string()
    }
}

/// A parameter count as the Explore page shortens it.
fn parameters(n: u64) -> String {
    let n = n as f64;
    if n >= 1e9 {
        format!("{:.*}B", usize::from(n < 1e10), n / 1e9)
    } else {
        format!("{:.0}M", n / 1e6)
    }
}

/// What the Hub offers for a query among one kind of model, the trending
/// first.
pub async fn search_hub(query: &str, task: &str) -> Result<Vec<Found>> {
    let url = reqwest::Url::parse_with_params(
        "http://server/local/discover",
        [("q", query), ("task", task)],
    )
    .expect("a static address");
    get(&format!(
        "{}?{}",
        url.path(),
        url.query().unwrap_or_default()
    ))
    .await
}

pub const HIT_HEADINGS: [&str; 4] = ["REPOSITORY", "PARAMS", "DOWNLOADS", ""];

/// A repository the Hub offers: its size in parameters, its downloads, and
/// what it can do.
pub fn hit_cells(model: &Found) -> Vec<Vec<Span>> {
    let mut notes: Vec<Span> = [
        ("vision", model.vision),
        ("tools", model.tools),
        ("reasoning", model.reasoning),
    ]
    .into_iter()
    .filter(|(_, can)| *can)
    .map(|(what, _)| span(format!("{what} "), Tone::Dim))
    .collect();
    if model.gated {
        notes.push(span("gated", Tone::Warn));
    }
    vec![
        cell(model.repo.clone()),
        cell(model.params.map(parameters).unwrap_or_default()),
        cell(compact(model.downloads)),
        notes,
    ]
}

async fn search(query: &str, task: &str, limit: usize, json: bool) -> Result<()> {
    let mut found = search_hub(query, task).await?;
    found.truncate(limit);
    if json {
        return print_json(&found);
    }
    if found.is_empty() {
        println!("Nothing on the Hub matches {query}.");
        return Ok(());
    }
    let rows: Vec<Vec<Vec<Span>>> = found.iter().map(hit_cells).collect();
    out::table(&HIT_HEADINGS, &rows);
    println!();
    println!(
        "{}",
        out::dim("Install one with `hearthd models install <repository>`.")
    );
    Ok(())
}

async fn install(
    model: &str,
    file: Option<&str>,
    projector: Option<&str>,
    yes: bool,
) -> Result<()> {
    let catalog: ModelCatalog = get("/control/models").await?;
    match catalog
        .models
        .into_iter()
        .find(|row| row.id == model && row.curated)
    {
        Some(_) if file.is_some() || projector.is_some() => bail!(
            "{model} is a recommended model; --file and --projector choose among a Hub repository's files."
        ),
        Some(row) => curated_install(row, yes).await,
        None => hub_install(model, file, projector, yes).await,
    }
}

/// What installing a curated model costs.
pub fn curated_lines(model: &CatalogModel) -> Vec<Vec<Span>> {
    vec![
        vec![
            span(model.name.clone(), Tone::Bold),
            span(format!("  {}", model.id), Tone::Dim),
        ],
        cell(format!("{} to download", out::bytes(model.size_bytes))),
    ]
}

/// Starts downloading a curated model. It needs no plan: its runtime is
/// the family's own and the catalogue states its size.
pub async fn pull(id: &str) -> Result<String> {
    post::<IgnoredAny>("/local/models/pull", json!({ "catalogue": id })).await?;
    Ok(format!("Downloading {id}"))
}

async fn curated_install(model: CatalogModel, yes: bool) -> Result<()> {
    if downloading(&model) {
        println!("{} is already downloading.", model.id);
        return watch(&model.id, None).await;
    }
    if !installable(&model) {
        println!("{} is already installed.", model.id);
        return Ok(());
    }
    print_lines(&curated_lines(&model));
    if !out::agreed(yes, &format!("Install {}?", model.id))? {
        return Ok(());
    }
    pull(&model.id).await?;
    watch(&model.id, None).await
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
pub async fn runnable(repo: &str) -> Result<Vec<Candidate>> {
    if !well_formed(repo) {
        bail!("Name the model as `owner/repository`, or a recommended id from `hearthd models list --all`.");
    }
    let listing: Listing = get(&format!("/local/discover/{repo}")).await?;
    let runnable: Vec<Candidate> = listing
        .candidates
        .into_iter()
        .filter(|candidate| candidate.reason.is_none())
        .collect();
    if runnable.is_empty() {
        bail!("No file in {repo} works with the runtimes on this device.");
    }
    Ok(runnable)
}

pub const FILE_HEADINGS: [&str; 4] = ["QUANTIZATION", "SIZE", "ROLE", "FILE"];

pub fn file_cells(candidate: &Candidate) -> Vec<Vec<Span>> {
    vec![
        cell(candidate.quantization.clone()),
        cell(out::bytes(candidate.size_bytes)),
        cell(candidate.role.clone()),
        vec![span(candidate.path.clone(), Tone::Dim)],
    ]
}

pub const PROJECTOR_QUESTION: &str = "This model sees pictures through a projector. Which one?";

/// The projector a file takes without a person choosing: none where it
/// offers none, the one where it offers one. Where it offers several, a
/// person picks.
pub fn unasked_projector(candidate: &Candidate) -> Option<Option<String>> {
    match candidate.projector_options.as_slice() {
        [] => Some(None),
        [only] => Some(Some(only.path.clone())),
        _ => None,
    }
}

pub fn projector_cells(option: &ProjectorOption) -> Vec<Vec<Span>> {
    vec![
        cell(option.path.clone()),
        vec![span(out::bytes(option.size_bytes), Tone::Dim)],
    ]
}

/// The plan that installs one file of a repository with the runtime and
/// the companions it needs, each the first the listing offers. Nothing is
/// written until this computer approves it.
pub async fn prepare(repo: &str, candidate: &Candidate, projector: Option<&str>) -> Result<Plan> {
    let companions: Vec<_> = candidate
        .requires
        .iter()
        .filter_map(|requirement| {
            let option = requirement.options.first()?;
            Some(json!({
                "role": requirement.role,
                "repo": option.repo,
                "file": option.path,
            }))
        })
        .collect();
    post(
        "/local/plans/prepare",
        json!({
            "hf": {
                "repo": repo,
                "file": candidate.path,
                "projector": projector,
                "companions": companions,
            },
        }),
    )
    .await
}

/// What a prepared plan says where the work it names is done already.
pub fn done_already(plan: &Plan) -> Option<String> {
    matches!(plan.state, PlanState::Ready)
        .then(|| format!("{} is already installed.", plan.model.id))
}

/// What a plan installs, the runtime it runs on, and what it costs.
pub fn plan_lines(plan: &Plan) -> Vec<Vec<Span>> {
    let mut runtime = vec![span(
        format!("Runtime   {} {}", plan.runtime.engine, plan.runtime.build),
        Tone::Plain,
    )];
    if plan.install {
        runtime.push(span(" — to be installed", Tone::Warn));
    }
    vec![
        vec![
            span(plan.label.clone(), Tone::Bold),
            span(format!("  {}", plan.model.id), Tone::Dim),
        ],
        runtime,
        vec![
            span(
                format!("Download  {}", out::bytes(plan.cost.fetch_bytes)),
                Tone::Plain,
            ),
            span(
                format!(
                    "   {} on disk when it is done, {} free now",
                    out::bytes(plan.cost.store_bytes),
                    out::bytes(plan.cost.free_bytes)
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
            .find(|c| c.path == wanted || c.quantization.eq_ignore_ascii_case(wanted))
            .ok_or_else(|| {
                anyhow::anyhow!(
                    "{repo} publishes no file {wanted}. Run the install without --file to list them."
                )
            })?,
        None => {
            if !out::interactive() {
                println!();
                println!("  {}", out::bold(repo));
                println!();
                let rows: Vec<Vec<Vec<Span>>> = runnable.iter().map(file_cells).collect();
                out::table(&FILE_HEADINGS, &rows);
                println!();
            }
            out::pick(
                &format!("Which file of {repo}?"),
                &runnable,
                file_cells,
                &format!("No file in {repo} works with the runtimes on this device."),
                &format!("Choose one with `hearthd models install {repo} --file <quantization>`."),
            )?
        }
    };

    let options = &candidate.projector_options;
    let projector = match (projector, unasked_projector(candidate)) {
        (Some(named), _) => Some(
            options
                .iter()
                .find(|o| o.path == named || o.id.eq_ignore_ascii_case(named))
                .map(|o| o.path.clone())
                .ok_or_else(|| anyhow::anyhow!("{repo} publishes no projector {named}."))?,
        ),
        (None, Some(unasked)) => unasked,
        (None, None) => Some(
            out::pick(
                PROJECTOR_QUESTION,
                options,
                projector_cells,
                &format!("{repo} publishes no projector."),
                "This model sees pictures through a projector. Choose one with --projector <file>.",
            )?
            .path
            .clone(),
        ),
    };

    let plan = prepare(repo, candidate, projector.as_deref()).await?;
    if let Some(said) = done_already(&plan) {
        println!("{said}");
        return Ok(());
    }
    print_lines(&plan_lines(&plan));
    if !out::agreed(yes, "Install it?")? {
        return Ok(());
    }
    super::requests::approve(&plan).await?;
    watch(&plan.model.id, Some(&plan.digest)).await
}

/// Follows an install until the model is whole on disk, or the plan that
/// carries it ends. Leaving early leaves the daemon working.
async fn watch(id: &str, digest: Option<&str>) -> Result<()> {
    let mut meter = Meter::default();
    let outcome = tokio::select! {
        outcome = follow(id, digest, &mut meter) => outcome,
        _ = tokio::signal::ctrl_c() => {
            meter.clear();
            println!("The download carries on. Watch it with `hearthd models list`.");
            return Ok(());
        }
    };
    meter.clear();
    outcome?;
    let catalog: ModelCatalog = get("/control/models").await?;
    let hint = catalog
        .models
        .iter()
        .find(|model| model.id == id)
        .filter(|model| loadable(model))
        .map(|_| format!(" Load it with `hearthd models load {id}`."))
        .unwrap_or_default();
    println!("{} Installed {id}.{hint}", out::good("✓"));
    Ok(())
}

/// Draws an install until it ends: from its plan, where one carries it,
/// and from the model's own row.
async fn follow(id: &str, digest: Option<&str>, meter: &mut Meter) -> Result<()> {
    let mut started = false;
    loop {
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        let plan = match digest {
            Some(digest) => {
                let plans: Plans = get("/local/plans").await?;
                let Some(plan) = plans.plans.into_iter().find(|plan| plan.digest == digest) else {
                    bail!("The installation was forgotten.");
                };
                match &plan.state {
                    PlanState::Ready => return Ok(()),
                    PlanState::Failed { reason } => bail!("{reason}"),
                    PlanState::Cancelled => bail!("The installation was cancelled."),
                    PlanState::Denied => bail!("The installation was denied."),
                    PlanState::Expired => bail!("The installation expired."),
                    PlanState::Prepared | PlanState::AwaitingApproval | PlanState::Installing => {}
                }
                Some(plan)
            }
            None => None,
        };
        let catalog: ModelCatalog = get("/control/models").await?;
        let model = catalog.models.into_iter().find(|model| model.id == id);
        match (&plan, &model) {
            (_, Some(model)) if downloading(model) => {
                started = true;
                let (received, total) = model
                    .progress
                    .map_or((0, 0), |p| (p.received_bytes, p.total_bytes));
                meter.draw(id, received, total);
            }
            (Some(plan), _) if plan.install => meter.message("Installing the runtime…"),
            (Some(_), _) => meter.message("Starting…"),
            (None, Some(model)) if installed(model) => return Ok(()),
            (
                None,
                Some(CatalogModel {
                    reason: Some(reason),
                    ..
                }),
            ) => bail!("{reason}"),
            (None, _) if started => bail!("The download stopped."),
            (None, _) => meter.message("Starting…"),
        }
    }
}

async fn import(path: &std::path::Path, projector: Option<&std::path::Path>) -> Result<()> {
    let projector = projector.map(std::path::absolute).transpose()?;
    let imported: Imported = post(
        "/local/models/import",
        json!({ "path": std::path::absolute(path)?, "projector": projector }),
    )
    .await?;
    watch(&imported.id, None).await
}

pub async fn load(id: &str) -> Result<String> {
    let loaded: LoadConfig = post("/local/models/load", json!({ "id": id })).await?;
    Ok(match loaded.context_length {
        Some(context) => format!("Loaded {id} with {context} context"),
        None => format!("Loaded {id}"),
    })
}

pub async fn unload(id: &str) -> Result<String> {
    post::<IgnoredAny>("/local/models/unload", json!({ "id": id })).await?;
    Ok(format!("Unloaded {id}"))
}

pub async fn cancel(id: &str) -> Result<String> {
    post::<IgnoredAny>("/local/models/cancel", json!({ "id": id })).await?;
    Ok(format!("Stopped downloading {id}"))
}

pub async fn remove(id: &str) -> Result<String> {
    delete(&format!("/local/models/{id}")).await?;
    Ok(format!("Deleted {id}"))
}

/// Prints the models folder, or moves the models to another one and draws
/// the move until it ends. Leaving early leaves the move running.
async fn folder(path: Option<&std::path::Path>, json: bool) -> Result<()> {
    let Some(path) = path else {
        let folder: ModelsFolder = get("/local/models/folder").await?;
        if json {
            return print_json(&folder);
        }
        println!("{}", folder.path.display());
        if let Some(moving) = &folder.moving {
            println!(
                "{}",
                out::dim(&format!(
                    "Moving to {}: {} of {}",
                    moving.to.display(),
                    out::bytes(moving.moved_bytes),
                    out::bytes(moving.total_bytes)
                ))
            );
        }
        if let Some(error) = &folder.error {
            println!("{} {error}", out::warn("!"));
        }
        return Ok(());
    };
    let to = std::path::absolute(path)?;
    let mut folder: ModelsFolder = post("/local/models/folder", json!({ "path": to })).await?;
    let mut meter = Meter::default();
    while let Some(moving) = &folder.moving {
        let label = format!("Moving to {}", moving.to.display());
        if !json {
            meter.draw(&label, moving.moved_bytes, moving.total_bytes);
        }
        tokio::select! {
            _ = tokio::time::sleep(std::time::Duration::from_millis(700)) => {}
            _ = tokio::signal::ctrl_c() => {
                meter.clear();
                if json { return print_json(&folder); }
                println!("The move carries on. Watch it with `hearthd models folder`.");
                return Ok(());
            }
        }
        folder = get("/local/models/folder").await?;
    }
    meter.clear();
    if json {
        return print_json(&folder);
    }
    if let Some(error) = folder.error {
        bail!("{error}");
    }
    println!(
        "{} The models are in {}.",
        out::good("✓"),
        folder.path.display()
    );
    Ok(())
}
