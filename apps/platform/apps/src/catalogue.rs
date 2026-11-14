//! The installed-app catalogue: every folder under `<data>/apps`, the
//! developer's dev-links, their parsed manifests, the consent facts the
//! person accepted, and their state. A folder that appears is `found` and
//! needs the enable card; a changed manifest whose facts are a strict
//! subset applies at once, and an addition parks the app in
//! `needs-review` with its backend stopped. The folder name is the
//! manifest id. A change to an app's code or manifest is an update: the
//! backend stops, the app's running turns end, and the revision moves; a
//! change to its prompt or skill files only moves the revision. Three
//! crashes in five minutes quarantine an app; a dev-link is exempt.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::{Duration, Instant};

use authority::grants::{GrantKey, GrantStore};
use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::secrets::KeychainStore;
use contract::app::{
    AgentDefinition, AppRecord, AppState, Enforcement, EnvironmentKind, MANIFEST_API, Manifest,
    Schemed, Uses,
};
use contract::authority::{AuthorityAct, Grant, Right};
use contract::catalogue::AppLeftover;
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use futures_util::future::BoxFuture;
use indexmap::IndexMap;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;
use store::clock::now_iso;
use toolkit::files::atomic_write;
use toolkit::js;
use toolkit::paths::{is_inside, resolve};

use crate::manifest::{is_headless, read_linked_manifest, read_manifest};
use crate::market::{SWAP_RETRY, is_busy};
use crate::package::{
    Signature, consent_facts, folder_files, folder_signatures, named_code, package_problems,
};
use crate::projects::ProjectStore;
use crate::watch::Watches;

/// Three crashes inside this window quarantine an app.
const CRASH_WINDOW: Duration = Duration::from_secs(5 * 60);
const CRASH_LIMIT: usize = 3;

/// Where a dev-link's folder is, and how many changes it went through.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(crate) struct DevLink {
    pub(crate) path: String,
    pub(crate) changes: u64,
}

/// One app's line of `<data>/apps.json`: its consent state, its dev-link,
/// for a headless app the apps the person detached it from, and, once the
/// person removed the app, the name its manifest gave, which names what it
/// left behind.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Persisted {
    enabled: bool,
    facts: Vec<String>,
    dev: Option<DevLink>,
    detached_from: Option<Vec<String>>,
    name: Option<String>,
}

struct Held {
    dir: PathBuf,
    manifest: Manifest,
    /// Whether the manifest makes a headless app, read at the scan.
    headless: bool,
    facts: Option<Vec<String>>,
    /// The consent facts the folder held at the last scan.
    offered: Option<Vec<String>>,
    enabled: bool,
    /// The facts an update added that the person has not accepted.
    review: Option<Vec<String>>,
    error: Option<String>,
    quarantined: Option<String>,
    dev: Option<DevLink>,
    crashes: Vec<Instant>,
    /// What the folder held at the last scan, to tell an update from a
    /// prompt edit.
    signature: Option<Signature>,
    /// The stamp of the files of a folder whose manifest is refused, which
    /// its record carries as its content, so its icon still shows.
    refused_stamp: Option<String>,
}

/// What changed under an app's folder, or what the person did to it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AppChange {
    Update,
    Prompt,
    Review,
    Disabled,
    Removed,
}

impl AppChange {
    pub fn words(self) -> &'static str {
        match self {
            AppChange::Update => "update",
            AppChange::Prompt => "prompt",
            AppChange::Review => "review",
            AppChange::Disabled => "disabled",
            AppChange::Removed => "removed",
        }
    }
}

/// A step that runs after an app is enabled, given its id.
pub type OnEnabled = dyn Fn(&str) -> Result<(), String> + Send + Sync;

/// What runs after a change that stops an app's backend or ends its
/// turns, given its id.
pub type OnChanged = dyn Fn(String, AppChange) -> BoxFuture<'static, ()> + Send + Sync;

/// The agent a session runs under, with the definition it pins.
pub struct PinnedAgent {
    pub agent: AgentDefinition,
    pub version: String,
    pub revision: String,
}

pub struct CatalogueOptions {
    pub apps_dir: PathBuf,
    pub app_data_dir: PathBuf,
    pub state_file: PathBuf,
    /// Whether dev-links are admitted: the daemon's `--dev` switch.
    pub dev: bool,
    pub log: Arc<dyn Log>,
    pub authority: Arc<AuthorityLog>,
    pub grants: Arc<GrantStore>,
    pub levels: Arc<LevelStore>,
    /// The apps' keychain, whose accounts are `app:<id>/secret/<name>` and
    /// `app:<id>/login/<issuer>`.
    pub secrets: Arc<KeychainStore>,
    pub emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    /// What the environment an app's backend runs in enforces.
    pub enforces: Box<dyn Fn() -> Enforcement + Send + Sync>,
    /// Runs after an app is enabled: the workspace root it names is made.
    pub on_enabled: Box<OnEnabled>,
    pub on_changed: Box<OnChanged>,
    /// Drops every asset reference an app held, when its leftovers go.
    pub release_assets: Box<dyn Fn(&str) + Send + Sync>,
    /// The projects the sessions of an app are filed in.
    pub projects: Arc<ProjectStore>,
}

#[derive(Default)]
struct Inner {
    /// The apps in the order they were first read.
    held: IndexMap<String, Held>,
    state: IndexMap<String, Persisted>,
}

pub struct Catalogue {
    options: CatalogueOptions,
    inner: Mutex<Inner>,
    watches: Watches,
    me: Weak<Catalogue>,
}

/// The revision a session pins: the version, plus the count of changes a
/// dev-link went through.
fn revision_of(held: &Held) -> String {
    match &held.dev {
        Some(dev) => format!("{}+{}", held.manifest.version, dev.changes),
        None => held.manifest.version.clone(),
    }
}

fn state_of(held: &Held) -> AppState {
    if held.error.is_some() {
        AppState::Error
    } else if held.quarantined.is_some() {
        AppState::Quarantined
    } else if held.review.is_some() {
        AppState::NeedsReview
    } else if held.enabled {
        AppState::Enabled
    } else if held.facts.is_some() {
        AppState::Disabled
    } else {
        AppState::Found
    }
}

/// The record a folder whose manifest is refused is listed under: the
/// name, version, description and icon its `app.json` names, each where it
/// reads. A name that does not read is the folder's; a version or a
/// description that does not read is empty.
fn placeholder(folder: &str, dir: &Path) -> Manifest {
    let named: Map<String, Value> = fs::read(dir.join("app.json"))
        .ok()
        .and_then(|bytes| {
            let text = String::from_utf8_lossy(&bytes);
            serde_json::from_str(text.strip_prefix('\u{feff}').unwrap_or(&text)).ok()
        })
        .unwrap_or_default();
    let words = |key: &str| {
        named
            .get(key)
            .and_then(Value::as_str)
            .filter(|words| !words.trim().is_empty())
    };
    let mut shown = serde_json::json!({
        "id": folder,
        "name": words("name").unwrap_or(folder),
        "version": words("version").unwrap_or_default(),
        "api": MANIFEST_API,
        "description": words("description").unwrap_or_default(),
    });
    if let Some(icon) = named
        .get("icon")
        .filter(|icon| serde_json::from_value::<Schemed>((*icon).clone()).is_ok())
    {
        shown["icon"] = icon.clone();
    }
    serde_json::from_value(shown).expect("the placeholder manifest reads")
}

fn path_words(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// The words of a state an app may not run in.
fn state_words(state: AppState) -> &'static str {
    match state {
        AppState::Found => "not enabled yet",
        AppState::NeedsReview => "waiting for a review of new permissions",
        AppState::Enabled => "enabled",
        AppState::Disabled => "switched off",
        AppState::Quarantined => "quarantined after crashing",
        AppState::Error => "not usable",
    }
}

impl Catalogue {
    pub fn new(options: CatalogueOptions) -> Arc<Catalogue> {
        Arc::new_cyclic(|me| Catalogue {
            options,
            inner: Mutex::new(Inner::default()),
            watches: Watches::default(),
            me: me.clone(),
        })
    }

    fn inner(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn log(&self, id: &str, level: LogLevel, message: &str) {
        self.options.log.write(&format!("app:{id}"), level, message);
    }

    /// Reads the consent state and every folder; a dev-link outlives a
    /// restart while the daemon still admits them, and without the switch
    /// its record waits, unlisted, for the next `--dev`. The apps folder
    /// and every dev-link's folder are watched from then on.
    pub async fn init(&self) -> Result<(), String> {
        let options = &self.options;
        for dir in [&options.apps_dir, &options.app_data_dir] {
            fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        if options.state_file.exists() {
            let text = fs::read_to_string(&options.state_file);
            self.inner().state = text
                .map_err(|e| e.to_string())
                .and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string()))
                .map_err(|e| format!("{} does not parse: {e}", options.state_file.display()))?;
        }
        let folders: Vec<String> = fs::read_dir(&options.apps_dir)
            .map_err(|e| format!("{}: {e}", options.apps_dir.display()))?
            .flatten()
            .filter(|entry| entry.file_type().is_ok_and(|t| t.is_dir()))
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        let (doomed, folders): (Vec<String>, Vec<String>) = folders
            .into_iter()
            .partition(|name| name.ends_with(".deleting"));
        for name in doomed {
            let _ = fs::remove_dir_all(options.apps_dir.join(name));
        }
        for folder in folders {
            let dir = options.apps_dir.join(&folder);
            self.scan_one(&folder, &dir, None).await;
        }
        if options.dev {
            let links: Vec<(String, DevLink)> = {
                let inner = self.inner();
                inner
                    .state
                    .iter()
                    .filter(|(id, _)| !inner.held.contains_key(*id))
                    .filter_map(|(id, entry)| entry.dev.clone().map(|dev| (id.clone(), dev)))
                    .collect()
            };
            for (id, dev) in links {
                let dir = PathBuf::from(&dev.path);
                self.scan_one(&id, &dir, Some(dev)).await;
            }
        }
        self.watches.watch(self.me.clone(), &options.apps_dir, None);
        let devs: Vec<(String, PathBuf)> = self
            .inner()
            .held
            .iter()
            .filter(|(_, held)| held.dev.is_some())
            .map(|(id, held)| (id.clone(), held.dir.clone()))
            .collect();
        for (id, dir) in devs {
            self.watches.watch(self.me.clone(), &dir, Some(id));
        }
        Ok(())
    }

    pub fn records(&self) -> Vec<AppRecord> {
        let inner = self.inner();
        let mut ids: Vec<String> = inner.held.keys().cloned().collect();
        js::sort(&mut ids);
        ids.iter()
            .filter_map(|id| self.record_in(&inner, id))
            .collect()
    }

    pub fn record(&self, id: &str) -> Option<AppRecord> {
        self.record_in(&self.inner(), id)
    }

    /// The folder an app's package lies in: a dev-link's own folder, or
    /// its folder under the apps folder.
    pub fn dir_of(&self, id: &str) -> Option<PathBuf> {
        self.inner().held.get(id).map(|held| held.dir.clone())
    }

    /// The manifest of an installed app.
    pub fn manifest(&self, id: &str) -> Option<Manifest> {
        self.inner().held.get(id).map(|held| held.manifest.clone())
    }

    /// What the environment an app's backend runs in enforces.
    pub fn enforcement(&self) -> Enforcement {
        (self.options.enforces)()
    }

    /// The projects the sessions of the apps are filed in.
    pub fn projects(&self) -> &ProjectStore {
        &self.options.projects
    }

    /// Whether an id is a dev-link.
    pub fn is_dev(&self, id: &str) -> bool {
        self.inner().held.get(id).is_some_and(|h| h.dev.is_some())
    }

    fn record_in(&self, inner: &Inner, id: &str) -> Option<AppRecord> {
        let held = inner.held.get(id)?;
        let unavailable = self.unavailable_reason(&held.manifest);
        let attached_to = if held.headless {
            inner
                .held
                .iter()
                .filter(|(app, h)| {
                    app.as_str() != id
                        && h.enabled
                        && h.manifest.agent.is_some()
                        && attached(inner, id, app)
                })
                .map(|(app, _)| app.clone())
                .collect()
        } else {
            Vec::new()
        };
        let reason = held
            .error
            .clone()
            .or_else(|| held.quarantined.clone())
            .or(unavailable.clone());
        Some(AppRecord {
            id: id.to_string(),
            manifest: held.manifest.clone(),
            facts: held.facts.clone(),
            review: held.review.clone(),
            offered: held.offered.clone(),
            state: state_of(held),
            available: held.error.is_none() && unavailable.is_none(),
            reason,
            revision: revision_of(held),
            content: held
                .signature
                .as_ref()
                .map(|s| s.code.clone())
                .or_else(|| held.refused_stamp.clone()),
            dev: held.dev.is_some(),
            dev_path: held.dev.as_ref().map(|d| d.path.clone()),
            attached_to,
        })
    }

    /// Whether an app reaches what another app offers: always, and a
    /// headless app's offers only while it is attached to the app.
    pub fn reaches(&self, offerer: &str, app: &str) -> bool {
        let inner = self.inner();
        !inner.held.get(offerer).is_some_and(|held| held.headless) || attached(&inner, offerer, app)
    }

    /// Attaches a headless app to an app with an agent, or detaches it.
    pub fn set_attached(
        &self,
        headless: &str,
        app: &str,
        on: bool,
        by: PrincipalRef,
    ) -> Result<AppRecord, String> {
        let mut inner = self.inner();
        let name = match inner.held.get(headless) {
            Some(held) if held.headless => held.manifest.name.clone(),
            _ => return Err(format!("no headless app \"{headless}\"")),
        };
        if inner
            .held
            .get(app)
            .is_none_or(|h| h.manifest.agent.is_none())
        {
            return Err(format!("no app with an agent \"{app}\""));
        }
        let Some(entry) = inner.state.get_mut(headless) else {
            return Err(format!("{name} is not enabled"));
        };
        let mut rest: Vec<String> = entry
            .detached_from
            .take()
            .unwrap_or_default()
            .into_iter()
            .filter(|a| a != app)
            .collect();
        if !on {
            rest.push(app.to_string());
        }
        entry.detached_from = Some(rest);
        self.persist(&inner)?;
        let act = if on {
            AuthorityAct::HeadlessAttached {
                headless: headless.to_string(),
                app: app.to_string(),
            }
        } else {
            AuthorityAct::HeadlessDetached {
                headless: headless.to_string(),
                app: app.to_string(),
            }
        };
        self.options
            .authority
            .append(by, act)
            .map_err(|e| e.to_string())?;
        self.emit_changed(&inner, headless);
        self.emit_changed(&inner, app);
        Ok(self.record_in(&inner, headless).expect("the app is held"))
    }

    /// Why this machine cannot run an app as its manifest needs, or none.
    fn unavailable_reason(&self, manifest: &Manifest) -> Option<String> {
        let environment = manifest.environment.as_ref()?;
        if environment.kind == EnvironmentKind::Vm {
            return Some("the vm environment is not built".into());
        }
        let enforces = (self.options.enforces)();
        let network = environment.network.as_deref().unwrap_or_default();
        if !network.is_empty() && !enforces.network {
            return Some(format!(
                "it needs the network, which is not enforced on this machine: {}",
                enforces.reason.as_deref().unwrap_or("no fence")
            ));
        }
        if environment.listen.as_ref().is_some_and(|l| !l.is_empty()) && !enforces.listen {
            return Some(format!(
                "it listens for connections, which is not enforced on this machine: {}",
                enforces.reason.as_deref().unwrap_or("no fence")
            ));
        }
        None
    }

    /// Why an app may not run now, in words, or none when it may.
    pub fn runnable(&self, id: &str) -> Option<String> {
        self.runnable_in(&self.inner(), id)
    }

    /// Why an app may not run, in words: it is not enabled, waits for a
    /// review, is quarantined or unusable, or this machine cannot run it.
    fn runnable_in(&self, inner: &Inner, id: &str) -> Option<String> {
        let Some(held) = inner.held.get(id) else {
            return Some(format!("no app \"{id}\""));
        };
        let record = self.record_in(inner, id)?;
        let name = &held.manifest.name;
        if record.state != AppState::Enabled {
            return Some(format!("{name} is {}", state_words(record.state)));
        }
        if !record.available {
            let reason = record.reason.unwrap_or_default();
            return Some(format!("{name} is unavailable: {reason}"));
        }
        None
    }

    /// The agent block a session runs under, the default `agent` or the
    /// one `agents` names, with the version and revision it pins; the
    /// reason in words when the app runs none.
    pub fn agent_of(&self, id: &str, name: &str) -> Result<PinnedAgent, String> {
        let inner = self.inner();
        if let Some(refused) = self.runnable_in(&inner, id) {
            return Err(refused);
        }
        let held = &inner.held[id];
        let manifest = &held.manifest;
        let agent = if name == "agent" {
            manifest.agent.as_ref()
        } else {
            manifest.agents.as_ref().and_then(|agents| agents.get(name))
        };
        match agent {
            Some(agent) => Ok(PinnedAgent {
                agent: agent.clone(),
                version: manifest.version.clone(),
                revision: revision_of(held),
            }),
            None if name == "agent" => Err(format!("{} declares no agent", manifest.name)),
            None => Err(format!(
                "{} declares no agent named \"{name}\"",
                manifest.name
            )),
        }
    }

    /// An install put a folder in place: it is read at once, and enabled
    /// when the store showed every fact before the press (`shown`) and
    /// nothing on it needs a review. An install accepted from a suggestion
    /// showed no facts, so it is not enabled here.
    pub async fn adopt(
        &self,
        id: &str,
        by: PrincipalRef,
        shown: Option<&[String]>,
    ) -> Result<(), String> {
        let dir = self.options.apps_dir.join(id);
        self.scan_one(id, &dir, None).await;
        let ready = self
            .inner()
            .held
            .get(id)
            .is_some_and(|h| h.error.is_none() && h.review.is_none() && !h.enabled);
        if let (Some(shown), true) = (shown, ready) {
            self.enable(id, by, Some(shown)).await?;
            return Ok(());
        }
        self.emit_changed(&self.inner(), id);
        Ok(())
    }

    /// Enabling accepts the consent facts as the card showed them
    /// (`shown`), and is refused when the folder holds others now;
    /// accepting a review is the same act over the additions. A
    /// quarantined app's enable clears the quarantine. `uses:
    /// sessions.create` mints the one grant on every app.
    pub async fn enable(
        &self,
        id: &str,
        by: PrincipalRef,
        shown: Option<&[String]>,
    ) -> Result<AppRecord, String> {
        let manifest = {
            let mut inner = self.inner();
            let held = inner
                .held
                .get(id)
                .ok_or_else(|| format!("no app \"{id}\""))?;
            if let Some(error) = &held.error {
                return Err(error.clone());
            }
            let facts = consent_facts(&held.manifest, &folder_files(&held.dir)?)?;
            if shown != Some(facts.as_slice()) {
                return Err(format!(
                    "{} changed since the card was shown. Check what it would allow, and enable it again.",
                    held.manifest.name
                ));
            }
            let manifest = held.manifest.clone();
            let held = inner.held.get_mut(id).expect("the app is held");
            held.enabled = true;
            held.facts = Some(facts.clone());
            held.review = None;
            held.quarantined = None;
            held.crashes.clear();
            // An enabled headless app is attached to every app with an
            // agent, and an enabled app with an agent to every headless
            // app.
            let kept = inner.state.get(id).cloned();
            inner.state.insert(
                id.to_string(),
                Persisted {
                    enabled: true,
                    facts,
                    dev: kept.and_then(|k| k.dev),
                    detached_from: None,
                    name: None,
                },
            );
            if manifest.agent.is_some() {
                for entry in inner.state.values_mut() {
                    if let Some(from) = &mut entry.detached_from {
                        from.retain(|a| a != id);
                    }
                }
            }
            self.persist(&inner)?;
            manifest
        };
        self.options
            .authority
            .append(
                by.clone(),
                AuthorityAct::AppEnabled {
                    app: id.to_string(),
                },
            )
            .map_err(|e| e.to_string())?;
        self.grant_uses(id, &manifest, by)?;
        (self.options.on_enabled)(id)?;
        self.log(id, LogLevel::Info, "enabled");
        let inner = self.inner();
        self.emit_changed(&inner, id);
        Ok(self.record_in(&inner, id).expect("the app is held"))
    }

    /// Switches an app off; its facts and grants stay.
    pub async fn disable(&self, id: &str, by: PrincipalRef) -> Result<AppRecord, String> {
        {
            let mut inner = self.inner();
            let held = inner
                .held
                .get_mut(id)
                .ok_or_else(|| format!("no app \"{id}\""))?;
            held.enabled = false;
            let facts = held.facts.clone().unwrap_or_default();
            let kept = inner.state.get(id).cloned();
            inner.state.insert(
                id.to_string(),
                Persisted {
                    enabled: false,
                    facts,
                    dev: kept.as_ref().and_then(|k| k.dev.clone()),
                    detached_from: kept.and_then(|k| k.detached_from),
                    name: None,
                },
            );
            self.persist(&inner)?;
        }
        self.options
            .authority
            .append(
                by,
                AuthorityAct::AppDisabled {
                    app: id.to_string(),
                },
            )
            .map_err(|e| e.to_string())?;
        (self.options.on_changed)(id.to_string(), AppChange::Disabled).await;
        let inner = self.inner();
        self.emit_changed(&inner, id);
        Ok(self.record_in(&inner, id).expect("the app is held"))
    }

    /// Drops every grant of an app while it stays enabled.
    pub fn revoke(&self, id: &str, by: PrincipalRef) -> Result<(), String> {
        if !self.inner().held.contains_key(id) {
            return Err(format!("no app \"{id}\""));
        }
        self.drop_grants(id, &by)?;
        self.options
            .authority
            .append(
                by,
                AuthorityAct::AppRevoked {
                    app: id.to_string(),
                },
            )
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn drop_grants(&self, id: &str, by: &PrincipalRef) -> Result<(), String> {
        let grants = &self.options.grants;
        let mut dropped = 0;
        for grant in grants.list() {
            if !matches!(&grant.principal, PrincipalRef::App { id: app } if app == id) {
                continue;
            }
            let key = GrantKey {
                principal: &grant.principal,
                right: grant.right,
                subject: &grant.subject,
                session: grant.session.as_deref(),
            };
            if let Some(removed) = grants.revoke(&key).map_err(|e| e.to_string())? {
                dropped += 1;
                self.options
                    .authority
                    .append(by.clone(), AuthorityAct::GrantRevoked { grant: removed })
                    .map_err(|e| e.to_string())?;
            }
        }
        if dropped > 0 {
            (self.options.emit)(PlatformEvent::GrantChanged);
        }
        Ok(())
    }

    /// Removes an installed app's folder: the backend stops first, the
    /// folder moves aside and goes, and only then does the app leave the
    /// list; a folder still held open is tried once more a moment later.
    /// The grants go, the app is left switched off, so an install of it
    /// again does not run before the person switches it on, and what it
    /// left behind is a leftover the person removes. A dev-link is unlinked
    /// instead: its folder is the developer's own.
    pub async fn remove(&self, id: &str, by: PrincipalRef) -> Result<(), String> {
        if !self.inner().held.contains_key(id) {
            return Err(format!("no app \"{id}\""));
        }
        (self.options.on_changed)(id.to_string(), AppChange::Removed).await;
        self.watches.close(id);
        let Some((dir, dev)) = self
            .inner()
            .held
            .get(id)
            .map(|held| (held.dir.clone(), held.dev.is_some()))
        else {
            return Err(format!("no app \"{id}\""));
        };
        if !dev && is_inside(&dir, &self.options.apps_dir) {
            let doomed = PathBuf::from(format!("{}.deleting", dir.display()));
            if let Err(e) = fs::rename(&dir, &doomed) {
                if !is_busy(&e) {
                    return Err(e.to_string());
                }
                tokio::time::sleep(SWAP_RETRY).await;
                fs::rename(&dir, &doomed).map_err(|e| e.to_string())?;
            }
            let _ = fs::remove_dir_all(&doomed);
        }
        let removed = self.inner().held.shift_remove(id);
        self.drop_grants(id, &by)?;
        {
            let mut inner = self.inner();
            if let Some(entry) = inner.state.get_mut(id) {
                entry.enabled = false;
                entry.dev = None;
                entry.name = removed.map(|held| held.manifest.name);
            }
            self.persist(&inner)?;
        }
        self.options
            .authority
            .append(
                by,
                AuthorityAct::AppRemoved {
                    app: id.to_string(),
                },
            )
            .map_err(|e| e.to_string())?;
        self.emit_gone(id, "removed");
        Ok(())
    }

    /// Ids the machine still holds state for with no folder to run.
    pub fn leftovers(&self) -> Vec<AppLeftover> {
        let options = &self.options;
        let inner = self.inner();
        let mut ids: BTreeSet<String> = inner.state.keys().cloned().collect();
        let folders: Vec<String> = fs::read_dir(&options.app_data_dir)
            .map(|entries| {
                entries
                    .flatten()
                    .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
                    .map(|e| e.file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        ids.extend(folders.iter().cloned());
        let grants = options.grants.list();
        let app_of = |grant: &Grant| match &grant.principal {
            PrincipalRef::App { id } => Some(id.clone()),
            _ => None,
        };
        ids.extend(grants.iter().filter_map(app_of));
        let levels = options.levels.get();
        ids.extend(levels.apps.keys().cloned());
        let secrets = options.secrets.accounts("app:").unwrap_or_default();
        for account in &secrets {
            let rest = &account["app:".len()..];
            ids.insert(rest.split('/').next().unwrap_or(rest).to_string());
        }
        for id in inner.held.keys() {
            ids.remove(id);
        }
        let mut ids: Vec<String> = ids.into_iter().collect();
        js::sort(&mut ids);
        ids.into_iter()
            .map(|id| AppLeftover {
                name: inner.state.get(&id).and_then(|entry| entry.name.clone()),
                consent: inner.state.contains_key(&id),
                app_data: folders.contains(&id),
                grants: grants
                    .iter()
                    .filter(|g| app_of(g).as_deref() == Some(id.as_str()))
                    .count() as u64,
                level: levels.apps.contains_key(&id),
                secrets: secrets
                    .iter()
                    .filter(|a| a.starts_with(&format!("app:{id}/")))
                    .count() as u64,
                id,
            })
            .collect()
    }

    /// Drops everything one absent app left, on request only: its keychain
    /// secrets first, so a keychain that keeps one refuses the removal and
    /// leaves the rest as it was.
    pub fn remove_leftover(&self, id: &str, by: PrincipalRef) -> Result<(), String> {
        if self.inner().held.contains_key(id) {
            return Err(format!("{id} is installed; remove the app first"));
        }
        let name = self
            .inner()
            .state
            .get(id)
            .and_then(|entry| entry.name.clone())
            .unwrap_or_else(|| id.to_string());
        let kept = |e: String| {
            format!(
                "the keychain did not let go of the secrets of {name}, so they stay; try again ({e})"
            )
        };
        let secrets = &self.options.secrets;
        let accounts = secrets
            .accounts(&format!("app:{id}/"))
            .map_err(|e| kept(e.to_string()))?;
        for account in accounts {
            secrets.delete(&account).map_err(|e| kept(e.to_string()))?;
        }
        self.drop_grants(id, &by)?;
        let levels = &self.options.levels;
        if levels.get().apps.contains_key(id) {
            levels.set(Some(id), None).map_err(|e| e.to_string())?;
        }
        {
            let mut inner = self.inner();
            inner.state.shift_remove(id);
            self.persist(&inner)?;
        }
        let _ = fs::remove_dir_all(self.options.app_data_dir.join(id));
        (self.options.release_assets)(id);
        self.options
            .authority
            .append(
                by,
                AuthorityAct::AppRemoved {
                    app: id.to_string(),
                },
            )
            .map_err(|e| e.to_string())?;
        self.emit_gone(id, "removed");
        Ok(())
    }

    /// Why a folder cannot be dev-linked, or none when it can; checked
    /// before the person is asked, so no card asks about a folder that
    /// cannot link.
    pub fn dev_refusal(&self, raw_path: &str) -> Option<String> {
        self.refusal_in(&self.inner(), raw_path)
    }

    fn refusal_in(&self, inner: &Inner, raw_path: &str) -> Option<String> {
        if !self.options.dev {
            return Some("the daemon was not started with --dev".into());
        }
        let dir = resolve(Path::new(raw_path));
        let checked = read_linked_manifest(&dir).and_then(|manifest| {
            if inner
                .held
                .get(&manifest.id)
                .is_some_and(|held| held.dev.is_none())
            {
                return Err(format!(
                    "\"{}\" is an installed app; a dev-link cannot take its id",
                    manifest.id
                ));
            }
            let problems = package_problems(&manifest, &folder_files(&dir)?);
            if problems.is_empty() {
                Ok(())
            } else {
                Err(problems.join("; "))
            }
        });
        checked.err()
    }

    /// Whether a dev-link at this path was approved before.
    pub fn dev_linked(&self, path: &str) -> bool {
        let dir = path_words(&resolve(Path::new(path)));
        self.inner()
            .state
            .values()
            .any(|entry| entry.dev.as_ref().is_some_and(|d| d.path == dir))
    }

    /// Links a folder outside the apps folder as an app, enabled at once
    /// with its facts accepted; the card that let it in was answered before
    /// this is called. An installed app's id is never taken.
    pub async fn dev_link(&self, raw_path: &str, by: PrincipalRef) -> Result<AppRecord, String> {
        if let Some(refusal) = self.dev_refusal(raw_path) {
            return Err(refusal);
        }
        let dir = resolve(Path::new(raw_path));
        let path = path_words(&dir);
        let manifest = read_linked_manifest(&dir)?;
        let id = manifest.id.clone();
        let (existing, changes) = {
            let inner = self.inner();
            let changes = match inner.state.get(&id).and_then(|entry| entry.dev.as_ref()) {
                Some(previous) if previous.path == path => previous.changes,
                _ => 0,
            };
            (inner.held.contains_key(&id), changes)
        };
        if existing {
            (self.options.on_changed)(id.clone(), AppChange::Update).await;
        }
        let dev = DevLink {
            path: path.clone(),
            changes,
        };
        self.scan_one(&id, &dir, Some(dev)).await;
        {
            let mut inner = self.inner();
            if let Some(error) = inner.held.get(&id).and_then(|h| h.error.clone()) {
                return Err(error);
            }
            let facts = consent_facts(&manifest, &folder_files(&dir)?)?;
            let held = inner.held.get_mut(&id).expect("the scan holds the app");
            held.enabled = true;
            held.facts = Some(facts.clone());
            held.review = None;
            let dev = held.dev.clone();
            inner.state.insert(
                id.clone(),
                Persisted {
                    enabled: true,
                    facts,
                    dev,
                    detached_from: None,
                    name: None,
                },
            );
            self.persist(&inner)?;
        }
        self.options
            .authority
            .append(
                by.clone(),
                AuthorityAct::AppDevLinked {
                    app: id.clone(),
                    path,
                },
            )
            .map_err(|e| e.to_string())?;
        self.grant_uses(&id, &manifest, by)?;
        (self.options.on_enabled)(&id)?;
        if !self.watches.holds(&id) {
            self.watches.watch(self.me.clone(), &dir, Some(id.clone()));
        }
        let inner = self.inner();
        self.emit_changed(&inner, &id);
        Ok(self.record_in(&inner, &id).expect("the app is held"))
    }

    /// A backend crash. Three inside the window quarantine the app, unless
    /// it is a dev-link.
    pub fn crashed(&self, id: &str) {
        let mut inner = self.inner();
        let Some(held) = inner.held.get_mut(id) else {
            return;
        };
        let now = Instant::now();
        held.crashes
            .retain(|t| now.duration_since(*t) < CRASH_WINDOW);
        held.crashes.push(now);
        if held.crashes.len() >= CRASH_LIMIT && held.dev.is_none() {
            let words = format!("quarantined after {CRASH_LIMIT} crashes in five minutes");
            held.quarantined = Some(words.clone());
            self.log(id, LogLevel::Error, &words);
            self.emit_changed(&inner, id);
        }
    }

    /// The grants an app's `uses` stands for, minted when it is switched
    /// on: the person accepted them with its consent facts.
    fn grant_uses(&self, id: &str, manifest: &Manifest, by: PrincipalRef) -> Result<(), String> {
        let starts = manifest
            .uses
            .as_ref()
            .is_some_and(|uses| uses.contains(&Uses::SessionsCreate));
        if !starts {
            return Ok(());
        }
        let grant = Grant {
            principal: PrincipalRef::App { id: id.to_string() },
            right: Right::SessionsCreate,
            subject: "*".into(),
            label: format!(
                "{} may start conversations in your other apps",
                manifest.name
            ),
            created_at: now_iso(),
            pin: None,
            session: None,
        };
        if self
            .options
            .grants
            .add(grant.clone())
            .map_err(|e| e.to_string())?
        {
            self.options
                .authority
                .append(by, AuthorityAct::GrantAdded { grant })
                .map_err(|e| e.to_string())?;
            (self.options.emit)(PlatformEvent::GrantChanged);
        }
        Ok(())
    }

    fn emit_changed(&self, inner: &Inner, id: &str) {
        if let Some(record) = self.record_in(inner, id) {
            (self.options.emit)(PlatformEvent::AppChanged {
                id: id.to_string(),
                state: record.state,
                available: record.available,
                reason: record.reason,
            });
        }
    }

    /// An app the catalogue holds no more, with why.
    fn emit_gone(&self, id: &str, reason: &str) {
        (self.options.emit)(PlatformEvent::AppChanged {
            id: id.to_string(),
            state: AppState::Error,
            available: false,
            reason: Some(reason.to_string()),
        });
    }

    fn persist(&self, inner: &Inner) -> Result<(), String> {
        let ordered: Map<String, Value> = js::ordered(
            inner
                .state
                .iter()
                .map(|(id, entry)| (id.clone(), serde_json::to_value(entry).unwrap_or_default())),
        )
        .into_iter()
        .collect();
        let text = js::stringify_pretty(&Value::Object(ordered)) + "\n";
        let file = &self.options.state_file;
        atomic_write(file, text.as_bytes()).map_err(|e| e.to_string())
    }

    /// Reads one folder into the catalogue. A held app whose code changed
    /// is an update; one whose facts grew parks for review. Either stops
    /// what the app runs before the next step.
    pub(crate) async fn scan_one(&self, id: &str, dir: &Path, dev: Option<DevLink>) {
        let read = read_folder(id, dir, dev.is_some());
        let (change, revision) = {
            let mut inner = self.inner();
            self.scan_locked(&mut inner, id, dir, dev, read)
        };
        let Some(change) = change else {
            return;
        };
        if change != AppChange::Prompt {
            (self.options.on_changed)(id.to_string(), change).await;
        }
        if let Some(revision) = revision {
            self.log(
                id,
                LogLevel::Info,
                &format!("{} to revision {revision}", change.words()),
            );
        }
    }

    /// The scan of one folder under the lock, from what the folder held:
    /// the change it saw, and the revision it moved to when the folder
    /// read.
    fn scan_locked(
        &self,
        inner: &mut Inner,
        id: &str,
        dir: &Path,
        dev: Option<DevLink>,
        read: Result<Read, String>,
    ) -> (Option<AppChange>, Option<String>) {
        let previous = inner.held.get(id);
        let previous_signature = previous.and_then(|p| p.signature.clone());
        let previous_error = previous.map(|p| p.error.is_some());
        let quarantined = previous.and_then(|p| p.quarantined.clone());
        let crashes = previous.map(|p| p.crashes.clone()).unwrap_or_default();
        let fallback = previous.map(|p| (p.manifest.clone(), p.facts.clone()));
        match read
            .and_then(|read| self.read_one(inner, id, dir, dev.clone(), previous_signature, read))
        {
            Ok((mut held, change)) => {
                held.quarantined = quarantined;
                held.crashes = crashes;
                let revision = revision_of(&held);
                inner.held.insert(id.to_string(), held);
                (change, change.map(|_| revision))
            }
            Err(error) => {
                let (manifest, facts) = fallback.unwrap_or_else(|| (placeholder(id, dir), None));
                let refused_stamp = folder_signatures(dir, &named_code(&manifest))
                    .ok()
                    .map(|signature| signature.code);
                inner.held.insert(
                    id.to_string(),
                    Held {
                        dir: dir.to_path_buf(),
                        headless: is_headless(&manifest),
                        manifest,
                        facts,
                        offered: None,
                        enabled: false,
                        review: None,
                        error: Some(error.clone()),
                        quarantined: None,
                        dev,
                        crashes: Vec::new(),
                        signature: None,
                        refused_stamp,
                    },
                );
                self.log(id, LogLevel::Error, &error);
                (
                    (previous_error == Some(false)).then_some(AppChange::Update),
                    None,
                )
            }
        }
    }

    fn read_one(
        &self,
        inner: &mut Inner,
        id: &str,
        dir: &Path,
        mut dev: Option<DevLink>,
        previous: Option<Signature>,
        read: Read,
    ) -> Result<(Held, Option<AppChange>), String> {
        let Read {
            manifest,
            headless,
            facts,
            signature,
        } = read;
        let persisted = inner.state.get(id).cloned();
        let mut change = match (&previous, &signature) {
            (Some(before), Some(now)) if before.code != now.code => Some(AppChange::Update),
            (Some(before), Some(now)) if before.text != now.text => Some(AppChange::Prompt),
            _ => None,
        };
        let mut held = Held {
            dir: dir.to_path_buf(),
            headless,
            manifest,
            facts: persisted.as_ref().map(|p| p.facts.clone()),
            offered: facts.as_ref().ok().cloned(),
            enabled: persisted.as_ref().is_some_and(|p| p.enabled),
            review: None,
            error: None,
            quarantined: None,
            dev: None,
            crashes: Vec::new(),
            signature,
            refused_stamp: None,
        };
        if let (true, Some(accepted)) = (held.enabled, held.facts.clone()) {
            let now = facts?;
            let additions: Vec<String> = now
                .iter()
                .filter(|fact| !accepted.contains(fact))
                .cloned()
                .collect();
            if !additions.is_empty() {
                held.review = Some(additions);
                change = Some(AppChange::Review);
            } else if now.len() != accepted.len() {
                held.facts = Some(now.clone());
                if let Some(entry) = inner.state.get_mut(id) {
                    entry.enabled = true;
                    entry.facts = now;
                }
                self.persist(inner)?;
            }
        }
        if let (Some(_), Some(link)) = (change, dev.as_mut()) {
            link.changes += 1;
            if let Some(entry) = inner.state.get_mut(id) {
                entry.dev = Some(link.clone());
            }
            self.persist(inner)?;
        }
        held.dev = dev;
        Ok((held, change))
    }

    /// A watched folder held still: it is read again when what it holds
    /// differs from the last scan, and an app whose folder is gone leaves
    /// the catalogue.
    pub(crate) async fn settled(&self, id: &str, dir: &Path, now: Option<Signature>) {
        let (held_dev, same) = {
            let inner = self.inner();
            let held = inner.held.get(id);
            (
                held.and_then(|h| h.dev.clone()),
                held.and_then(|h| h.signature.clone()) == now && now.is_some(),
            )
        };
        let Some(_) = now else {
            if self.inner().held.contains_key(id) {
                (self.options.on_changed)(id.to_string(), AppChange::Removed).await;
                self.inner().held.shift_remove(id);
                self.emit_gone(id, "the folder is gone");
            }
            return;
        };
        if same {
            return;
        }
        self.scan_one(id, dir, held_dev).await;
        self.emit_changed(&self.inner(), id);
    }

    /// The code a held app's manifest names, for the signature of its
    /// folder.
    pub(crate) fn named_of(&self, id: &str) -> Vec<String> {
        self.inner()
            .held
            .get(id)
            .map(|h| named_code(&h.manifest))
            .unwrap_or_default()
    }
}

/// What one folder holds, read before the catalogue's lock is taken: its
/// manifest, whether it makes a headless app, its consent facts, and the
/// signature of what it holds.
struct Read {
    manifest: Manifest,
    headless: bool,
    facts: Result<Vec<String>, String>,
    signature: Option<Signature>,
}

/// Reads one folder whose name is the app's id, or a dev-linked folder,
/// or why it holds no app.
fn read_folder(id: &str, dir: &Path, linked: bool) -> Result<Read, String> {
    let manifest = if linked {
        read_linked_manifest(dir)?
    } else {
        read_manifest(dir)?
    };
    if manifest.id != id {
        return Err(format!(
            "folder \"{id}\" does not match the manifest id \"{}\"",
            manifest.id
        ));
    }
    let files = folder_files(dir)?;
    let problems = package_problems(&manifest, &files);
    if !problems.is_empty() {
        return Err(problems.join("; "));
    }
    Ok(Read {
        headless: is_headless(&manifest),
        facts: consent_facts(&manifest, &files),
        signature: folder_signatures(dir, &named_code(&manifest)).ok(),
        manifest,
    })
}

/// Whether a headless app is attached to an app: every headless app is,
/// to every app with an agent, until the person detaches it.
fn attached(inner: &Inner, offerer: &str, app: &str) -> bool {
    !inner
        .state
        .get(offerer)
        .and_then(|entry| entry.detached_from.as_ref())
        .is_some_and(|from| from.iter().any(|a| a == app))
}
