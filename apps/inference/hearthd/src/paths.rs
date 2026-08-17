//! All persistent state lives under %LOCALAPPDATA%\Hearthscale\inference.
//! The Hearthscale root is shared across the product family; each app owns
//! exactly one subfolder of it.

use std::path::PathBuf;

pub fn data_dir() -> PathBuf {
    PathBuf::from(std::env::var("LOCALAPPDATA").expect("LOCALAPPDATA is set"))
        .join("Hearthscale")
        .join("inference")
}

pub fn models_dir() -> PathBuf {
    data_dir().join("models")
}

/// The machine-shared root: themes and plugins install once for the whole
/// product family, beside each app's own folder.
pub fn shared_dir() -> PathBuf {
    PathBuf::from(std::env::var("LOCALAPPDATA").expect("LOCALAPPDATA is set"))
        .join("Hearthscale")
        .join("shared")
}

pub fn plugins_dir() -> PathBuf {
    shared_dir().join("plugins")
}

pub fn engines_dir() -> PathBuf {
    data_dir().join("engines")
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

pub fn ensure_dirs() -> std::io::Result<()> {
    std::fs::create_dir_all(models_dir())?;
    std::fs::create_dir_all(engines_dir())?;
    Ok(())
}
