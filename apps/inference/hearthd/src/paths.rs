//! All persistent state lives under the one Hearthscale root this platform
//! gives the product family: `%LOCALAPPDATA%\Hearthscale` on Windows,
//! `~/Library/Application Support/Hearthscale` on macOS and
//! `$XDG_DATA_HOME/hearthscale`, or `~/.local/share/hearthscale`, on Linux.
//! Each program of the family owns exactly one subfolder of it. The bundle
//! root — the catalogue the release ships — sits beside the running
//! executable and is never written.

use std::path::PathBuf;
use std::sync::RwLock;

/// The person's home folder as the system names it, `USERPROFILE` on
/// Windows and `HOME` elsewhere; none where it names none.
pub fn home() -> Option<PathBuf> {
    #[cfg(windows)]
    let var = "USERPROFILE";
    #[cfg(unix)]
    let var = "HOME";
    std::env::var_os(var)
        .filter(|home| !home.is_empty())
        .map(PathBuf::from)
}

/// The root every program of the family shares on this machine.
#[cfg(windows)]
fn root_dir() -> PathBuf {
    PathBuf::from(std::env::var("LOCALAPPDATA").expect("LOCALAPPDATA is set")).join("Hearthscale")
}

#[cfg(target_os = "macos")]
fn root_dir() -> PathBuf {
    home()
        .expect("HOME is set")
        .join("Library")
        .join("Application Support")
        .join("Hearthscale")
}

#[cfg(target_os = "linux")]
fn root_dir() -> PathBuf {
    std::env::var("XDG_DATA_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|_| home().expect("HOME is set").join(".local").join("share"))
        .join("hearthscale")
}

pub fn data_dir() -> PathBuf {
    root_dir().join(crate::contract::INFERENCE_FOLDER)
}

/// The platform daemon's discovery file, which names the port its own
/// OpenAI endpoint listens on.
pub fn platform_discovery_file() -> PathBuf {
    root_dir().join("platform").join("hearthp.json")
}

/// The folder the person chose for the models, while one is chosen.
static MODELS_FOLDER: RwLock<Option<PathBuf>> = RwLock::new(None);

/// The models folder of a Server whose settings name none.
pub fn default_models_dir() -> PathBuf {
    data_dir().join("models")
}

/// Where the models live: the folder the settings name, else the default.
pub fn models_dir() -> PathBuf {
    MODELS_FOLDER
        .read()
        .unwrap()
        .clone()
        .unwrap_or_else(default_models_dir)
}

/// Points every model path at the folder the settings name.
pub fn set_models_dir(folder: Option<PathBuf>) {
    *MODELS_FOLDER.write().unwrap() = folder;
}

/// The record of a move of the models folder under way, which the next
/// start reads where the move did not end.
pub fn models_move_file() -> PathBuf {
    data_dir().join("models-move.json")
}

/// Where a download lands before its hash is checked.
pub fn partial_dir() -> PathBuf {
    models_dir().join(".partial")
}

pub fn shared_files_dir() -> PathBuf {
    models_dir().join(".shared")
}

pub fn settings_file() -> PathBuf {
    data_dir().join("settings.json")
}

/// The user's per-model load defaults, one layer of the resolution order.
pub fn model_settings_file() -> PathBuf {
    data_dir().join("model-settings.json")
}

pub fn download_intents_file() -> PathBuf {
    data_dir().join("download-intents.json")
}

/// What loads and requests took on this computer, one JSON line each; the
/// file before it rotated sits beside it with `.1` in its name.
pub fn measurements_file() -> PathBuf {
    data_dir().join("measurements.jsonl")
}

/// A server family's router preset, written from the library before its
/// router starts.
pub fn preset_file(kind: &str) -> PathBuf {
    data_dir().join(format!("hearthscale-{kind}.ini"))
}

/// The machine-shared root: the themes and the appearance preference live
/// once for the whole product family, beside each program's own folder.
pub fn shared_dir() -> PathBuf {
    root_dir().join("shared")
}

/// Every engine this install holds, fetched on first boot or as a pack the
/// user chose, beside `engines.json`.
pub fn engines_dir() -> PathBuf {
    data_dir().join("engines")
}

pub fn engines_file() -> PathBuf {
    engines_dir().join("engines.json")
}

/// One record per installation plan, named by the plan's digest.
pub fn plans_dir() -> PathBuf {
    data_dir().join("plans")
}

/// The files media jobs read, one per upload, named by its id.
pub fn uploads_dir() -> PathBuf {
    data_dir().join("uploads")
}

/// The working files and the outputs of media jobs.
pub fn jobs_dir() -> PathBuf {
    data_dir().join("jobs")
}

/// The folder this program runs from.
fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|d| d.to_path_buf()))
        .unwrap_or_default()
}

/// The daemon's own directory, which carries the release's catalogue: the
/// Cargo profile directory in a checkout, and
/// `resources/inference` in an installed tree — inside
/// `Hearthscale.app/Contents/Resources` on macOS and inside the AppImage's
/// mount on Linux. Two packaged programs are the exception. A macOS
/// application bundle runs from `Contents/MacOS`, and everything the bundle
/// carries beside it sits in `Contents/Resources`. The Server's AppImage runs
/// from `usr/bin`, and Tauri's bundler puts its resources in
/// `usr/lib/<product name>`.
pub fn bundle_root() -> PathBuf {
    let dir = exe_dir();
    #[cfg(target_os = "macos")]
    if dir.file_name().is_some_and(|name| name == "MacOS")
        && dir
            .parent()
            .and_then(|up| up.file_name())
            .is_some_and(|name| name == "Contents")
    {
        return dir.with_file_name("Resources");
    }
    #[cfg(target_os = "linux")]
    if dir.file_name().is_some_and(|name| name == "bin") {
        let lib = dir.with_file_name("lib").join("Hearthscale Server");
        if lib.join("catalog.json").is_file() {
            return lib;
        }
    }
    dir
}

/// Whether this program is the copy the Hearthscale app carries, in the
/// app's `resources/inference`: the app starts that Server itself.
pub fn in_client() -> bool {
    let dir = exe_dir();
    dir.file_name().is_some_and(|name| name == "inference")
        && dir
            .parent()
            .and_then(|up| up.file_name())
            .is_some_and(|name| name.eq_ignore_ascii_case("resources"))
}

/// The release's curated model set, read from the bundle and never fetched.
pub fn catalog_file() -> PathBuf {
    bundle_root().join("catalog.json")
}

pub fn secret_key_file() -> PathBuf {
    data_dir().join("device.key")
}

/// Separate identity for this binary's client subcommands, so dialing a
/// device (even this one) looks exactly like any other remote peer.
pub fn client_key_file() -> PathBuf {
    data_dir().join("client.key")
}

pub fn grants_file() -> PathBuf {
    data_dir().join("grants.json")
}

pub fn knocks_file() -> PathBuf {
    data_dir().join("knocks.json")
}

pub fn managers_file() -> PathBuf {
    data_dir().join("managers.json")
}

pub fn stopped_managers_file() -> PathBuf {
    data_dir().join("stopped-managers.json")
}

pub fn ensure_dirs() -> std::io::Result<()> {
    std::fs::create_dir_all(data_dir())?;
    std::fs::create_dir_all(engines_dir())?;
    std::fs::create_dir_all(plans_dir())?;
    Ok(())
}
