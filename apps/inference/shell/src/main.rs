//! The Server dashboard and tray. Closing the window hides it; shutting
//! down inference leaves the dashboard available to start it again. The
//! desktop owns a hidden `--no-tray` shell through its stdin pipe.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use hearthd::contract::{CatalogModelState, ModelCatalog};
use hearthd::events::LocalEvent;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager};

mod lifecycle;
mod update;

const TRAY_ID: &str = "hearthscale";

/// When the pointer last touched the tray icon. Replacing the menu closes
/// the one a user is reading and leaves the item under the pointer inert,
/// and Windows raises no event for a menu that closes, so the rebuild
/// stands back for a while after any tray interaction.
static TRAY_TOUCHED: Mutex<Option<Instant>> = Mutex::new(None);
const TRAY_QUIET: Duration = Duration::from_secs(15);
const OPEN_LABEL: &str = "Open Hearthscale Server";
const QUIT_LABEL: &str = "Quit Hearthscale Server";

const RAISE_SPACING: Duration = Duration::from_secs(60);

/// The install's bearer token, for the dashboard's requests to the daemon
/// this process embeds.
#[tauri::command]
fn inference_token() -> Result<String, String> {
    hearthd::token::token().map_err(|e| e.to_string())
}

/// Where the window was asked to open.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "lowercase")]
enum Shown {
    Model(String),
    Runtime,
    Explore {
        task: String,
        languages: Vec<String>,
        recommended: Vec<Recommended>,
    },
    Repository {
        repo: String,
        file: Option<String>,
    },
    Requests,
}

/// A model the app that opened Explore recommends, with the word beside it.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
struct Recommended {
    repo: String,
    word: String,
}

/// What the window was last asked to show, until the dashboard takes it.
struct ShownTarget(Mutex<Option<Shown>>);

/// What a launch's arguments ask the window to show: the model after
/// `--model`, the task after `--explore` with the languages after `--languages` and
/// the models after `--recommended`, the Hugging Face repository after `--repo`
/// with the file after `--file`, or the Runtime page with `--runtime`.
fn shown_arg(args: &[String]) -> Option<Shown> {
    let after = |flag: &str| {
        let at = args.iter().position(|a| a == flag)?;
        args.get(at + 1).cloned()
    };
    after("--model")
        .map(Shown::Model)
        .or_else(|| {
            after("--explore").map(|task| Shown::Explore {
                task,
                languages: after("--languages")
                    .map(|codes| codes.split(',').map(str::to_owned).collect())
                    .unwrap_or_default(),
                recommended: after("--recommended")
                    .and_then(|models| serde_json::from_str(&models).ok())
                    .unwrap_or_default(),
            })
        })
        .or_else(|| {
            after("--repo").map(|repo| Shown::Repository {
                repo,
                file: after("--file"),
            })
        })
        .or_else(|| {
            args.iter()
                .any(|a| a == "--runtime")
                .then_some(Shown::Runtime)
        })
}

/// Hands the dashboard what the window was last asked to show, once.
#[tauri::command]
fn take_shown(shown: tauri::State<ShownTarget>) -> Option<Shown> {
    shown.0.lock().unwrap().take()
}

/// Shows the window at a target, and tells the dashboard to take it.
fn show_at(app: &AppHandle, shown: Shown) {
    *app.state::<ShownTarget>().0.lock().unwrap() = Some(shown);
    let _ = app.emit("show", ());
    show_window(app);
}

#[tauri::command]
fn pick_model_file(window: tauri::Window, projector: bool) -> Option<String> {
    rfd::FileDialog::new()
        .set_title(if projector {
            "Choose a vision projector"
        } else {
            "Choose a GGUF model"
        })
        .add_filter("GGUF files", &["gguf"])
        .set_parent(&window)
        .pick_file()
        .map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
fn pick_models_folder(window: tauri::Window) -> Option<String> {
    rfd::FileDialog::new()
        .set_title("Choose a folder for the models")
        .set_directory(hearthd::paths::models_dir())
        .set_parent(&window)
        .pick_folder()
        .map(|path| path.to_string_lossy().into_owned())
}

fn main() {
    if std::env::args_os()
        .nth(1)
        .is_some_and(|first| first == hearthd::transcribe_host::COMMAND)
    {
        std::process::exit(hearthd::transcribe_host::main());
    }
    // On a Wayland desktop the client names a window in front only through
    // XWayland, so the window opens there and the client keeps an app's keys
    // out of the Server's requests.
    if cfg!(target_os = "linux")
        && std::env::var_os("WAYLAND_DISPLAY").is_some()
        && std::env::var_os("DISPLAY").is_some()
    {
        std::env::set_var("GDK_BACKEND", "x11");
    }
    if let Err(e) = hearthd::paths::ensure_dirs().and_then(|_| hearthd::log::init(false)) {
        rfd::MessageDialog::new()
            .set_title("Hearthscale Server")
            .set_description(format!("The data folder cannot be used:\n{e}"))
            .set_level(rfd::MessageLevel::Error)
            .show();
        return;
    }

    let args: Vec<String> = std::env::args().collect();
    let no_tray = args.iter().any(|a| a == "--no-tray");
    let show = args.iter().any(|a| a == "--show");
    let shown = if show { shown_arg(&args) } else { None };
    let start_stopped = args.iter().any(|a| a == "--start-stopped");
    let automatic = args.iter().any(|a| a == "--automatic");

    tauri::Builder::default()
        .manage(ShownTarget(Mutex::new(shown)))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // A start with `--no-tray` comes from a program that owns a
            // hidden Server; any other start opens the window, as a first
            // start does.
            let show = argv.iter().any(|a| a == "--show");
            if show || !argv.iter().any(|a| a == "--no-tray") {
                match shown_arg(&argv).filter(|_| show) {
                    Some(shown) => show_at(app, shown),
                    None => show_window(app),
                }
            }
            if argv.iter().any(|a| a == "--automatic") {
                if let Some(host) = app.try_state::<Arc<lifecycle::Lifecycle>>() {
                    let _ = host.start();
                }
            }
        }))
        .invoke_handler(tauri::generate_handler![
            inference_token,
            take_shown,
            keep_on_top,
            pick_model_file,
            pick_models_folder,
            lifecycle::server_status,
            lifecycle::start_server,
            lifecycle::shutdown_server,
            update::install_update
        ])
        .setup(move |app| {
            app.manage(lifecycle::Lifecycle::launch(
                app.handle().clone(),
                no_tray,
                automatic,
                !start_stopped,
            ));

            if !no_tray {
                let menu = Menu::with_items(
                    app,
                    &[
                        &MenuItem::with_id(app, "open", OPEN_LABEL, true, None::<&str>)?,
                        &MenuItem::with_id(app, "starting", "Starting…", false, None::<&str>)?,
                        &MenuItem::with_id(app, "quit", QUIT_LABEL, true, None::<&str>)?,
                    ],
                )?;
                TrayIconBuilder::with_id(TRAY_ID)
                    .icon(tauri::image::Image::from_bytes(include_bytes!(
                        "../icons/tray.png"
                    ))?)
                    .tooltip("Hearthscale Server")
                    .menu(&menu)
                    .on_menu_event(on_menu_event)
                    .on_tray_icon_event(|_, _| *TRAY_TOUCHED.lock().unwrap() = Some(Instant::now()))
                    .build(app)?;
            }
            if show || !no_tray {
                show_window(app.handle());
            } else {
                hide_window(app.handle());
            }

            // The taskbar reads the live window icon. icon-win-256.png is
            // the bare white mark on transparency — the Windows identity;
            // the tile PNGs paint a white squircle and serve macOS and Linux.
            if let Some(window) = app.get_webview_window("main") {
                window.set_icon(tauri::image::Image::from_bytes(include_bytes!(
                    "../icons/icon-win-256.png"
                ))?)?;
            }

            if !no_tray {
                tauri::async_runtime::spawn(refresh_tray(app.handle().clone()));
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window leaves the daemon serving; the tray owns
            // the real exit.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                hide_window(window.app_handle());
            }
        })
        .run(tauri::generate_context!())
        .expect("tauri runs");
}

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        // A minimized window takes focus without coming back, so the raise
        // is unminimize, show and focus in that order.
        let _ = window.unminimize();
        let _ = window.as_ref().show();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Hides the webview too: WebView2 keeps a hidden window's page drawing
/// and reading the daemon.
fn hide_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_always_on_top(false);
        let _ = window.hide();
        let _ = window.as_ref().hide();
    }
}

async fn raise_requests(app: AppHandle, state: hearthd::state::SharedState) {
    let mut rx = state.events.local.subscribe();
    let mut raised: Option<Instant> = None;
    loop {
        let event = match rx.recv().await {
            Ok(event) => event,
            Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
            Err(tokio::sync::broadcast::error::RecvError::Closed) => return,
        };
        let LocalEvent::PeerKnock { .. } = event else {
            continue;
        };
        if raised.is_some_and(|at| at.elapsed() < RAISE_SPACING) {
            continue;
        }
        raised = Some(Instant::now());
        show_at(&app, Shown::Requests);
    }
}

#[tauri::command]
fn keep_on_top(window: tauri::WebviewWindow, on: bool) -> Result<(), String> {
    window.set_always_on_top(on).map_err(|e| e.to_string())
}

fn on_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    match event.id.as_ref() {
        "open" => show_window(app),
        id if id.starts_with("runtime-update-") => show_at(app, Shown::Runtime),
        "quit" => {
            app.state::<Arc<lifecycle::Lifecycle>>().exit();
        }
        "copy-id" => {
            tauri::async_runtime::spawn(async {
                let id = hearthd::client::loopback("GET", "/local/host", serde_json::Value::Null)
                    .await
                    .ok()
                    .and_then(|host| host["endpointId"].as_str().map(String::from));
                if let Some(id) = id {
                    if let Ok(mut clipboard) = arboard::Clipboard::new() {
                        let _ = clipboard.set_text(id);
                    }
                }
            });
        }
        _ => {}
    }
}

/// Rebuild the tray menu from the catalogue and the runtime notices every
/// few seconds, and only where its text changed: replacing the menu a user
/// is reading closes it and leaves the item under the pointer inert. A
/// newer runtime build the person has not seen is a line that opens the
/// window's Runtime page. Menus touch the OS and must be built on the main
/// thread.
async fn refresh_tray(handle: AppHandle) {
    let mut shown: (Vec<String>, Vec<String>) = (Vec::new(), Vec::new());
    loop {
        tokio::time::sleep(Duration::from_secs(3)).await;
        let phase = handle.state::<Arc<lifecycle::Lifecycle>>().snapshot().phase;
        let running = phase == lifecycle::Phase::Running;
        let catalog = if running {
            hearthd::client::loopback("GET", "/control/models", serde_json::Value::Null)
                .await
                .ok()
                .and_then(|value| serde_json::from_value::<ModelCatalog>(value).ok())
        } else {
            None
        };
        let notices: Vec<String> = if running {
            hearthd::client::loopback("GET", "/local/engines/updates", serde_json::Value::Null)
                .await
                .ok()
                .and_then(|value| {
                    serde_json::from_value::<
                        std::collections::BTreeMap<String, hearthd::updates::RuntimeUpdate>,
                    >(value)
                    .ok()
                })
                .unwrap_or_default()
                .into_iter()
                .filter(|(_, update)| update.unseen)
                .map(|(kind, update)| format!("{kind} {} is available", update.build))
                .collect()
        } else {
            Vec::new()
        };
        let models = catalog.map(|catalog| catalog.models).unwrap_or_default();
        let mut lines: Vec<String> = models
            .iter()
            .map(|m| {
                let label = if m.role == "image" {
                    "on demand".to_string()
                } else {
                    state_label(
                        m.state,
                        m.progress.map(|p| (p.received_bytes, p.total_bytes)),
                    )
                };
                format!("{} — {label}", m.label)
            })
            .collect();
        if models.is_empty() {
            lines.push(
                match phase {
                    lifecycle::Phase::Starting => "Starting Server…",
                    lifecycle::Phase::Stopping => "Shutting down Server…",
                    lifecycle::Phase::Stopped => "Server is shut down",
                    lifecycle::Phase::Failed => "Server needs attention",
                    lifecycle::Phase::Running => "No models available",
                }
                .into(),
            );
        }
        let reading = TRAY_TOUCHED
            .lock()
            .unwrap()
            .is_some_and(|touched| touched.elapsed() < TRAY_QUIET);
        if reading || (&lines, &notices) == (&shown.0, &shown.1) {
            continue;
        }
        shown = (lines.clone(), notices.clone());
        let resident = models
            .iter()
            .filter(|m| m.state == CatalogModelState::Resident)
            .count();

        let handle2 = handle.clone();
        let _ = handle.run_on_main_thread(move || {
            let Some(tray) = handle2.tray_by_id(TRAY_ID) else {
                return;
            };
            let build = || -> tauri::Result<Menu<tauri::Wry>> {
                let open = MenuItem::with_id(&handle2, "open", OPEN_LABEL, true, None::<&str>)?;
                let mut items: Vec<MenuItem<tauri::Wry>> = Vec::new();
                for (i, notice) in notices.iter().enumerate() {
                    items.push(MenuItem::with_id(
                        &handle2,
                        format!("runtime-update-{i}"),
                        notice,
                        true,
                        None::<&str>,
                    )?);
                }
                for (i, line) in lines.iter().enumerate() {
                    items.push(MenuItem::with_id(
                        &handle2,
                        format!("status-{i}"),
                        line,
                        false,
                        None::<&str>,
                    )?);
                }
                let copy = MenuItem::with_id(
                    &handle2,
                    "copy-id",
                    "Copy endpoint id",
                    running,
                    None::<&str>,
                )?;
                let quit = MenuItem::with_id(&handle2, "quit", QUIT_LABEL, true, None::<&str>)?;
                let sep = PredefinedMenuItem::separator(&handle2)?;
                let sep2 = PredefinedMenuItem::separator(&handle2)?;
                let mut refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = Vec::new();
                refs.push(&open);
                refs.push(&sep2);
                for item in &items {
                    refs.push(item);
                }
                refs.push(&sep);
                refs.push(&copy);
                refs.push(&quit);
                Menu::with_items(&handle2, &refs)
            };
            match build() {
                Ok(menu) => {
                    let _ = tray.set_menu(Some(menu));
                    let _ = tray.set_tooltip(Some(format!(
                        "Hearthscale Server — {resident} model(s) running"
                    )));
                }
                Err(e) => tracing::error!("tray menu rebuild failed: {e}"),
            }
        });
    }
}

fn state_label(state: CatalogModelState, progress: Option<(u64, u64)>) -> String {
    match state {
        CatalogModelState::Absent => "not downloaded".to_string(),
        CatalogModelState::Downloading => match progress {
            Some((got, total)) => format!("downloading {}%", got * 100 / total.max(1)),
            None => "downloading".to_string(),
        },
        CatalogModelState::Present => "not running".to_string(),
        CatalogModelState::Loading => "starting…".to_string(),
        CatalogModelState::Resident => "running".to_string(),
        CatalogModelState::Failed => "failed".to_string(),
        CatalogModelState::Unavailable => "unavailable".to_string(),
    }
}
