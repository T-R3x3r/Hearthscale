//! The Windows installer surface: our own window, with the packaged
//! program as its payload. It reads the release manifest, downloads the
//! payload with progress on the window, checks its digest, runs it
//! silently, starts the program it installed and holds the window until
//! that program's first window is up.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod feed;
mod handover;
mod webview2;

use std::path::PathBuf;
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
    pub const MANIFEST: &str = "latest.yml";
    pub const NAME: &str = "Hearthscale";
    /// Where electron-builder's package installs per user, under
    /// `%LOCALAPPDATA%`.
    pub const PROGRAM: &str = r"Programs\Hearthscale\Hearthscale.exe";
    pub const STEPS: &[crate::Card] = &[crate::Card {
        title: "Where it installs",
        text: r"Hearthscale installs to %LOCALAPPDATA%\Programs\Hearthscale. Its models, conversations and settings stay in %LOCALAPPDATA%\Hearthscale.",
    }];
}

#[cfg(feature = "server")]
mod product {
    pub const MANIFEST: &str = "server.yml";
    pub const NAME: &str = "Hearthscale Server";
    /// Where Tauri's NSIS package installs per user, under `%LOCALAPPDATA%`:
    /// the product name is the folder, the crate's name is the executable.
    pub const PROGRAM: &str = r"Hearthscale Server\hearthscale-server.exe";
    pub const STEPS: &[crate::Card] = &[
        crate::Card {
            title: "Where it installs",
            text: r"Hearthscale Server installs to %LOCALAPPDATA%\Hearthscale Server. Its models and settings stay in %LOCALAPPDATA%\Hearthscale\inference.",
        },
        crate::Card {
            title: "What the machine lends",
            text: "This computer lends its models and its compute, reachable only by a device approved in the window this download installs.",
        },
    ];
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

/// What the window draws.
#[derive(Clone, serde::Serialize)]
#[serde(tag = "stage", rename_all = "camelCase")]
enum Step {
    Resolving,
    Downloading { received: u64, total: u64 },
    Verifying,
    Installing,
    Starting,
    Failed { message: String, retry: bool },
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
static STEP: Mutex<Step> = Mutex::new(Step::Resolving);

fn show(app: &AppHandle, step: Step) {
    *STEP.lock().expect("the step is readable") = step.clone();
    let _ = app.emit("step", step);
}

#[tauri::command]
fn step() -> Step {
    STEP.lock().expect("the step is readable").clone()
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

static RUNNING: AtomicBool = AtomicBool::new(false);

/// Starts the run: the program starts one as it opens, and the window's
/// Retry starts another. A call made while a run is in flight is ignored.
#[tauri::command]
fn begin(app: AppHandle) {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        if let Err(fail) = run(&app) {
            show(
                &app,
                Step::Failed {
                    message: fail.message,
                    retry: fail.retry,
                },
            );
        }
        RUNNING.store(false, Ordering::SeqCst);
    });
}

fn run(app: &AppHandle) -> Result<(), Fail> {
    let origin = feed();
    show(app, Step::Resolving);
    let payload = feed::manifest(origin, product::MANIFEST).map_err(|e| Fail {
        message: format!("The {} release could not be reached. {e}", product::NAME),
        retry: true,
    })?;

    let directory = std::env::temp_dir().join("Hearthscale Setup");
    std::fs::create_dir_all(&directory).map_err(|e| Fail {
        message: format!("{} cannot be written to. {e}", directory.display()),
        retry: false,
    })?;
    let file = directory.join(&payload.name);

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
    handover::install(&file).map_err(|e| Fail {
        message: format!("{} could not be installed. {e}", payload.name),
        retry: true,
    })?;

    show(app, Step::Starting);
    let program = PathBuf::from(std::env::var("LOCALAPPDATA").map_err(|e| Fail {
        message: format!("This account has no local application data folder. {e}"),
        retry: false,
    })?)
    .join(product::PROGRAM);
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
        .invoke_handler(tauri::generate_handler![begin, step, product])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                window.set_title(&format!("Install {}", product::NAME))?;
            }
            begin(app.handle().clone());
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
