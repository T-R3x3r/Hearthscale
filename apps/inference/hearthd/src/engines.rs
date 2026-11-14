//! Versioned inference runtimes, downloaded from checksummed release assets
//! and selected independently for each engine family.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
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
    /// A row a machine of this platform and architecture takes for the
    /// kind when nothing names another. A family may have several, in the
    /// engine set's order of preference: a first boot fetches the first,
    /// and the next where the survey finds the one before it cannot run
    /// here. Only the release's engine set names defaults; every other row
    /// is a pack the user chooses.
    #[serde(rename = "default")]
    pub is_default: bool,
    /// A row a family moves to once setup is done, where the device has a
    /// graphics card of the row's maker and the family runs on a default
    /// the person did not choose; at most one per family and host. Only
    /// the release's engine set names them.
    #[serde(default, skip_serializing)]
    pub upgrade: bool,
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

#[derive(Clone, Debug, Serialize, Deserialize)]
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

/// A graphics device a runtime names, as `audio.hardware` takes it.
#[derive(Clone, Serialize, Deserialize)]
pub struct NamedDevice {
    pub id: String,
    pub name: String,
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Set {
    voice_detector: crate::silence::Detector,
    engines: Vec<EngineSpec>,
}

fn release_set() -> &'static Set {
    static SET: LazyLock<Set> = LazyLock::new(|| {
        serde_json::from_str::<Set>(include_str!("../../engine-set.json"))
            .expect("engine set is valid")
    });
    &SET
}

/// The builds this Server ships: the engine set's and the managed Python
/// runtime's.
fn shipped() -> &'static [EngineSpec] {
    static SHIPPED: LazyLock<Vec<EngineSpec>> = LazyLock::new(|| {
        release_set()
            .engines
            .iter()
            .cloned()
            .chain(crate::managed_python::rows())
            .collect()
    });
    &SHIPPED
}

/// The families this Server ships builds of.
fn shipped_families() -> BTreeSet<String> {
    shipped().iter().map(|spec| spec.engine.clone()).collect()
}

/// The voice detector's pinned file, which belongs to the runtimes.
pub fn voice_detector() -> &'static crate::silence::Detector {
    &release_set().voice_detector
}

/// The roles the release's runtimes fill on some system and none of the rows
/// of this host fills: the kinds of model this computer cannot run.
pub fn kinds_off(rows: &[EngineRow]) -> BTreeSet<String> {
    let here: BTreeSet<&String> = rows
        .iter()
        .filter(|row| ensure_host(&row.spec).is_ok())
        .flat_map(|row| &row.spec.roles)
        .collect();
    shipped()
        .iter()
        .flat_map(|spec| &spec.roles)
        .filter(|role| !here.contains(role))
        .cloned()
        .collect()
}

/// The release's first row of a family: what a discovered build shares
/// with it — the shape, the formats, the roles and the upstream repository.
pub fn family_template(engine: &str) -> Option<EngineSpec> {
    shipped().iter().find(|spec| spec.engine == engine).cloned()
}

/// Whether two rows are one build: their release assets, by address and
/// digest, are the same.
fn same_build(a: &EngineSpec, b: &EngineSpec) -> bool {
    fn assets(spec: &EngineSpec) -> Vec<(&str, &str)> {
        let mut assets: Vec<(&str, &str)> = spec
            .assets
            .iter()
            .map(|asset| (asset.url.as_str(), asset.sha256.as_str()))
            .collect();
        assets.sort_unstable();
        assets
    }
    a.engine == b.engine && assets(a) == assets(b)
}

/// The rows of this host, as `load` reads them.
struct Listed {
    /// The recorded installs, then the release's engine set and the
    /// discovered catalogue less the builds an earlier row already is.
    rows: Vec<EngineSpec>,
    /// The old selection name of each recorded install that is a listed
    /// build under another name, with the row it is now.
    renamed: BTreeMap<String, EngineSpec>,
    /// The recorded installs this Server cannot run, by selection name.
    dropped: BTreeMap<String, EngineSpec>,
}

/// Installed builds and downloadable choices for this host. A build is
/// its release assets: a recorded install that a listed row of the engine
/// set or the catalogue is, by content, is kept as that row under the
/// row's name, in the folder it was installed in, and one of a native
/// family that no row lists takes the name its release asset reads as in
/// the family's release layout. A recorded install under the name and tag
/// of an engine set row of its repository whose release files differ is
/// an earlier build of that row: its folder is removed and the row takes
/// its place, to be fetched. Of two records of one build, the copy on
/// disk is kept, the selected one first. A recorded install this Server
/// cannot run is left out and its folder removed. A row of another
/// architecture stays only while its binary is on disk.
fn set(installed: Vec<EngineSpec>, selected: &BTreeSet<String>) -> Result<Listed> {
    let shipped = shipped();
    for spec in shipped {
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
    let mut listed: Vec<EngineSpec> = Vec::new();
    for spec in shipped.iter().cloned().chain(
        discovered
            .into_iter()
            .filter(|spec| valid_spec(spec).is_ok())
            .map(|spec| EngineSpec {
                is_default: false,
                ..spec
            }),
    ) {
        if !listed
            .iter()
            .any(|row| selection_name(row) == selection_name(&spec) || same_build(row, &spec))
        {
            listed.push(spec);
        }
    }
    let mut dropped = BTreeMap::new();
    // Each build's records, by the name each was recorded under.
    let mut builds: Vec<Vec<(String, EngineSpec)>> = Vec::new();
    for record in installed {
        let name = selection_name(&record);
        if let Err(error) = valid_spec(&record) {
            tracing::error!("{name} is left out, since this Server cannot run it: {error:#}");
            remove_recorded(&record);
            dropped.insert(name, record);
            continue;
        }
        if shipped.iter().any(|row| {
            row.repo == record.repo && selection_name(row) == name && !same_build(row, &record)
        }) {
            tracing::info!(
                "{name} on disk is an earlier build than the release names; it is fetched again"
            );
            remove_recorded(&record);
            continue;
        }
        let spec = match listed.iter().find(|row| same_build(row, &record)) {
            Some(row) => EngineSpec {
                path: record.path.clone(),
                ..row.clone()
            },
            None => EngineSpec {
                name: crate::runtime_catalog::release_name(&record).unwrap_or(record.name.clone()),
                is_default: false,
                ..record.clone()
            },
        };
        match builds
            .iter_mut()
            .find(|copies| same_build(&copies[0].1, &spec))
        {
            Some(copies) => copies.push((name, spec)),
            None => builds.push(vec![(name, spec)]),
        }
    }
    let mut renamed = BTreeMap::new();
    let mut kept: Vec<EngineSpec> = Vec::new();
    for copies in builds {
        let rank =
            |(name, spec): &(String, EngineSpec)| (binary(spec).is_file(), selected.contains(name));
        let best = copies
            .iter()
            .enumerate()
            .rev()
            .max_by_key(|(_, copy)| rank(copy))
            .map(|(index, _)| index)
            .expect("a build has a record");
        let keep = copies[best].1.clone();
        for (index, (name, spec)) in copies.into_iter().enumerate() {
            if index != best && spec.path != keep.path && dir(&spec).exists() {
                tracing::info!(
                    "{name} is installed twice; the copy in {} is removed",
                    spec.path
                );
                if let Err(error) = remove_runtime_dir(&dir(&spec)) {
                    tracing::error!("removing {} failed: {error:#}", spec.path);
                }
            }
            if selection_name(&keep) != name {
                tracing::info!("{name} is listed as {}", selection_name(&keep));
                renamed.insert(name, keep.clone());
            }
        }
        kept.push(keep);
    }
    // The rows keep the listed order, which is each family's order of
    // preference among its defaults: a recorded build stands in the place
    // of the listed row it is, and one nothing lists follows them.
    let mut ordered: Vec<EngineSpec> = Vec::new();
    for spec in listed {
        match kept.iter().position(|record| {
            selection_name(record) == selection_name(&spec) || same_build(record, &spec)
        }) {
            Some(at) => ordered.push(kept.remove(at)),
            None => ordered.push(spec),
        }
    }
    ordered.extend(kept);
    let (platform, arch) = host();
    let mut rows: Vec<EngineSpec> = Vec::new();
    for spec in ordered {
        if spec.platform == platform
            && (spec.cpu.arch == arch || binary(&spec).is_file())
            && !rows
                .iter()
                .any(|row| selection_name(row) == selection_name(&spec) || same_build(row, &spec))
        {
            rows.push(spec);
        }
    }
    Ok(Listed {
        rows,
        renamed,
        dropped,
    })
}

/// Removes a recorded install's folder, where its path is one safe
/// segment under the engines folder.
fn remove_recorded(record: &EngineSpec) {
    if !safe_path(&record.path) {
        return;
    }
    let folder = paths::engines_dir().join(&record.path);
    if folder.exists() {
        if let Err(error) = remove_runtime_dir(&folder) {
            tracing::error!("removing {} failed: {error:#}", folder.display());
        }
    }
}

/// A family's default rows for this host, in the engine set's order of
/// preference.
fn defaults<'a>(rows: &'a [EngineRow], kind: &str) -> Vec<&'a EngineRow> {
    shipped_here(rows, |spec| spec.engine == kind && spec.is_default)
}

/// The rows of the engine set that `pick` takes, for this host and, for a
/// row built for one maker's graphics cards, where the device has one, in
/// the engine set's order.
fn shipped_here(rows: &[EngineRow], pick: impl Fn(&EngineSpec) -> bool) -> Vec<&EngineRow> {
    shipped()
        .iter()
        .filter(|spec| pick(spec) && ensure_host(spec).is_ok())
        .filter(|spec| {
            spec.gpu
                .make
                .as_deref()
                .is_none_or(crate::memory::probe::has_devices_of)
        })
        .filter_map(|spec| {
            rows.iter()
                .find(|row| selection_name(&row.spec) == selection_name(spec))
        })
        .collect()
}

/// Whether a survey's state says a build cannot run here. A survey that
/// did not finish, as a probe that timed out or could not start, says
/// nothing about the build.
pub fn cannot_run_here(state: Compat) -> bool {
    !matches!(state, Compat::Compatible | Compat::ErrorSurveyingHardware)
}

/// Whether a build is on disk and its survey found it cannot run here.
fn cannot_run(row: &EngineRow) -> bool {
    row.installed && cannot_run_here(row.status.state)
}

/// The first of some default rows that no survey found unusable, else the
/// last of them.
fn first_usable<'a>(defaults: &[&'a EngineRow]) -> Option<&'a EngineRow> {
    defaults
        .iter()
        .find(|row| !cannot_run(row))
        .or(defaults.last())
        .copied()
}

/// The default row a family takes where it has no build.
fn default_row<'a>(rows: &'a [EngineRow], kind: &str) -> Option<&'a EngineRow> {
    first_usable(&defaults(rows, kind))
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
    if spec.engine == crate::transcribe_host::ENGINE {
        return dir(spec).join(crate::transcribe_host::library_file());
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
pub(crate) fn keeps_tree(engine: &str) -> bool {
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

/// Where a build tag of a shape the releases use stands among its
/// family's tags: `b11981` and `master-1024-77b72a2` by their build
/// number, `v1.13.8` and `1.13.8` by their version. Tags of two shapes
/// have no order between them.
#[derive(PartialEq, PartialOrd)]
enum Tag {
    Build(u64),
    Master(u64),
    Version(Vec<u64>),
}

fn tag(tag: &str) -> Option<Tag> {
    let number = |digits: &str| {
        (!digits.is_empty() && digits.bytes().all(|ch| ch.is_ascii_digit()))
            .then(|| digits.parse().ok())
            .flatten()
    };
    if let Some(build) = tag.strip_prefix('b') {
        return number(build).map(Tag::Build);
    }
    if let Some(rest) = tag.strip_prefix("master-") {
        let (build, commit) = rest.split_once('-')?;
        return (!commit.is_empty() && commit.bytes().all(|ch| ch.is_ascii_hexdigit()))
            .then(|| number(build).map(Tag::Master))
            .flatten();
    }
    let parts: Vec<u64> = tag
        .strip_prefix('v')
        .unwrap_or(tag)
        .split('.')
        .map(number)
        .collect::<Option<_>>()?;
    (parts.len() >= 2).then_some(Tag::Version(parts))
}

/// Whether a tag is newer than another of the same shape.
fn newer(build: &str, than: &str) -> bool {
    match (tag(build), tag(than)) {
        (Some(a @ Tag::Build(_)), Some(b @ Tag::Build(_)))
        | (Some(a @ Tag::Master(_)), Some(b @ Tag::Master(_)))
        | (Some(a @ Tag::Version(_)), Some(b @ Tag::Version(_))) => a > b,
        _ => false,
    }
}

/// The releases a version keeps to: its major version, or its major and
/// minor version where the major version is 0. Other shapes keep to none.
fn line(build: &str) -> Option<Vec<u64>> {
    match tag(build)? {
        Tag::Version(parts) if parts[0] == 0 => Some(parts[..2].to_vec()),
        Tag::Version(parts) => Some(parts[..1].to_vec()),
        Tag::Build(_) | Tag::Master(_) => None,
    }
}

/// Reads the engine set against the disk and the survey, restores the
/// recorded selection, and writes `engines.json` back; answers whether
/// the record was read.
pub async fn load() -> Result<(Engines, bool)> {
    #[derive(Default, Deserialize)]
    struct Record {
        installed: Vec<EngineSpec>,
        selected: BTreeMap<String, String>,
        wanted: BTreeSet<String>,
        forks: BTreeMap<String, BTreeSet<String>>,
        /// The families the Server that wrote the record shipped; none
        /// where that Server did not record them.
        families: Option<BTreeSet<String>>,
    }
    // A record this version cannot read is read as none, as at a first
    // boot, and is written again in this version's shape.
    let persisted: Option<Record> = match std::fs::read_to_string(paths::engines_file()) {
        Ok(text) => match serde_json::from_str(&text) {
            Ok(record) => Some(record),
            Err(error) => {
                tracing::error!(
                    "reading installed runtimes failed, so each family takes the build on its disk: {error}"
                );
                None
            }
        },
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => return Err(error.into()),
    };
    let read = persisted.is_some();
    let Record {
        installed: recorded_installs,
        selected: recorded,
        wanted,
        mut forks,
        families,
    } = persisted.unwrap_or_default();
    let Listed {
        rows: specs,
        renamed,
        dropped,
    } = set(recorded_installs, &recorded.values().cloned().collect())?;
    // A name a selection, a request or a plan holds follows its build to
    // the name it is listed under; a build left out leaves its family with
    // no selection, and the selected one is remembered for its family.
    let follow = |name: String| renamed.get(&name).map(selection_name).unwrap_or(name);
    let lapsed: BTreeMap<String, EngineSpec> = recorded
        .iter()
        .filter_map(|(kind, name)| Some((kind.clone(), dropped.get(name)?.clone())))
        .collect();
    let recorded: BTreeMap<String, String> = recorded
        .into_iter()
        .filter(|(_, name)| !dropped.contains_key(name))
        .map(|(kind, name)| (kind, follow(name)))
        .collect();
    let wanted: BTreeSet<String> = wanted
        .into_iter()
        .filter(|name| !dropped.contains_key(name))
        .map(follow)
        .collect();
    crate::plans::follow_renames(&renamed);
    let mut rows = Vec::new();
    let mut devices = Vec::new();
    for spec in specs {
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

    // A family with no selection takes, first, the listed build of the name
    // and source of its selected build this Server cannot run, the shipped
    // one where several are; then the build on its disk, the newest where
    // several are; then, with no record or where the record's Server did
    // not ship the family, the release's default. The start fetches a
    // selected build that is not on disk. With no record, the forks the
    // catalogue lists builds of are known again.
    let mut selected = recorded;
    let kinds: BTreeSet<String> = rows.iter().map(|row| row.spec.engine.clone()).collect();
    for kind in kinds {
        if selected.contains_key(&kind) {
            continue;
        }
        let successor = lapsed.get(&kind).and_then(|old| {
            let same = || {
                rows.iter()
                    .filter(|r| r.spec.name == old.name && r.spec.repo == old.repo)
            };
            same()
                .find(|r| {
                    shipped()
                        .iter()
                        .any(|spec| selection_name(spec) == selection_name(&r.spec))
                })
                .or_else(|| same().next())
        });
        let new_family = families
            .as_ref()
            .is_some_and(|known| !known.contains(&kind));
        let on_disk = rows
            .iter()
            .filter(|r| r.spec.engine == kind && r.installed)
            .reduce(|best, row| {
                if newer(&row.spec.build, &best.spec.build) {
                    row
                } else {
                    best
                }
            });
        if let Some(row) = successor
            .or(on_disk)
            .or_else(|| default_row(&rows, &kind).filter(|_| !read || new_family))
        {
            selected.insert(kind, selection_name(&row.spec));
        }
    }
    if !read {
        let upstreams = Engines::upstreams();
        for row in &rows {
            if upstreams
                .get(&row.spec.engine)
                .is_some_and(|upstream| *upstream != row.spec.repo)
            {
                forks
                    .entry(row.spec.engine.clone())
                    .or_default()
                    .insert(row.spec.repo.clone());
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
    Ok((engines, read))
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

    /// Whether a family's selected build is still to arrive: one that
    /// installs now, or one absent from disk whose install has not failed.
    pub fn arriving(&self, kind: &str) -> bool {
        self.selected_row(kind).is_some_and(|row| {
            row.installing.is_some()
                || (!row.installed && row.install_error.is_none() && ensure_host(&row.spec).is_ok())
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

    /// The build a family may select: installed, for this host, and found
    /// compatible by its survey.
    pub fn selectable(&self, kind: &str, name: &str) -> Result<&EngineSpec> {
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
        Ok(&row.spec)
    }

    /// Records a selection; the row must be selectable. Models already
    /// running keep their process; the next spawn uses the new row.
    pub fn select(&mut self, kind: &str, name: &str) -> Result<()> {
        self.selectable(kind, name)?;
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

    /// The default row a family takes where it has no build.
    pub fn default_row(&self, kind: &str) -> Option<&EngineRow> {
        default_row(&self.rows, kind)
    }

    /// Moves a family whose selected build is a default row that its
    /// survey found cannot run here to its next default: the first later
    /// one in the engine set's order that no survey found unusable, else
    /// its last. Answers the build it moved to; a family on its last
    /// default stays there.
    pub fn next_default(&mut self, name: &str) -> Option<String> {
        let kind = self.row(name)?.spec.engine.clone();
        if self.selected.get(&kind).map(String::as_str) != Some(name) {
            return None;
        }
        let defaults = defaults(&self.rows, &kind);
        let at = defaults
            .iter()
            .position(|row| selection_name(&row.spec) == name)?;
        if !cannot_run(defaults[at]) {
            return None;
        }
        let next = selection_name(&first_usable(&defaults[at + 1..])?.spec);
        self.selected.insert(kind, next.clone());
        Some(next)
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

    pub fn row_mut(&mut self, name: &str) -> Option<&mut EngineRow> {
        self.rows
            .iter_mut()
            .find(|row| selection_name(&row.spec) == name)
    }

    /// Each family's installed selected build with its newer build: the
    /// newest listed build of the same name and source whose tag is newer
    /// than the selected one's. A version keeps to its line of releases,
    /// since a new major version may drop what the Server puts on the
    /// command line, unless the engine set ships the build; a tag of a
    /// shape the releases do not use is never newer.
    pub fn updates(&self) -> Vec<(&EngineRow, &EngineRow)> {
        let shipped: BTreeSet<String> = shipped().iter().map(selection_name).collect();
        self.selected
            .keys()
            .filter_map(|kind| {
                let from = self.selected_row(kind).filter(|row| row.installed)?;
                let to = self
                    .rows
                    .iter()
                    .filter(|row| {
                        row.spec.engine == from.spec.engine
                            && row.spec.name == from.spec.name
                            && row.spec.repo == from.spec.repo
                            && newer(&row.spec.build, &from.spec.build)
                            && (shipped.contains(&selection_name(&row.spec))
                                || line(&row.spec.build) == line(&from.spec.build))
                    })
                    .reduce(|best, row| {
                        if newer(&row.spec.build, &best.spec.build) {
                            row
                        } else {
                            best
                        }
                    })?;
                Some((from, to))
            })
            .collect()
    }

    /// Each family's installed selected build with the build the engine set
    /// ships under its name and from its repository, where that build is
    /// newer.
    pub fn behind_release(&self) -> Vec<(&EngineRow, &EngineRow)> {
        self.selected
            .keys()
            .filter_map(|kind| {
                let from = self.selected_row(kind).filter(|row| row.installed)?;
                let shipped = shipped().iter().find(|spec| {
                    spec.name == from.spec.name
                        && spec.repo == from.spec.repo
                        && newer(&spec.build, &from.spec.build)
                })?;
                Some((from, self.row(&selection_name(shipped))?))
            })
            .collect()
    }

    /// Whether the engine set names an upgrade row for this device.
    pub fn upgradable(&self) -> bool {
        !shipped_here(&self.rows, |spec| spec.upgrade).is_empty()
    }

    /// The first family, in the engine set's order, whose installed
    /// selected build is one of its defaults, with its upgrade row here;
    /// families `left` names are passed over. A family that is not a
    /// server surveys no device, so its row needs a device of the row's
    /// framework among those the selected text build lists.
    pub fn upgrade(&self, left: &BTreeSet<String>) -> Option<(&EngineRow, &EngineRow)> {
        shipped_here(&self.rows, |spec| spec.upgrade)
            .into_iter()
            .find_map(|to| {
                let kind = to.spec.engine.as_str();
                if left.contains(kind) {
                    return None;
                }
                let from = self.selected_row(kind).filter(|row| row.installed)?;
                let on_default = defaults(&self.rows, kind)
                    .iter()
                    .any(|row| selection_name(&row.spec) == selection_name(&from.spec));
                let device = to.spec.shape == Shape::Server
                    || self
                        .devices
                        .iter()
                        .any(|device| device.id.starts_with(&to.spec.gpu.framework));
                (on_default && device && selection_name(&to.spec) != selection_name(&from.spec))
                    .then_some((from, to))
            })
    }

    /// The families whose builds are GitHub releases in a layout the
    /// catalogue reads, each with the upstream repository the engine set
    /// names. A fork is one more repository of such a family.
    pub fn upstreams() -> BTreeMap<String, String> {
        let mut upstreams = BTreeMap::new();
        for spec in shipped() {
            if crate::runtime_catalog::native(&spec.engine) {
                upstreams
                    .entry(spec.engine.clone())
                    .or_insert_with(|| spec.repo.clone());
            }
        }
        upstreams
    }

    /// The repositories a catalogue refresh reads: for each native family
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
    /// name or release assets a listed row already has is left out, so a
    /// fork's tag never displaces a build of the same name and a build is
    /// listed once.
    fn add_rows(&mut self, specs: Vec<EngineSpec>) -> Result<usize> {
        let mut added = 0;
        for spec in specs {
            valid_spec(&spec)?;
            if ensure_host(&spec).is_err()
                || self.rows.iter().any(|row| {
                    selection_name(&row.spec) == selection_name(&spec)
                        || same_build(&row.spec, &spec)
                })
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
            bail!("No release of {repo} has the {kind} layout for this device");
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
            "families": shipped_families(),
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
    if spec.engine == crate::transcribe_host::ENGINE {
        return crate::transcribe_host::survey(spec).await;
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
    let mut missing = Vec::new();
    for command in required(&spec.engine) {
        let program = match command.program {
            Some(stem) => companion_binary(spec, stem),
            None => exe.clone(),
        };
        let published = if program == exe && command.help == ["--help"] {
            survey.options.iter().cloned().collect()
        } else {
            match help_of(&program, command.help).await {
                Ok(help) => published(&help),
                Err((state, reason)) => return unusable(state, reason),
            }
        };
        missing.extend(
            command
                .options
                .iter()
                .copied()
                .filter(|option| !published.contains(*option)),
        );
    }
    if !missing.is_empty() {
        return unusable(
            Compat::MissingLibraries,
            format!(
                "This runtime lacks required options: {}",
                missing.join(", ")
            ),
        );
    }
    if spec.shape != Shape::Server {
        survey.status = Status {
            state: Compat::Compatible,
            reason: None,
        };
        return survey;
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
/// loader could not find or load, an instruction the CPU lacks, a driver
/// the backend refused, or something else.
fn crashed(output: &std::process::Output) -> Survey {
    let stderr = String::from_utf8_lossy(&output.stderr);
    let code = output.status.code().unwrap_or(-1);
    let state = match code {
        // STATUS_DLL_NOT_FOUND, STATUS_ENTRYPOINT_NOT_FOUND, and
        // STATUS_INVALID_IMAGE_FORMAT: the only copy of a library found
        // is damaged or built for another architecture.
        -1073741515 | -1073741511 | -1073741701 | 127 => Compat::MissingLibraries,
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

/// A command line a family's adapter runs, with the long options it always
/// puts on it: the program (a companion of the family's executable where
/// named, else the executable) and the arguments that print its options.
pub struct Required {
    pub program: Option<&'static str>,
    pub help: &'static [&'static str],
    pub options: &'static [&'static str],
}

/// The command lines each family's adapters run; a build whose programs do
/// not publish every option on them cannot run the family's work.
fn required(engine: &str) -> &'static [&'static Required] {
    match engine {
        "llama.cpp" => &[&crate::router::REQUIRED],
        "stable-diffusion.cpp" => &[&crate::sd::GENERATE, &crate::sd::UPSCALE],
        "sherpa-onnx" => &[&crate::audio::SPEAK, &crate::audio::SHERPA_TRANSCRIBE],
        "nemo-speech" => &[&crate::resident::SERVE, &crate::audio::DIARIZE],
        "audio.cpp" => &[&crate::audiocpp::RUN],
        _ => &[],
    }
}

/// What a program prints with these arguments, on both streams.
async fn help_of(program: &Path, args: &[&str]) -> Result<String, (Compat, String)> {
    let mut command = tokio::process::Command::new(program);
    command
        .args(args)
        .current_dir(program.parent().unwrap_or(Path::new(".")));
    crate::supervise::hidden(&mut command);
    command.kill_on_drop(true);
    let unfinished = |reason: String| Err((Compat::ErrorSurveyingHardware, reason));
    let output = match tokio::time::timeout(Duration::from_secs(60), command.output()).await {
        Ok(Ok(output)) => output,
        Ok(Err(e)) => return unfinished(format!("{} could not start: {e}", program.display())),
        Err(_) => return unfinished(format!("{} did not answer within 60 s", program.display())),
    };
    if !output.status.success() {
        return Err((
            Compat::MissingLibraries,
            format!(
                "{} {} ended with exit code {}",
                program.display(),
                args.join(" "),
                output.status.code().unwrap_or(-1)
            ),
        ));
    }
    Ok(format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    ))
}

/// The long options a help print names.
fn published(help: &str) -> BTreeSet<String> {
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
    options
}

/// Reads the command options a `--help` print names into the survey and,
/// for the text and image engines, the choices it lists for the options a
/// setting picks from.
fn read_published_options(spec: &EngineSpec, help: &str, survey: &mut Survey) -> Result<()> {
    let options = published(help);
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
        // `--model-args` names the keys it supports in its help, as
        // `Supports a, b (a note), c`.
        if let Some(keys) = help_section(help, crate::model_settings::MODEL_ARGS)
            .split_once("Supports ")
            .map(|(_, rest)| model_arg_keys(rest))
            .filter(|keys| !keys.is_empty())
        {
            values.insert(crate::model_settings::MODEL_ARGS.to_owned(), keys);
        }
        for option in ["--sampling-method", "--scheduler"] {
            let section = help_section(help, option);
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

/// The lines a help print gives one option, from its own to the next
/// option's, as one line.
fn help_section(help: &str, option: &str) -> String {
    let mut lines = help
        .lines()
        .skip_while(|line| line.split_whitespace().next() != Some(option));
    let Some(first) = lines.next() else {
        return String::new();
    };
    std::iter::once(first)
        .chain(lines.take_while(|line| !line.trim_start().starts_with('-')))
        .collect::<Vec<_>>()
        .join(" ")
}

/// The keys of a list as `a, b (a note), c`, notes left out; none where
/// an item is not one key of lowercase letters, digits and underscores.
fn model_arg_keys(list: &str) -> Vec<String> {
    let mut depth = 0u32;
    let bare: String = list
        .chars()
        .filter(|ch| {
            match ch {
                '(' => depth += 1,
                ')' => depth = depth.saturating_sub(1),
                _ => return depth == 0,
            }
            false
        })
        .collect();
    let keys: Vec<String> = bare.split(',').map(|key| key.trim().to_owned()).collect();
    if keys.iter().all(|key| {
        !key.is_empty()
            && key
                .bytes()
                .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == b'_')
    }) {
        keys
    } else {
        Vec::new()
    }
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

/// Whether a build's folder name is one safe segment under the engines
/// folder.
fn safe_path(path: &str) -> bool {
    crate::library::safe_segment(path)
        && path
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || b".-_".contains(&ch))
}

fn valid_spec(spec: &EngineSpec) -> Result<()> {
    if !safe_path(&spec.path) {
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

/// Downloads and unpacks a build into staging and moves it into its
/// folder; a set `cancel` stops the download and leaves nothing behind.
pub async fn install(
    client: &reqwest::Client,
    spec: &EngineSpec,
    cancel: &std::sync::atomic::AtomicBool,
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
    let result = install_staged(client, spec, &staging, cancel, &mut progress).await;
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
    cancel: &std::sync::atomic::AtomicBool,
    progress: &mut impl FnMut(u64, Option<&str>),
) -> Result<()> {
    let mut done_before = 0u64;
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
        let fetched = crate::download::fetch(
            client,
            &asset.url,
            &archive,
            &part,
            &asset.sha256,
            None,
            cancel,
            |got| progress(done_before + got, None),
        )
        .await
        .with_context(|| format!("downloading {name}"))?;
        if matches!(fetched, crate::download::Fetched::Cancelled) {
            bail!("The download was cancelled");
        }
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
    // The managed Python runtime reads its command line and paths through
    // the wide calls, and its programs stay as its installer wrote them.
    #[cfg(windows)]
    if spec.engine != "diffusers" {
        let staging = staging.to_owned();
        tokio::task::spawn_blocking(move || crate::code_page::utf8(&staging)).await?;
    }
    Ok(())
}

/// Where an archive entry lands. A `.` component names no folder, so an
/// archive whose entries start `./` lands as one that names them bare.
pub(crate) fn archive_target(path: &Path, dir: &Path, preserve_tree: bool) -> Result<PathBuf> {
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
    let needed = crate::runtime_storage::unpacked(archive, preserve_tree)?;
    let free = fs4::available_space(dir)?;
    anyhow::ensure!(
        free >= needed,
        "The runtime needs {} more bytes to unpack; its drive has {free} free",
        needed
    );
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

pub(crate) fn safe_link_target(parent: &Path, link: &Path, root: &Path) -> Result<PathBuf> {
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
