//! Where the daemon points and where it keeps its files.
//!
//! Defaults are production. Every field has an environment override so the
//! same binary can be run against `docker compose` without a rebuild — which
//! is also how the broker integration test drives it.

use std::path::PathBuf;

/// Live broker. Pairing and the device socket are both served from here.
pub const DEFAULT_BROKER_URL: &str = "https://broker.hearthscale.com";
/// Where the user types the pairing code.
pub const DEFAULT_APP_URL: &str = "https://app.hearthscale.com";
/// Path of the device plane on the broker.
pub const DEVICE_SOCKET_PATH: &str = "/ws/device";

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("broker url {0} is not http(s)")]
    UnsupportedScheme(String),
    #[error("cannot determine a home directory for the data dir")]
    NoHomeDirectory,
}

#[derive(Debug, Clone)]
pub struct Config {
    /// Origin for `/pair/init` and `/pair/poll`, without a trailing slash.
    pub broker_url: String,
    /// Base URL of the web app, for the pairing instructions.
    pub app_url: String,
    /// `~/Library/Application Support/Hearthscale` by default.
    pub data_dir: PathBuf,
    /// The `llama-server` sidecar.
    pub engine_binary: PathBuf,
    /// `engine_binary` was chosen by a human (`HEARTH_ENGINE_BINARY` or
    /// `--engine-binary`), so backend selection must stand aside.
    pub engine_binary_explicit: bool,
    /// Directory of per-backend engine builds (`win-cuda/`, `win-vulkan/`,
    /// `win-cpu/`). `None` means single-build: always on macOS, and on
    /// Windows when nothing multi-backend is installed.
    pub engine_root: Option<PathBuf>,
    /// Catalog id to run instead of the memory-based recommendation
    /// (`HEARTH_MODEL`). The stopgap until a real model picker exists: the
    /// recommendation optimises for the largest model that fits, and the
    /// machine's owner may prefer a faster one.
    pub model_override: Option<String>,
}

impl Config {
    /// Production defaults, with `HEARTH_*` overrides applied.
    pub fn from_env() -> Result<Self, ConfigError> {
        let broker_url = env("HEARTH_BROKER_URL").unwrap_or_else(|| DEFAULT_BROKER_URL.to_owned());
        let app_url = env("HEARTH_APP_URL").unwrap_or_else(|| DEFAULT_APP_URL.to_owned());

        let data_dir = match env("HEARTH_DATA_DIR") {
            Some(dir) => PathBuf::from(dir),
            None => default_data_dir()?,
        };

        let (engine_binary, engine_binary_explicit) = match env("HEARTH_ENGINE_BINARY") {
            Some(path) => (PathBuf::from(path), true),
            None => (crate::engine::default_binary_path(), false),
        };

        let engine_root = env("HEARTH_ENGINE_ROOT").map(PathBuf::from).or_else(default_engine_root);

        Ok(Self {
            broker_url: broker_url.trim_end_matches('/').to_owned(),
            app_url: app_url.trim_end_matches('/').to_owned(),
            data_dir,
            engine_binary,
            engine_binary_explicit,
            engine_root,
            model_override: env("HEARTH_MODEL"),
        })
    }

    /// The device socket URL, derived from the broker origin.
    ///
    /// Derived rather than configured separately: two URLs that must always
    /// name the same host is two chances to point the socket at production
    /// while pairing against localhost, and that failure looks like an
    /// authentication bug.
    pub fn device_socket_url(&self) -> Result<String, ConfigError> {
        let rest = if let Some(rest) = self.broker_url.strip_prefix("https://") {
            format!("wss://{rest}")
        } else if let Some(rest) = self.broker_url.strip_prefix("http://") {
            format!("ws://{rest}")
        } else {
            return Err(ConfigError::UnsupportedScheme(self.broker_url.clone()));
        };

        Ok(format!("{rest}{DEVICE_SOCKET_PATH}"))
    }

    /// Where the user enters the pairing code.
    pub fn pairing_url(&self) -> String {
        format!("{}/pair", self.app_url)
    }

    pub fn models_dir(&self) -> PathBuf {
        self.data_dir.join("models")
    }

    /// Where the model catalog is served from.
    ///
    /// On the app host rather than the broker: the broker is the device-facing
    /// socket service, and this is fetched over plain HTTPS before a device
    /// token exists.
    pub fn catalog_url(&self) -> String {
        format!("{}/api/catalog", self.app_url)
    }

    /// Last catalog the API served, kept so an outage cannot stop an
    /// already-working Mac from coming online. Nothing else writes it, and a
    /// corrupt one is treated as absent rather than repaired.
    pub fn catalog_cache_path(&self) -> PathBuf {
        self.data_dir.join("catalog.json")
    }

    /// Where the running sidecar's pid is recorded, so the next start can reap
    /// one left behind by a `SIGKILL` (`SHORTCUTS.md` §8.19).
    pub fn sidecar_record_path(&self) -> PathBuf {
        self.data_dir.join("engine.pid")
    }

    /// The agent's files (`docs/mvp/06-agent-harness.md` §2). Files rather
    /// than database rows: the policy — and later the prompt and memory — are
    /// the user's, and a machine with no network must still be able to read
    /// them.
    pub fn agent_dir(&self) -> PathBuf {
        self.data_dir.join("agent")
    }

    /// Durable permission grants and the folder allowlist.
    pub fn agent_policy_path(&self) -> PathBuf {
        self.agent_dir().join("policy.json")
    }

    /// MCP server configuration. Lives in the agent directory deliberately:
    /// the Phase 2 denylist refuses that directory in both directions, so a
    /// model that can write files still cannot give itself a new server.
    pub fn agent_mcp_path(&self) -> PathBuf {
        self.agent_dir().join("mcp.json")
    }

    /// Notes the agent recorded with `remember`, loaded as the last segment of
    /// every system prompt. The one file the denylist has an exception for,
    /// and the exception is exactly this wide: `remember` writes here without
    /// consulting the allowlist, and nothing else can reach it.
    pub fn agent_memory_path(&self) -> PathBuf {
        self.agent_dir().join("memory.md")
    }

    /// Installed skills, one directory each. Readable by the agent —
    /// dereferencing a skill's own files is the point of skills — while writes
    /// under the agent directory stay refused, so the model cannot author
    /// itself a new capability.
    pub fn agent_skills_dir(&self) -> PathBuf {
        self.agent_dir().join(crate::agent::policy::SKILLS_DIR)
    }

    /// Base for the single-instance lock. Deliberately the **default**
    /// application-support directory, not `data_dir`: two daemons pointed at
    /// different `--data-dir`s still share one Keychain token, so keying the
    /// lock on the directory would miss the collision it exists to prevent.
    pub fn lock_base_dir() -> Result<PathBuf, ConfigError> {
        default_data_dir()
    }
}

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|value| !value.trim().is_empty())
}

#[cfg(unix)]
fn default_data_dir() -> Result<PathBuf, ConfigError> {
    let home = std::env::var("HOME").map_err(|_| ConfigError::NoHomeDirectory)?;
    Ok(PathBuf::from(home).join("Library/Application Support/Hearthscale"))
}

/// `%LOCALAPPDATA%\com.hearthscale.hearth` — local, not roaming: model
/// weights are multi-gigabyte and machine-specific, exactly what roaming
/// profiles must not synchronize. Keyed by the bundle identifier because the
/// NSIS installer owns the friendly name: it installs the app into
/// `%LOCALAPPDATA%\Hearthscale`, and data must never share a directory whose
/// contents an uninstaller deletes.
#[cfg(windows)]
fn default_data_dir() -> Result<PathBuf, ConfigError> {
    let base = std::env::var("LOCALAPPDATA").map_err(|_| ConfigError::NoHomeDirectory)?;
    let dir = PathBuf::from(base).join("com.hearthscale.hearth");
    migrate_legacy_data_dir(&dir);
    Ok(dir)
}

/// Move the data entries out of the pre-rename location
/// (`%LOCALAPPDATA%\Hearthscale`, which the installer now claims) into the
/// identifier-keyed directory. Entry-by-entry rather than a whole-directory
/// rename: after an upgrade the old directory also holds freshly installed
/// application files, which must stay where the uninstaller expects them.
/// Same-volume renames, so even the model weights move instantly.
#[cfg(windows)]
fn migrate_legacy_data_dir(new_dir: &std::path::Path) {
    let Some(base) = new_dir.parent() else { return };
    let legacy = base.join("Hearthscale");
    if !legacy.is_dir() {
        return;
    }

    for entry in ["catalog.json", "models", "locks"] {
        let from = legacy.join(entry);
        let to = new_dir.join(entry);
        if !from.exists() || to.exists() {
            continue;
        }
        if let Err(error) = std::fs::create_dir_all(new_dir) {
            tracing::warn!(%error, "could not create the data directory; skipping migration");
            return;
        }
        if let Err(error) = std::fs::rename(&from, &to) {
            tracing::warn!(%error, entry, "could not migrate a legacy data entry");
        }
    }
}

/// Where the installer leaves the per-backend engine builds: `sidecar-bin\`
/// beside the executable. Only claimed when it actually exists, so a dev
/// binary without an installed tree falls back to the single-build path and
/// its explicit error message.
#[cfg(windows)]
fn default_engine_root() -> Option<PathBuf> {
    let root = std::env::current_exe().ok()?.parent()?.join("sidecar-bin");
    root.is_dir().then_some(root)
}

/// macOS is single-build; the Tauri shell fills this in for the bundle
/// layout if multi-backend ever arrives there.
#[cfg(not(windows))]
fn default_engine_root() -> Option<PathBuf> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(broker_url: &str) -> Config {
        Config {
            broker_url: broker_url.to_owned(),
            app_url: DEFAULT_APP_URL.into(),
            data_dir: PathBuf::from("/tmp/hearth"),
            engine_binary: PathBuf::from("/tmp/llama-server"),
            engine_binary_explicit: false,
            engine_root: None,
            model_override: None,
        }
    }

    #[test]
    fn derives_a_secure_socket_url_from_a_secure_origin() {
        assert_eq!(
            config(DEFAULT_BROKER_URL).device_socket_url().unwrap(),
            "wss://broker.hearthscale.com/ws/device"
        );
    }

    #[test]
    fn derives_a_plain_socket_url_for_local_development() {
        // `docker compose` serves the broker over plain HTTP; forcing wss
        // there would make the local loop untestable.
        assert_eq!(
            config("http://127.0.0.1:8080").device_socket_url().unwrap(),
            "ws://127.0.0.1:8080/ws/device"
        );
    }

    #[test]
    fn rejects_an_origin_that_is_not_http() {
        let error = config("ws://broker.hearthscale.com").device_socket_url().unwrap_err();
        assert!(matches!(error, ConfigError::UnsupportedScheme(_)));
    }

    #[test]
    fn pairing_url_matches_the_route_the_web_app_serves() {
        // The app hostname is the product namespace; no extra /app prefix.
        assert_eq!(config(DEFAULT_BROKER_URL).pairing_url(), "https://app.hearthscale.com/pair");
    }

    #[test]
    fn models_live_under_the_data_dir() {
        assert_eq!(config(DEFAULT_BROKER_URL).models_dir(), PathBuf::from("/tmp/hearth/models"));
    }
}
