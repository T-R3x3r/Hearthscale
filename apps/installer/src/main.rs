//! The Windows installer surface: our own window, with the packaged
//! program as its payload. It asks where the program goes, downloads the
//! payload with progress on the window, checks its digest and runs it
//! silently. Then it starts the Server it installed, hidden, and has that
//! daemon do what it does on any first start — survey the machine, fetch
//! the engine pack the graphics card takes, download the models the
//! machine's memory earns — while the window lists each download row by
//! row and shows the model as it comes down. The reader walks the product's
//! cards meanwhile, and the window hands over to the installed program
//! when they are done.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod daemon;
mod feed;
mod handover;
mod webview2;

use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread::sleep;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};

/// One card of a download's own walkthrough: its title and the line under it.
#[derive(serde::Serialize, Clone, Copy)]
pub struct Card {
    pub title: &'static str,
    pub text: &'static str,
}

/// The manifest read, the program installed, the name on screen and the
/// cards the window walks through: the one difference between the two
/// downloads this crate builds.
#[cfg(not(feature = "server"))]
mod product {
    pub const MANIFEST: &str = "latest.yml";
    pub const NAME: &str = "Hearthscale";
    /// electron-builder's per-user default, under `%LOCALAPPDATA%`.
    pub const FOLDER: &str = r"Programs\Hearthscale";
    /// The program, inside the program folder.
    pub const PROGRAM: &str = "Hearthscale.exe";
    /// The Server the package carries, inside the program folder.
    pub const SERVER: &str = r"resources\inference\Hearthscale Server.exe";
    /// The release's catalogue, inside the program folder.
    pub const CATALOGUE: &str = r"resources\inference\catalog.json";
    /// What the payload holds, under its row.
    pub const PAYLOAD: &str = "The app, Hearthscale Server and the llama.cpp engine";
    /// The programs an installed copy runs, which the package cannot
    /// replace while they run.
    pub const RUNNING: &[&str] = &["hearthscale.exe", "hearthscale server.exe"];
    pub const STEPS: &[crate::Card] = &[
        crate::Card {
            title: "How Hearthscale works",
            text: "Models run on this computer, inside Hearthscale Server. Apps talk to them through the platform, and nothing leaves this PC unless you connect a cloud provider.",
        },
        crate::Card {
            title: "Apps and the Marketplace",
            text: "Ash is the built-in agent. The Marketplace adds apps, connectors and skills, each in its own sandbox with the permissions you set.",
        },
    ];
}

#[cfg(feature = "server")]
mod product {
    pub const MANIFEST: &str = "server.yml";
    pub const NAME: &str = "Hearthscale Server";
    /// Tauri's per-user default, under `%LOCALAPPDATA%`: the product name
    /// is the folder, the crate's name is the executable.
    pub const FOLDER: &str = r"Hearthscale Server";
    pub const PROGRAM: &str = "hearthscale-server.exe";
    pub const SERVER: &str = "hearthscale-server.exe";
    pub const CATALOGUE: &str = "catalog.json";
    pub const PAYLOAD: &str = "The dashboard, the daemon and the llama.cpp engine";
    pub const RUNNING: &[&str] = &["hearthscale-server.exe"];
    pub const STEPS: &[crate::Card] = &[crate::Card {
        title: "What the machine lends",
        text: "This computer lends its models and its compute, reachable only by a device approved in the window this download installs.",
    }];
}

/// The release origin, and the loopback origin
/// `tools/release/mock-update-server.mjs` serves a release tree on.
const FEED: &str = "https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/";
const MOCK_FEED: &str = "http://127.0.0.1:7284/";

fn feed() -> &'static str {
    if std::env::var("HEARTHSCALE_MOCK_UPDATES").as_deref() == Ok("1") {
        MOCK_FEED
    } else {
        FEED
    }
}

/// How often the daemon is asked where its downloads are.
const POLL: Duration = Duration::from_millis(400);

#[derive(Clone, Copy, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
enum Phase {
    /// The folder is being chosen; nothing has run.
    Location,
    /// The payload and the engine packs are coming down.
    Installing,
    /// Every download but the models is done.
    Ready,
}

#[derive(Clone, Copy, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
enum DownloadState {
    Waiting,
    Running,
    Done,
}

/// One row of the download list: the payload, or one archive of an
/// engine pack.
#[derive(Clone, serde::Serialize)]
struct Download {
    title: String,
    text: String,
    bytes: u64,
    received: u64,
    state: DownloadState,
}

#[derive(Clone, Copy, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
enum PullState {
    Running,
    Done,
    Skipped,
}

/// One model of the machine's tier, as the daemon reports it.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Model {
    id: String,
    name: String,
    /// The Hugging Face repository the weights come from.
    repo: String,
    /// The publishing account's picture, once fetched.
    avatar: Option<String>,
    bytes: u64,
    received: u64,
    /// The daemon's own word for the row: absent, downloading, present…
    state: String,
    reason: Option<String>,
}

/// The end of a run the window names: the sentence it shows, and whether
/// starting again could end differently.
#[derive(Clone, serde::Serialize)]
struct Failure {
    message: String,
    /// A damaged payload arrives damaged again; a broken connection does not.
    retry: bool,
}

/// Everything the window draws. WebView2 reloads the page when it resumes
/// a window it suspended, so the window asks for this rather than
/// remembering, and a reload never starts a second run.
#[derive(Clone, serde::Serialize)]
struct Run {
    phase: Phase,
    dir: String,
    downloads: Vec<Download>,
    tier: Option<String>,
    models: Vec<Model>,
    pull: PullState,
    failure: Option<Failure>,
}

static RUN: Mutex<Run> = Mutex::new(Run {
    phase: Phase::Location,
    dir: String::new(),
    downloads: Vec::new(),
    tier: None,
    models: Vec::new(),
    pull: PullState::Running,
    failure: None,
});

/// The Server this window started, and the daemon inside it.
static SERVER: Mutex<Option<(Child, daemon::Daemon)>> = Mutex::new(None);

static RUNNING: AtomicBool = AtomicBool::new(false);

fn update(app: &AppHandle, change: impl FnOnce(&mut Run)) {
    let mut run = RUN.lock().expect("the run is readable");
    change(&mut run);
    let _ = app.emit("run", run.clone());
}

#[tauri::command]
fn run() -> Run {
    RUN.lock().expect("the run is readable").clone()
}

/// What this build installs, in the words the window shows.
#[derive(serde::Serialize)]
struct Product {
    name: &'static str,
    steps: &'static [Card],
}

#[tauri::command]
fn product() -> Product {
    Product {
        name: product::NAME,
        steps: product::STEPS,
    }
}

/// A folder the user picks, with the product's own folder name under it
/// unless they picked that folder itself.
#[tauri::command]
fn pick_folder(current: String) -> Option<String> {
    let current = PathBuf::from(current);
    let leaf = Path::new(product::FOLDER)
        .file_name()
        .expect("the product folder has a name");
    let mut dialog = rfd::FileDialog::new().set_title(format!("Where {} installs", product::NAME));
    if let Some(parent) = current.parent().filter(|p| p.exists()) {
        dialog = dialog.set_directory(parent);
    }
    let picked = dialog.pick_folder()?;
    let dir = if picked.file_name() == Some(leaf) {
        picked
    } else {
        picked.join(leaf)
    };
    Some(dir.display().to_string())
}

/// Starts the run into `dir`: the window's Install press, and its Retry.
/// A call made while a run is in flight is ignored.
#[tauri::command]
fn begin(app: AppHandle, dir: String) {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        if let Err(failure) = install(&app, PathBuf::from(dir)) {
            update(&app, |run| run.failure = Some(failure));
        }
        RUNNING.store(false, Ordering::SeqCst);
    });
}

/// Cancels the tier download. A row the daemon has not started yet starts
/// once the running one is cancelled, so the poll cancels each in turn.
#[tauri::command]
fn skip_model(app: AppHandle) {
    update(&app, |run| run.pull = PullState::Skipped);
    if let Some((_, daemon)) = SERVER.lock().expect("the server is readable").as_ref() {
        cancel_pulls(daemon);
    }
}

/// Stops the Server this window started and starts the installed program.
#[tauri::command]
fn finish(app: AppHandle) {
    std::thread::spawn(move || {
        stop_server();
        let program = PathBuf::from(RUN.lock().expect("the run is readable").dir.clone())
            .join(product::PROGRAM);
        match handover::hand_over(&program) {
            Ok(()) => app.exit(0),
            Err(e) => update(&app, |run| {
                run.failure = Some(Failure {
                    message: format!("{} was installed but did not start. {e}", product::NAME),
                    retry: false,
                })
            }),
        }
    });
}

fn stop_server() {
    let Some((mut child, daemon)) = SERVER.lock().expect("the server is readable").take() else {
        return;
    };
    let _ = daemon.post("/local/quit", Value::Null);
    for _ in 0..40 {
        if child.try_wait().ok().flatten().is_some() {
            return;
        }
        sleep(Duration::from_millis(250));
    }
    let _ = child.kill();
}

fn install(app: &AppHandle, dir: PathBuf) -> Result<(), Failure> {
    // A retry starts over, and a Server an earlier attempt started goes
    // with it.
    stop_server();
    // The package's own uninstaller ends a running copy by force and then
    // stops on the files it held, so a running copy is refused first.
    if handover::running(product::RUNNING) {
        return Err(Failure {
            message: format!(
                "{} is running. Quit it from the tray, then press Install again.",
                product::NAME
            ),
            retry: true,
        });
    }
    let origin = feed();
    update(app, |run| {
        run.phase = Phase::Installing;
        run.failure = None;
        run.downloads = vec![Download {
            title: product::NAME.to_string(),
            text: product::PAYLOAD.to_string(),
            bytes: 0,
            received: 0,
            state: DownloadState::Running,
        }];
    });
    let payload = feed::manifest(origin, product::MANIFEST).map_err(|e| Failure {
        message: format!("The {} release could not be reached. {e}", product::NAME),
        retry: true,
    })?;
    update(app, |run| run.downloads[0].bytes = payload.size);

    let directory = std::env::temp_dir().join("Hearthscale Setup");
    std::fs::create_dir_all(&directory).map_err(|e| Failure {
        message: format!("{} cannot be written to. {e}", directory.display()),
        retry: false,
    })?;
    let file = directory.join(&payload.name);
    let digest = feed::download(origin, &payload, &file, |received| {
        update(app, |run| run.downloads[0].received = received)
    })
    .map_err(|e| Failure {
        message: format!("The download stopped. {e}"),
        retry: true,
    })?;
    if digest != payload.sha512 {
        let _ = std::fs::remove_file(&file);
        return Err(Failure {
            message: format!(
                "{} is damaged: it does not match the checksum the release publishes. Nothing was installed.",
                payload.name
            ),
            retry: false,
        });
    }
    handover::install(&file, &dir).map_err(|e| Failure {
        message: format!("{} could not be installed. {e}", payload.name),
        retry: true,
    })?;
    update(app, |run| {
        run.downloads[0].received = run.downloads[0].bytes;
        run.downloads[0].state = DownloadState::Done;
    });

    // The daemon takes it from here: what it downloads is what the window
    // lists, read from the daemon rather than remembered.
    let (child, daemon) = daemon::start(&dir.join(product::SERVER)).map_err(|e| Failure {
        message: format!("{} was installed but its Server did not start: {e}", product::NAME),
        retry: true,
    })?;
    *SERVER.lock().expect("the server is readable") = Some((child, daemon));
    let catalogue = read_catalogue(&dir.join(product::CATALOGUE))?;
    let daemon_error = |e: String| Failure {
        message: format!("{} Server stopped answering: {e}", product::NAME),
        retry: true,
    };
    let (packs, tier) = with_daemon(|daemon| -> Result<_, String> {
        let survey = daemon.get("/local/survey")?;
        let engines = daemon.get("/local/engines")?;
        let tier = daemon.get("/control/models")?["tier"]
            .as_str()
            .map(str::to_string);
        Ok((packs_for(&survey, &engines), tier))
    })
    .map_err(daemon_error)?;
    let rows = tier
        .as_deref()
        .and_then(|tier| catalogue["tiers"][tier].as_array())
        .cloned()
        .unwrap_or_default();
    update(app, |run| {
        run.tier = tier.clone();
        run.models = rows
            .iter()
            .filter_map(|id| {
                let id = id.as_str()?;
                let record = catalogue["models"]
                    .as_array()?
                    .iter()
                    .find(|m| m["id"].as_str() == Some(id))?;
                Some(Model {
                    id: id.to_string(),
                    name: record["name"].as_str().unwrap_or(id).to_string(),
                    repo: record["source"]["repo"].as_str().unwrap_or("").to_string(),
                    avatar: None,
                    bytes: 0,
                    received: 0,
                    state: "absent".to_string(),
                    reason: None,
                })
            })
            .collect();
        for pack in &packs {
            for asset in pack["assets"].as_array().into_iter().flatten() {
                run.downloads.push(Download {
                    title: asset["title"].as_str().unwrap_or("").to_string(),
                    text: format!(
                        "For {} · {}",
                        pack["gpu"]["make"].as_str().unwrap_or("this machine"),
                        pack["gpu"]["framework"].as_str().unwrap_or("")
                    ),
                    bytes: asset["bytes"].as_u64().unwrap_or(0),
                    received: 0,
                    state: DownloadState::Waiting,
                });
            }
        }
    });
    with_daemon(|daemon| poll_models(app, daemon)).map_err(daemon_error)?;

    // The publishers' pictures, one fetch per account.
    let accounts: Vec<String> = {
        let run = RUN.lock().expect("the run is readable");
        let mut accounts: Vec<String> = run
            .models
            .iter()
            .filter_map(|m| m.repo.split('/').next().map(str::to_string))
            .filter(|a| !a.is_empty())
            .collect();
        accounts.dedup();
        accounts
    };
    for account in accounts {
        if let Some(url) = daemon::avatar(&account) {
            update(app, |run| {
                for model in run.models.iter_mut() {
                    if model.repo.starts_with(&format!("{account}/")) {
                        model.avatar = Some(url.clone());
                    }
                }
            });
        }
    }

    // Each pack in turn: its archives' bytes are one count on the daemon's
    // row, cut into the list's rows at each archive's size.
    let mut first_row = 1;
    for pack in &packs {
        let name = pack["name"].as_str().unwrap_or("").to_string();
        let sizes: Vec<u64> = pack["assets"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|a| a["bytes"].as_u64().unwrap_or(0))
            .collect();
        with_daemon(|daemon| daemon.post("/local/engines/install", json!({ "name": name })))
            .map_err(daemon_error)?;
        loop {
            sleep(POLL);
            let row = with_daemon(|daemon| {
                poll_models(app, daemon)?;
                let engines = daemon.get("/local/engines")?;
                Ok(engines["engines"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .find(|r| r["name"].as_str() == Some(&name))
                    .cloned()
                    .unwrap_or(Value::Null))
            })
            .map_err(daemon_error)?;
            let received = row["installing"]["receivedBytes"].as_u64();
            update(app, |run| {
                let mut before = 0;
                for (n, size) in sizes.iter().enumerate() {
                    let download = &mut run.downloads[first_row + n];
                    let got = received.map_or(u64::MAX, |r| r.saturating_sub(before));
                    download.received = got.min(*size);
                    download.state = if got >= *size {
                        DownloadState::Done
                    } else if got > 0 || n == 0 {
                        DownloadState::Running
                    } else {
                        DownloadState::Waiting
                    };
                    before += size;
                }
            });
            if received.is_none() {
                if row["installed"].as_bool() != Some(true) {
                    return Err(Failure {
                        message: format!(
                            "{} could not be installed. Check the connection and try again.",
                            pack["engine"].as_str().unwrap_or("The engine pack")
                        ),
                        retry: true,
                    });
                }
                break;
            }
        }
        let selection = json!({
            "engine": pack["engine"],
            "name": format!("{}@{}", name, pack["build"].as_str().unwrap_or("")),
        });
        with_daemon(|daemon| daemon.post("/local/engines/select", selection)).map_err(daemon_error)?;
        first_row += sizes.len();
    }
    update(app, |run| run.phase = Phase::Ready);

    // The models keep coming down after the list is done; the window
    // follows them until they are here, cancelled, or the window is gone.
    loop {
        sleep(POLL);
        if SERVER.lock().expect("the server is readable").is_none() {
            return Ok(());
        }
        with_daemon(|daemon| poll_models(app, daemon)).map_err(daemon_error)?;
        if RUN.lock().expect("the run is readable").pull == PullState::Done {
            return Ok(());
        }
    }
}

/// Runs one exchange with the daemon this window started.
fn with_daemon<T>(f: impl FnOnce(&daemon::Daemon) -> Result<T, String>) -> Result<T, String> {
    let server = SERVER.lock().expect("the server is readable");
    let (_, daemon) = server.as_ref().ok_or("it is not running")?;
    f(daemon)
}

fn read_catalogue(path: &Path) -> Result<Value, Failure> {
    std::fs::read_to_string(path)
        .map_err(|e| e.to_string())
        .and_then(|text| serde_json::from_str(&text).map_err(|e| e.to_string()))
        .map_err(|e| Failure {
            message: format!("{} carries no readable catalogue. {e}", product::NAME),
            retry: false,
        })
}

/// The optional packs this machine takes: rows of the data root for this
/// platform that are not installed, whose graphics card make a surveyed
/// device names.
fn packs_for(survey: &Value, engines: &Value) -> Vec<Value> {
    let devices: Vec<String> = survey["devices"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|d| d["name"].as_str().map(str::to_lowercase))
        .collect();
    engines["engines"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|row| {
            row["root"].as_str() == Some("data")
                && row["platform"] == survey["platform"]
                && row["cpu"]["arch"] == survey["arch"]
                && row["installed"].as_bool() != Some(true)
                && row["gpu"]["make"].as_str().map_or(true, |make| {
                    devices.iter().any(|d| d.contains(&make.to_lowercase()))
                })
        })
        .cloned()
        .collect()
}

/// Reads the tier's rows off the daemon's document into the window's
/// list, and settles whether the pull is still running. The daemon fetches
/// the tier on its own only when its library was empty as it started; a
/// row it left absent is asked for here, one at a time, so a machine that
/// already held a model still ends with its tier.
fn poll_models(app: &AppHandle, daemon: &daemon::Daemon) -> Result<(), String> {
    let document = daemon.get("/control/models")?;
    let skipped = RUN.lock().expect("the run is readable").pull == PullState::Skipped;
    if skipped {
        cancel_pulls(daemon);
    }
    let mut ask: Option<String> = None;
    update(app, |run| {
        let mut running = false;
        for model in run.models.iter_mut() {
            let Some(row) = document["models"]
                .as_array()
                .into_iter()
                .flatten()
                .find(|m| m["id"].as_str() == Some(&model.id))
            else {
                continue;
            };
            model.state = row["state"].as_str().unwrap_or("absent").to_string();
            model.reason = row["reason"].as_str().map(str::to_string);
            model.bytes = row["progress"]["totalBytes"]
                .as_u64()
                .unwrap_or_else(|| row["sizeBytes"].as_u64().unwrap_or(0));
            model.received = match model.state.as_str() {
                "downloading" => row["progress"]["receivedBytes"].as_u64().unwrap_or(0),
                "present" | "loading" | "resident" => model.bytes,
                _ => 0,
            };
            // A row that is absent with no reason is still to come; one
            // with a reason failed and is not waited for.
            running |= model.state == "downloading"
                || (model.state == "absent" && model.reason.is_none());
        }
        if run.pull != PullState::Skipped {
            run.pull = if running { PullState::Running } else { PullState::Done };
            if !run.models.iter().any(|m| m.state == "downloading") {
                ask = run
                    .models
                    .iter()
                    .find(|m| m.state == "absent" && m.reason.is_none())
                    .map(|m| m.id.clone());
            }
        }
    });
    if let Some(id) = ask {
        daemon.post("/local/models/pull", json!({ "catalogue": id }))?;
    }
    Ok(())
}

fn cancel_pulls(daemon: &daemon::Daemon) {
    let downloading: Vec<String> = RUN
        .lock()
        .expect("the run is readable")
        .models
        .iter()
        .filter(|m| m.state == "downloading")
        .map(|m| m.id.clone())
        .collect();
    for id in downloading {
        let _ = daemon.post("/local/models/cancel", json!({ "id": id }));
    }
}

fn main() {
    if !webview2::present() {
        if let Err(e) = webview2::install() {
            named_error(&format!(
                "{} Setup needs the Microsoft Edge WebView2 runtime, which could not be installed.\n\n{e}",
                product::NAME
            ));
            return;
        }
    }
    let default_dir = std::env::var("LOCALAPPDATA")
        .map(|local| PathBuf::from(local).join(product::FOLDER))
        .unwrap_or_else(|_| PathBuf::from(product::FOLDER));
    RUN.lock().expect("the run is readable").dir = default_dir.display().to_string();

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            run,
            product,
            pick_folder,
            begin,
            skip_model,
            finish
        ])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                window.set_title(&format!("Install {}", product::NAME))?;
            }
            Ok(())
        })
        .on_window_event(|_, event| {
            // A window closed mid-way leaves no Server of ours behind.
            if let tauri::WindowEvent::Destroyed = event {
                stop_server();
            }
        })
        .run(tauri::generate_context!())
        .expect("the installer window failed to start");
}

/// The one failure with no window to name it: the window's own runtime.
fn named_error(text: &str) {
    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            wide(text).as_ptr(),
            wide(&format!("{} Setup", product::NAME)).as_ptr(),
            MB_OK | MB_ICONERROR,
        );
    }
}
