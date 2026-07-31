//! Hearth — the desktop tray app, macOS and Windows.
//!
//! A thin shell over `hearth-core`, which is where every rule that matters
//! lives: pairing, revocation, engine supervision, reconnection, the
//! single-instance lock. This binary owns a window, a tray item (the menu bar
//! on macOS, the notification area on Windows), and the translation between
//! them.
//!
//! Hearth is a background service with a switch, not something you alt-tab to,
//! so closing the window leaves it running in the tray.

// A tray app has no console to print to, and a stray terminal window behind the
// menu bar on every launch would be worse than no logs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(windows)]
mod promote;
mod shell;
mod tray;

use std::sync::Arc;

use hearth_core::daemon::{DaemonEvent, Outcome};
use hearth_core::pairing::PairingEvent;
use tauri::image::Image;
use tauri::menu::MenuEvent;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};
use tokio::sync::Mutex;

use shell::{MachineSummary, Shell, ShellStatus};

/// Everything the commands and the tray share.
struct AppState {
    shell: Arc<Shell>,
    status: Mutex<ShellStatus>,
    model: Mutex<Option<String>>,
}

impl AppState {
    /// Push a new status into the tray and the window.
    async fn publish(app: &AppHandle, status: ShellStatus) {
        let state = app.state::<AppState>();
        *state.status.lock().await = status;
        let model = state.model.lock().await.clone();

        if let Some(tray) = app.tray_by_id("hearth") {
            if let Err(error) = tray::refresh(app, &tray, status, model.as_deref()) {
                tracing::error!(%error, "could not update the tray");
            }
        }
        // The window may be hidden; emitting anyway keeps it right when shown.
        let _ = app.emit("status", status);
    }
}

// ---------- Commands the onboarding window calls ----------

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Setup {
    paired: bool,
    /// The live status. Without this the window could only learn its state from
    /// events, and an event that fires before the webview has finished loading
    /// is simply lost — which left a revoked Mac showing a download progress
    /// bar and no way to pair.
    status: ShellStatus,
    machine: Option<MachineSummary>,
    /// Present when this Mac could not be described. A machine we cannot size
    /// is one we must not silently recommend a 9 GB model to.
    error: Option<String>,
}

#[tauri::command]
async fn setup(state: State<'_, AppState>) -> Result<Setup, String> {
    let paired = state.shell.is_paired();
    let status = *state.status.lock().await;
    Ok(match state.shell.machine_summary() {
        Ok(machine) => Setup { paired, status, machine: Some(machine), error: None },
        Err(error) => Setup { paired, status, machine: None, error: Some(error.to_string()) },
    })
}

/// Run the device-code exchange.
///
/// The code reaches the window as an event rather than a return value: the user
/// has to read and type it while this call is still polling.
#[tauri::command]
async fn pair(app: AppHandle) -> Result<(), String> {
    let daemon = app.state::<AppState>().shell.daemon();
    let emitter = app.clone();

    tracing::info!("pairing: starting the device-code exchange");

    let result = daemon
        .pair(&mut move |event| {
            if let DaemonEvent::Pairing(pairing) = event {
                let update = PairingUpdate::from(pairing);
                // Deliberately not logging the payload: a pairing code is a
                // credential-in-waiting, and this log is a plain file.
                match emitter.emit("pairing", &update) {
                    Ok(()) => tracing::debug!(kind = update.kind(), "pairing: sent to the window"),
                    Err(error) => tracing::error!(%error, "pairing: emit failed"),
                }
            }
        })
        .await;

    match &result {
        Ok(credentials) => tracing::info!(device = %credentials.device_id, "pairing: complete"),
        Err(error) => tracing::error!(%error, "pairing: failed"),
    }

    result.map(|_| ()).map_err(|error| error.to_string())
}

#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
enum PairingUpdate {
    Code { code: String, url: String },
    Waiting,
    Throttled,
}

impl PairingUpdate {
    /// The variant name alone — safe to log, unlike the code itself.
    fn kind(&self) -> &'static str {
        match self {
            Self::Code { .. } => "code",
            Self::Waiting => "waiting",
            Self::Throttled => "throttled",
        }
    }
}

impl From<PairingEvent> for PairingUpdate {
    fn from(event: PairingEvent) -> Self {
        match event {
            PairingEvent::CodeIssued { code, verification_url, .. } => {
                Self::Code { code, url: verification_url }
            }
            PairingEvent::StillWaiting => Self::Waiting,
            PairingEvent::Throttled { .. } => Self::Throttled,
        }
    }
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadUpdate {
    model: String,
    fraction: f64,
    /// Non-zero means the transfer dropped and resumed, so the window can say
    /// "reconnecting" rather than appear to freeze (`SHORTCUTS.md` §8.6b).
    attempt: u32,
    /// Raw byte counts rather than a formatted string: a percentage alone
    /// gives no sense of scale, and "3% of something" is a very different
    /// wait from "3% of 9 GB". The window formats them.
    downloaded_bytes: u64,
    total_bytes: u64,
    /// `0` while the rate is still unknown — render nothing, not "0 B/s".
    bytes_per_second: u64,
}

#[tauri::command]
async fn start(app: AppHandle) -> Result<(), String> {
    start_serving(app).await.map_err(|error| error.to_string())
}

/// Start the daemon and wire its events to the tray and the window.
///
/// Shared by the command, the tray's Resume item, and launch — so there is one
/// definition of what "start" means.
async fn start_serving(app: AppHandle) -> Result<(), hearth_core::daemon::DaemonError> {
    let shell = app.state::<AppState>().shell.clone();
    let emitter = app.clone();

    shell
        .start(move |event| {
            match &event {
                DaemonEvent::Download { model, progress } => {
                    let _ = emitter.emit(
                        "download",
                        DownloadUpdate {
                            model: model.clone(),
                            fraction: progress.fraction(),
                            attempt: progress.attempt,
                            downloaded_bytes: progress.downloaded_bytes,
                            total_bytes: progress.total_bytes,
                            bytes_per_second: progress.bytes_per_second,
                        },
                    );
                }
                DaemonEvent::ModelReady { model } => {
                    let app = emitter.clone();
                    let model = model.clone();
                    tauri::async_runtime::spawn(async move {
                        *app.state::<AppState>().model.lock().await = Some(model);
                    });
                }
                DaemonEvent::EngineCrashed { .. } => {
                    let _ = emitter.emit("notice", "The engine stopped. Restarting it.");
                }
                DaemonEvent::EngineFailed { error, .. } => {
                    let _ = emitter.emit("notice", format!("Could not start the engine: {error}"));
                }
                _ => {}
            }

            if let Some(status) = Shell::status_for(&event) {
                let app = emitter.clone();
                tauri::async_runtime::spawn(async move {
                    AppState::publish(&app, status).await;
                });
            }
        })
        .await
}

#[tauri::command]
async fn open_dashboard(app: AppHandle) -> Result<(), String> {
    open_dashboard_url(&app);
    Ok(())
}

/// The popover's pause/resume switch — the same behavior as the tray menu's
/// toggle item, so there is one definition of what pausing means.
#[tauri::command]
async fn toggle_serving(app: AppHandle) -> Result<(), String> {
    toggle_serving_impl(&app).await;
    Ok(())
}

/// The popover's route into onboarding (set up / pair again).
#[tauri::command]
async fn open_onboarding(app: AppHandle) -> Result<(), String> {
    tray::show_window(&app);
    Ok(())
}

#[tauri::command]
async fn quit(app: AppHandle) -> Result<(), String> {
    app.state::<AppState>().shell.stop().await;
    app.exit(0);
    Ok(())
}

async fn toggle_serving_impl(app: &AppHandle) {
    let shell = app.state::<AppState>().shell.clone();
    if shell.is_running().await {
        // Revocation can land while the user is pausing; reporting "paused"
        // then would hide the fact that they need to sign in again.
        let status = match shell.stop().await {
            Some(Outcome::Revoked) => ShellStatus::SignedOut,
            Some(Outcome::Replaced) => ShellStatus::Replaced,
            _ => ShellStatus::Paused,
        };
        AppState::publish(app, status).await;
    } else if let Err(error) = start_serving(app.clone()).await {
        tracing::error!(%error, "could not resume serving");
    }
}

/// Open the page where the pairing code is entered.
///
/// The URL comes from config rather than from the window, so the two cannot
/// disagree about which host to trust.
#[tauri::command]
async fn open_pairing_page(app: AppHandle) -> Result<(), String> {
    let url = app.state::<AppState>().shell.daemon().config().pairing_url();
    open_url(&url);
    Ok(())
}

fn open_dashboard_url(app: &AppHandle) {
    let url = format!("{}/app/devices", app.state::<AppState>().shell.daemon().config().app_url);
    open_url(&url);
}

/// Hand a URL to the system browser. The OS launcher rather than another
/// dependency, for the two links this app has — both config-derived app-origin
/// URLs, never user input.
#[cfg(not(windows))]
fn open_url(url: &str) {
    if let Err(error) = std::process::Command::new("open").arg(url).spawn() {
        tracing::error!(%error, url, "could not open a browser");
    }
}

#[cfg(windows)]
fn open_url(url: &str) {
    use std::os::windows::process::CommandExt;

    // `start`'s first quoted argument is the window title; the empty string
    // keeps the URL out of that slot. CREATE_NO_WINDOW stops a console flash.
    let result = std::process::Command::new("cmd")
        .args(["/C", "start", "", url])
        .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
        .spawn();
    if let Err(error) = result {
        tracing::error!(%error, url, "could not open a browser");
    }
}

fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "hearth_core=info,hearth_app=info".into()),
        )
        .init();

    // Blocking here rather than inside Tauri's `setup`: the tray and the
    // window both need a catalog to say anything useful, so there is nothing
    // to show until this resolves. It is bounded by the loader's own timeout
    // and falls back to the cached catalog, so a dead network costs seconds,
    // not a hung launch.
    let shell = match tauri::async_runtime::block_on(Shell::new()) {
        Ok(shell) => Arc::new(shell),
        Err(error) => {
            eprintln!("Hearthscale cannot start: {error}");
            std::process::exit(1);
        }
    };

    let paired = shell.is_paired();
    let initial = if paired { ShellStatus::Preparing } else { ShellStatus::Unpaired };

    tauri::Builder::default()
        // First, per its docs. Opening the app while it runs means "show me
        // Hearth", not "run a second daemon": macOS gives that activation
        // behaviour away, Windows starts a second process that the device
        // lock would refuse into a do-nothing tray ghost. The new process
        // exits and this one surfaces the window instead.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_window(app);
        }))
        .manage(AppState { shell, status: Mutex::new(initial), model: Mutex::new(None) })
        .invoke_handler(tauri::generate_handler![
            setup,
            pair,
            start,
            open_dashboard,
            open_pairing_page,
            toggle_serving,
            open_onboarding,
            quit
        ])
        .setup(move |app| {
            let handle = app.handle().clone();

            // No Dock icon: Hearth lives in the menu bar. Without this it would
            // also steal focus on every login.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            // A macOS template image is drawn from its **alpha channel** only:
            // the RGB is discarded and the system recolours the silhouette for
            // light and dark menu bars. So the mark has to be carried by
            // transparency, and anything largely opaque renders as a block.
            //
            // Two earlier attempts did exactly that — the colour app icon
            // (fully opaque) and `web/brand/icon-mono-32.png`, which measures
            // 93% opaque despite looking monochrome. This asset is 56%
            // transparent. `icons/icon-gs.tga` is its editable source.
            //
            // Windows is the opposite: the notification area composites the
            // icon's colours as-is, so the template asset would render as a
            // near-invisible smudge. It gets the brand-colour mark instead.
            #[cfg(target_os = "macos")]
            let tray_icon = Image::from_bytes(include_bytes!("../icons/icon-gs.png"))?;
            #[cfg(not(target_os = "macos"))]
            let tray_icon = Image::from_bytes(include_bytes!("../icons/icon-tray-win.png"))?;

            // The design's tray surface is a popover, not a menu: left click
            // opens the status panel, right click keeps the native menu as the
            // reliable fallback on both platforms.
            let builder = TrayIconBuilder::with_id("hearth")
                .icon(tray_icon)
                .menu(&tray::build_menu(&handle, initial, None)?)
                .show_menu_on_left_click(false)
                .on_menu_event(on_menu_event)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        rect,
                        ..
                    } = event
                    {
                        open_popover(tray.app_handle(), rect);
                    }
                });
            // Template rendering is a macOS concept.
            #[cfg(target_os = "macos")]
            let builder = builder.icon_as_template(true);

            let tray = builder.build(app)?;
            tray::refresh(&handle, &tray, initial, None)?;

            build_popover_window(app)?;

            // Windows parks new tray icons behind the overflow chevron by
            // default, which makes a freshly launched Hearth invisible.
            // One-shot, and never overrides a choice the user has made.
            #[cfg(windows)]
            promote::spawn();

            // Tauri turns the Dock's Quit and a logout into `RunEvent::Exit`,
            // but nothing catches a signal. `pkill`, `killall` and a script
            // stopping the app therefore killed it outright and left
            // `llama-server` reparented and running — the same defect as
            // `SHORTCUTS.md` §8.19, which was fixed in `hearthd` and not here,
            // where it actually ships. Verified by SIGTERMing a built bundle
            // and finding the engine still alive.
            //
            // Windows has no equivalent task: a GUI-subsystem process gets no
            // console control events, logoff arrives as WM_ENDSESSION (which
            // tao routes into `RunEvent::Exit`), and `taskkill /F` is the
            // SIGKILL analogue nothing can catch — the kill-on-close job
            // object around the engine is what covers it there. One known
            // wrinkle, accepted and documented: a *graceful* `taskkill` sends
            // WM_CLOSE to the window, which the close-to-hide handler below
            // eats, so the app hides instead of quitting. The engine is never
            // orphaned either way.
            #[cfg(unix)]
            {
                let signals = handle.clone();
                tauri::async_runtime::spawn(async move {
                    use tokio::signal::unix::{signal, SignalKind};

                    let (mut term, mut interrupt) =
                        match (signal(SignalKind::terminate()), signal(SignalKind::interrupt())) {
                            (Ok(term), Ok(interrupt)) => (term, interrupt),
                            _ => {
                                tracing::warn!("cannot listen for signals; quit from the menu bar");
                                return;
                            }
                        };

                    tokio::select! {
                        _ = term.recv() => tracing::info!("SIGTERM — stopping"),
                        _ = interrupt.recv() => tracing::info!("SIGINT — stopping"),
                    }

                    // Stop the engine before exiting, or it outlives us.
                    signals.state::<AppState>().shell.stop().await;
                    signals.exit(0);
                });
            }

            if paired {
                // Already set up: start serving quietly, window stays hidden.
                let handle = handle.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = start_serving(handle).await {
                        tracing::error!(%error, "could not start serving on launch");
                    }
                });
            } else {
                tray::show_window(&handle);
            }

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Hearthscale failed to start")
        .run(|app, event| match event {
            // Closing the window leaves Hearth running in the menu bar. Quitting
            // on close would silently take the user's device offline.
            RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::CloseRequested { api, .. },
                ..
            } if label == "onboarding" => {
                api.prevent_close();
                if let Some(window) = app.get_webview_window("onboarding") {
                    let _ = window.hide();
                }
            }
            // A popover that stays when you click elsewhere is a stuck menu.
            RunEvent::WindowEvent { label, event: tauri::WindowEvent::Focused(false), .. }
                if label == "tray" =>
            {
                if let Some(window) = app.get_webview_window("tray") {
                    let _ = window.hide();
                }
            }
            // Stop the engine before the process goes away, or a
            // multi-gigabyte `llama-server` is orphaned until the next launch
            // sweeps it (`SHORTCUTS.md` §8.19).
            RunEvent::Exit => {
                let shell = app.state::<AppState>().shell.clone();
                tauri::async_runtime::block_on(async move {
                    shell.stop().await;
                });
            }
            _ => {}
        });
}

/// Create the hidden tray popover window.
///
/// Deliberately plain: an opaque, undecorated, shadowless rectangle that the
/// page fills edge-to-edge as a bordered menu in the system palette. No
/// transparency anywhere — on Windows a transparent webview composited a
/// large dark plate behind the panel, which read as a giant drop shadow.
fn build_popover_window(app: &tauri::App) -> tauri::Result<()> {
    let window = tauri::WebviewWindowBuilder::new(
        app,
        "tray",
        tauri::WebviewUrl::App("popover.html".into()),
    )
    .title("Hearthscale")
    .inner_size(320.0, 400.0)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .decorations(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .visible(false)
    .shadow(false)
    .build()?;

    // Undecorated windows are square by default on Windows 11; ask DWM for
    // the same rounded corners every system flyout gets. Best-effort — on
    // Windows 10 the attribute simply does not exist and the call fails.
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        use windows_sys::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
        };
        let preference: i32 = DWMWCP_ROUND;
        // SAFETY: a live HWND, a valid attribute id, and a correctly sized
        // value — the documented calling convention for this API.
        unsafe {
            DwmSetWindowAttribute(
                hwnd.0 as _,
                DWMWA_WINDOW_CORNER_PREFERENCE as u32,
                std::ptr::addr_of!(preference).cast(),
                std::mem::size_of::<i32>() as u32,
            );
        }
    }
    #[cfg(not(windows))]
    let _ = &window;

    Ok(())
}

/// Left tray click: hand the icon's rectangle to the popover, which sizes
/// itself to its content, anchors to the icon, and shows.
fn open_popover(app: &AppHandle, rect: tauri::Rect) {
    let Some(window) = app.get_webview_window("tray") else { return };
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
        return;
    }

    let position = match rect.position {
        tauri::Position::Physical(p) => (f64::from(p.x), f64::from(p.y)),
        tauri::Position::Logical(p) => (p.x, p.y),
    };
    let size = match rect.size {
        tauri::Size::Physical(s) => (f64::from(s.width), f64::from(s.height)),
        tauri::Size::Logical(s) => (s.width, s.height),
    };

    let _ = window.emit(
        "popover-open",
        serde_json::json!({
            "x": position.0,
            "y": position.1,
            "width": size.0,
            "height": size.1,
            "below": cfg!(target_os = "macos"),
        }),
    );
}

fn on_menu_event(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref().to_owned();
    let app = app.clone();

    tauri::async_runtime::spawn(async move {
        match id.as_str() {
            tray::ITEM_SETUP => tray::show_window(&app),
            tray::ITEM_DASHBOARD => open_dashboard_url(&app),
            tray::ITEM_TOGGLE => toggle_serving_impl(&app).await,
            tray::ITEM_QUIT => {
                app.state::<AppState>().shell.stop().await;
                app.exit(0);
            }
            _ => {}
        }
    });
}
