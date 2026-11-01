//! Relocation of owned model directories and partial downloads. File
//! operations hold the read gate; relocation holds the write gate. The
//! settings switch commits the move after every file lands. Its journal
//! survives until rollback or source cleanup succeeds.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use tokio::sync::{OwnedRwLockReadGuard, OwnedRwLockWriteGuard, RwLock};

use crate::contract::{ControlEvent, ModelsFolder, ModelsFolderMove};
use crate::events::LocalEvent;
use crate::fail::fail;
use crate::paths;
use crate::state::{AppState, SharedState};

/// How often a move's progress goes out to the window.
const FRAME: Duration = Duration::from_millis(250);

const SUBFOLDER: &str = "Hearthscale models";

#[derive(Default)]
pub struct Folder {
    gate: Arc<RwLock<()>>,
    status: Mutex<Status>,
}

#[derive(Default)]
struct Status {
    moving: Option<ModelsFolderMove>,
    error: Option<String>,
}

/// A hold on the models' files: no move begins while one is held.
pub type Hold = OwnedRwLockReadGuard<()>;

pub async fn idle(state: &AppState) -> Option<OwnedRwLockWriteGuard<()>> {
    let guard = state.folder.gate.clone().try_write_owned().ok()?;
    if available().is_err() || busy(state).await.is_some() {
        return None;
    }
    Some(guard)
}

pub fn hold(state: &AppState) -> Result<Hold> {
    let hold = state.folder.gate.clone().try_read_owned().map_err(|_| {
        let to = state.folder.status.lock().unwrap().moving.clone();
        fail(
            "model_unavailable",
            match to {
                Some(moving) => format!(
                    "The models are moving to {}. Try again once the move ends.",
                    moving.to.display()
                ),
                None => "The models folder is changing. Try again in a moment.".to_owned(),
            },
        )
    })?;
    available().map_err(|e| fail("model_unavailable", e.to_string()))?;
    Ok(hold)
}

pub(crate) fn available() -> Result<()> {
    anyhow::ensure!(
        !paths::models_move_file().try_exists()?,
        "The models folder has an unfinished move. Restart the Server or retry changing the folder to finish recovery."
    );
    anyhow::ensure!(
        paths::models_dir().is_dir(),
        "The models folder {} cannot be reached. Connect its drive and try again.",
        paths::models_dir().display()
    );
    Ok(())
}

pub fn initialize() {
    if !recover() {
        return;
    }
    let folder = paths::models_dir();
    let result = if key(&folder) == key(&paths::default_models_dir()) || folder.is_dir() {
        std::fs::create_dir_all(paths::partial_dir()).map_err(anyhow::Error::from)
    } else {
        available()
    };
    if let Err(error) = result {
        tracing::error!("The models folder cannot be used: {error:#}");
    }
}

pub fn document(state: &AppState) -> ModelsFolder {
    let status = state.folder.status.lock().unwrap();
    ModelsFolder {
        path: paths::models_dir(),
        moving: status.moving.clone(),
        error: status.error.clone().or_else(|| {
            status
                .moving
                .is_none()
                .then(|| available().err().map(|e| e.to_string()))
                .flatten()
        }),
    }
}

fn announce(state: &AppState) {
    state.events.local(LocalEvent::ModelsFolder);
}

pub fn check(state: &AppState, selection: crate::contract::ModelsFolderCheck) -> Result<()> {
    let deadline = Instant::now() + Duration::from_secs(60);
    let _files = hold(state)?;
    let asked = PathBuf::from(&selection.path);
    anyhow::ensure!(asked.is_absolute(), "Choose a folder by its full path");
    let from = paths::models_dir();
    let to = target(&from, asked)?.unwrap_or_else(|| from.clone());
    let drive = to
        .ancestors()
        .find(|path| path.exists())
        .context("The destination drive cannot be reached")?;
    let models: Vec<_> = selection
        .models
        .iter()
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .map(|id| {
            state
                .model(id)
                .with_context(|| format!("No model named {id}"))
        })
        .collect::<Result<_>>()?;
    let mut model_bytes = crate::plans::needed_models(&models).storage;
    if !same_volume(&from, drive) {
        let mut files = Vec::new();
        for entry in model_entries(&from, &state.pending_download_ids())? {
            list_files(&from.join(entry), &mut files)?;
        }
        model_bytes += files.iter().map(|(_, bytes)| bytes).sum::<u64>();
    }
    let runtime_bytes = match selection.runtime {
        Some(name) => {
            let spec = state
                .engines
                .lock()
                .unwrap()
                .row(&name)
                .with_context(|| format!("No runtime named {name}"))?
                .spec
                .clone();
            crate::runtime_storage::needed(&spec, deadline)?
        }
        None => 0,
    };
    let data = paths::data_dir();
    let needs = if same_volume(drive, &data) {
        vec![(drive, model_bytes + runtime_bytes)]
    } else {
        vec![(drive, model_bytes), (data.as_path(), runtime_bytes)]
    };
    for (folder, needed) in needs {
        let free = fs4::available_space(folder)?;
        anyhow::ensure!(free >= needed, "Setup needs {} on the drive of {}, which has {} free. Choose another models folder or fewer models.", crate::memory::amount(needed.div_ceil(1 << 20)), folder.display(), crate::memory::amount(free.div_ceil(1 << 20)));
    }
    Ok(())
}

#[derive(Serialize, Deserialize)]
struct Journal {
    from: PathBuf,
    to: PathBuf,
    token: String,
    copied: bool,
    /// The entries of `from` the move carries, by name.
    entries: Vec<PathBuf>,
}

struct Plan {
    journal: Journal,
    sizes: Vec<u64>,
    same_volume: bool,
    made: Option<PathBuf>,
}

fn refusal(words: impl Into<String>) -> anyhow::Error {
    fail("invalid_request", words)
}

fn unreadable(path: &Path, e: std::io::Error) -> anyhow::Error {
    refusal(format!("The Server cannot read {}: {e}", path.display()))
}

fn drive_unreadable(path: &Path, e: std::io::Error) -> anyhow::Error {
    refusal(format!(
        "The Server cannot read the drive of {}: {e}",
        path.display()
    ))
}

pub async fn change(state: &SharedState, asked: &str) -> Result<ModelsFolder> {
    if !Path::new(asked).is_absolute() {
        return Err(refusal(format!(
            "{asked} is not a full path. Choose the folder by its full path."
        )));
    }
    let Ok(gate) = state.folder.gate.clone().try_write_owned() else {
        if state.folder.status.lock().unwrap().moving.is_some() {
            return Err(refusal(
                "The models are moving already. Wait until the move ends.",
            ));
        }
        let words = busy(state).await.unwrap_or_else(|| {
            "The Server is using the models. Change the folder once it is done.".to_owned()
        });
        return Err(refusal(words));
    };
    let recovering = paths::models_move_file().try_exists()?;
    if !tokio::task::spawn_blocking(recover).await? {
        return Err(refusal("The models folder move could not be recovered. Close programs using its files and retry; the Server log gives the failure."));
    }
    if recovering {
        state.reload_library()?;
        state.folder.status.lock().unwrap().error = None;
    }
    let from = paths::models_dir();
    let Some(to) = target(&from, std::path::absolute(asked)?)? else {
        return Ok(document(state));
    };
    if let Some(words) = busy(state).await {
        return Err(refusal(words));
    }
    let mut owned = state.pending_download_ids();
    owned.extend(
        state
            .models()
            .into_iter()
            .filter(|model| crate::library::record_file(&model.id).is_file())
            .map(|model| model.id),
    );
    let plan = tokio::task::spawn_blocking(move || prepare(from, to, &owned)).await??;
    let total = plan.sizes.iter().sum();
    {
        let mut status = state.folder.status.lock().unwrap();
        status.moving = Some(ModelsFolderMove {
            to: plan.journal.to.clone(),
            moved_bytes: 0,
            total_bytes: total,
        });
        status.error = None;
    }
    announce(state);
    tracing::info!(
        "Moving the models from {} to {}, {total} bytes{}",
        plan.journal.from.display(),
        plan.journal.to.display(),
        if plan.same_volume {
            " on one volume"
        } else {
            ""
        }
    );
    let st = state.clone();
    let task = tokio::task::spawn_blocking(move || carry(&st, plan, gate));
    if total == 0 {
        task.await?;
    }
    Ok(document(state))
}

/// A nonempty destination receives a dedicated subfolder.
fn target(from: &Path, asked: PathBuf) -> Result<Option<PathBuf>> {
    let (current, own) = (key(from), key(&paths::default_models_dir()));
    if key(&asked) == current {
        return Ok(None);
    }
    if !from.exists() && current != own {
        return Err(refusal(format!(
            "{} cannot be reached. Connect its drive, then change the folder.",
            from.display()
        )));
    }
    let holds_files = std::fs::read_dir(&asked).is_ok_and(|mut entries| entries.next().is_some());
    let to = if holds_files && key(&asked) != own {
        asked.join(SUBFOLDER)
    } else {
        asked
    };
    let (target, data) = (key(&to), key(&paths::data_dir()));
    if target == current {
        return Ok(None);
    }
    let shown = to.display();
    if target.starts_with(&current) {
        return Err(refusal(format!(
            "{shown} is inside the models folder. Choose a folder outside it."
        )));
    }
    if target.starts_with(&data) && target != own {
        return Err(refusal(format!(
            "{shown} is inside the Server's data folder. Choose a folder outside it."
        )));
    }
    if current.starts_with(&target) || data.starts_with(&target) {
        return Err(refusal(format!(
            "{shown} holds the Server's data or its models. Choose a folder of its own."
        )));
    }
    for (folder, name) in program_folders()? {
        if target.starts_with(key(&folder)) {
            return Err(refusal(format!(
                "{shown} is inside {name}, which an uninstall removes. Choose a folder outside it."
            )));
        }
    }
    Ok(Some(to))
}

/// Uninstall removes both the standalone Server and the client's bundled Server.
fn program_folders() -> Result<Vec<(PathBuf, &'static str)>> {
    let exe = std::env::current_exe().context("reading the Server's program path")?;
    let server = exe
        .parent()
        .context("the Server's program sits in a folder")?
        .to_path_buf();
    let carried = server
        .file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case("inference"))
        && server
            .parent()
            .and_then(Path::file_name)
            .is_some_and(|name| name.eq_ignore_ascii_case("resources"));
    let client = server
        .parent()
        .and_then(Path::parent)
        .filter(|_| carried)
        .map(Path::to_path_buf);
    let mut folders = vec![(server, "the Server's program folder")];
    if let Some(client) = client {
        folders.push((client, "Hearthscale's program folder"));
    }
    Ok(folders)
}

async fn busy(state: &AppState) -> Option<String> {
    let label = |id: &str| {
        state
            .model(id)
            .map_or_else(|| id.to_owned(), |model| state.label(&model))
    };
    let loaded = match state.resident_ids().await.first() {
        Some(id) => Some(label(id)),
        None => state
            .residents
            .holders()
            .first()
            .map(|engine| engine.name.clone()),
    };
    if let Some(name) = loaded {
        return Some(format!(
            "{name} is loaded. Unload it, then change the folder."
        ));
    }
    if let Some(job) = state.renders.active(None).first() {
        return Some(format!(
            "A job of {} runs. Change the folder once it ends.",
            label(&job.model)
        ));
    }
    let downloading = state
        .runtime
        .lock()
        .unwrap()
        .iter()
        .find(|(_, runtime)| runtime.downloading.is_some())
        .map(|(id, _)| id.clone());
    downloading.map(|id| {
        format!(
            "{} is downloading. Change the folder once it ends, or cancel it.",
            label(&id)
        )
    })
}

fn prepare(from: PathBuf, to: PathBuf, owned: &[String]) -> Result<Plan> {
    let made = to
        .ancestors()
        .take_while(|folder| !folder.exists())
        .last()
        .map(Path::to_path_buf);
    let plan = weigh(from, to.clone(), made.clone(), owned);
    if plan.is_err() {
        unmake(&to, made.as_deref());
    }
    plan
}

fn weigh(from: PathBuf, to: PathBuf, made: Option<PathBuf>, owned: &[String]) -> Result<Plan> {
    let shown = to.display();
    std::fs::create_dir_all(&to)
        .map_err(|e| refusal(format!("The Server cannot create {shown}: {e}")))?;
    let probe = to.join(format!(
        ".hearthscale-{}",
        hex::encode(rand::random::<[u8; 8]>())
    ));
    std::fs::write(&probe, b"")
        .and_then(|()| std::fs::remove_file(&probe))
        .map_err(|e| refusal(format!("The Server cannot write to {shown}: {e}")))?;
    if !model_entries(&to, owned)?.is_empty() {
        return Err(refusal(format!(
            "{shown} holds models already. Choose a folder that holds no models."
        )));
    }
    let entries = model_entries(&from, owned)?;
    let mut files = Vec::new();
    let mut sizes = Vec::new();
    for name in &entries {
        if to.join(name).exists() {
            return Err(refusal(format!(
                "{shown} holds {} already. Choose a folder that holds no models.",
                name.display()
            )));
        }
        let first = files.len();
        list_files(&from.join(name), &mut files)?;
        sizes.push(files[first..].iter().map(|(_, bytes)| bytes).sum());
    }
    let same_volume = !entries.is_empty()
        && volume(&from).map_err(|e| drive_unreadable(&from, e))?
            == volume(&to).map_err(|e| drive_unreadable(&to, e))?;
    if !same_volume {
        let total: u64 = sizes.iter().sum();
        let free = fs4::available_space(&to).map_err(|e| drive_unreadable(&to, e))?;
        if free < total {
            return Err(refusal(format!(
                "The models take {}, and the drive of {shown} has {} free. Free space there or choose another drive.",
                crate::memory::amount(total.div_ceil(1 << 20)),
                crate::memory::amount(free.div_ceil(1 << 20))
            )));
        }
        #[cfg(windows)]
        if let Some((file, bytes)) = files.iter().find(|(_, bytes)| *bytes >= 1 << 32) {
            if fat(&to).map_err(|e| drive_unreadable(&to, e))? {
                return Err(refusal(format!(
                    "{} takes {}, and the drive of {shown} keeps no file of 4 GB or more. Choose a drive formatted as NTFS or exFAT.",
                    file.display(),
                    crate::memory::amount(bytes.div_ceil(1 << 20))
                )));
            }
        }
    }
    let journal = Journal {
        from,
        to,
        entries,
        token: hex::encode(rand::random::<[u8; 16]>()),
        copied: !same_volume,
    };
    validate_journal(&journal)?;
    Ok(Plan {
        journal,
        sizes,
        same_volume,
        made,
    })
}

/// Owned model directories, including unfinished downloads, and part files.
fn model_entries(folder: &Path, owned: &[String]) -> Result<Vec<PathBuf>> {
    let listing = std::fs::read_dir(folder).map_err(|e| unreadable(folder, e))?;
    let mut names = Vec::new();
    for entry in listing {
        let entry = entry.map_err(|e| unreadable(folder, e))?;
        let name = PathBuf::from(entry.file_name());
        if matches!(name.to_str(), Some(".partial" | ".shared")) {
            names.push(name);
            continue;
        }
        if !entry.file_type()?.is_dir() {
            anyhow::ensure!(
                !entry.file_type()?.is_symlink()
                    || !owned.iter().any(|id| Path::new(id).starts_with(&name)),
                "{} is a symbolic link; move its files into the models folder before relocating it",
                entry.path().display()
            );
            continue;
        }
        for model in std::fs::read_dir(entry.path())? {
            let model = model?;
            let relative = name.join(model.file_name());
            if model.path().join("model.json").is_file()
                || owned.iter().any(|id| Path::new(id) == relative)
            {
                names.push(relative);
            }
        }
    }
    Ok(names)
}

fn list_files(path: &Path, files: &mut Vec<(PathBuf, u64)>) -> Result<()> {
    let metadata = std::fs::symlink_metadata(path).map_err(|e| unreadable(path, e))?;
    anyhow::ensure!(
        !metadata.is_symlink(),
        "{} is a symbolic link; move its files into the models folder before relocating it",
        path.display()
    );
    if !metadata.is_dir() {
        files.push((path.to_path_buf(), metadata.len()));
        return Ok(());
    }
    for entry in std::fs::read_dir(path).map_err(|e| unreadable(path, e))? {
        list_files(&entry.map_err(|e| unreadable(path, e))?.path(), files)?;
    }
    Ok(())
}

fn unmake(to: &Path, made: Option<&Path>) {
    let Some(made) = made else {
        return;
    };
    for folder in to.ancestors() {
        if std::fs::remove_dir(folder).is_err() || folder == made {
            break;
        }
    }
}

fn carry(state: &AppState, plan: Plan, gate: OwnedRwLockWriteGuard<()>) {
    let outcome = relocate(state, &plan);
    match &outcome {
        Ok(()) => tracing::info!("The models are in {}", plan.journal.to.display()),
        Err(words) => tracing::error!(
            "Moving the models to {}: {words}",
            plan.journal.to.display()
        ),
    }
    {
        let mut status = state.folder.status.lock().unwrap();
        status.moving = None;
        status.error = outcome.err();
    }
    drop(gate);
    announce(state);
    state.events.control(ControlEvent::CatalogChanged);
}

fn relocate(state: &AppState, plan: &Plan) -> Result<(), String> {
    let journal = &plan.journal;
    let (from, to) = (journal.from.display(), journal.to.display());
    if let Err(e) = crate::atomic::write_json(&paths::models_move_file(), journal) {
        unmake(&journal.to, plan.made.as_deref());
        return Err(format!(
            "The models could not move to {to}: {e:#}. They stay in {from}."
        ));
    }
    let mut moved = 0;
    let mut sent = Instant::now();
    let mut progress = |bytes: u64| {
        moved += bytes;
        if let Some(moving) = &mut state.folder.status.lock().unwrap().moving {
            moving.moved_bytes = moved;
        }
        if sent.elapsed() >= FRAME {
            sent = Instant::now();
            announce(state);
        }
    };
    let placed = place(plan, &mut progress).and_then(|()| switch(state, &journal.to));
    if let Err(e) = placed {
        if let Err(recovery) = end(journal, false) {
            return Err(format!(
                "The models could not move to {to}: {e:#}. Recovery also failed: {recovery:#}. Close programs using these files and restart the Server."
            ));
        }
        unmake(&journal.to, plan.made.as_deref());
        return Err(format!(
            "The models could not move to {to}: {e:#}. They stay in {from}."
        ));
    }
    if let Err(e) = std::fs::create_dir_all(paths::partial_dir()) {
        tracing::warn!("Creating {}: {e}", paths::partial_dir().display());
    }
    if let Err(error) = end(journal, true) {
        tracing::warn!("Finishing the models folder move: {error:#}");
    } else {
        let _ = std::fs::remove_dir(&journal.from);
    }
    Ok(())
}

fn place(plan: &Plan, progress: &mut impl FnMut(u64)) -> Result<()> {
    let Journal {
        from, to, entries, ..
    } = &plan.journal;
    for (name, bytes) in entries.iter().zip(&plan.sizes) {
        let (source, target) = (from.join(name), to.join(name));
        std::fs::create_dir_all(target.parent().context("model directory has no parent")?)?;
        if plan.same_volume {
            mark(&source, &plan.journal)?;
            rename_new(&source, &target).with_context(|| format!("moving {}", source.display()))?;
            progress(*bytes);
        } else {
            std::fs::create_dir(&target)?;
            mark(&target, &plan.journal)?;
            for entry in std::fs::read_dir(&source)? {
                let entry = entry?;
                copy_tree(&entry.path(), &target.join(entry.file_name()), progress)?;
            }
        }
    }
    Ok(())
}

fn copy_tree(source: &Path, target: &Path, progress: &mut impl FnMut(u64)) -> Result<()> {
    let metadata = std::fs::symlink_metadata(source)?;
    anyhow::ensure!(
        !metadata.is_symlink(),
        "{} is a symbolic link",
        source.display()
    );
    if metadata.is_dir() {
        std::fs::create_dir(target).with_context(|| format!("creating {}", target.display()))?;
        for entry in std::fs::read_dir(source)? {
            let entry = entry?;
            copy_tree(&entry.path(), &target.join(entry.file_name()), progress)?;
        }
        return Ok(());
    }
    anyhow::ensure!(
        metadata.is_file(),
        "{} is not a regular file",
        source.display()
    );
    let mut from =
        std::fs::File::open(source).with_context(|| format!("reading {}", source.display()))?;
    let before = from.metadata()?;
    let mut to = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(target)
        .with_context(|| format!("creating {}", target.display()))?;
    let mut buffer = vec![0u8; 8 << 20];
    let mut copied = 0u64;
    loop {
        let read = from
            .read(&mut buffer)
            .with_context(|| format!("reading {}", source.display()))?;
        if read == 0 {
            break;
        }
        to.write_all(&buffer[..read])
            .with_context(|| format!("writing {}", target.display()))?;
        progress(read as u64);
        copied += read as u64;
    }
    let after = from.metadata()?;
    anyhow::ensure!(
        copied == before.len()
            && after.len() == before.len()
            && after.modified()? == before.modified()?,
        "{} changed while the models were moving",
        source.display()
    );
    to.sync_all()
        .with_context(|| format!("writing {}", target.display()))
}

fn switch(state: &AppState, to: &Path) -> Result<()> {
    let folder = (key(to) != key(&paths::default_models_dir())).then(|| to.to_path_buf());
    let mut settings = state.settings.write().unwrap();
    let mut next = settings.clone();
    next.models_folder = folder.clone();
    crate::settings::save(&next)?;
    *settings = next;
    paths::set_models_dir(folder);
    Ok(())
}

/// Settings determine which copy is committed; every cleanup step is repeatable.
fn end(journal: &Journal, arrived: bool) -> Result<()> {
    for name in &journal.entries {
        let (source, target) = (journal.from.join(name), journal.to.join(name));
        let owned = marked(&target, journal)?;
        if arrived {
            anyhow::ensure!(
                target.is_dir(),
                "Committed directory {} is missing",
                target.display()
            );
            if source.try_exists()? {
                anyhow::ensure!(
                    journal.copied && owned,
                    "Cannot establish move ownership of {}",
                    target.display()
                );
                remove(&source)?;
            }
            unmark(&target, journal)?;
        } else if source.try_exists()? {
            if owned {
                anyhow::ensure!(
                    journal.copied,
                    "{} was recreated during the move; recovery will not replace it",
                    source.display()
                );
                remove(&target)?;
            }
            unmark(&source, journal)?;
        } else {
            anyhow::ensure!(
                !journal.copied && owned,
                "Cannot recover {}: its owned directory is missing",
                name.display()
            );
            rename_new(&target, &source)?;
            unmark(&source, journal)?;
        }
        let root = if arrived { &journal.from } else { &journal.to };
        if let Some(parent) = name
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
        {
            let _ = std::fs::remove_dir(root.join(parent));
        }
    }
    std::fs::remove_file(paths::models_move_file()).context("removing the completed move journal")
}

/// Runs at startup and under the write gate before a folder change.
pub fn recover() -> bool {
    let file = paths::models_move_file();
    let text = match std::fs::read_to_string(&file) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return true,
        Err(e) => {
            tracing::error!("Reading {}: {e}", file.display());
            return false;
        }
    };
    let journal = match serde_json::from_str::<Journal>(&text) {
        Ok(journal) => journal,
        Err(e) => {
            tracing::error!("Reading {}: {e}", file.display());
            return false;
        }
    };
    let arrived = key(&paths::models_dir()) == key(&journal.to);
    if !arrived && key(&paths::models_dir()) != key(&journal.from) {
        tracing::error!("The models move journal does not name the configured folder");
        return false;
    }
    if let Err(error) = validate_journal(&journal) {
        tracing::error!("Invalid models move journal: {error:#}");
        return false;
    }
    tracing::warn!(
        "Ending the move of the models from {} to {}: {}",
        journal.from.display(),
        journal.to.display(),
        if arrived {
            "removing what the sources left"
        } else {
            "taking it back"
        }
    );
    match end(&journal, arrived) {
        Ok(()) => true,
        Err(error) => {
            tracing::error!("Recovering the models folder: {error:#}");
            false
        }
    }
}

fn validate_journal(journal: &Journal) -> Result<()> {
    anyhow::ensure!(
        journal.token.len() == 32 && journal.token.bytes().all(|byte| byte.is_ascii_hexdigit()),
        "Invalid move ownership token"
    );
    let (from, to) = (key(&journal.from), key(&journal.to));
    anyhow::ensure!(
        from.is_absolute() && to.is_absolute() && !from.starts_with(&to) && !to.starts_with(&from),
        "Move folders must be separate absolute paths"
    );
    for name in &journal.entries {
        let parts: Vec<_> = name.components().collect();
        anyhow::ensure!(matches!(name.to_str(), Some(".partial" | ".shared")) || (parts.len() == 2 && parts.iter().all(|part| {
            matches!(part, std::path::Component::Normal(value) if value.to_str().is_some_and(crate::library::safe_segment))
        })), "Invalid move entry {}", name.display());
        for root in [&from, &to] {
            anyhow::ensure!(
                key(&root.join(name)).starts_with(root),
                "Move entry {} leaves its models folder",
                name.display()
            );
        }
    }
    Ok(())
}

fn marker(folder: &Path, journal: &Journal) -> PathBuf {
    folder.join(format!(".hearthscale-move-{}", journal.token))
}

fn mark(folder: &Path, journal: &Journal) -> Result<()> {
    anyhow::ensure!(
        std::fs::symlink_metadata(folder)?.is_dir(),
        "Move entry is not a directory"
    );
    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(marker(folder, journal))?
        .sync_all()?;
    Ok(())
}

fn marked(folder: &Path, journal: &Journal) -> Result<bool> {
    match std::fs::symlink_metadata(marker(folder, journal)) {
        Ok(metadata) => Ok(metadata.is_file() && metadata.len() == 0),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error.into()),
    }
}

fn unmark(folder: &Path, journal: &Journal) -> Result<()> {
    if marked(folder, journal)? {
        std::fs::remove_file(marker(folder, journal))?;
    }
    Ok(())
}

fn rename_new(from: &Path, to: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let from: Vec<_> = from.as_os_str().encode_wide().chain(Some(0)).collect();
        let to: Vec<_> = to.as_os_str().encode_wide().chain(Some(0)).collect();
        if unsafe {
            windows_sys::Win32::Storage::FileSystem::MoveFileExW(from.as_ptr(), to.as_ptr(), 0)
        } == 0
        {
            return Err(std::io::Error::last_os_error());
        }
        Ok(())
    }
    #[cfg(unix)]
    {
        rustix::fs::renameat_with(
            rustix::fs::CWD,
            from,
            rustix::fs::CWD,
            to,
            rustix::fs::RenameFlags::NOREPLACE,
        )
        .map_err(Into::into)
    }
}

fn remove(path: &Path) -> std::io::Result<()> {
    if path.is_dir() {
        std::fs::remove_dir_all(path)
    } else {
        std::fs::remove_file(path)
    }
}

/// A path as the file system resolves it, for comparing folders: its
/// nearest folder that exists resolved, the rest appended, and on Windows
/// in lower case.
fn key(path: &Path) -> PathBuf {
    let mut rest = Vec::new();
    let mut at = path;
    let mut resolved = loop {
        if let Ok(real) = at.canonicalize() {
            break real;
        }
        match (at.parent(), at.file_name()) {
            (Some(parent), Some(name)) => {
                rest.push(name.to_owned());
                at = parent;
            }
            _ => {
                rest.clear();
                break path.to_path_buf();
            }
        }
    };
    for name in rest.iter().rev() {
        resolved.push(name);
    }
    #[cfg(windows)]
    let resolved = PathBuf::from(resolved.to_string_lossy().to_lowercase());
    resolved
}

/// Whether two folders that exist are on one volume.
pub fn same_volume(a: &Path, b: &Path) -> bool {
    matches!((volume(a), volume(b)), (Ok(a), Ok(b)) if a == b)
}

/// The volume a folder is on.
#[cfg(unix)]
fn volume(path: &Path) -> std::io::Result<u64> {
    use std::os::unix::fs::MetadataExt;
    Ok(std::fs::metadata(path)?.dev())
}

/// The volume a folder is on, by its volume GUID path. A network share
/// has none, and its root names it.
#[cfg(windows)]
fn volume(path: &Path) -> std::io::Result<std::ffi::OsString> {
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::Storage::FileSystem::GetVolumeNameForVolumeMountPointW;
    let root = volume_root(path)?;
    let mut name = [0u16; 64];
    let named = unsafe {
        GetVolumeNameForVolumeMountPointW(root.as_ptr(), name.as_mut_ptr(), name.len() as u32)
    };
    let wide = if named == 0 { &root[..] } else { &name[..] };
    let end = wide.iter().position(|&c| c == 0).unwrap_or(wide.len());
    Ok(std::ffi::OsString::from_wide(&wide[..end]))
}

/// The root of the volume a path is on, ending in a NUL.
#[cfg(windows)]
fn volume_root(path: &Path) -> std::io::Result<Vec<u16>> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetVolumePathNameW;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut root = vec![0u16; wide.len().max(261)];
    if unsafe { GetVolumePathNameW(wide.as_ptr(), root.as_mut_ptr(), root.len() as u32) } == 0 {
        return Err(std::io::Error::last_os_error());
    }
    let end = root.iter().position(|&c| c == 0).unwrap_or(root.len() - 1);
    root.truncate(end + 1);
    Ok(root)
}

/// Whether the volume a path is on has a FAT file system, which keeps no
/// file of 4 GiB or more.
#[cfg(windows)]
fn fat(path: &Path) -> std::io::Result<bool> {
    use windows_sys::Win32::Storage::FileSystem::GetVolumeInformationW;
    let root = volume_root(path)?;
    let mut system = [0u16; 32];
    let read = unsafe {
        GetVolumeInformationW(
            root.as_ptr(),
            std::ptr::null_mut(),
            0,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            system.as_mut_ptr(),
            system.len() as u32,
        )
    };
    if read == 0 {
        return Err(std::io::Error::last_os_error());
    }
    let end = system.iter().position(|&c| c == 0).unwrap_or(system.len());
    Ok(String::from_utf16_lossy(&system[..end]).starts_with("FAT"))
}
