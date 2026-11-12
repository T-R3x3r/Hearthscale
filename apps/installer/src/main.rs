//! The Windows installer surface: our own window, with the packaged
//! program as its payload. The window takes the install folder first; then
//! the run reads the release manifest, downloads the payload with progress
//! on the window, checks its digest and runs it silently into that folder.
//! It makes sure Microsoft's Visual C++ runtime is whole, then starts the
//! Server that folder holds under its own lease, watches the Server fetch
//! this machine's default engines, reads its survey into an offer the
//! window answers, moves the models to the folder the window chose,
//! downloads the pack and the models agreed to, ends the
//! lease, starts the program it installed and holds the window until that
//! program's first window is up. A run that stops can be reported.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(not(feature = "preview"))]
mod feed;
#[cfg(not(feature = "preview"))]
mod handover;
mod net;
mod report;
// The preview rehearses the set-up with these modules' shapes and none of
// their calls.
#[cfg_attr(feature = "preview", allow(dead_code))]
mod setup;
mod signature;
#[cfg_attr(feature = "preview", allow(dead_code))]
mod vc_runtime;
mod webview2;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
#[cfg(not(feature = "preview"))]
use std::sync::Arc;
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};
use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};

use setup::{Fail, Fetch};

/// One card of a download's own list: its title and the line under it.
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
    #[cfg(not(feature = "preview"))]
    pub const MANIFEST: &str = if cfg!(target_arch = "aarch64") {
        "latest-arm64.yml"
    } else {
        "latest.yml"
    };
    pub const NAME: &str = "Hearthscale";
    /// The folder under `%LOCALAPPDATA%` the window offers first: where
    /// electron-builder's package installs per user when nothing names
    /// another. Its last part is the folder made for the program inside a
    /// folder the person picks.
    pub const FOLDER: &str = r"Programs\Hearthscale";
    /// The executable inside the install folder.
    pub const PROGRAM: &str = "Hearthscale.exe";
    /// The Server inside the install folder, which the client carries and
    /// the set-up drives before the client has ever run.
    #[cfg(not(feature = "preview"))]
    pub const SERVER: &str = r"resources\inference\Hearthscale Server.exe";
    pub const STEPS: &[crate::Card] = &[];
}

#[cfg(feature = "server")]
mod product {
    #[cfg(not(feature = "preview"))]
    pub const MANIFEST: &str = if cfg!(target_arch = "aarch64") {
        "server-arm64.yml"
    } else {
        "server.yml"
    };
    pub const NAME: &str = "Hearthscale Server";
    /// The folder under `%LOCALAPPDATA%` the window offers first: where
    /// Tauri's NSIS package installs per user when nothing names another.
    /// It is also the folder made for the program inside a folder the
    /// person picks.
    pub const FOLDER: &str = "Hearthscale Server";
    /// The executable inside the install folder: the crate's name.
    pub const PROGRAM: &str = "hearthscale-server.exe";
    /// The Server is the program itself.
    #[cfg(not(feature = "preview"))]
    pub const SERVER: &str = "hearthscale-server.exe";
    pub const STEPS: &[crate::Card] = &[crate::Card {
        title: "What the machine lends",
        text: "This computer lends its models and its compute, reachable only by a device approved in the window this download installs.",
    }];
}

/// The release origin, and the loopback origin
/// `tools/release/mock-update-server.mjs` serves a release tree on.
#[cfg(not(feature = "preview"))]
const FEED: &str = "https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/";
#[cfg(not(feature = "preview"))]
const MOCK_FEED: &str = "http://127.0.0.1:7284/";

#[cfg(not(feature = "preview"))]
fn feed() -> &'static str {
    if std::env::var("HEARTHSCALE_MOCK_UPDATES").as_deref() == Ok("1") {
        MOCK_FEED
    } else {
        FEED
    }
}

/// What the window draws.
#[derive(Clone, serde::Serialize)]
#[serde(tag = "stage", rename_all = "camelCase")]
enum Step {
    /// No run has started: the window is on the folder card.
    Ready,
    Resolving,
    Downloading {
        received: u64,
        total: u64,
    },
    Verifying,
    /// The package running, then Microsoft's Visual C++ runtime fetched
    /// and installed where this computer lacks part of it.
    Installing {
        fetch: Option<Fetch>,
    },
    /// The Server starting and fetching this machine's default engines,
    /// and the Visual C++ runtime repaired where the text engine's
    /// libraries did not load.
    Preparing {
        fetch: Option<Fetch>,
    },
    Surveying,
    /// The window's turn: the offer waits for its answer.
    Offering {
        offer: setup::Offer,
    },
    /// The Server moving the models on disk into the folder the window
    /// chose: the bytes moved of the total.
    Moving {
        moved: u64,
        total: u64,
    },
    Pack {
        pack: setup::Pack,
        received: u64,
        total: u64,
        /// Why a pack that landed stays unselected.
        note: Option<String>,
    },
    Pulling {
        models: Vec<setup::Pull>,
    },
    /// The Server fetching the other families' runtimes, which went on
    /// behind the offer.
    Runtimes {
        fetch: Option<Fetch>,
    },
    Starting,
    /// The run stopped: the sentence that names why, the stage it was at,
    /// and whether starting again could end differently.
    Failed {
        message: String,
        at: &'static str,
        retry: bool,
    },
}

impl Step {
    /// The stage's name as the window reads it.
    fn name(&self) -> &'static str {
        match self {
            Step::Ready => "ready",
            Step::Resolving => "resolving",
            Step::Downloading { .. } => "downloading",
            Step::Verifying => "verifying",
            Step::Installing { .. } => "installing",
            Step::Preparing { .. } => "preparing",
            Step::Surveying => "surveying",
            Step::Offering { .. } => "offering",
            Step::Moving { .. } => "moving",
            Step::Pack { .. } => "pack",
            Step::Pulling { .. } => "pulling",
            Step::Runtimes { .. } => "runtimes",
            Step::Starting => "starting",
            Step::Failed { at, .. } => at,
        }
    }
}

/// The step the run has reached. WebView2 reloads the page when it resumes
/// a window it suspended, so the window asks where the run is rather than
/// remembering, and a reload never starts a second one.
static STEP: Mutex<Step> = Mutex::new(Step::Ready);

fn show(app: &AppHandle, step: Step) {
    *STEP.lock().expect("the step is readable") = step.clone();
    let _ = app.emit("step", step);
}

#[tauri::command]
fn step() -> Step {
    STEP.lock().expect("the step is readable").clone()
}

/// What this build installs, in the words the window shows, and the folder
/// it offers before the run.
#[derive(serde::Serialize)]
struct Product {
    name: &'static str,
    directory: String,
    steps: &'static [Card],
}

#[tauri::command]
fn product() -> Product {
    let local = std::env::var("LOCALAPPDATA")
        .expect("a Windows account has a local application data folder");
    Product {
        name: product::NAME,
        directory: install_folder(&Path::new(&local).join(product::FOLDER))
            .to_string_lossy()
            .into_owned(),
        steps: product::STEPS,
    }
}

/// Whether a run may own the folder: it does not exist yet, or it is no
/// drive's root and is empty or holds this product's program. The
/// uninstaller removes its folder whole.
fn ours(folder: &Path) -> bool {
    !folder.exists()
        || (folder.parent().is_some()
            && (folder.join(product::PROGRAM).is_file()
                || std::fs::read_dir(folder).is_ok_and(|mut entries| entries.next().is_none())))
}

/// The folder a run installs into for a folder the person names: that
/// folder where a run may own it, else the product's own folder inside it.
fn install_folder(named: &Path) -> PathBuf {
    if ours(named) {
        named.to_path_buf()
    } else {
        named.join(
            Path::new(product::FOLDER)
                .file_name()
                .expect("the product folder has a name"),
        )
    }
}

/// Opens the system folder dialog over the window, starting at the folder
/// the row holds or the nearest one above it that exists, and answers the
/// folder taken, or nothing if the dialog was dismissed.
fn pick_folder(window: &tauri::Window, title: String, current: String) -> Option<PathBuf> {
    let mut start = PathBuf::from(current);
    while !start.is_dir() && start.pop() {}
    rfd::FileDialog::new()
        .set_title(title)
        .set_directory(start)
        .set_parent(window)
        .pick_folder()
}

/// The folder a run installs into for the one the folder dialog takes.
#[tauri::command]
fn pick_directory(window: tauri::Window, current: String) -> Option<String> {
    pick_folder(&window, format!("Install {} to", product::NAME), current)
        .map(|path| install_folder(&path).to_string_lossy().into_owned())
}

/// A folder the models may go into, and the space free on its drive, in
/// bytes.
#[derive(serde::Serialize)]
struct ModelsPlace {
    path: String,
    free: u64,
}

/// The folder the folder dialog takes for the models, with its drive's
/// free space.
#[tauri::command]
fn pick_models_folder(
    window: tauri::Window,
    current: String,
) -> Result<Option<ModelsPlace>, String> {
    let Some(path) = pick_folder(&window, "Keep the models in".to_string(), current) else {
        return Ok(None);
    };
    let free = report::free_bytes(&path).map_err(|e| {
        format!(
            "The free space of {} could not be read. {e} Choose another folder.",
            path.display()
        )
    })?;
    Ok(Some(ModelsPlace {
        path: path.to_string_lossy().into_owned(),
        free,
    }))
}

/// Why a run cannot install into the folder, where it cannot: it holds
/// files of another program, or a file written into it, with each folder
/// missing on the way, cannot be. What the check made is removed again.
#[tauri::command]
fn check_directory(directory: String) -> Option<String> {
    let folder = Path::new(&directory);
    if !ours(folder) {
        return Some(format!(
            "{} holds other files, and uninstalling {} removes the whole folder. Choose another folder.",
            folder.display(),
            product::NAME
        ));
    }
    let made = folder.ancestors().take_while(|a| !a.exists()).last();
    let probe = folder.join(".hearthscale-setup");
    let written = std::fs::create_dir_all(folder)
        .and_then(|()| std::fs::write(&probe, b""))
        .and_then(|()| std::fs::remove_file(&probe));
    if let Some(made) = made {
        let _ = std::fs::remove_dir_all(made);
    }
    written.err().map(|e| {
        format!(
            "Setup cannot write to {}: {e} Choose another folder.",
            folder.display()
        )
    })
}

static RUNNING: AtomicBool = AtomicBool::new(false);

/// The package phase is done in this process: a run started again picks
/// up at the set-up.
#[cfg(not(feature = "preview"))]
static INSTALLED: AtomicBool = AtomicBool::new(false);

/// The Server the set-up holds, kept across a run started again.
#[cfg(not(feature = "preview"))]
static DAEMON: Mutex<Option<Arc<setup::Daemon>>> = Mutex::new(None);

/// The release the feed named, once its manifest is read.
static RELEASE: Mutex<Option<String>> = Mutex::new(None);

/// The window's answer to the offer: the ids of the models wanted, which
/// may be none, and the folder the models go into. The pack is never a
/// question.
struct Answer {
    models: Vec<String>,
    folder: String,
}

/// A publisher's picture from the Server the set-up holds; none where it knows
/// none or holds no Server yet.
#[tauri::command(async)]
fn publisher_picture(owner: String) -> Option<String> {
    #[cfg(not(feature = "preview"))]
    {
        let daemon = DAEMON.lock().unwrap().clone()?;
        daemon.picture(&owner)
    }
    #[cfg(feature = "preview")]
    {
        let _ = owner;
        None
    }
}

/// Where the run waits for the window's answer to the offer.
static ANSWER: Mutex<Option<Sender<Answer>>> = Mutex::new(None);

#[tauri::command(async)]
fn accept(models: Vec<String>, models_folder: String) -> Result<(), String> {
    #[cfg(not(feature = "preview"))]
    {
        let Step::Offering { offer } = step() else {
            return Err("Setup is not waiting for a selection.".to_string());
        };
        let daemon = DAEMON
            .lock()
            .unwrap()
            .clone()
            .ok_or("The setup Server is unavailable.")?;
        daemon
            .post(
                "/local/models/folder/check",
                serde_json::json!({
                    "path": models_folder,
                    "models": models,
                    "runtime": offer.pack.as_ref().map(|pack| &pack.selection),
                }),
            )
            .map_err(|failure| failure.message)?;
    }
    if let Some(answer) = ANSWER.lock().expect("the answer is reachable").take() {
        let _ = answer.send(Answer {
            models,
            folder: models_folder,
        });
    }
    Ok(())
}

/// Starts the run into the folder the window names: the folder card's
/// forward press starts one, and the window's Retry starts another. A call
/// made while a run is in flight is ignored.
#[tauri::command]
fn begin(app: AppHandle, directory: String) {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        if let Err(fail) = run(&app, Path::new(&directory)) {
            let at = step().name();
            show(
                &app,
                Step::Failed {
                    message: fail.message,
                    at,
                    retry: fail.retry,
                },
            );
        }
        RUNNING.store(false, Ordering::SeqCst);
    });
}

fn failure_report() -> Result<report::Report, String> {
    let Step::Failed { message, at, .. } = step() else {
        return Err("Setup has no failure to report.".to_string());
    };
    let release = RELEASE.lock().expect("the release is readable").clone();
    Ok(report::collect(at, &message, release, held_engines()))
}

/// The held Server's runtimes, where it answers.
#[cfg(not(feature = "preview"))]
fn held_engines() -> Option<serde_json::Value> {
    let daemon = DAEMON.lock().expect("the daemon is reachable").clone()?;
    daemon.get("/local/engines").ok()
}

/// A rehearsal holds no Server.
#[cfg(feature = "preview")]
fn held_engines() -> Option<serde_json::Value> {
    None
}

/// Sends the report of the failure the window shows. The press that calls
/// it is the person's consent, and its tooltip says what it sends.
#[tauri::command(async)]
fn send_report() -> Result<(), String> {
    report::send(&failure_report()?)
}

/// The report of the failure the window shows, as lines a person can
/// read.
#[tauri::command(async)]
fn report_lines() -> Result<String, String> {
    Ok(report::lines(&failure_report()?))
}

/// Blocks until the window answers the offer, and answers the offer's
/// models it chose and the folder they go into. A device that already holds
/// a chat model is asked nothing.
fn ask(app: &AppHandle, offer: &setup::Offer) -> Result<(Vec<setup::Model>, String), Fail> {
    if setup::holds_chat_model(offer) {
        return Ok((Vec::new(), offer.models_folder.clone()));
    }
    let (sender, receiver) = std::sync::mpsc::channel();
    *ANSWER.lock().expect("the answer is reachable") = Some(sender);
    show(
        app,
        Step::Offering {
            offer: offer.clone(),
        },
    );
    let answer = receiver.recv().map_err(|_| Fail {
        message: "The window went away before answering.".to_string(),
        retry: true,
    })?;
    let models = offer
        .models
        .iter()
        .filter(|row| {
            row["id"]
                .as_str()
                .is_some_and(|id| answer.models.iter().any(|chosen| chosen == id))
        })
        .map(setup::model_of)
        .collect::<Result<Vec<_>, Fail>>()?;
    Ok((models, answer.folder))
}

/// A rehearsal of the run, for working on the window: every step on a
/// clock, with nothing downloaded, moved or installed, and an offer as a
/// machine with an NVIDIA card would get, its models in the Server's
/// folder on this computer's drive. Another folder chosen rehearses a
/// move. It ends in a failure whose Retry
/// replays it, so every card can be reached again without restarting the
/// program.
#[cfg(feature = "preview")]
fn run(app: &AppHandle, _directory: &Path) -> Result<(), Fail> {
    use serde_json::json;
    use setup::{Device, Offer, Pack, Pull};
    use std::thread::sleep;
    use std::time::Duration;
    let pause = |ms: u64| sleep(Duration::from_millis(ms));

    show(app, Step::Resolving);
    pause(1500);
    let total = 96_400_000;
    for n in 0..=60 {
        show(
            app,
            Step::Downloading {
                received: total * n / 60,
                total,
            },
        );
        pause(100);
    }
    show(app, Step::Verifying);
    pause(1200);
    show(app, Step::Installing { fetch: None });
    pause(2000);
    let redist = 25_485_632;
    for n in 0..=20 {
        show(
            app,
            Step::Installing {
                fetch: Some(Fetch {
                    name: vc_runtime::NAME.to_string(),
                    received: redist * n / 20,
                    total: redist,
                }),
            },
        );
        pause(100);
    }
    pause(1500);
    show(app, Step::Preparing { fetch: None });
    pause(1200);
    let engine = 35_227_898;
    for n in 0..=25 {
        show(
            app,
            Step::Preparing {
                fetch: Some(Fetch {
                    name: "llama.cpp".to_string(),
                    received: engine * n / 25,
                    total: engine,
                }),
            },
        );
        pause(100);
    }
    show(app, Step::Preparing { fetch: None });
    pause(1000);
    show(app, Step::Surveying);
    pause(1500);

    let local = std::env::var("LOCALAPPDATA")
        .expect("a Windows account has a local application data folder");
    let models_folder = Path::new(&local)
        .join(r"Hearthscale\inference\models")
        .to_string_lossy()
        .into_owned();
    let models_free = report::free_bytes(Path::new(&models_folder)).map_err(|e| Fail {
        message: format!("The free space of {models_folder} could not be read. {e}"),
        retry: true,
    })?;
    let offer = Offer {
        devices: vec![Device {
            name: "NVIDIA GeForce RTX 3080".to_string(),
            total_mib: 10267,
        }],
        memory_mib: 32_768,
        pack: Some(Pack {
            name: "llama.cpp-win32-x64-cuda-12.4".to_string(),
            selection: "llama.cpp-win32-x64-cuda-12.4@b11981".to_string(),
            framework: "CUDA".to_string(),
            make: "NVIDIA".to_string(),
            bytes: 671_207_450,
        }),
        models: [
            ("preview/big", "Big text model", 6_600_000_000u64),
            ("preview/small", "Small text model", 2_700_000_000),
            ("preview/image", "Image model", 6_700_000_000),
        ]
        .into_iter()
        .map(|(id, label, bytes)| {
            json!({
                "id": id,
                "label": label,
                "identity": { "publisher": "preview", "repository": null },
                "sizeBytes": bytes,
                "state": "absent",
                "license": (id == "preview/big")
                    .then(|| json!({ "name": "CC BY-NC 4.0", "commercial": false })),
            })
        })
        .collect(),
        recommendations: json!({
            "firstInstall": [
                { "role": "chat", "id": "preview/big", "ticked": true },
                { "role": "utility", "id": "preview/small", "ticked": true },
                { "role": "image", "id": "preview/image", "ticked": false },
            ],
        }),
        models_folder,
        models_free,
    };
    let (chosen, folder) = ask(app, &offer)?;

    if folder != offer.models_folder {
        let total = 9_740_000_000;
        for n in 0..=30 {
            show(
                app,
                Step::Moving {
                    moved: total * n / 30,
                    total,
                },
            );
            pause(100);
        }
    }

    let pack = offer.pack.clone().expect("the rehearsal offers a pack");
    for n in 0..=40 {
        show(
            app,
            Step::Pack {
                pack: pack.clone(),
                received: pack.bytes * n / 40,
                total: pack.bytes,
                note: None,
            },
        );
        pause(100);
    }
    if !chosen.is_empty() {
        let mut pulls: Vec<Pull> = setup::pulls_before(&chosen);
        for n in 0..=60u64 {
            for (i, pull) in pulls.iter_mut().enumerate() {
                let pace = 60 - 15 * i as u64;
                let received = (pull.bytes * n / pace).min(pull.bytes);
                pull.received = received;
                pull.state = if received >= pull.bytes {
                    "present"
                } else if n > 2 {
                    "downloading"
                } else {
                    "waiting"
                }
                .to_string();
            }
            show(
                app,
                Step::Pulling {
                    models: pulls.clone(),
                },
            );
            pause(120);
        }
    }
    let runtime = 48_213_504;
    for n in 0..=10 {
        show(
            app,
            Step::Runtimes {
                fetch: Some(Fetch {
                    name: "audio.cpp".to_string(),
                    received: runtime * n / 10,
                    total: runtime,
                }),
            },
        );
        pause(100);
    }
    show(app, Step::Starting);
    pause(3000);
    Err(Fail {
        message: "This is a rehearsal: nothing was downloaded or installed. Retry replays it."
            .to_string(),
        retry: true,
    })
}

#[cfg(not(feature = "preview"))]
fn run(app: &AppHandle, directory: &Path) -> Result<(), Fail> {
    if !INSTALLED.load(Ordering::SeqCst) {
        install_package(app, directory)?;
        INSTALLED.store(true, Ordering::SeqCst);
    }
    set_up(app, directory)
}

#[cfg(not(feature = "preview"))]
fn install_package(app: &AppHandle, directory: &Path) -> Result<(), Fail> {
    let origin = feed();
    show(app, Step::Resolving);
    let payload = feed::manifest(origin, product::MANIFEST).map_err(|e| Fail {
        message: format!("The {} release could not be reached. {e}", product::NAME),
        retry: true,
    })?;
    *RELEASE.lock().expect("the release is readable") = Some(payload.version.clone());

    let downloads = std::env::temp_dir().join("Hearthscale Setup");
    std::fs::create_dir_all(&downloads).map_err(|e| Fail {
        message: format!("{} cannot be written to. {e}", downloads.display()),
        retry: false,
    })?;
    let file = downloads.join(&payload.name);

    show(
        app,
        Step::Downloading {
            received: 0,
            total: payload.size,
        },
    );
    let digest = feed::download(origin, &payload, &file, |received| {
        show(
            app,
            Step::Downloading {
                received,
                total: payload.size,
            },
        );
    })
    .map_err(|e| Fail {
        message: format!("The download stopped: {e}. Retry continues it."),
        retry: true,
    })?;

    show(app, Step::Verifying);
    if digest != payload.sha512 {
        let _ = std::fs::remove_file(&file);
        return Err(Fail {
            message: format!(
                "{} did not match the checksum the release publishes, so it was deleted. Nothing was installed.",
                payload.name
            ),
            retry: true,
        });
    }

    show(app, Step::Installing { fetch: None });
    handover::install(&file, directory).map_err(|e| Fail {
        message: format!("{} could not be installed. {e}", payload.name),
        retry: true,
    })
}

#[cfg(not(feature = "preview"))]
fn hold(directory: &Path) -> Result<Arc<setup::Daemon>, Fail> {
    let started = Arc::new(setup::start(&directory.join(product::SERVER))?);
    *DAEMON.lock().expect("the daemon is reachable") = Some(started.clone());
    Ok(started)
}

#[cfg(not(feature = "preview"))]
fn release(daemon: &setup::Daemon) {
    daemon.stop();
    *DAEMON.lock().expect("the daemon is reachable") = None;
}

/// Installs or repairs Microsoft's Visual C++ runtime, showing its
/// download and its run as the fetch of the step `at` makes, and answers
/// whether Windows replaces some of its files only when it restarts.
#[cfg(not(feature = "preview"))]
fn visual_cpp(app: &AppHandle, at: impl Fn(Option<Fetch>) -> Step) -> Result<bool, Fail> {
    let window = app
        .get_webview_window("main")
        .and_then(|w| w.hwnd().ok())
        .map_or(0, |hwnd| hwnd.0 as isize);
    vc_runtime::install(window, |received, total| {
        show(
            app,
            at(Some(Fetch {
                name: vc_runtime::NAME.to_string(),
                received,
                total,
            })),
        )
    })
}

#[cfg(not(feature = "preview"))]
fn set_up(app: &AppHandle, directory: &Path) -> Result<(), Fail> {
    if vc_runtime::missing().is_some() {
        show(app, Step::Installing { fetch: None });
        visual_cpp(app, |fetch| Step::Installing { fetch })?;
    }
    show(app, Step::Preparing { fetch: None });
    // A Server a run before this one started is still up: it fetched its
    // defaults once, so the downloads that failed are asked for again.
    let earlier = DAEMON
        .lock()
        .expect("the daemon is reachable")
        .clone()
        .filter(|d| d.alive());
    let mut daemon = match earlier {
        Some(daemon) => {
            setup::refetch(&daemon)?;
            daemon
        }
        None => hold(directory)?,
    };
    // A text engine whose libraries did not load gets one repair of the
    // Visual C++ runtime and a Server started again, which surveys it anew.
    let mut repaired = false;
    loop {
        match setup::wait_engines(&daemon, |fetch| show(app, Step::Preparing { fetch }))? {
            setup::Engines::Ready => break,
            setup::Engines::MissingLibraries(_) if !repaired => {
                if visual_cpp(app, |fetch| Step::Preparing { fetch })? {
                    return Err(setup::never(vc_runtime::RESTART.to_string()));
                }
                show(app, Step::Preparing { fetch: None });
                release(&daemon);
                daemon = hold(directory)?;
                setup::restore_defaults(&daemon, |fetch| show(app, Step::Preparing { fetch }))?;
                repaired = true;
            }
            setup::Engines::MissingLibraries(reason) => {
                return Err(setup::never(format!(
                    "The text engine, llama.cpp, cannot run on this computer: {reason}."
                )))
            }
        }
    }

    show(app, Step::Surveying);
    let offer = setup::survey(&daemon)?;
    let (chosen, folder) = ask(app, &offer)?;

    if folder != offer.models_folder {
        show(app, Step::Moving { moved: 0, total: 0 });
        setup::move_models(&daemon, &folder, |moved, total| {
            show(app, Step::Moving { moved, total })
        })?;
    }
    if let Some(pack) = &offer.pack {
        show(
            app,
            Step::Pack {
                pack: pack.clone(),
                received: 0,
                total: pack.bytes,
                note: None,
            },
        );
        let note = setup::install_pack(&daemon, pack, |received, total| {
            show(
                app,
                Step::Pack {
                    pack: pack.clone(),
                    received,
                    total,
                    note: None,
                },
            )
        })?;
        show(
            app,
            Step::Pack {
                pack: pack.clone(),
                received: pack.bytes,
                total: pack.bytes,
                note,
            },
        );
    }
    if !chosen.is_empty() {
        show(
            app,
            Step::Pulling {
                models: setup::pulls_before(&chosen),
            },
        );
        setup::pull_models(&daemon, &chosen, |models| {
            show(app, Step::Pulling { models })
        })?;
    }
    setup::wait_runtimes(&daemon, |fetch| show(app, Step::Runtimes { fetch }))?;

    show(app, Step::Starting);
    release(&daemon);
    handover::hand_over(&directory.join(product::PROGRAM)).map_err(|e| Fail {
        message: format!("{} was installed but did not start. {e}", product::NAME),
        retry: true,
    })?;

    app.exit(0);
    Ok(())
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

    tauri::Builder::default()
        // Two Setups would share one download folder and one Server: a
        // second start brings the first window forward and ends.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![
            begin,
            accept,
            step,
            product,
            pick_directory,
            pick_models_folder,
            check_directory,
            send_report,
            report_lines,
            publisher_picture
        ])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                window.set_title(&format!("Install {}", product::NAME))?;
                // The taskbar reads the live window icon, and the one the
                // build embeds is the .ico's first entry, 16 pixels wide:
                // the 256 pixel mark keeps it sharp at every size.
                window.set_icon(tauri::image::Image::from_bytes(include_bytes!(
                    "../icons/icon-win-256.png"
                ))?)?;
            }
            Ok(())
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
