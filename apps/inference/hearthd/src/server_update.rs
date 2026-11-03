use std::collections::HashMap;
use std::ffi::OsString;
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

const PUBLIC_KEY: &str = env!("HEARTHSCALE_UPDATE_KEY");

const CHECK_EVERY: Duration = Duration::from_secs(3600);

const STALL: Duration = Duration::from_secs(60);

const STAGING: &str = ".update";

const BACKUP: &str = ".backup-";

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Package {
    Client,
    Window,
    Archive,
    Container,
}

impl Package {
    pub fn of_command() -> Package {
        if std::env::var_os("HEARTHSCALE_CONTAINER").is_some() {
            Package::Container
        } else if crate::paths::in_client() {
            Package::Client
        } else {
            Package::Archive
        }
    }

    pub fn how_to_update(self) -> &'static str {
        match self {
            Package::Client => "Hearthscale updates this Server.",
            Package::Window => "Update in the Server window on the Server's computer.",
            Package::Archive => "Run `hearthd update`.",
            Package::Container => "Pull the newer image and start the container again.",
        }
    }
}

fn manifest_url() -> &'static str {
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
    if state.server_update.package == Package::Client {
        return Err(fail("invalid_request", Package::Client.how_to_update()));
    }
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

pub fn install(state: &SharedState) -> Result<()> {
    let updates = &state.server_update;
    if updates.package != Package::Archive {
        return Err(fail("invalid_request", updates.package.how_to_update()));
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
                if let Ok((_, bin)) = installed() {
                    let _ = std::fs::remove_dir_all(bin.join(STAGING));
                }
                state.events.local(LocalEvent::ServerUpdate);
            }
        }
    });
    Ok(())
}

async fn place(state: &SharedState, platform: &Platform, version: &str) -> Result<PathBuf> {
    let bytes = download(state, &platform.url).await?;
    verify(&bytes, &platform.signature)?;
    let (exe, bin) = installed()?;
    let staging = bin.join(STAGING);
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
    swap(&staging, &bin, &exe)?;
    let _ = std::fs::remove_dir_all(&staging);
    Ok(exe)
}

async fn download(state: &SharedState, url: &str) -> Result<Vec<u8>> {
    let response = tokio::time::timeout(STALL, state.http.get(url).send())
        .await
        .map_err(|_| anyhow!("the download did not start"))??
        .error_for_status()?;
    let total = response.content_length().unwrap_or(0);
    let mut bytes = Vec::with_capacity(total as usize);
    let mut stream = response.bytes_stream();
    let mut told = 0;
    while let Some(chunk) = tokio::time::timeout(STALL, stream.next())
        .await
        .map_err(|_| anyhow!("the download stalled"))?
    {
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
    Ok(bytes)
}

fn installed() -> Result<(PathBuf, PathBuf)> {
    let exe = std::env::current_exe()?;
    let bin = exe
        .parent()
        .ok_or_else(|| anyhow!("hearthd has no folder"))?
        .to_path_buf();
    Ok((exe, bin))
}

fn swap(staging: &Path, bin: &Path, exe: &Path) -> Result<()> {
    let mut names = std::fs::read_dir(staging)?
        .map(|entry| entry.map(|entry| entry.file_name()))
        .collect::<std::io::Result<Vec<OsString>>>()?;
    names.sort_by_key(|name| bin.join(name) == exe);
    let backup = bin.join(format!("{BACKUP}{:08x}", rand::random::<u32>()));
    std::fs::create_dir(&backup)?;
    let moves: Vec<(PathBuf, PathBuf)> = names
        .iter()
        .filter(|name| bin.join(name).symlink_metadata().is_ok())
        .map(|name| (bin.join(name), backup.join(name)))
        .chain(
            names
                .iter()
                .map(|name| (staging.join(name), bin.join(name))),
        )
        .collect();
    let mut done = Vec::new();
    for (from, to) in moves {
        if let Err(error) = std::fs::rename(&from, &to) {
            for (from, to) in done.iter().rev() {
                let _ = std::fs::rename(to, from);
            }
            let _ = std::fs::remove_dir(&backup);
            let name = from.file_name().unwrap_or_default().to_string_lossy();
            return Err(anyhow!("could not replace {name}: {error}"));
        }
        done.push((from, to));
    }
    let _ = std::fs::remove_dir_all(&backup);
    Ok(())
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

fn tidy() {
    let Ok((_, bin)) = installed() else {
        return;
    };
    let Ok(entries) = std::fs::read_dir(&bin) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name == STAGING || name.starts_with(BACKUP) {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

pub fn restart(exe: &Path) -> Result<()> {
    let mut command = std::process::Command::new(exe);
    command.args(std::env::args_os().skip(1));
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        Err(command.exec().into())
    }
    #[cfg(windows)]
    {
        let mut child = command.spawn()?;
        unsafe { windows_sys::Win32::System::Console::SetConsoleCtrlHandler(None, 1) };
        std::process::exit(child.wait()?.code().unwrap_or(1));
    }
}
