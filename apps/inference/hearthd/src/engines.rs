//! Engines as versioned artefacts. The release pins one engine set
//! (`engine-set.json`, embedded); this install holds the rows of its
//! platform in the data root, where the daemon fetches each kind's default
//! row on first boot and an optional pack the user chose is downloaded. A
//! hardware survey says which rows can run here, and one row per engine
//! kind is selected; the daemon spawns that row and nothing else, so an
//! incompatible selection fails by name rather than descending to another
//! build.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::fail::fail;
use crate::paths;

#[derive(Clone, Serialize, Deserialize)]
pub struct Asset {
    pub url: String,
    pub sha256: String,
    pub bytes: u64,
    /// The libraries the archive carries that a machine may already hold
    /// on its path — a vendor's runtime — in which case the archive is not
    /// fetched, since the loader finds them where they are.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub libraries: Vec<String>,
}

/// Whether every library the asset carries is already on this machine's
/// path, so the asset need not be fetched. An asset that names none is
/// always fetched.
pub fn carried(asset: &Asset) -> bool {
    if asset.libraries.is_empty() {
        return false;
    }
    let dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).collect())
        .unwrap_or_default();
    asset
        .libraries
        .iter()
        .all(|name| dirs.iter().any(|dir| dir.join(name).is_file()))
}

/// The bytes an install of the row would fetch on this machine.
pub fn fetch_bytes(spec: &EngineSpec) -> u64 {
    spec.assets
        .iter()
        .filter(|a| !carried(a))
        .map(|a| a.bytes)
        .sum()
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Cpu {
    pub arch: String,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Gpu {
    pub make: Option<String>,
    pub framework: String,
}

/// One row of the release's engine set.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineSpec {
    pub name: String,
    pub engine: String,
    pub build: String,
    pub upstream_tag: String,
    pub platform: String,
    pub cpu: Cpu,
    pub gpu: Gpu,
    pub formats: Vec<String>,
    pub roles: Vec<String>,
    /// The row a machine of this architecture takes for the kind when
    /// nothing names another, fetched on first boot; every other row is a
    /// pack the user chooses.
    #[serde(rename = "default")]
    pub is_default: bool,
    /// The folder name under the engines directory.
    pub path: String,
    pub assets: Vec<Asset>,
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Compat {
    Compatible,
    GpuRequiredButNoneFound,
    GpuDriverUnsupported,
    NoSupportedGpus,
    InvalidCpuInstructionSetExtensions,
    IncompatiblePlatform,
    MissingLibraries,
    ErrorSurveyingHardware,
}

#[derive(Clone, Serialize)]
pub struct Status {
    pub state: Compat,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub received_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineRow {
    #[serde(flatten)]
    pub spec: EngineSpec,
    pub installed: bool,
    /// What an install would download here: the assets less those the
    /// machine already carries.
    pub fetch_bytes: u64,
    pub status: Status,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub installing: Option<Progress>,
}

/// One device the selected text engine can see.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub total_mib: u64,
    pub free_mib: u64,
}

/// The device memory a tier is measured against: the largest single
/// device the selected text engine lists, in MiB. A machine whose engine
/// lists no device has none, and takes the smallest tier.
#[cfg(not(target_os = "macos"))]
pub fn usable_device_mib(devices: &[Device]) -> u64 {
    devices.iter().map(|d| d.total_mib).max().unwrap_or(0)
}

/// Apple silicon shares one pool between the CPU and the GPU, so the
/// memory a tier is measured against is the machine's own total, in MiB.
#[cfg(target_os = "macos")]
pub fn usable_device_mib(_devices: &[Device]) -> u64 {
    memory_mib()
}

/// The machine's physical memory, in MiB.
#[cfg(target_os = "macos")]
pub fn memory_mib() -> u64 {
    std::process::Command::new("sysctl")
        .args(["-n", "hw.memsize"])
        .output()
        .ok()
        .and_then(|out| String::from_utf8(out.stdout).ok())
        .and_then(|text| text.trim().parse::<u64>().ok())
        .unwrap_or(0)
        / (1024 * 1024)
}

#[cfg(target_os = "linux")]
pub fn memory_mib() -> u64 {
    std::fs::read_to_string("/proc/meminfo")
        .ok()
        .and_then(|text| {
            text.lines()
                .find_map(|line| line.strip_prefix("MemTotal:"))
                .and_then(|rest| rest.split_whitespace().next())
                .and_then(|kib| kib.parse::<u64>().ok())
        })
        .unwrap_or(0)
        / 1024
}

#[cfg(windows)]
pub fn memory_mib() -> u64 {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut status = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        dwMemoryLoad: 0,
        ullTotalPhys: 0,
        ullAvailPhys: 0,
        ullTotalPageFile: 0,
        ullAvailPageFile: 0,
        ullTotalVirtual: 0,
        ullAvailVirtual: 0,
        ullAvailExtendedVirtual: 0,
    };
    if unsafe { GlobalMemoryStatusEx(&mut status) } == 0 {
        return 0;
    }
    status.ullTotalPhys / (1024 * 1024)
}

/// The tier that much device memory earns: `small` under 8 GiB, `mid` from
/// 8 to 16 GiB, `large` above it.
pub fn tier(usable_mib: u64) -> &'static str {
    match usable_mib {
        mib if mib < 8 * 1024 => "small",
        mib if mib <= 16 * 1024 => "mid",
        _ => "large",
    }
}

pub struct Engines {
    pub rows: Vec<EngineRow>,
    /// Engine kind → `<name>@<build>`.
    pub selected: BTreeMap<String, String>,
    /// The rows asked for on demand, by name: a boot fetches any of them
    /// not on disk, so an install cut off part way is finished.
    pub wanted: BTreeSet<String>,
    pub devices: Vec<Device>,
}

/// The host as the engine set names it: `win32 | darwin | linux` and
/// `x64 | arm64`.
pub fn host() -> (&'static str, &'static str) {
    let platform = match std::env::consts::OS {
        "windows" => "win32",
        "macos" => "darwin",
        other => other,
    };
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        other => other,
    };
    (platform, arch)
}

/// The release's rows for this platform, every architecture included so a
/// row of the wrong one is listed as incompatible rather than absent.
fn set() -> Vec<EngineSpec> {
    #[derive(Deserialize)]
    struct Set {
        engines: Vec<EngineSpec>,
    }
    let set: Set =
        serde_json::from_str(include_str!("../../engine-set.json")).expect("engine set is valid");
    let (platform, _) = host();
    set.engines
        .into_iter()
        .filter(|e| e.platform == platform)
        .collect()
}

pub fn dir(spec: &EngineSpec) -> PathBuf {
    paths::engines_dir().join(&spec.path)
}

/// The one executable an engine kind is driven through.
pub fn binary(spec: &EngineSpec) -> PathBuf {
    let stem = match spec.engine.as_str() {
        "llama.cpp" => "llama-server",
        "stable-diffusion.cpp" => "sd-cli",
        other => other,
    };
    dir(spec).join(format!("{stem}{}", std::env::consts::EXE_SUFFIX))
}

fn selection_name(spec: &EngineSpec) -> String {
    format!("{}@{}", spec.name, spec.build)
}

/// Reads the engine set against the disk and the survey, restores the
/// recorded selection, and writes `engines.json` back.
pub async fn load() -> Engines {
    let (_, arch) = host();
    let mut rows = Vec::new();
    for spec in set() {
        let installed = binary(&spec).exists();
        let status = if spec.cpu.arch != arch {
            Status {
                state: Compat::IncompatiblePlatform,
                reason: Some(format!("built for {}, this machine is {arch}", spec.cpu.arch)),
            }
        } else {
            survey(&spec).await.0
        };
        rows.push(EngineRow {
            fetch_bytes: fetch_bytes(&spec),
            spec,
            installed,
            status,
            installing: None,
        });
    }

    let record: serde_json::Value = std::fs::read_to_string(paths::engines_file())
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    let recorded: BTreeMap<String, String> =
        serde_json::from_value(record["selected"].clone()).unwrap_or_default();
    let wanted: BTreeSet<String> =
        serde_json::from_value(record["wanted"].clone()).unwrap_or_default();
    let mut selected = BTreeMap::new();
    for row in &rows {
        let kind = row.spec.engine.clone();
        if selected.contains_key(&kind) {
            continue;
        }
        let name = match recorded.get(&kind) {
            Some(name) if rows.iter().any(|r| selection_name(&r.spec) == *name) => name.clone(),
            _ => match rows
                .iter()
                .find(|r| r.spec.engine == kind && r.spec.is_default && r.spec.cpu.arch == arch)
            {
                Some(default) => selection_name(&default.spec),
                None => continue,
            },
        };
        selected.insert(kind, name);
    }

    let mut engines = Engines {
        rows,
        selected,
        wanted,
        devices: Vec::new(),
    };
    engines.refresh_devices().await;
    engines.warn_incompatible();
    engines.save();
    engines
}

impl Engines {
    /// The rows a boot fetches: this architecture's defaults, and every
    /// row asked for on demand, that are not on disk.
    pub fn pending(&self) -> Vec<EngineSpec> {
        let (_, arch) = host();
        self.rows
            .iter()
            .filter(|r| {
                !r.installed
                    && ((r.spec.is_default && r.spec.cpu.arch == arch)
                        || self.wanted.contains(&r.spec.name))
            })
            .map(|r| r.spec.clone())
            .collect()
    }

    pub fn selected_row(&self, kind: &str) -> Option<&EngineRow> {
        let name = self.selected.get(kind)?;
        self.rows.iter().find(|r| selection_name(&r.spec) == *name)
    }

    /// The executable the daemon runs for an engine kind, or the coded
    /// failure that says why it cannot.
    pub fn selected_binary(&self, kind: &str) -> Result<PathBuf> {
        let Some(row) = self.selected_row(kind) else {
            return Err(fail("engine_absent", format!("this machine has no {kind} engine")));
        };
        if row.status.state != Compat::Compatible {
            return Err(fail(
                "engine_failed",
                format!(
                    "{} is not usable on this machine: {:?}{}",
                    row.spec.name,
                    row.status.state,
                    row.status
                        .reason
                        .as_deref()
                        .map(|r| format!(" ({r})"))
                        .unwrap_or_default()
                ),
            ));
        }
        Ok(binary(&row.spec))
    }

    /// Records a selection; the row must be installed. Models already
    /// running keep their process; the next spawn uses the new row.
    pub fn select(&mut self, kind: &str, name: &str) -> Result<()> {
        let Some(row) = self
            .rows
            .iter()
            .find(|r| r.spec.engine == kind && selection_name(&r.spec) == name)
        else {
            bail!("no {kind} engine named {name}");
        };
        if !row.installed {
            bail!("{name} is not installed");
        }
        self.selected.insert(kind.to_string(), name.to_string());
        self.save();
        Ok(())
    }

    pub fn save(&self) {
        let installed: Vec<_> = self.rows.iter().filter(|r| r.installed).collect();
        let doc = json!({ "installed": installed, "selected": self.selected, "wanted": self.wanted });
        if let Err(e) = std::fs::write(
            paths::engines_file(),
            serde_json::to_string_pretty(&doc).expect("engines serialise"),
        ) {
            tracing::error!("writing engines.json failed: {e}");
        }
    }

    /// Re-surveys every row of this architecture and the devices.
    pub async fn resurvey(&mut self) {
        let (_, arch) = host();
        for row in &mut self.rows {
            row.installed = binary(&row.spec).exists();
            row.fetch_bytes = fetch_bytes(&row.spec);
            if row.spec.cpu.arch == arch {
                row.status = survey(&row.spec).await.0;
            }
        }
        self.refresh_devices().await;
        self.warn_incompatible();
    }

    /// One log line per selected engine the survey found unusable.
    fn warn_incompatible(&self) {
        for (kind, name) in &self.selected {
            let Some(row) = self.rows.iter().find(|r| selection_name(&r.spec) == *name) else {
                continue;
            };
            if row.status.state != Compat::Compatible {
                tracing::warn!(
                    "selected {kind} engine {} is not usable here: {:?} — {}",
                    row.spec.name,
                    row.status.state,
                    row.status.reason.as_deref().unwrap_or("")
                );
            }
        }
    }

    async fn refresh_devices(&mut self) {
        self.devices = match self.selected_row("llama.cpp") {
            Some(row) if row.installed => survey(&row.spec).await.1,
            _ => Vec::new(),
        };
    }
}

/// Runs the engine's own device listing (or, for the image engine, its
/// version print) and reads the answer into the status enum. A binary that
/// is not on disk, a loader that cannot find a library, an instruction the
/// CPU lacks and a GPU the build needs but cannot see are each their own
/// state, so the Runtime page states a reason rather than a shrug.
pub async fn survey(spec: &EngineSpec) -> (Status, Vec<Device>) {
    let exe = binary(spec);
    if !exe.exists() {
        return (
            Status {
                state: Compat::MissingLibraries,
                reason: Some(format!("{} is not on disk", exe.display())),
            },
            Vec::new(),
        );
    }
    let arg = if spec.engine == "llama.cpp" { "--list-devices" } else { "--version" };
    let mut command = tokio::process::Command::new(&exe);
    command.arg(arg).current_dir(dir(spec));
    crate::supervise::hidden(&mut command);
    let run = tokio::time::timeout(Duration::from_secs(60), command.output()).await;
    let output = match run {
        Ok(Ok(output)) => output,
        Ok(Err(e)) => {
            return (
                Status {
                    state: Compat::ErrorSurveyingHardware,
                    reason: Some(format!("{} could not start: {e}", exe.display())),
                },
                Vec::new(),
            )
        }
        Err(_) => {
            return (
                Status {
                    state: Compat::ErrorSurveyingHardware,
                    reason: Some(format!("{} did not answer within 60 s", exe.display())),
                },
                Vec::new(),
            )
        }
    };
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    if !output.status.success() {
        let code = output.status.code().unwrap_or(-1);
        let state = match code {
            // STATUS_DLL_NOT_FOUND, STATUS_ENTRYPOINT_NOT_FOUND
            -1073741515 | -1073741511 | 127 => Compat::MissingLibraries,
            // STATUS_ILLEGAL_INSTRUCTION
            -1073741795 | 132 => Compat::InvalidCpuInstructionSetExtensions,
            _ if stderr.to_lowercase().contains("driver") => Compat::GpuDriverUnsupported,
            _ => Compat::ErrorSurveyingHardware,
        };
        let detail = stderr.lines().last().unwrap_or("").trim().to_string();
        return (
            Status {
                state,
                reason: Some(format!("exit code {code}{}", if detail.is_empty() { String::new() } else { format!(": {detail}") })),
            },
            Vec::new(),
        );
    }
    if spec.engine != "llama.cpp" {
        return (Status { state: Compat::Compatible, reason: None }, Vec::new());
    }
    let devices = parse_devices(&stdout);
    let gpus: Vec<&Device> = devices.iter().filter(|d| !d.id.starts_with("CPU")).collect();
    let status = if spec.gpu.framework == "CPU" || !gpus.is_empty() {
        Status { state: Compat::Compatible, reason: None }
    } else if stderr.to_lowercase().contains("driver") {
        Status {
            state: Compat::GpuDriverUnsupported,
            reason: Some(stderr.lines().last().unwrap_or("").trim().to_string()),
        }
    } else if spec.gpu.make.is_some() {
        Status {
            state: Compat::GpuRequiredButNoneFound,
            reason: Some(format!("no {} GPU answers", spec.gpu.make.as_deref().unwrap_or(""))),
        }
    } else {
        Status {
            state: Compat::NoSupportedGpus,
            reason: Some(format!("no {} device answers", spec.gpu.framework)),
        }
    };
    (status, devices)
}

/// `  Vulkan0: NVIDIA GeForce RTX 3080 (10267 MiB, 6087 MiB free)` lines.
fn parse_devices(listing: &str) -> Vec<Device> {
    listing
        .lines()
        .filter_map(|line| {
            let line = line.trim();
            let (id, rest) = line.split_once(": ")?;
            let (name, mem) = rest.rsplit_once(" (")?;
            let mem = mem.strip_suffix(')')?;
            let (total, free) = mem.split_once(", ")?;
            let total_mib = total.strip_suffix(" MiB")?.parse().ok()?;
            let free_mib = free.strip_suffix(" MiB free")?.parse().ok()?;
            Some(Device {
                id: id.to_string(),
                name: name.to_string(),
                total_mib,
                free_mib,
            })
        })
        .collect()
}

/// Downloads a row's assets, verifies each against its sha256 and extracts
/// them flat into the row's folder. Progress is the caller's to record; the
/// archives are removed once extracted.
pub async fn install(
    client: &reqwest::Client,
    spec: &EngineSpec,
    mut progress: impl FnMut(u64),
) -> Result<()> {
    let dir = dir(spec);
    std::fs::create_dir_all(&dir)?;
    let mut done_before = 0u64;
    // An engine pack is installed in one act; nothing cancels it part-way.
    let never = std::sync::atomic::AtomicBool::new(false);
    for asset in &spec.assets {
        if carried(asset) {
            tracing::info!(
                "{}: {} already on this machine's path",
                spec.name,
                asset.libraries.join(", ")
            );
            continue;
        }
        let name = asset.url.rsplit('/').next().unwrap_or("engine.zip");
        let archive = dir.join(name);
        let part = archive.with_extension("part");
        crate::download::fetch(
            client,
            &asset.url,
            &archive,
            &part,
            &asset.sha256,
            None,
            &never,
            |got| progress(done_before + got),
        )
        .await
        .with_context(|| format!("downloading {name}"))?;
        done_before += asset.bytes;
        let archive2 = archive.clone();
        let dir2 = dir.clone();
        tokio::task::spawn_blocking(move || extract_flat(&archive2, &dir2)).await??;
        std::fs::remove_file(&archive)?;
    }
    if !binary(spec).exists() {
        bail!("{} produced no {}", spec.name, binary(spec).display());
    }
    Ok(())
}

/// Every file in a zip or tar.gz archive, written to the top of `dir`
/// without its directory structure.
fn extract_flat(archive: &Path, dir: &Path) -> Result<()> {
    let name = archive.to_string_lossy().to_lowercase();
    if name.ends_with(".zip") {
        let mut zip = zip::ZipArchive::new(std::fs::File::open(archive)?)?;
        for i in 0..zip.len() {
            let mut entry = zip.by_index(i)?;
            if entry.is_dir() {
                continue;
            }
            let Some(file) = entry.enclosed_name().and_then(|p| p.file_name().map(|f| f.to_owned()))
            else {
                continue;
            };
            let mut out = std::fs::File::create(dir.join(file))?;
            std::io::copy(&mut entry, &mut out)?;
        }
        return Ok(());
    }
    let tar = flate2::read::GzDecoder::new(std::fs::File::open(archive)?);
    let mut archive = tar::Archive::new(tar);
    for entry in archive.entries()? {
        let mut entry = entry?;
        if !entry.header().entry_type().is_file() {
            continue;
        }
        let path = entry.path()?.into_owned();
        let Some(file) = path.file_name().map(|f| f.to_owned()) else {
            continue;
        };
        let target = dir.join(file);
        let mut out = std::fs::File::create(&target)?;
        std::io::copy(&mut entry, &mut out)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if let Ok(mode) = entry.header().mode() {
                std::fs::set_permissions(&target, std::fs::Permissions::from_mode(mode))?;
            }
        }
    }
    Ok(())
}
