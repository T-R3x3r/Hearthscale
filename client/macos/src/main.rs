//! Hearth — the macOS tray app.
//!
//! A thin shell over `hearth-core`, which is where every rule that matters
//! lives: pairing, revocation, engine supervision, reconnection, the
//! single-instance lock. This binary owns a window, a menu bar item, and the
//! translation between them.
//!
//! Hearth is a background service with a switch, not something you alt-tab to,
//! so closing the window leaves it running in the menu bar.

// A tray app has no console to print to, and a stray terminal window behind the
// menu bar on every launch would be worse than no logs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod power;
mod preferences;
mod shell;
mod tray;

use std::sync::{Arc, Mutex as StdMutex};

use hearth_core::daemon::{DaemonEvent, Outcome};
use hearth_core::pairing::PairingEvent;
use tauri::image::Image;
use tauri::menu::MenuEvent;
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};
use tokio::sync::Mutex;

use power::SleepAssertion;
use preferences::{Preferences, PreferencesStore};
use shell::{Activity, MachineSummary, Shell, ShellStatus};

/// Everything the commands and the tray share.
struct AppState {
    shell: Arc<Shell>,
    status: Mutex<ShellStatus>,
    model: Mutex<Option<String>>,
    preferences_store: PreferencesStore,
    availability: StdMutex<Availability>,
}

struct Availability {
    preferences: Preferences,
    /// False when a preferences file exists but could not be read. The user's
    /// real choices are then unknown, so nothing may be written over them.
    preferences_trusted: bool,
    setup_completed: bool,
    /// Runtime-only: prevents the launch path and `start_serving` from writing
    /// the same LaunchAgent twice. It resets on every process launch so a moved
    /// app repairs the executable path in its plist.
    activated: bool,
    /// The menu reports what macOS actually has registered, not just what the
    /// preferences file asked for.
    launch_at_login_active: bool,
    /// The last published status, and whether the daemon is waiting out a
    /// backoff. Both are mirrored here because the assertion is re-evaluated
    /// from the daemon's **synchronous** event callback, which cannot await
    /// `AppState::status`.
    status: ShellStatus,
    stalled: bool,
    sleep_assertion: SleepAssertion,
}

impl Availability {
    fn new(
        preferences: Preferences,
        preferences_trusted: bool,
        setup_completed: bool,
        status: ShellStatus,
    ) -> Self {
        Self {
            preferences,
            preferences_trusted,
            setup_completed,
            activated: false,
            launch_at_login_active: false,
            status,
            stalled: false,
            sleep_assertion: SleepAssertion::default(),
        }
    }

    fn menu_settings(&self) -> tray::AvailabilitySettings {
        tray::AvailabilitySettings {
            show_controls: self.setup_completed,
            keep_awake: self.preferences.keep_awake,
            // The item is checked from the preference, because that is what it
            // sets. Whether the assertion is *held* is a separate fact, and
            // only worth reporting when the two disagree while the daemon is
            // running — otherwise every paused Mac would look broken.
            keep_awake_failed: self.wants_sleep_assertion() && !self.sleep_assertion.is_active(),
            launch_at_login: self.launch_at_login_active,
        }
    }

    fn wants_sleep_assertion(&self) -> bool {
        self.preferences.keep_awake && self.status.is_running() && !self.stalled
    }

    fn update_sleep_assertion(&mut self) {
        let enabled = self.wants_sleep_assertion();
        if let Err(error) = self.sleep_assertion.set_enabled(enabled) {
            tracing::error!(%error, enabled, "could not change idle-sleep prevention");
        }
    }
}

impl AppState {
    /// Apply the defaults after the first setup and reconcile the persisted
    /// preference with macOS on every later launch. The preference is the
    /// source of truth: disabling the login item in Hearth stays disabled when
    /// the app is next opened manually.
    fn activate_after_setup(app: &AppHandle) {
        let state = app.state::<AppState>();
        let mut availability =
            state.availability.lock().expect("availability mutex is never held across a panic");
        if availability.activated {
            return;
        }
        availability.setup_completed = true;

        // A file that exists but will not parse is not an invitation to write
        // the defaults over it: someone who turned both features off would
        // find them back on, with a LaunchAgent re-created, after one bad
        // write. Leave the file and macOS exactly as they are, and let an
        // explicit tray toggle be the thing that rewrites them.
        //
        // The sleep assertion is treated differently on purpose — it is
        // process-local and disappears when Hearth quits, so defaulting it on
        // changes nothing the user cannot undo by quitting. A login item is
        // persistent system state, so it stays untouched.
        if !availability.preferences_trusted {
            tracing::warn!("availability preferences are unreadable; leaving them untouched");
            availability.launch_at_login_active = match current_launch_at_login(app) {
                Ok(active) => active,
                Err(error) => {
                    tracing::error!(%error, "could not read the launch-at-login state");
                    false
                }
            };
            availability.activated = true;
            return;
        }

        let preferences_saved = match state.preferences_store.save(availability.preferences) {
            Ok(()) => true,
            Err(error) => {
                tracing::error!(%error, "could not save availability preferences");
                false
            }
        };

        let launch_configured =
            match initialize_launch_at_login(app, availability.preferences.launch_at_login) {
                Ok(active) => {
                    availability.launch_at_login_active = active;
                    true
                }
                Err(error) => {
                    tracing::error!(%error, "could not configure launch at login");
                    false
                }
            };
        availability.activated = preferences_saved && launch_configured;
    }

    /// Prepare the persistent platform integration before the tray is shown.
    /// The sleep assertion waits for the daemon's first real `Preparing` event,
    /// after it has acquired the single-instance lock; the initial UI label
    /// alone is not proof that this process is doing work.
    fn initialize_availability(app: &AppHandle, configured: bool) -> tray::AvailabilitySettings {
        if configured {
            Self::activate_after_setup(app);
        }

        let state = app.state::<AppState>();
        let availability =
            state.availability.lock().expect("availability mutex is never held across a panic");
        availability.menu_settings()
    }

    async fn refresh_tray(app: &AppHandle) {
        let state = app.state::<AppState>();
        let status = *state.status.lock().await;
        let model = state.model.lock().await.clone();
        let availability = state
            .availability
            .lock()
            .expect("availability mutex is never held across a panic")
            .menu_settings();

        if let Some(tray) = app.tray_by_id("hearth") {
            if let Err(error) = tray::refresh(app, &tray, status, model.as_deref(), availability) {
                tracing::error!(%error, "could not update the tray");
            }
        }
    }

    /// Push a new status into the tray and the window.
    async fn publish(app: &AppHandle, status: ShellStatus) {
        let state = app.state::<AppState>();
        *state.status.lock().await = status;
        {
            let mut availability =
                state.availability.lock().expect("availability mutex is never held across a panic");
            availability.status = status;
            availability.update_sleep_assertion();
        }
        Self::refresh_tray(app).await;

        // The window may be hidden; emitting anyway keeps it right when shown.
        let _ = app.emit("status", status);
    }

    /// Record whether the daemon is making progress or waiting out a backoff.
    ///
    /// Called from the daemon's synchronous event callback, so it must not
    /// await, and it runs on every download progress tick — hence the early
    /// return rather than an unconditional tray rebuild.
    fn note_activity(app: &AppHandle, activity: Activity) {
        let state = app.state::<AppState>();
        let stalled = activity == Activity::Stalled;
        let menu_changed = {
            let mut availability =
                state.availability.lock().expect("availability mutex is never held across a panic");
            if availability.stalled == stalled {
                return;
            }
            // Sampled before the mutation, so it is what the menu really shows.
            let before = availability.menu_settings().keep_awake_failed;
            availability.stalled = stalled;
            availability.update_sleep_assertion();
            availability.menu_settings().keep_awake_failed != before
        };

        if menu_changed {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                Self::refresh_tray(&app).await;
            });
        }
    }

    async fn toggle_keep_awake(app: &AppHandle) {
        let state = app.state::<AppState>();

        {
            let mut availability =
                state.availability.lock().expect("availability mutex is never held across a panic");
            let mut next = availability.preferences;
            next.keep_awake = !next.keep_awake;

            if let Err(error) = state.preferences_store.save(next) {
                tracing::error!(%error, "could not save the keep-awake preference");
            } else {
                availability.preferences = next;
                // The file is now well-formed and known to match memory.
                availability.preferences_trusted = true;
                availability.update_sleep_assertion();
            }
        }

        Self::refresh_tray(app).await;
    }

    async fn toggle_launch_at_login(app: &AppHandle) {
        let state = app.state::<AppState>();

        {
            let mut availability =
                state.availability.lock().expect("availability mutex is never held across a panic");
            let previous = availability.preferences;
            let mut next = previous;
            next.launch_at_login = !availability.launch_at_login_active;

            match configure_launch_at_login(app, next.launch_at_login) {
                Ok(active) if active == next.launch_at_login => {
                    if let Err(error) = state.preferences_store.save(next) {
                        tracing::error!(%error, "could not save the launch-at-login preference");
                        // Do not leave the OS and the persisted choice
                        // disagreeing after a disk error.
                        if let Ok(active) = configure_launch_at_login(app, previous.launch_at_login)
                        {
                            availability.launch_at_login_active = active;
                        }
                    } else {
                        availability.preferences = next;
                        availability.preferences_trusted = true;
                        availability.launch_at_login_active = active;
                    }
                }
                Ok(active) => {
                    availability.launch_at_login_active = active;
                    tracing::error!(
                        requested = next.launch_at_login,
                        active,
                        "macOS did not apply the launch-at-login preference"
                    );
                }
                Err(error) => tracing::error!(%error, "could not change launch at login"),
            }
        }

        Self::refresh_tray(app).await;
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
    // The first successful setup opts into both availability features. Once
    // that has happened in this process it is a no-op, so a Resume click does
    // not rewrite the LaunchAgent; reconciliation with macOS happens at launch.
    AppState::activate_after_setup(&app);

    // A previous run may have ended mid-backoff. Nothing has failed yet.
    app.state::<AppState>()
        .availability
        .lock()
        .expect("availability mutex is never held across a panic")
        .stalled = false;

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

            // Before the status, and synchronously: a crash arrives as both a
            // `Stalled` activity and a `Preparing` status, and the assertion
            // must be released on the strength of the former. Publishing first
            // would re-evaluate it while `stalled` was still stale.
            if let Some(activity) = Shell::activity_for(&event) {
                AppState::note_activity(&emitter, activity);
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

/// Hand a URL to the system browser. `open(1)` rather than another dependency,
/// for the two links this app has.
fn open_url(url: &str) {
    if let Err(error) = std::process::Command::new("open").arg(url).spawn() {
        tracing::error!(%error, url, "could not open a browser");
    }
}

fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "hearth_core=info,hearth_macos=info".into()),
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
            eprintln!("Hearth cannot start: {error}");
            std::process::exit(1);
        }
    };

    let paired = shell.is_paired();
    let initial = if paired { ShellStatus::Preparing } else { ShellStatus::Unpaired };

    let preferences_path = shell.daemon().config().data_dir.join("preferences.json");
    let preferences_store = PreferencesStore::new(preferences_path);
    // `preferences_exist` drives whether the tray shows the controls at all;
    // `trusted` drives whether anything may be written back. An unreadable file
    // means both are true of the first and false of the second: the user has
    // set this Mac up, and their choices must not be guessed at.
    let (preferences, preferences_exist, trusted) = match preferences_store.load() {
        Ok(Some(preferences)) => (preferences, true, true),
        Ok(None) => (Preferences::default(), false, true),
        Err(error) => {
            tracing::error!(%error, "could not read availability preferences; not overwriting");
            (Preferences::default(), true, false)
        }
    };
    let availability =
        Availability::new(preferences, trusted, paired || preferences_exist, initial);

    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(
        tauri_plugin_autostart::Builder::new()
            .macos_launcher(tauri_plugin_autostart::MacosLauncher::LaunchAgent)
            .app_name("com.hearthscale.hearth")
            .build(),
    );

    builder
        .manage(AppState {
            shell,
            status: Mutex::new(initial),
            model: Mutex::new(None),
            preferences_store,
            availability: StdMutex::new(availability),
        })
        .invoke_handler(tauri::generate_handler![
            setup,
            pair,
            start,
            open_dashboard,
            open_pairing_page
        ])
        .setup(move |app| {
            let handle = app.handle().clone();

            // Existing paired installations are migrated to the new defaults
            // immediately. A preferences file also proves setup completed in
            // the past, even if this Mac has since been revoked.
            let availability =
                AppState::initialize_availability(&handle, paired || preferences_exist);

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
            let tray_icon = Image::from_bytes(include_bytes!("../icons/icon-gs.png"))?;

            let tray = TrayIconBuilder::with_id("hearth")
                .icon(tray_icon)
                .icon_as_template(true)
                .menu(&tray::build_menu(&handle, initial, None, availability)?)
                .on_menu_event(on_menu_event)
                .build(app)?;
            tray::refresh(&handle, &tray, initial, None, availability)?;

            // Tauri turns the Dock's Quit and a logout into `RunEvent::Exit`,
            // but nothing catches a signal. `pkill`, `killall` and a script
            // stopping the app therefore killed it outright and left
            // `llama-server` reparented and running — the same defect as
            // `SHORTCUTS.md` §8.19, which was fixed in `hearthd` and not here,
            // where it actually ships. Verified by SIGTERMing a built bundle
            // and finding the engine still alive.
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
        .expect("Hearth failed to start")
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

fn on_menu_event(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref().to_owned();
    let app = app.clone();

    tauri::async_runtime::spawn(async move {
        match id.as_str() {
            tray::ITEM_SETUP => tray::show_window(&app),
            tray::ITEM_DASHBOARD => open_dashboard_url(&app),
            tray::ITEM_TOGGLE => {
                let shell = app.state::<AppState>().shell.clone();
                if shell.is_running().await {
                    // Revocation can land while the user is pausing; reporting
                    // "paused" then would hide the fact that they need to sign
                    // in again.
                    let status = match shell.stop().await {
                        Some(Outcome::Revoked) => ShellStatus::SignedOut,
                        Some(Outcome::Replaced) => ShellStatus::Replaced,
                        _ => ShellStatus::Paused,
                    };
                    AppState::publish(&app, status).await;
                } else if let Err(error) = start_serving(app.clone()).await {
                    tracing::error!(%error, "could not resume serving");
                }
            }
            tray::ITEM_KEEP_AWAKE => AppState::toggle_keep_awake(&app).await,
            tray::ITEM_LAUNCH_AT_LOGIN => AppState::toggle_launch_at_login(&app).await,
            tray::ITEM_QUIT => {
                app.state::<AppState>().shell.stop().await;
                app.exit(0);
            }
            _ => {}
        }
    });
}

#[cfg(target_os = "macos")]
fn configure_launch_at_login(app: &AppHandle, enabled: bool) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;

    let autolaunch = app.autolaunch();
    // `enable` replaces the plist, which repairs its executable path if the
    // app moved between launches. `is_enabled` alone only checks that a file
    // exists and cannot detect a stale path.
    if enabled { autolaunch.enable() } else { autolaunch.disable() }
        .map_err(|error| error.to_string())?;
    autolaunch.is_enabled().map_err(|error| error.to_string())
}

/// What macOS currently has registered, without changing it.
#[cfg(target_os = "macos")]
fn current_launch_at_login(app: &AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;

    app.autolaunch().is_enabled().map_err(|error| error.to_string())
}

#[cfg(target_os = "macos")]
fn initialize_launch_at_login(app: &AppHandle, enabled: bool) -> Result<bool, String> {
    // A source build would otherwise make `target/debug/hearth-macos` a login
    // item merely because a developer tested an already-paired Mac. Likewise,
    // an app launched from its mounted DMG points at a path that vanishes on
    // eject. The explicit tray toggle still works in either case; only the
    // automatic default waits for a stable app bundle.
    if enabled && !current_executable_has_stable_bundle_path() {
        return current_launch_at_login(app);
    }
    configure_launch_at_login(app, enabled)
}

#[cfg(target_os = "macos")]
fn current_executable_has_stable_bundle_path() -> bool {
    std::env::current_exe().is_ok_and(|path| is_stable_app_bundle_path(&path))
}

#[cfg(target_os = "macos")]
fn is_stable_app_bundle_path(path: &std::path::Path) -> bool {
    let in_app_bundle = path
        .ancestors()
        .any(|ancestor| ancestor.extension().is_some_and(|extension| extension == "app"));
    in_app_bundle && !path.starts_with("/Volumes")
}

#[cfg(not(target_os = "macos"))]
fn configure_launch_at_login(_app: &AppHandle, _enabled: bool) -> Result<bool, String> {
    Err("launch at login requires macOS".into())
}

#[cfg(not(target_os = "macos"))]
fn initialize_launch_at_login(_app: &AppHandle, _enabled: bool) -> Result<bool, String> {
    Err("launch at login requires macOS".into())
}

#[cfg(not(target_os = "macos"))]
fn current_launch_at_login(_app: &AppHandle) -> Result<bool, String> {
    Err("launch at login requires macOS".into())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::is_stable_app_bundle_path;
    use std::path::Path;

    #[test]
    fn automatic_login_item_requires_a_persistent_app_bundle() {
        assert!(is_stable_app_bundle_path(Path::new(
            "/Applications/Hearth.app/Contents/MacOS/hearth-macos"
        )));
        assert!(is_stable_app_bundle_path(Path::new(
            "/Users/test/Applications/Hearth.app/Contents/MacOS/hearth-macos"
        )));
        assert!(!is_stable_app_bundle_path(Path::new(
            "/Volumes/Hearth/Hearth.app/Contents/MacOS/hearth-macos"
        )));
        assert!(!is_stable_app_bundle_path(Path::new("/repo/client/target/debug/hearth-macos")));
    }
}
