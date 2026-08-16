//! The Tauri shell: the supervisor daemon with a tray. The tray shows
//! model states, the consent dialog answers ungranted iroh peers, and
//! quitting shuts the engines down. No windows yet; onboarding comes later.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::OnceLock;
use std::time::Duration;

use hearthd::daemon::Daemon;
use hearthd::iroh_srv::ConsentRequest;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager};

static DAEMON: OnceLock<Daemon> = OnceLock::new();

const TRAY_ID: &str = "hearthscale";

fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "hearthd=info".into()),
        )
        .init();

    tauri::Builder::default()
        .setup(|app| {
            let (consent_tx, consent_rx) = tokio::sync::mpsc::channel(4);
            tauri::async_runtime::spawn(answer_consent(consent_rx));

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                match hearthd::daemon::start(Some(consent_tx)).await {
                    Ok(daemon) => {
                        let _ = DAEMON.set(daemon);
                        // The UI's Stop button fires the daemon's quit
                        // signal; honor it as a full application exit.
                        if let Some(daemon) = DAEMON.get() {
                            daemon.state.quit.notified().await;
                            daemon.shutdown().await;
                            handle.exit(0);
                        }
                    }
                    Err(e) => {
                        rfd::MessageDialog::new()
                            .set_title("Hearthscale Inference")
                            .set_description(format!("The inference daemon failed to start:\n{e}"))
                            .set_level(rfd::MessageLevel::Error)
                            .show();
                        handle.exit(1);
                    }
                }
            });

            let menu = Menu::with_items(
                app,
                &[
                    &MenuItem::with_id(app, "open", "Open Hearthscale", true, None::<&str>)?,
                    &MenuItem::with_id(app, "starting", "Starting…", false, None::<&str>)?,
                    &MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?,
                ],
            )?;
            TrayIconBuilder::with_id(TRAY_ID)
                .icon(tauri::image::Image::from_bytes(include_bytes!(
                    "../icons/tray.png"
                ))?)
                .tooltip("Hearthscale Inference")
                .menu(&menu)
                .on_menu_event(on_menu_event)
                .build(app)?;

            // The taskbar reads the live window icon; hand it the 256px
            // render directly instead of trusting config-level plumbing.
            // icon-win-256.png is the bare gold mark on transparency — the
            // Windows identity; the mac tile PNGs paint a white squircle.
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
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Each consent request becomes a native yes/no dialog; the answer flows
/// back to the connection holding for it.
async fn answer_consent(mut rx: tokio::sync::mpsc::Receiver<ConsentRequest>) {
    while let Some(req) = rx.recv().await {
        let peer = req.peer.clone();
        let approved = tokio::task::spawn_blocking(move || {
            rfd::MessageDialog::new()
                .set_title("Hearthscale Inference")
                .set_description(format!(
                    "A device asks to use this computer's models.\n\nDevice key:\n{peer}\n\nAllow it? This creates a standing grant you can revoke."
                ))
                .set_buttons(rfd::MessageButtons::YesNo)
                .show()
                == rfd::MessageDialogResult::Yes
        })
        .await
        .unwrap_or(false);
        let _ = req.reply.send(approved);
    }
}

fn on_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    match event.id.as_ref() {
        "open" => show_window(app),
        "quit" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Some(daemon) = DAEMON.get() {
                    daemon.shutdown().await;
                }
                app.exit(0);
            });
        }
        "copy-id" => {
            if let Some(daemon) = DAEMON.get() {
                let id = daemon.endpoint.id().to_string();
                if let Ok(mut clipboard) = arboard::Clipboard::new() {
                    let _ = clipboard.set_text(id);
                }
            }
        }
        _ => {}
    }
}

/// Rebuild the tray menu from live state every few seconds. Menus touch
/// the OS and must be built on the main thread.
async fn refresh_tray(handle: AppHandle) {
    loop {
        tokio::time::sleep(Duration::from_secs(3)).await;
        let Some(daemon) = DAEMON.get() else { continue };

        let mut lines: Vec<String> = daemon
            .state
            .statuses()
            .await
            .into_iter()
            .map(|s| {
                let model = daemon.state.manifest.model(&s.id);
                let name = model.map(|m| m.name.as_str()).unwrap_or(&s.id);
                let label = if model.is_some_and(|m| m.role == "image") {
                    "on demand"
                } else {
                    state_label(s.state)
                };
                format!("{name} — {label}")
            })
            .collect();
        for p in daemon.state.download_progress() {
            let pct = p.received_bytes * 100 / p.total_bytes.max(1);
            lines.push(format!("downloading {} — {pct}%", p.model_id));
        }
        let resident = lines.iter().filter(|l| l.ends_with("— running")).count();

        let handle2 = handle.clone();
        let _ = handle.run_on_main_thread(move || {
            let Some(tray) = handle2.tray_by_id(TRAY_ID) else { return };
            let build = || -> tauri::Result<Menu<tauri::Wry>> {
                let open =
                    MenuItem::with_id(&handle2, "open", "Open Hearthscale", true, None::<&str>)?;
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
                let quit = MenuItem::with_id(&handle2, "quit", "Quit", true, None::<&str>)?;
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
                        "Hearthscale Inference — {resident} model(s) running"
                    )));
                }
                Err(e) => tracing::error!("tray menu rebuild failed: {e}"),
            }
        });
    }
}

fn state_label(state: hearthd::contract::ModelLoadState) -> &'static str {
    match state {
        hearthd::contract::ModelLoadState::Cold => "not running",
        hearthd::contract::ModelLoadState::Loading => "starting…",
        hearthd::contract::ModelLoadState::Resident => "running",
    }
}
