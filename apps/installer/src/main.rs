//! The Windows installer surface: our own window, with the packaged
//! program as its payload. The window takes the install folder first; then
//! the run reads the release manifest, downloads the payload with progress
//! on the window, checks its digest, runs it silently into that folder,
//! starts the program it installed and holds the window until that
//! program's first window is up.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(not(feature = "preview"))]
mod feed;
#[cfg(not(feature = "preview"))]
mod handover;
mod webview2;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};
use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};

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
    pub const MANIFEST: &str = "latest.yml";
    pub const NAME: &str = "Hearthscale";
    /// The folder under `%LOCALAPPDATA%` the window offers first: where
    /// electron-builder's package installs per user when nothing names
    /// another.
    pub const FOLDER: &str = r"Programs\Hearthscale";
    /// The executable inside the install folder.
    #[cfg(not(feature = "preview"))]
    pub const PROGRAM: &str = "Hearthscale.exe";
    pub const STEPS: &[crate::Card] = &[];
}

#[cfg(feature = "server")]
mod product {
    #[cfg(not(feature = "preview"))]
    pub const MANIFEST: &str = "server.yml";
    pub const NAME: &str = "Hearthscale Server";
    /// The folder under `%LOCALAPPDATA%` the window offers first: where
    /// Tauri's NSIS package installs per user when nothing names another.
    pub const FOLDER: &str = "Hearthscale Server";
    /// The executable inside the install folder: the crate's name.
    #[cfg(not(feature = "preview"))]
    pub const PROGRAM: &str = "hearthscale-server.exe";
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
    Installing,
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
            Step::Installing => "installing",
            Step::Starting => "starting",
            Step::Failed { at, .. } => at,
        }
    }
}

/// The end of a run the window names: the sentence it shows, and whether
/// starting again could end differently.
struct Fail {
    message: String,
    /// A damaged payload arrives damaged again; a broken connection does not.
    retry: bool,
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
        directory: std::path::Path::new(&local)
            .join(product::FOLDER)
            .to_string_lossy()
            .into_owned(),
        steps: product::STEPS,
    }
}

/// Opens the system folder dialog over the window, starting at the folder
/// the field holds or the nearest one above it that exists, and answers
/// the folder taken, or nothing if the dialog was dismissed.
#[tauri::command]
fn pick_directory(window: tauri::Window, current: String) -> Option<String> {
    let mut start = std::path::PathBuf::from(current);
    while !start.is_dir() && start.pop() {}
    rfd::FileDialog::new()
        .set_title(format!("Install {} to", product::NAME))
        .set_directory(start)
        .set_parent(&window)
        .pick_folder()
        .map(|path| path.to_string_lossy().into_owned())
}

static RUNNING: AtomicBool = AtomicBool::new(false);

/// Starts the run into the folder the window names: the folder card's
/// forward press starts one, and the window's Retry starts another. A call
/// made while a run is in flight is ignored.
#[tauri::command]
fn begin(app: AppHandle, directory: String) {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        if let Err(fail) = run(&app, std::path::Path::new(&directory)) {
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

/// A rehearsal of the run, for working on the window: every step on a
/// clock, with nothing read, downloaded or installed. It ends in a failure
/// whose Retry replays it, so every card can be reached again without
/// restarting the program.
#[cfg(feature = "preview")]
fn run(app: &AppHandle, _directory: &std::path::Path) -> Result<(), Fail> {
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
        pause(150);
    }
    show(app, Step::Verifying);
    pause(1500);
    show(app, Step::Installing);
    pause(2500);
    show(app, Step::Starting);
    pause(3000);
    Err(Fail {
        message: "This is a rehearsal: nothing was downloaded or installed. Retry replays it."
            .to_string(),
        retry: true,
    })
}

#[cfg(not(feature = "preview"))]
fn run(app: &AppHandle, directory: &std::path::Path) -> Result<(), Fail> {
    let origin = feed();
    show(app, Step::Resolving);
    let payload = feed::manifest(origin, product::MANIFEST).map_err(|e| Fail {
        message: format!("The {} release could not be reached. {e}", product::NAME),
        retry: true,
    })?;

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
        message: format!("The download stopped. {e}"),
        retry: true,
    })?;

    show(app, Step::Verifying);
    if digest != payload.sha512 {
        let _ = std::fs::remove_file(&file);
        return Err(Fail {
            message: format!(
                "{} is damaged: it does not match the checksum the release publishes. Nothing was installed.",
                payload.name
            ),
            retry: false,
        });
    }

    show(app, Step::Installing);
    handover::install(&file, directory).map_err(|e| Fail {
        message: format!("{} could not be installed. {e}", payload.name),
        retry: true,
    })?;

    show(app, Step::Starting);
    let program = directory.join(product::PROGRAM);
    handover::hand_over(&program).map_err(|e| Fail {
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
        .invoke_handler(tauri::generate_handler![
            begin,
            step,
            product,
            pick_directory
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
