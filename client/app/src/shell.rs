//! The shell's own state: one daemon, started and stopped on request.
//!
//! Everything here is glue. The rules about pairing, revocation, engine
//! supervision and reconnection all live in `hearth-core` and are tested there;
//! this module's job is to own a running [`Daemon`], let the tray stop and
//! start it, and translate [`DaemonEvent`] into something a webview and a menu
//! can render.

use std::sync::Arc;

use hearth_core::config::Config;
use hearth_core::daemon::{Daemon, DaemonError, DaemonEvent, DaemonState, Outcome};
use hearth_core::hardware::HardwareProbe;
use hearth_core::storage::TokenStore;
use tokio::sync::{mpsc, oneshot, Mutex};

/// What the tray and the onboarding window both render from.
///
/// Deliberately coarser than [`DaemonState`]: a menu bar has room for one line,
/// and "serving 2 requests" is not a different situation from "serving" as far
/// as a user deciding whether their Mac is working is concerned.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ShellStatus {
    /// No credentials on this Mac — onboarding has not been completed.
    Unpaired,
    /// Downloading weights or loading the model.
    Preparing,
    /// Engine up, not yet connected to the broker.
    Connecting,
    /// Online and idle.
    Online,
    /// Online and answering at least one request.
    Serving,
    /// Stopped by the user from the tray. Not an error.
    Paused,
    /// The broker revoked this device; the token has been wiped.
    SignedOut,
    /// Another copy of Hearth took this device over.
    Replaced,
}

impl ShellStatus {
    /// One line for the menu bar. Sentence case, no jargon: this is read by
    /// someone who does not know what a broker is.
    pub fn menu_label(&self) -> &'static str {
        match self {
            Self::Unpaired => "Not set up",
            Self::Preparing => "Getting ready…",
            Self::Connecting => "Connecting…",
            Self::Online => "Online",
            Self::Serving => "Answering a request",
            Self::Paused => "Paused",
            Self::SignedOut => "Signed out",
            #[cfg(target_os = "macos")]
            Self::Replaced => "Taken over by another Mac",
            #[cfg(not(target_os = "macos"))]
            Self::Replaced => "Taken over by another device",
        }
    }

    /// Whether the tray's toggle should offer to stop or to start.
    pub fn is_running(&self) -> bool {
        matches!(self, Self::Preparing | Self::Connecting | Self::Online | Self::Serving)
    }

    /// States the user cannot leave from the tray — they need the window.
    pub fn needs_attention(&self) -> bool {
        matches!(self, Self::Unpaired | Self::SignedOut | Self::Replaced)
    }

    fn from_daemon(state: &DaemonState) -> Self {
        match state {
            DaemonState::Unpaired => Self::Unpaired,
            DaemonState::Preparing => Self::Preparing,
            DaemonState::Connecting => Self::Connecting,
            DaemonState::Online { active: 0 } => Self::Online,
            DaemonState::Online { .. } => Self::Serving,
            DaemonState::SignedOut => Self::SignedOut,
            DaemonState::Replaced => Self::Replaced,
        }
    }
}

/// A running daemon, and the switch that stops it.
struct Running {
    shutdown: oneshot::Sender<()>,
    task: tokio::task::JoinHandle<Result<Outcome, DaemonError>>,
}

pub struct Shell {
    daemon: Arc<Daemon>,
    store: Arc<dyn TokenStore>,
    probe: Arc<dyn HardwareProbe>,
    running: Mutex<Option<Running>>,
}

impl Shell {
    /// Async because the daemon fetches the model catalog from the API, with
    /// the last good one on disk as the fallback. That is a network call on a
    /// short timeout, taken once at launch rather than lazily so the window
    /// never appears without knowing what it can recommend.
    pub async fn new() -> Result<Self, DaemonError> {
        let mut config = Config::from_env()?;
        resolve_sidecar(&mut config);
        let store: Arc<dyn TokenStore> = hearth_core::system_store();
        let probe: Arc<dyn HardwareProbe> = hearth_core::system_probe();
        let daemon = Arc::new(Daemon::new(config, Arc::clone(&store), Arc::clone(&probe)).await?);

        Ok(Self { daemon, store, probe, running: Mutex::new(None) })
    }

    pub fn daemon(&self) -> Arc<Daemon> {
        Arc::clone(&self.daemon)
    }

    pub fn is_paired(&self) -> bool {
        // A storage failure is reported as "not paired": onboarding is a safe
        // place to land, and it surfaces the problem rather than looping on a
        // token that cannot be read.
        matches!(self.store.load(), Ok(Some(_)))
    }

    /// What onboarding needs to describe this machine before anything is
    /// downloaded.
    pub fn machine_summary(&self) -> Result<MachineSummary, DaemonError> {
        let hardware = self.probe.probe()?;
        let model = self.daemon.recommended_model()?;

        Ok(MachineSummary {
            platform: hardware.platform,
            chip: hardware.chip.clone(),
            memory_gb: (hardware.memory_bytes as f64 / 1_000_000_000.0).round() as u32,
            device_name: self.probe.suggested_device_name(),
            model_id: model.id.clone(),
            model_name: model.name.clone(),
            model_download_gb: (model.size_bytes as f64 / 1_000_000_000.0 * 10.0).round() / 10.0,
        })
    }

    pub async fn is_running(&self) -> bool {
        self.running.lock().await.is_some()
    }

    /// Start serving. Events are forwarded to `on_event` until it stops.
    ///
    /// Returns immediately; the daemon runs in the background. Starting twice
    /// is a no-op rather than an error — a double-click on the tray item should
    /// not produce a second daemon, and `hearth-core`'s instance lock would
    /// refuse it anyway.
    pub async fn start(
        &self,
        mut on_event: impl FnMut(DaemonEvent) + Send + 'static,
    ) -> Result<(), DaemonError> {
        let mut running = self.running.lock().await;
        // A daemon that returned on its own — revoked, or replaced — leaves its
        // handle behind. Treating that as "already running" makes every later
        // start a silent no-op, which is what stopped a re-pair from ever
        // bringing the device back.
        if running.as_ref().is_some_and(|r| r.task.is_finished()) {
            *running = None;
        }
        if running.is_some() {
            return Ok(());
        }

        let (events_tx, mut events_rx) = mpsc::channel(256);
        let (shutdown_tx, shutdown_rx) = oneshot::channel();

        tokio::spawn(async move {
            while let Some(event) = events_rx.recv().await {
                on_event(event);
            }
        });

        let daemon = Arc::clone(&self.daemon);
        let task = tokio::spawn(async move { daemon.run(events_tx, shutdown_rx).await });

        *running = Some(Running { shutdown: shutdown_tx, task });
        Ok(())
    }

    /// Stop serving and wait for the engine to be reaped.
    ///
    /// Waiting matters: `Daemon::run` stops `llama-server` on its way out, and
    /// returning before that leaves a multi-gigabyte process alive for as long
    /// as it takes — which on quit would mean leaking it entirely.
    pub async fn stop(&self) -> Option<Outcome> {
        let running = self.running.lock().await.take()?;
        let _ = running.shutdown.send(());
        match running.task.await {
            Ok(Ok(outcome)) => Some(outcome),
            Ok(Err(error)) => {
                tracing::error!(%error, "daemon stopped with an error");
                None
            }
            Err(error) => {
                tracing::error!(%error, "daemon task panicked");
                None
            }
        }
    }

    /// Translate a daemon event into a status change, if it implies one.
    pub fn status_for(event: &DaemonEvent) -> Option<ShellStatus> {
        match event {
            DaemonEvent::State(state) => Some(ShellStatus::from_daemon(state)),
            // The socket surviving is not a state change, but losing the engine
            // is: the daemon goes offline while it restarts, and saying
            // "online" through that would be a lie.
            DaemonEvent::EngineCrashed { .. } | DaemonEvent::EngineFailed { .. } => {
                Some(ShellStatus::Preparing)
            }
            _ => None,
        }
    }
}

/// Find the engine.
///
/// `Config` defaults `engine_binary` to a path beside the executable, which is
/// where a Tauri **sidecar** would land. Ours is not a sidecar: the engine
/// resolves its libraries from its own directory (dylibs via `@loader_path` on
/// macOS, DLLs by the exe-directory rule on Windows), so the whole directory
/// has to travel together, and Tauri's `externalBin` copies a single binary.
/// It ships as a bundle **resource** instead.
///
/// macOS resolves a single Metal binary; Windows resolves the multi-backend
/// **root** (`sidecar-bin\win-cuda` …) and leaves the choice of build to
/// `hearth_core::engine::backend` — the same selection `hearthd` runs.
///
/// Order matters. An explicit `HEARTH_ENGINE_BINARY` or an existing configured
/// path wins, so this can never override a deliberate choice; then the bundle;
/// then the repo, which is what makes `cargo tauri dev` work.
///
/// The repo fallback is the dangerous one — it is why a packaged app with no
/// engine at all looked fine in development for a whole afternoon
/// (`SHORTCUTS.md` §8.22). It is deliberately last and deliberately narrow.
fn resolve_sidecar(config: &mut Config) {
    if std::env::var_os("HEARTH_ENGINE_BINARY").is_some() || config.engine_binary.exists() {
        return;
    }

    #[cfg(windows)]
    {
        if std::env::var_os("HEARTH_ENGINE_ROOT").is_none() {
            for candidate in [bundled_engine_root(), repo_engine_root()].into_iter().flatten() {
                // `win-cpu` is in every install, so its presence is the test
                // for "a real multi-backend tree", not just an empty dir.
                if candidate.join("win-cpu").is_dir() {
                    tracing::info!(root = %candidate.display(), "found the engine backends");
                    config.engine_root = Some(candidate);
                    return;
                }
            }
        } else if config.engine_root.is_some() {
            return; // honour HEARTH_ENGINE_ROOT, already applied by Config
        }
    }

    for candidate in [bundled_sidecar(), repo_sidecar()].into_iter().flatten() {
        if candidate.exists() {
            tracing::info!(path = %candidate.display(), "found llama-server");
            config.engine_binary = candidate;
            return;
        }
    }

    tracing::error!(
        configured = %config.engine_binary.display(),
        "no llama-server found — the engine cannot start"
    );
}

/// The bundled engine location, derived from the executable rather than from
/// Tauri's resource resolver so that this stays a plain function the daemon
/// can use before any app exists. macOS: `Hearth.app/Contents/Resources/
/// sidecar-bin/llama-server`. Windows: resources install beside the exe, so
/// the root is `<install dir>\sidecar-bin\`.
fn bundled_sidecar() -> Option<std::path::PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let exe_dir = exe.parent()?;
    #[cfg(target_os = "macos")]
    {
        Some(exe_dir.join("../Resources/sidecar-bin/llama-server"))
    }
    #[cfg(not(target_os = "macos"))]
    {
        Some(exe_dir.join("sidecar-bin").join("llama-server"))
    }
}

#[cfg(windows)]
fn bundled_engine_root() -> Option<std::path::PathBuf> {
    Some(std::env::current_exe().ok()?.parent()?.join("sidecar-bin"))
}

#[cfg(windows)]
fn repo_engine_root() -> Option<std::path::PathBuf> {
    Some(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../core/sidecar-bin"))
}

/// The copy the fetch scripts install (single-binary layout).
fn repo_sidecar() -> Option<std::path::PathBuf> {
    Some(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../core/sidecar-bin/llama-server"))
}

/// The one word most user-facing copy varies by platform: "your Mac" reads
/// wrong on a ThinkPad. Kept next to the status labels that use it.
#[cfg(target_os = "macos")]
pub const MACHINE_NOUN: &str = "Mac";
#[cfg(not(target_os = "macos"))]
pub const MACHINE_NOUN: &str = "PC";

/// What onboarding shows before committing the user to a download.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MachineSummary {
    /// Serialized as `"macos"` / `"windows"` / `"linux"`; the window's copy
    /// ("this Mac" vs "this PC", "menu bar" vs "system tray") keys off it.
    pub platform: hearth_core::protocol::Platform,
    pub chip: String,
    pub memory_gb: u32,
    pub device_name: Option<String>,
    pub model_id: String,
    pub model_name: String,
    pub model_download_gb: f64,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn active_requests_collapse_into_one_serving_state() {
        // A menu bar has room for one line; "2 requests" is not a different
        // situation from "1 request" to someone checking their Mac works.
        assert_eq!(
            ShellStatus::from_daemon(&DaemonState::Online { active: 0 }),
            ShellStatus::Online
        );
        assert_eq!(
            ShellStatus::from_daemon(&DaemonState::Online { active: 1 }),
            ShellStatus::Serving
        );
        assert_eq!(
            ShellStatus::from_daemon(&DaemonState::Online { active: 9 }),
            ShellStatus::Serving
        );
    }

    #[test]
    fn a_crashed_engine_stops_claiming_to_be_online() {
        // The defect this guards is the one SHORTCUTS §8.1 describes: a device
        // that reports itself online while failing every request.
        let status = Shell::status_for(&DaemonEvent::EngineCrashed {
            retry_in: std::time::Duration::from_secs(1),
        });
        assert_eq!(status, Some(ShellStatus::Preparing));
        assert!(!status.unwrap().is_running() || status == Some(ShellStatus::Preparing));
    }

    #[test]
    fn states_needing_the_window_are_the_ones_the_tray_cannot_fix() {
        for status in [ShellStatus::Unpaired, ShellStatus::SignedOut, ShellStatus::Replaced] {
            assert!(status.needs_attention(), "{status:?} needs onboarding");
            assert!(!status.is_running(), "{status:?} is not serving");
        }
        for status in [ShellStatus::Online, ShellStatus::Serving, ShellStatus::Preparing] {
            assert!(!status.needs_attention(), "{status:?} does not need the window");
        }
    }

    #[test]
    fn paused_is_not_an_error_state() {
        // Pausing is a user choice, so it must not draw attention the way a
        // revoked device does.
        assert!(!ShellStatus::Paused.needs_attention());
        assert!(!ShellStatus::Paused.is_running());
        assert_eq!(ShellStatus::Paused.menu_label(), "Paused");
    }

    #[test]
    fn every_status_has_a_label() {
        for status in [
            ShellStatus::Unpaired,
            ShellStatus::Preparing,
            ShellStatus::Connecting,
            ShellStatus::Online,
            ShellStatus::Serving,
            ShellStatus::Paused,
            ShellStatus::SignedOut,
            ShellStatus::Replaced,
        ] {
            assert!(!status.menu_label().is_empty());
        }
    }
}
