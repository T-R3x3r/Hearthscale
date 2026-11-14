//! The Marketplace's catalogue: the conditional GET that replaces it
//! wholesale, and `<data>/market.json`, which holds the copy in force. A
//! machine that has never fetched it holds no entries, and the periodic
//! fetch runs only while something here came from the catalogue. Every
//! install fetches, checks and unpacks a package the same way and forks
//! only at the end, by the kind the listing names and the package's
//! `app.json` confirms: an app or a headless app is adopted into
//! `<data>/apps` and enabled, and a connector becomes a configuration of
//! the connectors. The store asked the person with every consent fact
//! before the call, and the installer refuses an entry whose facts
//! disagree with the manifest. A package's `recommends` are installed
//! beside it when the person ticked them on the install confirm, and a
//! connector already installed is reused and attached. A fetched catalogue
//! that lists another version of an app installed from it installs that
//! version and enables nothing: an app the person switched off or never
//! enabled stays that way. A theme is the client's to install and is
//! refused here.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::Duration;

use contract::app::{MANIFEST_API, Manifest};
use contract::catalogue::{
    ListedTitles, ManifestKind, MarketArtifact, MarketEntry, MarketListing, MarketPackageEntry,
    MarketRefresh,
};
use contract::events::{InstallPhase, PlatformEvent};
use contract::principal::PrincipalRef;
use fence::hosts::is_loopback_name;
use futures_util::future::BoxFuture;
use http_body_util::BodyExt;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use store::clock::now_iso;
use tokio::task::JoinHandle;
use toolkit::files::atomic_write;
use toolkit::ids::hex;
use toolkit::js;

use crate::catalogue::Catalogue;
use crate::manifest::{
    HEARTHSCALE, connector_server, is_app_id, manifest_kind, newer_needed, parse_manifest,
    read_manifest,
};
use crate::mcp::Mcp;
use crate::package::{consent_facts, folder_files, package_problems};

/// The published catalogue a build reads; `HEARTHSCALE_MARKET_URL` points
/// a scratch daemon at another. Each read names this Hearthscale's
/// version, and the catalogue answers the newest release of each entry
/// that version runs.
const REGISTRY_URL: &str = "https://hearthscale.com/api/market";
/// How often the catalogue is fetched again.
const REFRESH: Duration = Duration::from_secs(6 * 60 * 60);
/// How long a swap or a removal waits before its one retry: on Windows a
/// just-stopped backend's handles are released a moment after it is gone.
pub(crate) const SWAP_RETRY: Duration = Duration::from_millis(500);
/// What one app package may unpack to and how many entries it may hold; a
/// matching hash says nothing about what the bytes expand to. A theme,
/// which the client unpacks in memory, may hold less.
pub const ARCHIVE_BYTES: u64 = 2_000_000_000;
pub const ARCHIVE_ENTRIES: usize = 20_000;
pub const THEME_BYTES: u64 = 64 * 1024 * 1024;
pub const THEME_ENTRIES: usize = 2000;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cache {
    entries: Vec<MarketEntry>,
    /// The `ETag` the entries came with; none before the first fetch.
    etag: Option<String>,
    fetched_at: Option<String>,
    /// The ids this machine took from the catalogue.
    installed: Vec<String>,
}

/// Ends an app's turns and its backend before its folder is replaced.
pub type StopForUpdate = dyn Fn(String) -> BoxFuture<'static, ()> + Send + Sync;

pub struct MarketOptions {
    pub data_root: PathBuf,
    pub catalogue: Arc<Catalogue>,
    pub mcp: Arc<dyn Mcp>,
    pub log: Arc<dyn Log>,
    pub emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    pub stop_for_update: Box<StopForUpdate>,
}

pub struct Market {
    options: MarketOptions,
    file: PathBuf,
    registry: String,
    http: net::http::Http,
    cache: Mutex<Cache>,
    /// The writes of the cache, one after another.
    writes: Mutex<()>,
    /// The ids being installed right now; a second call for one of them is
    /// refused rather than raced.
    installing: Mutex<HashSet<String>>,
    timer: Mutex<Option<JoinHandle<()>>>,
    me: Weak<Market>,
}

/// Whether an address names this machine.
fn is_loopback_url(address: &str) -> bool {
    url::Url::parse(address).is_ok_and(|u| u.host_str().is_some_and(is_loopback_name))
}

/// Whether a catalogue may list an asset at an address: the published
/// catalogue lists https assets only, and a catalogue served from this
/// machine may also list assets served from this machine.
fn asset_allowed(catalogue: &str, asset: &str) -> bool {
    asset.starts_with("https:") || (is_loopback_url(catalogue) && is_loopback_url(asset))
}

/// The ids an entry recommends, read out of the facts its listing carries.
fn recommends_of(package: &MarketPackageEntry) -> Vec<String> {
    package
        .facts
        .iter()
        .filter_map(|f| f.strip_prefix("recommends:").map(String::from))
        .collect()
}

/// A package kind with its article: "an app", "a connector".
fn article(kind: ManifestKind) -> &'static str {
    match kind {
        ManifestKind::App => "an app",
        ManifestKind::Headless => "a headless app",
        ManifestKind::Connector => "a connector",
    }
}

/// Refuses a listing built for another manifest major, or one that needs
/// a newer Hearthscale, before anything is downloaded.
fn refuse_unfit(package: &MarketPackageEntry) -> Result<(), String> {
    let name = &package.artifact.name;
    if package.api != MANIFEST_API {
        return Err(if package.api > MANIFEST_API {
            format!("api.mismatch: {name} needs a newer Hearthscale")
        } else {
            format!("api.mismatch: {name} was built for an older Hearthscale")
        });
    }
    match package.hearthscale.as_deref().and_then(newer_needed) {
        Some(refusal) => Err(format!("version.mismatch: {name} {refusal}")),
        None => Ok(()),
    }
}

/// A full disk is one refusal, wherever the write was.
fn storage_error(e: std::io::Error) -> String {
    if e.raw_os_error() == Some(if cfg!(windows) { 112 } else { 28 }) {
        "storage.full".into()
    } else {
        e.to_string()
    }
}

/// Whether the target of a rename is still held open.
pub(crate) fn is_busy(e: &std::io::Error) -> bool {
    e.kind() == std::io::ErrorKind::PermissionDenied || e.kind() == std::io::ErrorKind::ResourceBusy
}

/// Whether an archive entry's name is other than one plain path inside the
/// folder it is unpacked into: an empty, `.` or `..` step, an absolute
/// path, or a drive. A folder's entry ends in `/`.
fn stray_path(name: &str) -> bool {
    let bytes = name.as_bytes();
    name.strip_suffix('/')
        .unwrap_or(name)
        .split(['\\', '/'])
        .any(|step| matches!(step, "" | "." | ".."))
        || (bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':')
}

/// Refuses a catalogue entry whose id or version cannot be part of a path
/// under the staging folder: an id that is not an app id, or a version
/// with a `/`, a `\` or `..`.
fn refuse_names(entry: &MarketArtifact) -> Result<(), String> {
    let id = &entry.id;
    if !is_app_id(id) {
        return Err(format!(
            "market.artifact: the catalogue lists \"{id}\", which is not an app id"
        ));
    }
    let version = &entry.version;
    if version.contains(['/', '\\']) || version.contains("..") {
        return Err(format!(
            "market.artifact: {id}: the catalogue lists the version \"{version}\", which is not a plain name"
        ));
    }
    Ok(())
}

/// The manifest of an unpacked package, once it matches its listing: the
/// id, the version, the api, every file it names, the consent facts byte
/// for byte, the titles the facts are read by, and the kind; a connector
/// brings one MCP server.
fn checked(unpacked: &Path, package: &MarketPackageEntry) -> Result<Manifest, String> {
    let entry = &package.artifact;
    let file = unpacked.join("app.json");
    let text = fs::read_to_string(&file).map_err(|e| e.to_string())?;
    let raw: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let manifest = parse_manifest(raw)?;
    if manifest.id != entry.id {
        return Err(format!("market.mismatch: the package is not {}", entry.id));
    }
    if manifest.version != entry.version {
        return Err(format!(
            "market.mismatch: the package is version {}, not the {} the catalogue lists",
            manifest.version, entry.version
        ));
    }
    if manifest.api != package.api {
        return Err(format!(
            "market.mismatch: the package is built for api {}",
            manifest.api
        ));
    }
    if manifest.hearthscale != package.hearthscale {
        let lowest = |version: &Option<String>| {
            version.as_ref().map_or_else(
                || "no lowest Hearthscale version".to_string(),
                |v| format!("the lowest Hearthscale version {v}"),
            )
        };
        return Err(format!(
            "market.mismatch: the package names {}, and the listing published {}",
            lowest(&manifest.hearthscale),
            lowest(&package.hearthscale)
        ));
    }
    let files = folder_files(unpacked)?;
    let problems = package_problems(&manifest, &files);
    if !problems.is_empty() {
        return Err(format!(
            "market.mismatch: the package is incomplete: {}",
            problems.join("; ")
        ));
    }
    let facts = consent_facts(&manifest, &files)?;
    if facts.join("\n") != package.facts.join("\n") {
        return Err(
            "market.mismatch: the package’s consent facts are not the ones the listing published"
                .into(),
        );
    }
    let titles = ListedTitles {
        tools: manifest
            .tools
            .iter()
            .flatten()
            .map(|t| (t.name.clone(), t.title.clone()))
            .collect(),
        asks: manifest
            .asks
            .iter()
            .flatten()
            .map(|a| (a.kind.clone(), a.title.clone()))
            .collect(),
    };
    if titles != package.titles {
        return Err(
            "market.mismatch: the package’s tools and cards carry other titles than the listing published"
                .into(),
        );
    }
    let kind = manifest_kind(&manifest);
    if kind != package.kind {
        return Err(format!(
            "market.mismatch: the package is {}, listed as {}",
            article(kind),
            article(package.kind)
        ));
    }
    if kind == ManifestKind::Connector {
        connector_server(&manifest)?;
    }
    Ok(manifest)
}

/// What a download received, and the hash of it.
struct Received {
    bytes: u64,
    digest: String,
}

impl Market {
    pub fn new(options: MarketOptions) -> Result<Arc<Market>, String> {
        let registry =
            std::env::var("HEARTHSCALE_MARKET_URL").unwrap_or_else(|_| REGISTRY_URL.to_string());
        let http = net::http::client()?;
        Ok(Arc::new_cyclic(|me| Market {
            file: options.data_root.join("market.json"),
            options,
            registry,
            http,
            cache: Mutex::new(Cache::default()),
            writes: Mutex::new(()),
            installing: Mutex::new(HashSet::new()),
            timer: Mutex::new(None),
            me: me.clone(),
        }))
    }

    fn cache(&self) -> MutexGuard<'_, Cache> {
        self.cache.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn installing(&self) -> MutexGuard<'_, HashSet<String>> {
        self.installing.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn log(&self, message: &str) {
        self.options.log.write("market", LogLevel::Info, message);
    }

    fn emit(&self, id: &str, phase: InstallPhase, error: Option<String>) {
        (self.options.emit)(PlatformEvent::MarketInstall {
            id: id.to_string(),
            phase,
            error,
        });
    }

    /// Loads the cache, then, only while this machine took something from
    /// the catalogue, fetches once and every six hours after. The start
    /// never waits on the registry.
    pub fn init(&self) -> Result<(), String> {
        match fs::read_to_string(&self.file) {
            Ok(text) => {
                let cache = self.read_cache(&text);
                *self.cache() = cache;
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("{}: {e}", self.file.display())),
        }
        if self.cache().installed.is_empty() {
            return Ok(());
        }
        self.start_repeat();
        if let Some(market) = self.me.upgrade() {
            tokio::spawn(async move { market.refresh_logged().await });
        }
        Ok(())
    }

    /// The cache a file holds. Its entries are a copy of what the registry
    /// serves: a file whose cache does not read is dropped with a log line,
    /// and the next fetch, with no `ETag`, reads every entry again. The ids
    /// this machine took from the catalogue are its own record, and stay
    /// whenever that list reads.
    fn read_cache(&self, text: &str) -> Cache {
        match serde_json::from_str::<Cache>(text) {
            Ok(cache) => cache,
            Err(e) => {
                self.log(&format!(
                    "the catalogue cache could not be read: {e}; it is fetched again"
                ));
                let installed = serde_json::from_str::<Value>(text)
                    .ok()
                    .and_then(|file| serde_json::from_value(file.get("installed")?.clone()).ok())
                    .unwrap_or_default();
                Cache {
                    installed,
                    ..Cache::default()
                }
            }
        }
    }

    fn entry(&self, id: &str) -> Option<MarketEntry> {
        self.cache()
            .entries
            .iter()
            .find(|e| e.artifact().id == id)
            .cloned()
    }

    pub fn list(&self) -> MarketListing {
        let cache = self.cache();
        MarketListing {
            entries: cache.entries.clone(),
            fetched_at: cache.fetched_at.clone(),
            installed: cache.installed.clone(),
        }
    }

    /// The entries in force, for the capability index.
    pub fn entries(&self) -> Vec<MarketEntry> {
        self.cache().entries.clone()
    }

    /// Installs one entry the person pressed Install on: a package with
    /// the recommended ids they ticked, or a connector. A recommended id
    /// that is installed already is reused, and a recommended connector,
    /// ticked or already installed, is attached to the app. Without
    /// `enable`, an install accepted from an agent's suggestion, whose
    /// facts the person has not seen, lands and waits on its enable card.
    pub async fn install(
        &self,
        id: &str,
        by: PrincipalRef,
        recommends: &[String],
        enable: bool,
    ) -> Result<(), String> {
        let entry = self
            .entry(id)
            .ok_or_else(|| format!("{id} is not in the catalogue"))?;
        let MarketEntry::Package(package) = &entry else {
            return Err(format!("{id} is a theme, which the client installs"));
        };
        if package.kind == ManifestKind::Connector {
            return self.install_connector(package, by).await;
        }
        self.install_artifact(package, by.clone(), enable).await?;
        let mcp = &self.options.mcp;
        for extra in recommends_of(package) {
            let Some(MarketEntry::Package(wanted)) = self.entry(&extra) else {
                continue;
            };
            let ticked = recommends.contains(&extra);
            if wanted.kind == ManifestKind::Connector {
                if !mcp.has_connector(&extra) {
                    if !ticked {
                        continue;
                    }
                    self.install_connector(&wanted, by.clone()).await?;
                }
                mcp.attach(id, &extra, by.clone()).await?;
            } else if ticked && self.options.catalogue.record(&extra).is_none() {
                self.install_artifact(&wanted, by.clone(), enable).await?;
            }
        }
        Ok(())
    }

    /// One install under the busy guard: a failure is an event and a log
    /// line; a success is marked as taken from the catalogue, logged and
    /// announced once `place` has put it to use.
    async fn run(
        &self,
        id: &str,
        words: &str,
        place: impl std::future::Future<Output = Result<(), String>>,
    ) -> Result<(), String> {
        if !self.installing().insert(id.to_string()) {
            return Err("market.busy".into());
        }
        let placed = place.await;
        self.installing().remove(id);
        if let Err(error) = placed {
            self.emit(id, InstallPhase::Failed, Some(error.clone()));
            self.log(&format!("installing {words} failed: {error}"));
            return Err(error);
        }
        self.mark_installed(id)?;
        self.log(&format!("installed {words} from the catalogue"));
        self.emit(id, InstallPhase::Installed, None);
        Ok(())
    }

    /// A connector: its package unpacked into the connector's folder, and
    /// its one MCP server written as the connector's configuration.
    async fn install_connector(
        &self,
        package: &MarketPackageEntry,
        by: PrincipalRef,
    ) -> Result<(), String> {
        refuse_unfit(package)?;
        let entry = &package.artifact;
        let id = entry.id.clone();
        let mcp = self.options.mcp.clone();
        let words = format!("the connector {id} {}", entry.version);
        self.run(&id, &words, async {
            let held = mcp.connector_enabled(&id);
            let was_on = held == Some(true);
            let target = mcp.connector_folder(&id);
            let stop = mcp.clone();
            let stopping = id.clone();
            let swapped = self
                .stage_and_swap(
                    entry,
                    &target,
                    |unpacked| checked(unpacked, package),
                    || Box::pin(async move { stop.disconnect(&stopping).await }),
                )
                .await;
            let manifest = match swapped {
                Ok(manifest) => manifest,
                Err(e) => {
                    // A swap that failed after the connector was switched
                    // off puts its folder back, and the connector runs from
                    // it again.
                    if was_on && mcp.connector_enabled(&id) == Some(false) {
                        mcp.reconnect(&id).await;
                    }
                    return Err(e);
                }
            };
            // A connector the person switched off stays off through an
            // update; a new one starts on.
            mcp.upsert_package(&manifest, held.unwrap_or(true), by)
                .await
        })
        .await
    }

    /// The consent facts of the connector package installed under `id`;
    /// none when its folder does not read.
    fn installed_facts(&self, id: &str) -> Option<Vec<String>> {
        let folder = self.options.mcp.connector_folder(id);
        let manifest = read_manifest(&folder).ok()?;
        let files = folder_files(&folder).ok()?;
        consent_facts(&manifest, &files).ok()
    }

    /// An app or a headless app: moved into `<data>/apps/<id>` and adopted.
    async fn install_artifact(
        &self,
        package: &MarketPackageEntry,
        by: PrincipalRef,
        enable: bool,
    ) -> Result<(), String> {
        let entry = &package.artifact;
        let id = entry.id.clone();
        let catalogue = self.options.catalogue.clone();
        if catalogue.is_dev(&id) {
            return Err(format!("{id} is a dev-link on this machine"));
        }
        refuse_unfit(package)?;
        let words = format!("{id} {}", entry.version);
        let target = self.options.data_root.join("apps").join(&id);
        self.run(&id, &words, async {
            let stopping = id.clone();
            self.stage_and_swap(
                entry,
                &target,
                |unpacked| checked(unpacked, package).map(|_| ()),
                || (self.options.stop_for_update)(stopping),
            )
            .await?;
            catalogue
                .adopt(&id, by, enable.then_some(package.facts.as_slice()))
                .await
        })
        .await
    }

    /// Installs every catalogue version that differs from the folder this
    /// machine took, an app's or a connector's, one after another; a
    /// failure is a log line and the next one still runs. A connector has
    /// no review, so a version that asks for anything the installed one
    /// does not waits for the person's Update.
    async fn apply_updates(&self) {
        let installed = self.cache().installed.clone();
        for id in installed {
            let Some(MarketEntry::Package(package)) = self.entry(&id) else {
                continue;
            };
            let connector = package.kind == ManifestKind::Connector;
            let version = if connector {
                self.options.mcp.connector_version(&id)
            } else {
                self.options
                    .catalogue
                    .record(&id)
                    .map(|record| record.manifest.version)
            };
            let Some(version) = version else {
                continue;
            };
            if version == package.artifact.version || self.installing().contains(&id) {
                continue;
            }
            self.log(&format!(
                "{id} {version} is installed and the catalogue lists {}",
                package.artifact.version
            ));
            if connector {
                let wider = match self.installed_facts(&id) {
                    Some(held) => package.facts.iter().any(|fact| !held.contains(fact)),
                    None => true,
                };
                if wider {
                    self.log(&format!(
                        "{id} {} asks for more than {version}; it waits for the person's Update",
                        package.artifact.version
                    ));
                    continue;
                }
            }
            let updated = if connector {
                self.install_connector(&package, PrincipalRef::Core).await
            } else {
                self.install_artifact(&package, PrincipalRef::Core, false)
                    .await
            };
            if let Err(e) = updated {
                self.log(&format!("updating {id} failed: {e}"));
            }
        }
    }

    /// The whole of one artifact install, from the first byte to the
    /// folder in its place, answering what the check of the unpacked
    /// folder found. Every path it writes is under `<data>/market-staging`,
    /// outside the watched tree, and it leaves none behind.
    async fn stage_and_swap<T, F>(
        &self,
        entry: &MarketArtifact,
        target: &Path,
        check: impl FnOnce(&Path) -> Result<T, String>,
        stop_first: impl FnOnce() -> F,
    ) -> Result<T, String>
    where
        F: std::future::Future<Output = ()>,
    {
        refuse_names(entry)?;
        if !asset_allowed(&self.registry, &entry.url) {
            return Err(format!(
                "market.artifact: {} is not an https URL",
                entry.url
            ));
        }
        let id = &entry.id;
        let staging = self.options.data_root.join("market-staging");
        let part = staging.join(format!("{id}.part"));
        let unpacked = staging.join(format!("{id}-{}", entry.version));
        let aside = staging.join(format!("{id}.old"));
        fs::create_dir_all(&staging).map_err(storage_error)?;
        let outcome = async {
            self.emit(id, InstallPhase::Downloading, None);
            let got = self.download(entry, &part).await?;
            self.emit(id, InstallPhase::Verifying, None);
            if got.bytes != entry.bytes {
                return Err(format!(
                    "market.artifact: {id} is {} bytes, not the {} the catalogue lists",
                    got.bytes, entry.bytes
                ));
            }
            if got.digest != entry.sha256 {
                return Err(format!(
                    "market.artifact: {id} does not hash to what the catalogue lists"
                ));
            }
            self.emit(id, InstallPhase::Unpacking, None);
            let (name, from, to) = (id.to_string(), part.clone(), unpacked.clone());
            tokio::task::spawn_blocking(move || unpack(&name, &from, &to))
                .await
                .map_err(|e| e.to_string())??;
            let checked = check(&unpacked)?;
            swap(&unpacked, target, &aside, stop_first).await?;
            Ok(checked)
        }
        .await;
        let _ = fs::remove_file(&part);
        let _ = fs::remove_dir_all(&unpacked);
        let _ = fs::remove_dir_all(&aside);
        outcome
    }

    /// Streams the artifact into `<id>.part`, hashing as it goes. A body
    /// that runs past the weight the catalogue lists is abandoned.
    async fn download(&self, entry: &MarketArtifact, part: &Path) -> Result<Received, String> {
        let local = is_loopback_url(&self.registry) && is_loopback_url(&entry.url);
        let answer = fence::fetch::safe_get(&entry.url, local).await?;
        if !(200..300).contains(&answer.status) {
            return Err(format!(
                "market.artifact: {} answered {}",
                entry.url, answer.status
            ));
        }
        let mut file = fs::File::create(part).map_err(storage_error)?;
        let mut hash = Sha256::new();
        let mut received: u64 = 0;
        let mut body = answer.body;
        while let Some(frame) = body.frame().await {
            let frame = frame.map_err(|e| e.to_string())?;
            let Some(chunk) = frame.data_ref() else {
                continue;
            };
            received += chunk.len() as u64;
            if received > entry.bytes {
                return Err(format!(
                    "market.artifact: the download is bigger than the {} bytes the catalogue lists",
                    entry.bytes
                ));
            }
            hash.update(chunk);
            file.write_all(chunk).map_err(storage_error)?;
        }
        Ok(Received {
            bytes: received,
            digest: hex(&hash.finalize()),
        })
    }

    /// Whether the catalogue lists another version of an installed
    /// connector than its folder holds, a line on the connector's page
    /// until that version is installed.
    pub fn connector_changed(&self, id: &str, version: &str) -> bool {
        let cache = self.cache();
        if !cache.installed.iter().any(|i| i == id) {
            return false;
        }
        cache.entries.iter().any(|e| {
            matches!(e, MarketEntry::Package(p)
                if p.artifact.id == id
                    && p.kind == ManifestKind::Connector
                    && p.artifact.version != version)
        })
    }

    fn mark_installed(&self, id: &str) -> Result<(), String> {
        {
            let mut cache = self.cache();
            if cache.installed.iter().any(|i| i == id) {
                return Ok(());
            }
            cache.installed.push(id.to_string());
        }
        self.save()?;
        self.start_repeat();
        Ok(())
    }

    /// The SHA-256 of the archive the catalogue lists for an app this
    /// machine took from it, at the version it runs, which names the app's
    /// model installs to a Server; none for a dev-link, an app placed by
    /// hand, or a version the catalogue lists no more.
    pub fn listed_archive(&self, id: &str) -> Option<String> {
        let record = self
            .options
            .catalogue
            .record(id)
            .filter(|record| !record.dev)?;
        let version = record.manifest.version;
        let cache = self.cache();
        if !cache.installed.iter().any(|i| i == id) {
            return None;
        }
        cache.entries.iter().find_map(|e| match e {
            MarketEntry::Package(p) if p.artifact.id == id && p.artifact.version == version => {
                Some(p.artifact.sha256.clone())
            }
            _ => None,
        })
    }

    /// Forgets an id this machine took from the catalogue; the last one to
    /// go ends the periodic fetch.
    pub fn drop_installed(&self, id: &str) -> Result<(), String> {
        let empty = {
            let mut cache = self.cache();
            if !cache.installed.iter().any(|i| i == id) {
                return Ok(());
            }
            cache.installed.retain(|i| i != id);
            cache.installed.is_empty()
        };
        self.save()?;
        if empty {
            self.close();
        }
        Ok(())
    }

    /// One conditional GET. A 200 replaces the entries and a 304 leaves
    /// them; either starts the updates the entries call for.
    pub async fn refresh(&self) -> Result<MarketRefresh, String> {
        self.fetch().await.map_err(|(words, _)| words)
    }

    /// The conditional GET; a failure in words, with the transport's own
    /// words beside a fetch that failed.
    async fn fetch(&self) -> Result<MarketRefresh, (String, Option<String>)> {
        let failed = |cause: String| ("fetch failed".to_string(), Some(cause));
        let mut address = url::Url::parse(&self.registry)
            .map_err(|e| (format!("the catalogue {}: {e}", self.registry), None))?;
        address
            .query_pairs_mut()
            .append_pair("hearthscale", HEARTHSCALE);
        let etag = self.cache().etag.clone();
        let headers: Vec<(&str, String)> = etag
            .map(|tag| vec![("if-none-match", tag)])
            .unwrap_or_default();
        let answer = net::http::request(
            &self.http,
            hyper::Method::GET,
            address.as_str(),
            &headers,
            None,
        )
        .await
        .map_err(failed)?;
        let fetched_at = now_iso();
        if answer.status == 304 {
            self.cache().fetched_at = Some(fetched_at.clone());
            self.save().map_err(|e| (e, None))?;
            self.update_installed();
            return Ok(MarketRefresh {
                status: 304,
                fetched_at,
            });
        }
        if !answer.ok() {
            return Err((format!("the catalogue answered {}", answer.status), None));
        }
        let etag = answer
            .headers
            .get(hyper::header::ETAG)
            .and_then(|v| v.to_str().ok())
            .map(String::from);
        let bytes = answer.bytes(None).await.map_err(failed)?;
        let body: Value = serde_json::from_slice(&bytes).map_err(|e| (e.to_string(), None))?;
        let Some(Value::Array(entries)) = body.get("entries") else {
            return Err(("the catalogue carries no entries".into(), None));
        };
        let entries: Vec<MarketEntry> = serde_json::from_value(Value::Array(entries.clone()))
            .map_err(|e| (e.to_string(), None))?;
        let count = entries.len();
        {
            let mut cache = self.cache();
            cache.entries = entries;
            cache.etag = etag;
            cache.fetched_at = Some(fetched_at.clone());
        }
        self.save().map_err(|e| (e, None))?;
        self.log(&format!("the catalogue holds {count} entries"));
        self.update_installed();
        Ok(MarketRefresh {
            status: 200,
            fetched_at,
        })
    }

    /// Brings every installed app to the version the catalogue lists, after
    /// every read of it: an update that failed is tried again at the next
    /// read, whether or not the catalogue changed.
    fn update_installed(&self) {
        if let Some(market) = self.me.upgrade() {
            tokio::spawn(async move { market.apply_updates().await });
        }
    }

    /// Ends the periodic fetch.
    pub fn close(&self) {
        if let Some(timer) = self.timer.lock().unwrap_or_else(|e| e.into_inner()).take() {
            timer.abort();
        }
    }

    fn start_repeat(&self) {
        let mut timer = self.timer.lock().unwrap_or_else(|e| e.into_inner());
        if timer.is_some() {
            return;
        }
        let market = self.me.clone();
        *timer = Some(tokio::spawn(async move {
            let mut every =
                tokio::time::interval_at(tokio::time::Instant::now() + REFRESH, REFRESH);
            loop {
                every.tick().await;
                let Some(market) = market.upgrade() else {
                    return;
                };
                market.refresh_logged().await;
            }
        }));
    }

    /// An unreachable registry is a log line, never a start-up failure.
    async fn refresh_logged(&self) {
        if let Err((words, cause)) = self.fetch().await {
            let cause = cause.map(|c| format!(": {c}")).unwrap_or_default();
            self.log(&format!(
                "the catalogue could not be fetched: {words}{cause}"
            ));
        }
    }

    fn save(&self) -> Result<(), String> {
        let _one = self.writes.lock().unwrap_or_else(|e| e.into_inner());
        let value = serde_json::to_value(&*self.cache()).map_err(|e| e.to_string())?;
        atomic_write(&self.file, js::stringify_pretty(&value).as_bytes()).map_err(|e| e.to_string())
    }
}

/// One pass over an artifact, its limits checked entry by entry before
/// any is unpacked: past them, a stored entry whose length is not the one
/// it declares, one file named twice where case is ignored, or a name that
/// is not a plain path abandons the pass. The zip reader then stops each
/// entry at the length it declares and refuses one that unpacks to more;
/// one that unpacks to less is refused here, so the limits hold for the
/// bytes written.
fn unpack(id: &str, part: &Path, unpacked: &Path) -> Result<(), String> {
    let file = fs::File::open(part).map_err(|e| e.to_string())?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("market.artifact: {id}: {e}"))?;
    let mut names: HashMap<String, String> = HashMap::new();
    let mut total: u64 = 0;
    for i in 0..archive.len() {
        let entry = archive
            .by_index_raw(i)
            .map_err(|e| format!("market.artifact: {id}: {e}"))?;
        let name = String::from_utf8_lossy(entry.name_raw()).into_owned();
        total += entry.size();
        if total > ARCHIVE_BYTES {
            return Err(format!(
                "market.artifact: {id}: the archive unpacks to more than {ARCHIVE_BYTES} bytes"
            ));
        }
        if names.len() >= ARCHIVE_ENTRIES {
            return Err(format!(
                "market.artifact: {id}: the archive holds more than {ARCHIVE_ENTRIES} entries"
            ));
        }
        if entry.compression() == zip::CompressionMethod::Stored
            && entry.compressed_size() != entry.size()
        {
            return Err(format!(
                "market.artifact: {id}: the archive stores {} bytes for \"{name}\" and declares {}",
                entry.compressed_size(),
                entry.size()
            ));
        }
        let key = name.replace('\\', "/").to_lowercase();
        match names.get(&key) {
            Some(earlier) if *earlier == name => {
                return Err(format!(
                    "market.artifact: {id}: the archive names \"{name}\" twice"
                ));
            }
            Some(earlier) => {
                return Err(format!(
                    "market.artifact: {id}: the archive names \"{earlier}\" and \"{name}\", one file where case is ignored"
                ));
            }
            None => {}
        }
        names.insert(key, name.clone());
        if stray_path(&name) {
            return Err(format!(
                "market.artifact: {id}: the archive holds the path \"{name}\""
            ));
        }
    }
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("market.artifact: {id}: {e}"))?;
        let name = String::from_utf8_lossy(entry.name_raw()).into_owned();
        if name.ends_with('/') {
            continue;
        }
        let path = unpacked.join(&name);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(storage_error)?;
        }
        let declared = entry.size();
        let mut out = fs::File::create(&path).map_err(storage_error)?;
        let read = std::io::copy(&mut entry, &mut out)
            .map_err(|e| format!("market.artifact: {id}: \"{name}\": {e}"))?;
        if read < declared {
            return Err(format!(
                "market.artifact: {id}: \"{name}\" unpacks to {read} bytes and declares {declared}"
            ));
        }
    }
    Ok(())
}

/// The last step: the old folder is deleted only once the new one stands
/// in its place.
async fn swap<F>(
    unpacked: &Path,
    target: &Path,
    aside: &Path,
    stop_first: impl FnOnce() -> F,
) -> Result<(), String>
where
    F: std::future::Future<Output = ()>,
{
    let restore = || {
        if aside.exists() {
            let _ = fs::rename(aside, target);
        }
    };
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    if target.exists() {
        stop_first().await;
        fs::rename(target, aside).map_err(|e| e.to_string())?;
    }
    if let Err(e) = fs::rename(unpacked, target) {
        if !is_busy(&e) {
            restore();
            return Err(e.to_string());
        }
        tokio::time::sleep(SWAP_RETRY).await;
        if let Err(retry) = fs::rename(unpacked, target) {
            restore();
            return Err(retry.to_string());
        }
    }
    let _ = fs::remove_dir_all(aside);
    Ok(())
}
