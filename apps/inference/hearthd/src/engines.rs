//! Versioned inference runtimes, downloaded from checksummed release assets
//! and selected independently for each engine family.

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

/// How a family runs. A server is started once on a loopback port and
/// driven over its own HTTP for as long as it serves; a resident family
/// runs one such process per model, kept while it is used; a job is one
/// process per request.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Shape {
    Server,
    Resident,
    Job,
}

/// One row of the release's engine set.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineSpec {
    pub name: String,
    pub engine: String,
    pub shape: Shape,
    pub build: String,
    /// The GitHub repository whose release carries the assets, as
    /// `owner/name`: the family's upstream, or a fork the user added.
    pub repo: String,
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

#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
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

#[derive(Clone, Serialize, Deserialize)]
pub struct Status {
    pub state: Compat,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub received_bytes: u64,
    pub total_bytes: u64,
    pub phase: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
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
    /// What the survey read from the binary, for the daemon's own
    /// validation; every surface reads them through the settings document.
    #[serde(skip)]
    pub supported_options: Vec<String>,
    #[serde(skip)]
    pub supported_values: BTreeMap<String, Vec<String>>,
    /// The tokens a llama.cpp build leaves at least between two context
    /// checkpoints of a slot, as it publishes its default.
    #[serde(skip)]
    pub checkpoint_spacing: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub install_error: Option<String>,
    /// The bytes the installed build holds under its folder, read when the
    /// build is installed or surveyed.
    #[serde(skip)]
    pub installed_bytes: u64,
}

/// One device the selected text engine can see.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub total_mib: u64,
    pub free_mib: u64,
}

/// The device memory a recommendation is measured against: the largest
/// single device the selected text engine lists, in MiB. A machine whose
/// engine lists no device has none, and takes the recommendation that
/// needs none.
#[cfg(not(target_os = "macos"))]
pub fn usable_device_mib(devices: &[Device]) -> u64 {
    devices.iter().map(|d| d.total_mib).max().unwrap_or(0)
}

/// Apple silicon shares one pool between the CPU and the GPU, so the
/// memory a recommendation is measured against is the machine's own
/// total, in MiB.
#[cfg(target_os = "macos")]
pub fn usable_device_mib(_devices: &[Device]) -> u64 {
    crate::memory::probe::system().total_mib
}

pub struct Engines {
    pub rows: Vec<EngineRow>,
    /// Engine kind → `<name>@<build>`.
    pub selected: BTreeMap<String, String>,
    /// The rows asked for on demand, by name: a boot fetches any of them
    /// not on disk, so an install cut off part way is finished.
    pub wanted: BTreeSet<String>,
    /// Engine kind → the repositories of the forks the user added, read
    /// beside the family's upstream at every catalogue refresh.
    pub forks: BTreeMap<String, BTreeSet<String>>,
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

/// Installed builds and downloadable choices for this host: the recorded
/// installs, the release's engine set and the discovered catalogue, the
/// first row of a name winning. A row of another architecture stays only
/// while its binary is on disk.
#[derive(Deserialize)]
struct Set {
    engines: Vec<EngineSpec>,
}

fn shipped() -> Set {
    serde_json::from_str(include_str!("../../engine-set.json")).expect("engine set is valid")
}

/// The release's first row of a family: what a discovered build shares
/// with it — the shape, the formats, the roles and the upstream repository.
pub fn family_template(engine: &str) -> Option<EngineSpec> {
    shipped()
        .engines
        .into_iter()
        .find(|spec| spec.engine == engine)
}

fn set(installed: Vec<EngineSpec>) -> Result<Vec<EngineSpec>> {
    let set = shipped();
    for spec in installed.iter().chain(&set.engines) {
        valid_spec(spec)?;
    }
    let file = paths::engines_dir().join("runtime-catalog.json");
    let discovered: Vec<EngineSpec> = match std::fs::read_to_string(&file) {
        Ok(text) => match serde_json::from_str(&text) {
            Ok(cached) => cached,
            Err(error) => {
                tracing::error!("reading runtime catalogue failed: {error}");
                Vec::new()
            }
        },
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Vec::new(),
        Err(error) => {
            tracing::error!("reading runtime catalogue failed: {error}");
            Vec::new()
        }
    };
    let (platform, arch) = host();
    let mut rows: Vec<EngineSpec> = Vec::new();
    for spec in installed.into_iter().chain(set.engines).chain(
        discovered
            .into_iter()
            .filter(|spec| valid_spec(spec).is_ok()),
    ) {
        if spec.platform == platform
            && (spec.cpu.arch == arch || binary(&spec).is_file())
            && !rows
                .iter()
                .any(|row| selection_name(row) == selection_name(&spec))
        {
            rows.push(spec);
        }
    }
    Ok(rows)
}

pub fn ensure_host(spec: &EngineSpec) -> Result<()> {
    let (platform, arch) = host();
    if spec.platform != platform || spec.cpu.arch != arch {
        bail!(
            "Runtime is built for {} {}; this device is {platform} {arch}",
            spec.platform,
            spec.cpu.arch
        );
    }
    Ok(())
}

/// The bytes an installed build holds under its folder.
pub fn installed_bytes(spec: &EngineSpec) -> u64 {
    fn walk(path: &Path) -> u64 {
        let Ok(entries) = std::fs::read_dir(path) else {
            return 0;
        };
        entries
            .flatten()
            .map(|entry| match entry.metadata() {
                Ok(meta) if meta.is_dir() => walk(&entry.path()),
                Ok(meta) => meta.len(),
                Err(_) => 0,
            })
            .sum()
    }
    walk(&dir(spec))
}

pub fn dir(spec: &EngineSpec) -> PathBuf {
    paths::engines_dir().join(&spec.path)
}

/// The one executable an engine kind is driven through.
pub fn binary(spec: &EngineSpec) -> PathBuf {
    if spec.engine == "diffusers" {
        return crate::managed_python::python(&dir(spec));
    }
    let stem = match spec.engine.as_str() {
        "llama.cpp" => "llama-server",
        "stable-diffusion.cpp" => "sd-cli",
        "whisper.cpp" => "whisper-server",
        "sherpa-onnx" => "sherpa-onnx-offline-tts",
        "audio.cpp" => "audiocpp_cli",
        other => other,
    };
    companion_binary(spec, stem)
}

/// Whether a family's archive keeps its tree under one package root,
/// with its programs in `bin`.
fn keeps_tree(engine: &str) -> bool {
    matches!(engine, "sherpa-onnx" | "nemo-speech")
}

pub fn companion_binary(spec: &EngineSpec, stem: &str) -> PathBuf {
    let root = if keeps_tree(&spec.engine) {
        dir(spec).join("bin")
    } else {
        dir(spec)
    };
    root.join(format!("{stem}{}", std::env::consts::EXE_SUFFIX))
}

pub fn selection_name(spec: &EngineSpec) -> String {
    format!("{}@{}", spec.name, spec.build)
}

/// Reads the engine set against the disk and the survey, restores the
/// recorded selection, and writes `engines.json` back.
pub async fn load() -> Result<Engines> {
    #[derive(Default, Deserialize)]
    struct Record {
        installed: Vec<EngineSpec>,
        selected: BTreeMap<String, String>,
        wanted: BTreeSet<String>,
        forks: BTreeMap<String, BTreeSet<String>>,
    }
    // A record this version cannot read selects the release's defaults, as
    // a first boot does, and is written again in this version's shape.
    let persisted: Option<Record> = match std::fs::read_to_string(paths::engines_file()) {
        Ok(text) => match serde_json::from_str(&text) {
            Ok(record) => Some(record),
            Err(error) => {
                tracing::error!(
                    "reading installed runtimes failed, so the release's default runtimes are selected: {error}"
                );
                None
            }
        },
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => return Err(error.into()),
    };
    let has_selection = persisted.is_some();
    let Record {
        installed: recorded_installs,
        selected: recorded,
        wanted,
        forks,
    } = persisted.unwrap_or_default();
    let (_, arch) = host();
    let mut rows = Vec::new();
    let mut devices = Vec::new();
    for spec in set(recorded_installs)? {
        let mut row = EngineRow {
            fetch_bytes: fetch_bytes(&spec),
            spec,
            installed: false,
            status: Status::default(),
            installing: None,
            supported_options: Vec::new(),
            supported_values: BTreeMap::new(),
            checkpoint_spacing: None,
            install_error: None,
            installed_bytes: 0,
        };
        devices.push(row.survey().await);
        rows.push(row);
    }

    let mut selected = recorded;
    if !has_selection {
        for row in &rows {
            let kind = row.spec.engine.clone();
            if selected.contains_key(&kind) {
                continue;
            }
            if let Some(default) = rows
                .iter()
                .find(|r| r.spec.engine == kind && r.spec.is_default && r.spec.cpu.arch == arch)
            {
                selected.insert(kind, selection_name(&default.spec));
            }
        }
    }

    let selected_devices = selected
        .get("llama.cpp")
        .and_then(|name| rows.iter().position(|r| selection_name(&r.spec) == *name))
        .map(|index| std::mem::take(&mut devices[index]))
        .unwrap_or_default();
    let engines = Engines {
        rows,
        selected,
        wanted,
        forks,
        devices: selected_devices,
    };
    engines.warn_incompatible();
    engines.save()?;
    Ok(engines)
}

impl EngineRow {
    /// The bytes the installed build holds under its folder, in MiB: what a
    /// plan takes for the runtime's own memory until a load or job of the
    /// build is measured.
    pub fn installed_mib(&self) -> u64 {
        self.installed_bytes / (1024 * 1024)
    }

    /// Surveys the row against the disk and the host and records what it
    /// found; answers the devices the binary listed, which are the host's
    /// devices when the row is the selected text engine.
    pub async fn survey(&mut self) -> Vec<Device> {
        let survey = survey(&self.spec).await;
        self.installed = binary(&self.spec).exists();
        self.installed_bytes = if self.installed {
            installed_bytes(&self.spec)
        } else {
            0
        };
        self.fetch_bytes = fetch_bytes(&self.spec);
        self.status = survey.status;
        self.supported_options = survey.options;
        self.supported_values = survey.values;
        self.checkpoint_spacing = survey.checkpoint_spacing;
        survey.devices
    }
}

impl Engines {
    /// Selected runtimes and explicitly requested downloads absent from disk.
    pub fn pending(&self) -> Vec<EngineSpec> {
        self.rows
            .iter()
            .filter(|r| {
                !r.installed
                    && ensure_host(&r.spec).is_ok()
                    && ((self
                        .selected
                        .values()
                        .any(|name| name == &selection_name(&r.spec)))
                        || self.wanted.contains(&selection_name(&r.spec)))
            })
            .map(|r| r.spec.clone())
            .collect()
    }

    /// Whether a selected or requested runtime is still to arrive: one that
    /// installs now, or one that waits for its install and has not failed.
    pub fn installing(&self) -> bool {
        let pending = self.pending();
        self.rows.iter().any(|r| {
            r.installing.is_some()
                || (r.install_error.is_none()
                    && pending
                        .iter()
                        .any(|spec| selection_name(spec) == selection_name(&r.spec)))
        })
    }

    pub fn selected_row(&self, kind: &str) -> Option<&EngineRow> {
        let name = self.selected.get(kind)?;
        self.rows.iter().find(|r| selection_name(&r.spec) == *name)
    }

    /// A family's selected build: its name, what its files take in MiB,
    /// and the graphics device it computes on, none for a CPU build.
    pub fn selected_build(&self, kind: &str) -> Result<(String, u64, Option<String>)> {
        let row = self
            .selected_row(kind)
            .ok_or_else(|| fail("engine_absent", format!("No {kind} build is selected")))?;
        let device = if row.spec.gpu.framework == "CPU" {
            None
        } else {
            self.devices
                .iter()
                .find(|device| !device.id.starts_with("CPU"))
                .map(|device| device.id.clone())
        };
        Ok((selection_name(&row.spec), row.installed_mib(), device))
    }

    /// The executable the daemon runs for an engine kind, or the coded
    /// failure that says why it cannot.
    pub fn selected_binary(&self, kind: &str) -> Result<PathBuf> {
        let Some(row) = self.selected_row(kind) else {
            return Err(fail(
                "engine_absent",
                format!("this machine has no {kind} engine"),
            ));
        };
        ensure_host(&row.spec)?;
        if !row.installed || !binary(&row.spec).is_file() {
            return Err(fail(
                "engine_absent",
                format!("{} is not installed", row.spec.name),
            ));
        }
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
        ensure_host(&row.spec)?;
        if !row.installed {
            bail!("{name} is not installed");
        }
        if row.status.state != Compat::Compatible {
            bail!(
                "{}",
                row.status
                    .reason
                    .as_deref()
                    .unwrap_or("runtime is incompatible")
            );
        }
        let previous = self.selected.insert(kind.to_string(), name.to_string());
        if let Err(error) = self.save() {
            match previous {
                Some(previous) => {
                    self.selected.insert(kind.into(), previous);
                }
                None => {
                    self.selected.remove(kind);
                }
            }
            return Err(error);
        }
        Ok(())
    }

    /// The shape of a family the set knows.
    pub fn shape_of(&self, kind: &str) -> Option<Shape> {
        self.rows
            .iter()
            .find(|row| row.spec.engine == kind)
            .map(|row| row.spec.shape)
    }

    /// Every family that runs as a server.
    pub fn server_kinds(&self) -> Vec<String> {
        let mut kinds: Vec<String> = self
            .rows
            .iter()
            .filter(|row| row.spec.shape == Shape::Server)
            .map(|row| row.spec.engine.clone())
            .collect();
        kinds.sort();
        kinds.dedup();
        kinds
    }

    pub fn selected_options(&self, kind: &str) -> Vec<String> {
        self.selected_row(kind)
            .map(|row| row.supported_options.clone())
            .unwrap_or_default()
    }

    pub fn selected_values(&self, kind: &str) -> BTreeMap<String, Vec<String>> {
        self.selected_row(kind)
            .map(|row| row.supported_values.clone())
            .unwrap_or_default()
    }

    pub fn checkpoint_spacing(&self, kind: &str) -> Option<u32> {
        self.selected_row(kind)
            .and_then(|row| row.checkpoint_spacing)
    }

    /// The row of a build, by its selection name.
    pub fn row(&self, name: &str) -> Option<&EngineRow> {
        self.rows
            .iter()
            .find(|row| selection_name(&row.spec) == name)
    }

    /// The families whose builds are GitHub releases in a layout the
    /// catalogue reads, each with the upstream repository the engine set
    /// names. A fork is one more repository of such a family.
    pub fn upstreams() -> BTreeMap<String, String> {
        let mut upstreams = BTreeMap::new();
        for spec in shipped().engines {
            if crate::runtime_catalog::native(&spec.engine) {
                upstreams.entry(spec.engine).or_insert(spec.repo);
            }
        }
        upstreams
    }

    /// The repositories a catalogue refresh reads for each native family:
    /// the upstream the engine set names, then the forks the user added.
    pub fn sources(&self) -> Vec<(String, String)> {
        let mut sources = Vec::new();
        for (kind, upstream) in Self::upstreams() {
            let forks = self.forks.get(&kind).cloned().unwrap_or_default();
            sources.push((kind.clone(), upstream));
            sources.extend(forks.into_iter().map(|repo| (kind.clone(), repo)));
        }
        sources
    }

    pub fn merge_catalog(
        &mut self,
        refresh: crate::runtime_catalog::CatalogRefresh,
    ) -> Result<crate::runtime_catalog::RefreshSummary> {
        let added = self.list_rows(refresh.engines)?;
        Ok(crate::runtime_catalog::RefreshSummary {
            added,
            total: self.rows.len(),
            failures: refresh.failures,
        })
    }

    /// Lists discovered rows and records the catalogue; a record that
    /// cannot be written leaves the list as it was.
    pub fn list_rows(&mut self, specs: Vec<EngineSpec>) -> Result<usize> {
        let previous_len = self.rows.len();
        let added = self.add_rows(specs)?;
        if let Err(error) = self.save_catalog() {
            self.rows.truncate(previous_len);
            return Err(error);
        }
        Ok(added)
    }

    /// Adds the discovered rows this host can take; a row whose selection
    /// name a listed row already has is left out, so a fork's tag never
    /// displaces a build of the same name.
    fn add_rows(&mut self, specs: Vec<EngineSpec>) -> Result<usize> {
        let mut added = 0;
        for spec in specs {
            valid_spec(&spec)?;
            if ensure_host(&spec).is_err()
                || self
                    .rows
                    .iter()
                    .any(|row| selection_name(&row.spec) == selection_name(&spec))
            {
                continue;
            }
            self.rows.push(EngineRow {
                fetch_bytes: fetch_bytes(&spec),
                installed: false,
                status: Status {
                    state: Compat::MissingLibraries,
                    reason: Some("Download this runtime to check hardware compatibility".into()),
                },
                installing: None,
                supported_options: Vec::new(),
                supported_values: BTreeMap::new(),
                checkpoint_spacing: None,
                install_error: None,
                installed_bytes: 0,
                spec,
            });
            added += 1;
        }
        Ok(added)
    }

    /// Records a fork of a family and lists the builds its releases carry
    /// for this host. A repository none of whose releases has the family's
    /// layout, or whose every build carries a tag the family already
    /// lists, is refused and not recorded.
    pub fn add_fork(&mut self, kind: &str, repo: &str, rows: Vec<EngineSpec>) -> Result<usize> {
        if rows.is_empty() {
            bail!("No release of {repo} has the {kind} layout for this computer");
        }
        let previous_len = self.rows.len();
        let added = self.add_rows(rows)?;
        if added == 0 {
            bail!("Every build of {repo} carries a tag {kind} already lists");
        }
        self.forks
            .entry(kind.to_owned())
            .or_default()
            .insert(repo.to_owned());
        if let Err(error) = self.save() {
            self.rows.truncate(previous_len);
            if let Some(repos) = self.forks.get_mut(kind) {
                repos.remove(repo);
            }
            return Err(error);
        }
        Ok(added)
    }

    /// Records the repository a build comes from as a fork of its family
    /// where it is not the upstream and not recorded yet.
    pub fn record_fork(&mut self, kind: &str, repo: &str) -> Result<()> {
        let upstream = Self::upstreams().remove(kind);
        if upstream.as_deref() == Some(repo) || upstream.is_none() {
            return Ok(());
        }
        if self
            .forks
            .entry(kind.to_owned())
            .or_default()
            .insert(repo.to_owned())
        {
            self.save()?;
        }
        Ok(())
    }

    /// Whether a fork's build is the family's selection.
    pub fn fork_selected(&self, kind: &str, repo: &str) -> bool {
        self.rows.iter().any(|row| {
            row.spec.engine == kind
                && row.spec.repo == repo
                && self
                    .selected
                    .get(kind)
                    .is_some_and(|name| *name == selection_name(&row.spec))
        })
    }

    /// Forgets a fork and removes every build it brought, installed or
    /// not; a selected build clears the family's selection as removing
    /// it by name does.
    pub fn remove_fork(&mut self, kind: &str, repo: &str) -> Result<()> {
        if !self
            .forks
            .get(kind)
            .is_some_and(|repos| repos.contains(repo))
        {
            bail!("{repo} is not a fork of {kind}");
        }
        let names: Vec<String> = self
            .rows
            .iter()
            .filter(|row| row.spec.engine == kind && row.spec.repo == repo)
            .map(|row| selection_name(&row.spec))
            .collect();
        for name in &names {
            if self
                .rows
                .iter()
                .any(|row| selection_name(&row.spec) == *name && row.installing.is_some())
            {
                bail!("Wait for the runtime download to finish before removing the fork");
            }
        }
        for row in self
            .rows
            .iter()
            .filter(|row| row.installed && row.spec.engine == kind && row.spec.repo == repo)
        {
            let target = dir(&row.spec);
            if target.exists() {
                remove_runtime_dir(&target)?;
            }
        }
        for name in &names {
            self.wanted.remove(name);
            if self
                .selected
                .get(kind)
                .is_some_and(|selected| selected == name)
            {
                self.selected.remove(kind);
            }
        }
        self.rows
            .retain(|row| row.spec.engine != kind || row.spec.repo != repo);
        if let Some(repos) = self.forks.get_mut(kind) {
            repos.remove(repo);
        }
        self.save()
    }

    pub fn remove(&mut self, kind: &str, name: &str) -> Result<()> {
        let row = self
            .rows
            .iter_mut()
            .find(|row| row.spec.engine == kind && selection_name(&row.spec) == name)
            .context("runtime does not exist")?;
        if row.installing.is_some() {
            bail!("Wait for the runtime download to finish before removing it");
        }
        valid_spec(&row.spec)?;
        let target = dir(&row.spec);
        if target.exists() {
            remove_runtime_dir(&target)?;
        }
        row.installed = false;
        row.installed_bytes = 0;
        row.supported_options.clear();
        row.supported_values.clear();
        row.checkpoint_spacing = None;
        row.install_error = None;
        row.status = match ensure_host(&row.spec) {
            Ok(()) => Status {
                state: Compat::MissingLibraries,
                reason: Some("Runtime is not installed".into()),
            },
            Err(error) => Status {
                state: Compat::IncompatiblePlatform,
                reason: Some(error.to_string()),
            },
        };
        self.wanted.remove(name);
        if self
            .selected
            .get(kind)
            .is_some_and(|selected| selected == name)
        {
            self.selected.remove(kind);
        }
        self.save()
    }

    pub fn save(&self) -> Result<()> {
        let installed: Vec<_> = self.rows.iter().filter(|r| r.installed).collect();
        let doc = json!({
            "installed": installed,
            "selected": self.selected,
            "wanted": self.wanted,
            "forks": self.forks,
        });
        self.save_catalog()?;
        crate::atomic::write_json(&paths::engines_file(), &doc)
    }

    fn save_catalog(&self) -> Result<()> {
        crate::atomic::write_json(
            &paths::engines_dir().join("runtime-catalog.json"),
            &self.rows.iter().map(|row| &row.spec).collect::<Vec<_>>(),
        )
    }

    /// Re-surveys every row and the devices.
    pub async fn resurvey(&mut self) {
        let selected = self.selected.get("llama.cpp").cloned();
        self.devices = Vec::new();
        for row in &mut self.rows {
            let devices = row.survey().await;
            if selected.as_deref() == Some(selection_name(&row.spec).as_str()) {
                self.devices = devices;
            }
        }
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
}

/// What a survey of one row found: whether the binary runs here and why
/// not, the devices it lists, and the command options it publishes.
#[derive(Default)]
pub struct Survey {
    pub status: Status,
    pub devices: Vec<Device>,
    pub options: Vec<String>,
    pub values: BTreeMap<String, Vec<String>>,
    pub checkpoint_spacing: Option<u32>,
}

impl Default for Status {
    fn default() -> Self {
        Status {
            state: Compat::MissingLibraries,
            reason: Some("Runtime is not installed".into()),
        }
    }
}

fn unusable(state: Compat, reason: String) -> Survey {
    Survey {
        status: Status {
            state,
            reason: Some(reason),
        },
        ..Default::default()
    }
}

/// Runs the engine once for what it publishes about itself — the Python
/// runtime's device probe, or `--help` — and, for the text engine, once
/// more for its device listing. A binary that is not on disk, a loader
/// that cannot find a library, an instruction the CPU lacks and a GPU the
/// build needs but cannot see are each their own state, so the Runtime
/// page states a reason rather than a shrug.
pub async fn survey(spec: &EngineSpec) -> Survey {
    if let Err(error) = ensure_host(spec) {
        return unusable(Compat::IncompatiblePlatform, error.to_string());
    }
    let exe = binary(spec);
    if !exe.exists() {
        return Survey::default();
    }
    let run = |args: Vec<String>| async {
        let mut command = tokio::process::Command::new(&exe);
        command
            .args(args)
            .current_dir(exe.parent().expect("a binary has a directory"));
        crate::supervise::hidden(&mut command);
        command.kill_on_drop(true);
        match tokio::time::timeout(Duration::from_secs(60), command.output()).await {
            Ok(Ok(output)) => Ok(output),
            Ok(Err(e)) => Err(format!("{} could not start: {e}", exe.display())),
            Err(_) => Err(format!("{} did not answer within 60 s", exe.display())),
        }
    };
    let probe = if spec.engine == "diffusers" {
        ["-I", "-c", crate::managed_python::WORKER, "--probe"]
            .map(str::to_owned)
            .to_vec()
    } else {
        vec!["--help".to_owned()]
    };
    let output = match run(probe).await {
        Ok(output) => output,
        Err(reason) => return unusable(Compat::ErrorSurveyingHardware, reason),
    };
    if !output.status.success() {
        return crashed(&output);
    }
    let mut survey = Survey::default();
    if spec.engine == "diffusers" {
        // The probe prints what the environment exports, so a pipeline
        // the runtime lacks is known before a model is downloaded.
        let probe: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap_or_default();
        let pipelines: Vec<String> = probe["pipelines"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|v| v.as_str().map(str::to_owned))
            .collect();
        survey.values.insert("pipelines".to_owned(), pipelines);
    } else {
        let help = format!(
            "{}\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
        if let Err(error) = read_published_options(spec, &help, &mut survey) {
            return unusable(
                Compat::ErrorSurveyingHardware,
                format!("Could not inspect runtime options: {error:#}"),
            );
        }
    }
    if spec.shape != Shape::Server {
        survey.status = Status {
            state: Compat::Compatible,
            reason: None,
        };
        return survey;
    }
    let required = [
        "--models-preset",
        "--models-max",
        "--no-models-autoload",
        "--api-key",
        "--no-webui",
        "--fit",
        "--fit-target",
        "--cache-ram",
        "--ctx-checkpoints",
        "--load-mode",
        "--log-verbosity",
    ];
    let missing: Vec<_> = required
        .into_iter()
        .filter(|option| !survey.options.iter().any(|supported| supported == option))
        .collect();
    if !missing.is_empty() {
        return unusable(
            Compat::MissingLibraries,
            format!(
                "This runtime lacks required options: {}",
                missing.join(", ")
            ),
        );
    }
    if !crate::fit::tool(&exe).exists() {
        return unusable(
            Compat::MissingLibraries,
            "This runtime lacks its llama-fit-params tool".to_owned(),
        );
    }
    let listing = match run(vec!["--list-devices".to_owned()]).await {
        Ok(output) => output,
        Err(reason) => return unusable(Compat::ErrorSurveyingHardware, reason),
    };
    if !listing.status.success() {
        return crashed(&listing);
    }
    let stderr = String::from_utf8_lossy(&listing.stderr).to_string();
    survey.devices = parse_devices(&String::from_utf8_lossy(&listing.stdout));
    let gpu_answers = survey.devices.iter().any(|d| !d.id.starts_with("CPU"));
    survey.status = if spec.gpu.framework == "CPU" || gpu_answers {
        Status {
            state: Compat::Compatible,
            reason: None,
        }
    } else if stderr.to_lowercase().contains("driver") {
        Status {
            state: Compat::GpuDriverUnsupported,
            reason: Some(stderr.lines().last().unwrap_or("").trim().to_string()),
        }
    } else if spec.gpu.make.is_some() {
        Status {
            state: Compat::GpuRequiredButNoneFound,
            reason: Some(format!(
                "no {} GPU answers",
                spec.gpu.make.as_deref().unwrap_or("")
            )),
        }
    } else {
        Status {
            state: Compat::NoSupportedGpus,
            reason: Some(format!("no {} device answers", spec.gpu.framework)),
        }
    };
    survey
}

/// Why a probe run ended in failure, read off its exit code: a library the
/// loader could not find, an instruction the CPU lacks, a driver the
/// backend refused, or something else.
fn crashed(output: &std::process::Output) -> Survey {
    let stderr = String::from_utf8_lossy(&output.stderr);
    let code = output.status.code().unwrap_or(-1);
    let state = match code {
        // STATUS_DLL_NOT_FOUND, STATUS_ENTRYPOINT_NOT_FOUND
        -1073741515 | -1073741511 | 127 => Compat::MissingLibraries,
        // STATUS_ILLEGAL_INSTRUCTION
        -1073741795 | 132 => Compat::InvalidCpuInstructionSetExtensions,
        _ if stderr.to_lowercase().contains("driver") => Compat::GpuDriverUnsupported,
        _ => Compat::ErrorSurveyingHardware,
    };
    let detail = stderr.lines().last().unwrap_or("").trim();
    unusable(
        state,
        if detail.is_empty() {
            format!("exit code {code}")
        } else {
            format!("exit code {code}: {detail}")
        },
    )
}

/// The number an option's help states as its default, as `(default:
/// 8192`, on the option's line or the lines its description wraps onto.
fn published_default(help: &str, option: &str) -> Option<u32> {
    let mut lines = help
        .lines()
        .skip_while(|line| !line.split([' ', ',']).any(|word| word == option));
    let first = lines.next()?;
    let text = std::iter::once(first)
        .chain(lines.take_while(|line| !line.trim_start().starts_with('-')))
        .collect::<Vec<_>>()
        .join(" ");
    let (_, rest) = text.split_once("(default: ")?;
    rest.split(|ch: char| !ch.is_ascii_digit())
        .next()?
        .parse()
        .ok()
}

/// Reads the command options a `--help` print names into the survey and,
/// for the text and image engines, the choices it lists for the options a
/// setting picks from.
fn read_published_options(spec: &EngineSpec, help: &str, survey: &mut Survey) -> Result<()> {
    let mut options = BTreeSet::new();
    for token in help.split_whitespace() {
        let token = token.trim_start_matches(['[', '(', ',']);
        if token.starts_with("--") {
            let option: String = token
                .chars()
                .take_while(|ch| ch.is_ascii_alphanumeric() || *ch == '-')
                .collect();
            if option.len() > 2 {
                options.insert(option);
            }
        }
    }
    if options.is_empty() {
        bail!("{} did not publish command options", spec.name);
    }
    let mut values = BTreeMap::new();
    if spec.engine == "llama.cpp" {
        survey.checkpoint_spacing = Some(
            published_default(help, "--checkpoint-min-step").with_context(|| {
                format!(
                    "{} publishes no default for --checkpoint-min-step",
                    spec.name
                )
            })?,
        );
        if let Some(choices) = help.lines().find_map(|line| {
            let mut words = line.split_whitespace();
            (words.next() == Some("--spec-type"))
                .then(|| words.next())
                .flatten()
        }) {
            let choices: Vec<String> = choices.split(',').map(str::to_owned).collect();
            if choices.len() > 1
                && choices.iter().all(|value| {
                    !value.is_empty()
                        && value
                            .bytes()
                            .all(|ch| ch.is_ascii_alphanumeric() || ch == b'-')
                })
            {
                values.insert("--spec-type".to_owned(), choices);
            }
        }
    }
    if spec.engine == "stable-diffusion.cpp" {
        // `--auto-fit` takes one of the values its help names beside it,
        // as `on|off`, where the help names them; else it is a flag.
        let switch = help.lines().find_map(|line| {
            let mut words = line.split_whitespace();
            (words.next() == Some("--auto-fit"))
                .then(|| words.next())
                .flatten()
        });
        if let Some(choices) = switch.filter(|word| word.contains('|')) {
            let choices: Vec<String> = choices.split('|').map(str::to_owned).collect();
            if choices.iter().all(|value| {
                !value.is_empty() && value.bytes().all(|ch| ch.is_ascii_alphanumeric())
            }) {
                values.insert("--auto-fit".to_owned(), choices);
            }
        }
        for option in ["--sampling-method", "--scheduler"] {
            let mut lines = help
                .lines()
                .skip_while(|line| line.split_whitespace().next() != Some(option));
            let Some(first) = lines.next() else { continue };
            let section = std::iter::once(first)
                .chain(lines.take_while(|line| !line.trim_start().starts_with('-')))
                .collect::<Vec<_>>()
                .join(" ");
            let Some((_, rest)) = section.split_once('[') else {
                continue;
            };
            let Some((choices, _)) = rest.split_once(']') else {
                continue;
            };
            let choices: Vec<String> = choices
                .split(',')
                .map(|value| value.trim().to_owned())
                .collect();
            if choices.iter().all(|value| {
                !value.is_empty()
                    && value
                        .bytes()
                        .all(|ch| ch.is_ascii_alphanumeric() || b"_+.-".contains(&ch))
            }) {
                values.insert(option.to_owned(), choices);
            }
        }
    }
    survey.options = options.into_iter().collect();
    survey.values = values;
    Ok(())
}

/// A GitHub repository as `owner/name`, each part of the characters
/// GitHub allows.
pub fn valid_repo(repo: &str) -> bool {
    let Some((owner, name)) = repo.split_once('/') else {
        return false;
    };
    let part = |value: &str| {
        !value.is_empty()
            && value.len() <= 100
            && value
                .bytes()
                .all(|ch| ch.is_ascii_alphanumeric() || b".-_".contains(&ch))
    };
    part(owner) && part(name)
}

fn valid_spec(spec: &EngineSpec) -> Result<()> {
    if !crate::library::safe_segment(&spec.path)
        || !spec
            .path
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || b".-_".contains(&ch))
    {
        bail!("runtime has an invalid directory name");
    }
    if !valid_repo(&spec.repo) {
        bail!("runtime names an invalid release repository");
    }
    let repo = &spec.repo;
    if spec.engine == "diffusers" {
        crate::managed_python::validate(spec)?;
    }
    if spec.assets.is_empty() {
        bail!("runtime has no downloadable assets");
    }
    for asset in &spec.assets {
        if !asset
            .url
            .starts_with(&format!("https://github.com/{repo}/releases/download/"))
            || asset.sha256.len() != 64
            || !asset.sha256.bytes().all(|ch| ch.is_ascii_hexdigit())
            || asset.bytes == 0
        {
            bail!("runtime has an invalid release asset or checksum");
        }
    }
    Ok(())
}

/// The devices a build lists now, with what each has free.
pub async fn list_devices(server: &Path) -> Result<Vec<Device>> {
    let mut command = tokio::process::Command::new(server);
    command
        .arg("--list-devices")
        .current_dir(server.parent().unwrap_or(Path::new(".")))
        .kill_on_drop(true);
    crate::supervise::hidden(&mut command);
    let output = tokio::time::timeout(Duration::from_secs(30), command.output())
        .await
        .map_err(|_| anyhow::anyhow!("{} did not list its devices within 30 s", server.display()))?
        .with_context(|| format!("{} could not start", server.display()))?;
    anyhow::ensure!(
        output.status.success(),
        "{} could not list its devices",
        server.display()
    );
    Ok(parse_devices(&String::from_utf8_lossy(&output.stdout)))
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

pub async fn install(
    client: &reqwest::Client,
    spec: &EngineSpec,
    mut progress: impl FnMut(u64, Option<&str>),
) -> Result<()> {
    valid_spec(spec)?;
    ensure_host(spec)?;
    let target = dir(spec);
    if binary(spec).is_file() {
        bail!("{} is already installed", selection_name(spec));
    }
    let staging = paths::engines_dir().join(format!(
        ".install-{}-{}",
        spec.path,
        hex::encode(rand::random::<[u8; 8]>())
    ));
    std::fs::create_dir_all(&staging)?;
    let result = install_staged(client, spec, &staging, &mut progress).await;
    if let Err(error) = result {
        let _ = remove_runtime_dir(&staging);
        return Err(error);
    }
    if target.exists() {
        remove_runtime_dir(&target)?;
    }
    std::fs::rename(&staging, &target)?;
    Ok(())
}

async fn install_staged(
    client: &reqwest::Client,
    spec: &EngineSpec,
    staging: &Path,
    progress: &mut impl FnMut(u64, Option<&str>),
) -> Result<()> {
    let mut done_before = 0u64;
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
        let archive = staging.join(name);
        let part = archive.with_extension("part");
        crate::download::fetch(
            client,
            &asset.url,
            &archive,
            &part,
            &asset.sha256,
            None,
            &never,
            |got| progress(done_before + got, None),
        )
        .await
        .with_context(|| format!("downloading {name}"))?;
        done_before += asset.bytes;
        let archive2 = archive.clone();
        let dir2 = staging.to_owned();
        let preserve_tree = keeps_tree(&spec.engine);
        tokio::task::spawn_blocking(move || extract(&archive2, &dir2, preserve_tree)).await??;
        std::fs::remove_file(&archive)?;
    }
    if spec.engine == "diffusers" {
        progress(
            done_before,
            Some("Installing Python, PyTorch and Diffusers…"),
        );
        crate::managed_python::install(spec, staging).await?;
    }
    let relative = binary(spec).strip_prefix(dir(spec))?.to_owned();
    if !staging.join(relative).is_file() {
        bail!(
            "{} archive does not contain its runtime executable",
            spec.name
        );
    }
    if spec.engine == "sherpa-onnx" {
        let asr = format!("sherpa-onnx-offline{}", std::env::consts::EXE_SUFFIX);
        if !staging.join("bin").join(asr).is_file() {
            bail!("sherpa-onnx archive does not contain the transcription executable");
        }
    }
    Ok(())
}

/// Where an archive entry lands. A `.` component names no folder, so an
/// archive whose entries start `./` lands as one that names them bare.
fn archive_target(path: &Path, dir: &Path, preserve_tree: bool) -> Result<PathBuf> {
    let components: Vec<_> = path
        .components()
        .filter(|part| *part != std::path::Component::CurDir)
        .collect();
    if components.is_empty()
        || components.iter().any(|part| match part {
            std::path::Component::Normal(name) => {
                !name.to_str().is_some_and(crate::library::safe_segment)
            }
            _ => true,
        })
    {
        bail!("archive contains an unsafe path");
    }
    let relative = if preserve_tree {
        if components.len() < 2 {
            bail!("runtime archive has no package root");
        }
        components.iter().skip(1).collect::<PathBuf>()
    } else {
        PathBuf::from(path.file_name().context("archive entry has no filename")?)
    };
    Ok(dir.join(relative))
}

fn extract(archive: &Path, dir: &Path, preserve_tree: bool) -> Result<()> {
    let name = archive.to_string_lossy().to_lowercase();
    if name.ends_with(".zip") {
        let mut zip = zip::ZipArchive::new(std::fs::File::open(archive)?)?;
        for i in 0..zip.len() {
            let mut entry = zip.by_index(i)?;
            if entry.is_dir() {
                continue;
            }
            let path = entry
                .enclosed_name()
                .context("archive contains an unsafe path")?;
            let target = archive_target(&path, dir, preserve_tree)?;
            if entry
                .unix_mode()
                .is_some_and(|mode| mode & 0o170000 == 0o120000)
            {
                bail!("zip archive contains a symbolic link");
            }
            std::fs::create_dir_all(target.parent().context("archive entry has no directory")?)?;
            let mut out = std::fs::File::create(&target)?;
            std::io::copy(&mut entry, &mut out)?;
            #[cfg(unix)]
            if let Some(mode) = entry.unix_mode() {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(&target, std::fs::Permissions::from_mode(mode & 0o777))?;
            }
        }
        return Ok(());
    }
    let file = std::fs::File::open(archive)?;
    let reader: Box<dyn std::io::Read> = if name.ends_with(".tar.gz") {
        Box::new(flate2::read::GzDecoder::new(file))
    } else if name.ends_with(".tar.bz2") {
        Box::new(bzip2::read::BzDecoder::new(file))
    } else {
        bail!("unsupported runtime archive format");
    };
    let mut archive = tar::Archive::new(reader);
    let mut links = Vec::new();
    for entry in archive.entries()? {
        let mut entry = entry?;
        let kind = entry.header().entry_type();
        if kind.is_dir() {
            continue;
        }
        let path = entry.path()?.into_owned();
        if kind.is_symlink() || kind.is_hard_link() {
            let link = entry
                .link_name()?
                .context("archive link has no target")?
                .into_owned();
            let target = archive_target(&path, dir, preserve_tree)?;
            let source = if kind.is_hard_link() {
                archive_target(&link, dir, preserve_tree)?
            } else if preserve_tree {
                safe_link_target(target.parent().unwrap(), &link, dir)?
            } else {
                archive_target(&link, dir, false)?
            };
            links.push((source, target));
            continue;
        }
        if !kind.is_file() {
            bail!("runtime archive contains an unsupported entry");
        }
        let target = archive_target(&path, dir, preserve_tree)?;
        std::fs::create_dir_all(target.parent().context("archive entry has no directory")?)?;
        let mut out = std::fs::File::create(&target)?;
        std::io::copy(&mut entry, &mut out)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if let Ok(mode) = entry.header().mode() {
                std::fs::set_permissions(&target, std::fs::Permissions::from_mode(mode & 0o777))?;
            }
        }
    }
    while !links.is_empty() {
        let count = links.len();
        let mut pending = Vec::new();
        for (source, target) in links {
            if source.is_file() {
                std::fs::create_dir_all(target.parent().context("archive link has no directory")?)?;
                std::fs::copy(source, target)?;
            } else {
                pending.push((source, target));
            }
        }
        if pending.len() == count {
            bail!("runtime archive contains unresolved file links");
        }
        links = pending;
    }
    Ok(())
}

fn safe_link_target(parent: &Path, link: &Path, root: &Path) -> Result<PathBuf> {
    let mut target = parent.to_owned();
    for component in link.components() {
        match component {
            std::path::Component::Normal(part) => target.push(part),
            std::path::Component::CurDir => (),
            std::path::Component::ParentDir if target != root => {
                target.pop();
            }
            _ => bail!("archive link escapes its package directory"),
        }
    }
    if !target.starts_with(root) {
        bail!("archive link escapes its package directory");
    }
    Ok(target)
}

fn remove_runtime_dir(target: &Path) -> Result<()> {
    let root = paths::engines_dir().canonicalize()?;
    let resolved = target.canonicalize()?;
    if resolved == root || !resolved.starts_with(&root) {
        bail!("runtime directory is outside the engines directory");
    }
    std::fs::remove_dir_all(resolved)?;
    Ok(())
}
