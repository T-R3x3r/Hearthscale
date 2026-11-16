//! Where the platform keeps its state: one data root per install, per OS,
//! never inside a synced folder. `HEARTHSCALE_DATA_ROOT` overrides it so a
//! scratch daemon and a real one can exist at once.

use std::env;
use std::path::{Path, PathBuf};

use contract::names::{
    DATA_ROOT_VARIABLE, DISCOVERY_FILE, PLATFORM_FOLDER, PRODUCT_FOLDER, PRODUCT_FOLDER_XDG,
    SHARED_FOLDER,
};
use models::INFERENCE_FOLDER;
use toolkit::paths::resolve;

fn home() -> PathBuf {
    env::home_dir().unwrap_or_default()
}

/// The one Hearthscale folder of this user, per OS, which holds the
/// platform's data root and the inference Server's.
fn product_root() -> Result<PathBuf, String> {
    if cfg!(windows) {
        let local = env::var_os("LOCALAPPDATA")
            .filter(|l| !l.is_empty())
            .ok_or("LOCALAPPDATA is not set")?;
        Ok(PathBuf::from(local).join(PRODUCT_FOLDER))
    } else if cfg!(target_os = "macos") {
        Ok(home()
            .join("Library")
            .join("Application Support")
            .join(PRODUCT_FOLDER))
    } else {
        let base = env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home().join(".local").join("share"));
        Ok(base.join(PRODUCT_FOLDER_XDG))
    }
}

/// The data root the daemon and every command read:
/// `HEARTHSCALE_DATA_ROOT`, else the platform's own.
pub fn platform_data_root() -> Result<PathBuf, String> {
    if let Some(root) = env::var_os(DATA_ROOT_VARIABLE).filter(|r| !r.is_empty()) {
        return Ok(resolve(Path::new(&root)));
    }
    installed_data_root()
}

pub fn installed_data_root() -> Result<PathBuf, String> {
    Ok(product_root()?.join(PLATFORM_FOLDER))
}

/// The settings every Hearthscale program of this user reads, beside the
/// data roots. `HEARTHSCALE_DATA_ROOT` never moves it.
pub fn shared_root() -> Result<PathBuf, String> {
    Ok(product_root()?.join(SHARED_FOLDER))
}

/// This computer's inference Server's data root. `HEARTHSCALE_DATA_ROOT`
/// never moves it: the Server reads no such variable.
pub fn inference_data_root() -> Result<PathBuf, String> {
    Ok(product_root()?.join(INFERENCE_FOLDER))
}

/// What the data root holds besides the trees agents work in: the
/// platform's own state and the person's own prompt and skills, which no
/// tool reads or writes below Bypass all permissions. Agents work in the
/// workspace, and the memory tool keeps its notes under `roots`.
pub fn protected_data_root_entries(data_root: &Path) -> Vec<PathBuf> {
    [
        "sessions",
        "apps",
        "app-data",
        "python",
        "app-skills",
        "assets",
        "connectors",
        "market-staging",
        "programs",
        "processes",
        "prompt",
        "skills",
        "logs",
        "authority.jsonl",
        "apps.json",
        "app-settings.json",
        "hands.json",
        "grants.json",
        "levels.json",
        "skills.json",
        "providers.json",
        "connectors.json",
        "connector-grants.json",
        "app-servers.json",
        "memory.json",
        "projects.json",
        "market.json",
        "rooms.json",
        "opens.json",
        "renders.json",
        "sensors.json",
        "sensors.jsonl",
        "region.json",
        "triggers.json",
        "alarms.json",
        "folder-watches.json",
        "paired.json",
        "remotes.json",
        "remote-control.json",
        "model-api.json",
        "companion.json",
        "places.json",
        "files.db",
        "files.db-wal",
        "files.db-shm",
        "search.db",
        "search.db-wal",
        "search.db-shm",
        "index.db",
        "index.db-wal",
        "index.db-shm",
        "assets.db",
        "assets.db-wal",
        "assets.db-shm",
        "seq",
        "format.json",
        DISCOVERY_FILE,
        "hearthp.lock",
        "hearthp.lock-journal",
    ]
    .iter()
    .map(|name| data_root.join(name))
    .collect()
}

/// The deny-read set: credentials, key stores, browser profiles, the
/// platform's own entries under its data root, all but the workspace and
/// the memory stores, and the inference Server's data root, whose key the
/// account's Servers trust. It is a deny list, not a policy engine:
/// enumerated here, enforced everywhere.
pub fn deny_read_roots(data_root: &Path) -> Vec<PathBuf> {
    let home = home();
    let mut roots = protected_data_root_entries(data_root);
    roots.extend(inference_data_root());
    roots.extend([
        home.join(".ssh"),
        home.join(".aws"),
        home.join(".gnupg"),
        home.join(".password-store"),
    ]);
    if cfg!(windows) {
        let app_data = env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join("AppData").join("Roaming"));
        let local = env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join("AppData").join("Local"));
        roots.extend([
            app_data.join("Microsoft").join("Credentials"),
            app_data.join("Microsoft").join("Protect"),
            local.join("Microsoft").join("Credentials"),
            local.join("Google").join("Chrome").join("User Data"),
            local.join("Microsoft").join("Edge").join("User Data"),
            local
                .join("BraveSoftware")
                .join("Brave-Browser")
                .join("User Data"),
            app_data.join("Mozilla").join("Firefox"),
        ]);
    } else if cfg!(target_os = "macos") {
        let support = home.join("Library").join("Application Support");
        roots.extend([
            home.join("Library").join("Keychains"),
            support.join("Google").join("Chrome"),
            support.join("Microsoft Edge"),
            support.join("BraveSoftware").join("Brave-Browser"),
            support.join("Firefox"),
        ]);
    } else {
        let config = env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".config"));
        let data = env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".local").join("share"));
        roots.extend([
            data.join("keyrings"),
            config.join("google-chrome"),
            config.join("microsoft-edge"),
            config.join("BraveSoftware"),
            home.join(".mozilla").join("firefox"),
        ]);
    }
    roots
}

/// The JS host's worker program, built beside this one.
pub fn worker_program() -> std::io::Result<PathBuf> {
    Ok(env::current_exe()?.with_file_name(if cfg!(windows) {
        "hearthscale-jshost.exe"
    } else {
        "hearthscale-jshost"
    }))
}
