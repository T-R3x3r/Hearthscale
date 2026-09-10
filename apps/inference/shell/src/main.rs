//! The Tauri shell: the daemon with a tray and a window. A start that
//! finds a daemon already answering on the well-known port attaches to it
//! instead of embedding a second one. The tray shows model states, a
//! pending knock raises a native dialog whose answer goes through the
//! daemon's one knock answer, and quitting stops the engines, then the
//! daemon, then this process.
//!
//! Two arguments shape a start. `--no-tray` runs with no tray and no
//! window, which is how the client starts the copy it owns, so one install
//! shows one tray. Its stdin pipe closes when that owner exits. `--show`
//! raises the window; a second launch hands its arguments to the copy
//! already running rather than starting another.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use hearthd::contract::{CatalogModelState, ModelCatalog};
use hearthd::daemon::Daemon;
use hearthd::events::LocalEvent;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager};

/// The daemon this process embeds, or the one it attached to over loopback.
enum Host {
    Embedded(Daemon),
    Attached,
}

static HOST: OnceLock<Host> = OnceLock::new();

const TRAY_ID: &str = "hearthscale";

/// When the pointer last touched the tray icon. Replacing the menu closes
/// the one a user is reading and leaves the item under the pointer inert,
/// and Windows raises no event for a menu that closes, so the rebuild
/// stands back for a while after any tray interaction.
static TRAY_TOUCHED: Mutex<Option<Instant>> = Mutex::new(None);
const TRAY_QUIET: Duration = Duration::from_secs(15);
const OPEN_LABEL: &str = "Open Hearthscale Server";
const QUIT_LABEL: &str = "Quit Hearthscale Server";

fn daemon() -> Option<&'static Daemon> {
    match HOST.get() {
        Some(Host::Embedded(daemon)) => Some(daemon),
        _ => None,
    }
}

/// Stops the engines and the daemon, then exits.
async fn quit(app: AppHandle) {
    match HOST.get() {
        Some(Host::Embedded(daemon)) => daemon.shutdown().await,
        Some(Host::Attached) => {
            if let Err(e) =
                hearthd::client::loopback("POST", "/local/quit", serde_json::Value::Null).await
            {
                tracing::error!("quit request failed: {e}");
            }
        }
        None => {}
    }
    app.exit(0);
}

/// The install's bearer token, for the dashboard's requests to the daemon
/// this process embeds.
#[tauri::command]
fn inference_token() -> Result<String, String> {
    hearthd::token::token().map_err(|e| e.to_string())
}

async fn owner_exited() {
    let result = tauri::async_runtime::spawn_blocking(|| {
        std::io::copy(&mut std::io::stdin().lock(), &mut std::io::sink())
    })
    .await;
    match result {
        Ok(Ok(_)) => tracing::info!("desktop ownership pipe closed"),
        other => tracing::warn!(?other, "desktop ownership pipe failed"),
    }
}

fn main() {
    if let Err(e) = hearthd::paths::ensure_dirs().and_then(|_| hearthd::log::init(false)) {
        rfd::MessageDialog::new()
            .set_title("Hearthscale Server")
            .set_description(format!("The data folder cannot be used:\n{e}"))
            .set_level(rfd::MessageLevel::Error)
            .show();
        return;
    }

    let no_tray = std::env::args().any(|a| a == "--no-tray");
    let show = std::env::args().any(|a| a == "--show");

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if argv.iter().any(|a| a == "--show") {
                show_window(app);
            }
        }))
        .invoke_handler(tauri::generate_handler![inference_token])
        .setup(move |app| {
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if hearthd::client::running().await {
                    tracing::info!("attached to the running daemon");
                    let _ = HOST.set(Host::Attached);
                    if no_tray {
                        owner_exited().await;
                        handle.exit(0);
                    }
                    return;
                }
                match hearthd::daemon::start().await {
                    Ok(daemon) => {
                        let knocks = daemon.state.events.local.subscribe();
                        tauri::async_runtime::spawn(answer_knocks(knocks));
                        let _ = HOST.set(Host::Embedded(daemon));
                        // The UI's Stop button fires the daemon's quit
                        // signal; honor it as a full application exit.
                        if let Some(daemon) = self::daemon() {
                            if no_tray {
                                tokio::select! {
                                    _ = daemon.state.quit.notified() => {}
                                    _ = owner_exited() => {}
                                }
                                if tokio::time::timeout(
                                    Duration::from_secs(5),
                                    quit(handle.clone()),
                                )
                                .await
                                .is_err()
                                {
                                    tracing::error!("owned Server shutdown exceeded five seconds");
                                    handle.exit(1);
                                }
                            } else {
                                daemon.state.quit.notified().await;
                                quit(handle).await;
                            }
                        }
                    }
                    Err(e) => {
                        rfd::MessageDialog::new()
                            .set_title("Hearthscale Server")
                            .set_description(format!("The inference daemon failed to start:\n{e}"))
                            .set_level(rfd::MessageLevel::Error)
                            .show();
                        handle.exit(1);
                    }
                }
            });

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
            }

            // The taskbar reads the live window icon. icon-win-256.png is
            // the bare white mark on transparency — the Windows identity;
            // the tile PNGs paint a white squircle and serve macOS and Linux.
            if let Some(window) = app.get_webview_window("main") {
                window.set_icon(tauri::image::Image::from_bytes(include_bytes!(
                    "../icons/icon-win-256.png"
                ))?)?;
            }

            tauri::async_runtime::spawn(refresh_tray(app.handle().clone()));
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window leaves the daemon serving; the tray owns
            // the real exit.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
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
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Each pending knock becomes a native yes/no dialog; the answer is the
/// daemon's one answer to that knock. A knock already answered raises
/// nothing.
async fn answer_knocks(mut rx: tokio::sync::broadcast::Receiver<LocalEvent>) {
    loop {
        let event = match rx.recv().await {
            Ok(event) => event,
            Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
            Err(tokio::sync::broadcast::error::RecvError::Closed) => return,
        };
        let LocalEvent::PeerKnock { knock } = event;
        if knock.approved.is_some() {
            continue;
        }
        let peer = knock.endpoint_id.clone();
        let approved = tokio::task::spawn_blocking(move || {
            rfd::MessageDialog::new()
                .set_title("Hearthscale Server")
                .set_description(format!(
                    "A device asks to use this computer's models.\n\nDevice key:\n{peer}\n\nAllow it? This creates a standing grant you can revoke."
                ))
                .set_buttons(rfd::MessageButtons::YesNo)
                .show()
                == rfd::MessageDialogResult::Yes
        })
        .await
        .unwrap_or(false);
        match hearthd::knocks::answer(&knock.endpoint_id, approved) {
            Ok(answered) => {
                if let Some(daemon) = daemon() {
                    daemon
                        .state
                        .events
                        .local(LocalEvent::PeerKnock { knock: answered });
                }
            }
            Err(e) => tracing::error!("answering knock failed: {e}"),
        }
    }
}

fn on_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    match event.id.as_ref() {
        "open" => show_window(app),
        "quit" => {
            tauri::async_runtime::spawn(quit(app.clone()));
        }
        "copy-id" => {
            tauri::async_runtime::spawn(async {
                let id = match HOST.get() {
                    Some(Host::Embedded(daemon)) => Some(daemon.endpoint.id().to_string()),
                    Some(Host::Attached) => {
                        hearthd::client::loopback("GET", "/local/host", serde_json::Value::Null)
                            .await
                            .ok()
                            .and_then(|host| host["endpointId"].as_str().map(String::from))
                    }
                    None => None,
                };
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

/// Rebuild the tray menu from the catalogue every few seconds, and only
/// where its text changed: replacing the menu a user is reading closes it
/// and leaves the item under the pointer inert. Menus touch the OS and
/// must be built on the main thread.
async fn refresh_tray(handle: AppHandle) {
    let mut shown: Vec<String> = Vec::new();
    loop {
        tokio::time::sleep(Duration::from_secs(3)).await;
        let catalog: ModelCatalog = match HOST.get() {
            Some(Host::Embedded(daemon)) => daemon.state.catalog_document().await,
            Some(Host::Attached) => {
                let answer =
                    hearthd::client::loopback("GET", "/control/models", serde_json::Value::Null)
                        .await
                        .and_then(|v| Ok(serde_json::from_value(v)?));
                match answer {
                    Ok(catalog) => catalog,
                    Err(e) => {
                        tracing::info!("the attached daemon is gone: {e}");
                        handle.exit(0);
                        return;
                    }
                }
            }
            None => continue,
        };
        let lines: Vec<String> = catalog
            .models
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
                format!("{} — {label}", m.name)
            })
            .collect();
        let reading = TRAY_TOUCHED
            .lock()
            .unwrap()
            .is_some_and(|touched| touched.elapsed() < TRAY_QUIET);
        if reading || lines == shown {
            continue;
        }
        shown = lines.clone();
        let resident = catalog
            .models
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
                for (i, line) in lines.iter().enumerate() {
                    items.push(MenuItem::with_id(
                        &handle2,
                        format!("status-{i}"),
                        line,
                        false,
                        None::<&str>,
                    )?);
                }
                let copy =
                    MenuItem::with_id(&handle2, "copy-id", "Copy endpoint id", true, None::<&str>)?;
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
