//! The Server's own updates. Every package but the client's copy reads the
//! release's `server.json`, Tauri's updater manifest, at start and every
//! hour. The command-line archive installs itself and starts again; the
//! window app installs through Tauri's updater; a container only says a newer
//! image exists.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use futures_util::StreamExt;
use semver::Version;
use serde::{Deserialize, Serialize};

use crate::events::LocalEvent;
use crate::fail::fail;
use crate::state::SharedState;

pub const PUBLIC_KEY: &str = env!("HEARTHSCALE_UPDATE_KEY");

const CHECK_EVERY: Duration = Duration::from_secs(3600);

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Package {
    Client,
    Window,
    Archive,
    Container,
}

impl Package {
    /// What a `hearthd` command runs from.
    pub fn of_command() -> Package {
        if std::env::var_os("HEARTHSCALE_CONTAINER").is_some() {
            Package::Container
        } else if crate::paths::in_client() {
            Package::Client
        } else {
            Package::Archive
        }
    }
}

pub fn manifest_url() -> &'static str {
    if std::env::var("HEARTHSCALE_MOCK_UPDATES").as_deref() == Ok("1") {
        "http://127.0.0.1:7284/server.json"
    } else {
        env!("HEARTHSCALE_UPDATE_MANIFEST")
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    version: String,
    #[serde(default)]
    notes: String,
    platforms: HashMap<String, Platform>,
    staging_percentage: Option<u8>,
}

#[derive(Clone, Deserialize)]
struct Platform {
    url: String,
    signature: String,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Available {
    pub version: String,
    pub notes: String,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
pub struct Progress {
    pub received: u64,
    pub total: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    pub version: String,
    pub package: Package,
    pub available: Option<Available>,
    pub installing: Option<Progress>,
    pub error: Option<String>,
}

#[derive(Default)]
struct Held {
    offer: Option<(Available, HashMap<String, Platform>)>,
    installing: Option<Progress>,
    error: Option<String>,
    restart: Option<PathBuf>,
}

pub struct Updates {
    package: Package,
    held: Mutex<Held>,
}

impl Updates {
    pub fn new(package: Package) -> Updates {
        Updates {
            package,
            held: Mutex::new(Held::default()),
        }
    }

    pub fn shown(&self) -> Shown {
        let held = self.held.lock().unwrap();
        Shown {
            version: env!("CARGO_PKG_VERSION").to_owned(),
            package: self.package,
            available: held.offer.as_ref().map(|(offer, _)| offer.clone()),
            installing: held.installing,
            error: held.error.clone(),
        }
    }

    /// The program to start in place of this one once the daemon has shut
    /// down: the archive's new `hearthd`.
    pub fn restart(&self) -> Option<PathBuf> {
        self.held.lock().unwrap().restart.clone()
    }
}

pub async fn run(state: SharedState) {
    if state.server_update.package == Package::Client {
        return;
    }
    if state.server_update.package == Package::Archive {
        tidy();
    }
    loop {
        if let Err(error) = check(&state).await {
            tracing::warn!("the Server's update was not read: {error:#}");
        }
        tokio::time::sleep(CHECK_EVERY).await;
    }
}

pub async fn check(state: &SharedState) -> Result<()> {
    let manifest: Manifest = state
        .http
        .get(manifest_url())
        .timeout(Duration::from_secs(30))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await
        .context("reading server.json")?;
    let newer = Version::parse(&manifest.version)? > Version::parse(env!("CARGO_PKG_VERSION"))?;
    let reaches = manifest
        .staging_percentage
        .is_none_or(|share| share_of_install() < share);
    let offer = (newer && reaches).then_some((
        Available {
            version: manifest.version,
            notes: manifest.notes,
        },
        manifest.platforms,
    ));
    {
        let mut held = state.server_update.held.lock().unwrap();
        held.offer = offer;
        held.error = None;
    }
    state.events.local(LocalEvent::ServerUpdate);
    Ok(())
}

/// This install's place among every install, 0 to 99, which a staged
/// release reaches when its share is above it.
fn share_of_install() -> u8 {
    let path = crate::paths::data_dir().join("update-share");
    if let Some(share) = std::fs::read_to_string(&path)
        .ok()
        .and_then(|text| text.trim().parse::<u8>().ok())
        .filter(|share| *share < 100)
    {
        return share;
    }
    let share = rand::random_range(0..100u8);
    let _ = std::fs::write(&path, share.to_string());
    share
}

/// Starts installing the newer archive over this one; once it is in place
/// the daemon shuts down for `restart` to start the new program.
pub fn install(state: &SharedState) -> Result<()> {
    let updates = &state.server_update;
    if updates.package != Package::Archive {
        return Err(fail(
            "invalid_request",
            match updates.package {
                Package::Container => "Pull the newer image and start the container again.",
                Package::Window => "Update in the Server window on the Server's computer.",
                _ => "Hearthscale updates this Server.",
            },
        ));
    }
    let key = format!(
        "{}-{}-hearthd",
        std::env::consts::OS,
        std::env::consts::ARCH
    );
    let (version, platform) = {
        let mut held = updates.held.lock().unwrap();
        if held.installing.is_some() {
            return Err(fail("invalid_request", "The update is already installing."));
        }
        let (offer, platforms) = held
            .offer
            .as_ref()
            .ok_or_else(|| fail("invalid_request", "No newer version is available."))?;
        let platform = platforms.get(&key).cloned().ok_or_else(|| {
            fail(
                "invalid_request",
                format!("The release has no {key} package."),
            )
        })?;
        let version = offer.version.clone();
        held.installing = Some(Progress {
            received: 0,
            total: 0,
        });
        held.error = None;
        (version, platform)
    };
    state.events.local(LocalEvent::ServerUpdate);
    let state = state.clone();
    tokio::spawn(async move {
        let placed = place(&state, &platform, &version).await;
        let mut held = state.server_update.held.lock().unwrap();
        match placed {
            Ok(exe) => {
                held.restart = Some(exe);
                drop(held);
                state.quit.notify_waiters();
            }
            Err(error) => {
                held.installing = None;
                held.error = Some(format!("{error:#}"));
                drop(held);
                tidy();
                state.events.local(LocalEvent::ServerUpdate);
            }
        }
    });
    Ok(())
}

async fn place(state: &SharedState, platform: &Platform, version: &str) -> Result<PathBuf> {
    let response = state
        .http
        .get(&platform.url)
        .send()
        .await?
        .error_for_status()?;
    let total = response.content_length().unwrap_or(0);
    let mut bytes = Vec::with_capacity(total as usize);
    let mut stream = response.bytes_stream();
    let mut told = 0;
    while let Some(chunk) = stream.next().await {
        bytes.extend_from_slice(&chunk?);
        if bytes.len() as u64 - told >= total / 50 {
            told = bytes.len() as u64;
            state.server_update.held.lock().unwrap().installing = Some(Progress {
                received: told,
                total,
            });
            state.events.local(LocalEvent::ServerUpdate);
        }
    }
    verify(&bytes, &platform.signature)?;
    let exe = std::env::current_exe()?;
    let bin = exe
        .parent()
        .ok_or_else(|| anyhow!("hearthd has no folder"))?
        .to_path_buf();
    let staging = bin.join(".update");
    let _ = std::fs::remove_dir_all(&staging);
    std::fs::create_dir_all(&staging)?;
    let url = platform.url.clone();
    let unpacked = staging.clone();
    tokio::task::spawn_blocking(move || unpack(&bytes, &url, &unpacked)).await??;
    let name = exe
        .file_name()
        .ok_or_else(|| anyhow!("hearthd has no file name"))?;
    let new = staging.join(name);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&new, std::fs::Permissions::from_mode(0o755))?;
    }
    let stated = tokio::process::Command::new(&new)
        .arg("--version")
        .output()
        .await
        .context("starting the new hearthd")?;
    let stated = String::from_utf8_lossy(&stated.stdout);
    if stated.split_whitespace().last() != Some(version) {
        return Err(anyhow!(
            "the downloaded program is {}, not {version}",
            stated.trim()
        ));
    }
    for entry in std::fs::read_dir(&staging)? {
        let entry = entry?;
        let target = bin.join(entry.file_name());
        if target == exe {
            replace_running(&entry.path(), &exe)?;
        } else if target.is_dir() {
            std::fs::remove_dir_all(&target)?;
            std::fs::rename(entry.path(), &target)?;
        } else {
            let _ = std::fs::remove_file(&target);
            std::fs::rename(entry.path(), &target)?;
        }
    }
    std::fs::remove_dir_all(&staging)?;
    Ok(exe)
}

fn verify(bytes: &[u8], signature: &str) -> Result<()> {
    let decode = |text: &str| -> Result<String> {
        use base64::Engine as _;
        Ok(String::from_utf8(
            base64::engine::general_purpose::STANDARD.decode(text.trim())?,
        )?)
    };
    let key = minisign_verify::PublicKey::decode(&decode(PUBLIC_KEY)?)?;
    let signature = minisign_verify::Signature::decode(&decode(signature)?)?;
    key.verify(bytes, &signature, true)
        .map_err(|_| anyhow!("the update's signature does not match the release's key"))
}

fn unpack(bytes: &[u8], url: &str, into: &Path) -> Result<()> {
    if url.ends_with(".zip") {
        zip::ZipArchive::new(std::io::Cursor::new(bytes))?.extract(into)?;
    } else {
        tar::Archive::new(flate2::read::GzDecoder::new(bytes)).unpack(into)?;
    }
    Ok(())
}

/// A running program cannot be overwritten on Windows, but it can be moved
/// aside; the moved copy goes at the next start.
fn replace_running(new: &Path, exe: &Path) -> Result<()> {
    if cfg!(windows) {
        let aside = exe.with_extension("old");
        let _ = std::fs::remove_file(&aside);
        std::fs::rename(exe, &aside)?;
    }
    std::fs::rename(new, exe)?;
    Ok(())
}

fn tidy() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(exe.with_extension("old"));
        if let Some(bin) = exe.parent() {
            let _ = std::fs::remove_dir_all(bin.join(".update"));
        }
    }
}

/// Starts the new program with this one's arguments: in this process's
/// place on Unix, beside it on Windows, where this process then exits.
pub fn restart(exe: &Path) -> Result<()> {
    let mut command = std::process::Command::new(exe);
    command.args(std::env::args_os().skip(1));
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        Err(command.exec().into())
    }
    #[cfg(not(unix))]
    {
        command.spawn()?;
        Ok(())
    }
}
