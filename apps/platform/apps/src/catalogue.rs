//! The installed-app catalogue: every folder under `<data>/apps`, the
//! developer's dev-links, their parsed manifests, the consent facts the
//! person accepted, and their state. The folder name is the manifest id. A
//! folder whose facts grew since the person accepted them waits in
//! `needs-review`. A dev-link is enabled with its facts accepted once the
//! person allowed it, and counts its changes in its revision.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use authority::grants::GrantStore;
use authority::log::AuthorityLog;
use contract::app::{
    AgentDefinition, AppRecord, AppState, Enforcement, EnvironmentKind, MANIFEST_API, Manifest,
    Uses,
};
use contract::authority::{AuthorityAct, Grant, Right};
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use indexmap::IndexMap;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;
use store::clock::now_iso;
use toolkit::files::atomic_write;
use toolkit::paths::resolve;

use crate::manifest::{is_headless, read_manifest};
use crate::package::{
    Signature, consent_facts, folder_files, folder_signatures, named_code, package_problems,
};
use toolkit::js;

/// Where a dev-link's folder is, and how many changes it went through.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct DevLink {
    path: String,
    changes: u64,
}

/// One app's line of `<data>/apps.json`: its consent state, its dev-link,
/// and for a headless app the apps the person detached it from.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Persisted {
    enabled: bool,
    facts: Vec<String>,
    dev: Option<DevLink>,
    detached_from: Option<Vec<String>>,
}

struct Held {
    manifest: Manifest,
    facts: Option<Vec<String>>,
    enabled: bool,
    /// The facts an update added that the person has not accepted.
    review: Option<Vec<String>>,
    error: Option<String>,
    dev: Option<DevLink>,
    /// What the folder held at the last scan, to tell an update from a
    /// prompt edit.
    signature: Option<Signature>,
}

/// What changed under an app's folder at a scan.
#[derive(Clone, Copy)]
enum Change {
    Update,
    Prompt,
    Review,
}

impl Change {
    fn words(self) -> &'static str {
        match self {
            Change::Update => "update",
            Change::Prompt => "prompt",
            Change::Review => "review",
        }
    }
}

/// A step that runs after an app is enabled, given its id.
pub type OnEnabled = dyn Fn(&str) -> Result<(), String> + Send + Sync;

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
    pub emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    /// What the environment an app's backend runs in enforces.
    pub enforces: Box<dyn Fn() -> Enforcement + Send + Sync>,
    /// Runs after an app is enabled: the workspace root it names is made.
    pub on_enabled: Box<OnEnabled>,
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

/// The record a folder with no readable manifest is listed under.
fn placeholder(folder: &str) -> Manifest {
    serde_json::from_value(serde_json::json!({
        "id": folder,
        "name": folder,
        "version": "0.0.0",
        "api": MANIFEST_API,
        "description": "This folder holds no readable app.json.",
    }))
    .expect("the placeholder manifest reads")
}

fn path_words(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

impl Catalogue {
    pub fn new(options: CatalogueOptions) -> Catalogue {
        Catalogue {
            options,
            inner: Mutex::new(Inner::default()),
        }
    }

    fn inner(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Reads the consent state and every folder; a dev-link outlives a
    /// restart while the daemon still admits them, and without the switch
    /// its record waits, unlisted, for the next `--dev`.
    pub fn init(&self) -> Result<(), String> {
        let options = &self.options;
        for dir in [&options.apps_dir, &options.app_data_dir] {
            fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        let mut inner = self.inner();
        if options.state_file.exists() {
            let text = fs::read_to_string(&options.state_file);
            inner.state = text
                .map_err(|e| e.to_string())
                .and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string()))
                .map_err(|e| format!("{} does not parse: {e}", options.state_file.display()))?;
        }
        let folders: Vec<String> = fs::read_dir(&options.apps_dir)
            .map_err(|e| format!("{}: {e}", options.apps_dir.display()))?
            .flatten()
            .filter(|entry| entry.file_type().is_ok_and(|t| t.is_dir()))
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| !name.ends_with(".deleting"))
            .collect();
        for folder in folders {
            let dir = options.apps_dir.join(&folder);
            self.scan_one(&mut inner, &folder, &dir, None);
        }
        if options.dev {
            let links: Vec<(String, DevLink)> = inner
                .state
                .iter()
                .filter(|(id, _)| !inner.held.contains_key(*id))
                .filter_map(|(id, entry)| entry.dev.clone().map(|dev| (id.clone(), dev)))
                .collect();
            for (id, dev) in links {
                let dir = PathBuf::from(&dev.path);
                self.scan_one(&mut inner, &id, &dir, Some(dev));
            }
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
        let inner = self.inner();
        let held = inner.held.get(id)?;
        Some(match &held.dev {
            Some(dev) => PathBuf::from(&dev.path),
            None => self.options.apps_dir.join(id),
        })
    }

    /// The manifest of an installed app.
    pub fn manifest(&self, id: &str) -> Option<Manifest> {
        self.inner().held.get(id).map(|held| held.manifest.clone())
    }

    fn record_in(&self, inner: &Inner, id: &str) -> Option<AppRecord> {
        let held = inner.held.get(id)?;
        let unavailable = self.unavailable_reason(&held.manifest);
        let attached_to = if is_headless(&held.manifest) {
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
        Some(AppRecord {
            id: id.to_string(),
            manifest: held.manifest.clone(),
            facts: held.facts.clone(),
            review: held.review.clone(),
            state: state_of(held),
            available: held.error.is_none() && unavailable.is_none(),
            reason: held.error.clone().or(unavailable),
            revision: revision_of(held),
            dev: held.dev.is_some(),
            dev_path: held.dev.as_ref().map(|d| d.path.clone()),
            attached_to,
        })
    }

    /// Why this machine cannot run an app as its manifest needs, or none.
    fn unavailable_reason(&self, manifest: &Manifest) -> Option<String> {
        let environment = manifest.environment.as_ref()?;
        if environment.kind == EnvironmentKind::Vm {
            return Some("the vm environment is not built".into());
        }
        let enforces = (self.options.enforces)();
        if !enforces.files || !enforces.children {
            return Some(format!(
                "its backend cannot be held on this machine: {}",
                enforces
                    .reason
                    .as_deref()
                    .unwrap_or("the environment is not enforced")
            ));
        }
        let network = environment.network.as_deref().unwrap_or_default();
        if !network.is_empty() && !enforces.network {
            return Some(format!(
                "it needs the network, which is not enforced on this machine: {}",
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
    /// review, is unusable, or this machine cannot run it.
    fn runnable_in(&self, inner: &Inner, id: &str) -> Option<String> {
        let Some(held) = inner.held.get(id) else {
            return Some(format!("no app \"{id}\""));
        };
        let record = self.record_in(inner, id)?;
        let name = &held.manifest.name;
        let words = match record.state {
            AppState::Enabled => None,
            AppState::Found => Some("not enabled yet"),
            AppState::NeedsReview => Some("waiting for a review of its new permissions"),
            AppState::Disabled => Some("switched off"),
            AppState::Quarantined => Some("quarantined after crashing"),
            AppState::Error => Some("not usable"),
        };
        if let Some(words) = words {
            return Some(format!("{name} is {words}"));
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
        let checked = read_manifest(&dir).and_then(|manifest| {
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
    pub fn dev_link(&self, raw_path: &str, by: PrincipalRef) -> Result<AppRecord, String> {
        let mut inner = self.inner();
        if let Some(refusal) = self.refusal_in(&inner, raw_path) {
            return Err(refusal);
        }
        let dir = resolve(Path::new(raw_path));
        let path = path_words(&dir);
        let manifest = read_manifest(&dir)?;
        let id = manifest.id.clone();
        let changes = match inner.state.get(&id).and_then(|entry| entry.dev.as_ref()) {
            Some(previous) if previous.path == path => previous.changes,
            _ => 0,
        };
        let dev = DevLink {
            path: path.clone(),
            changes,
        };
        self.scan_one(&mut inner, &id, &dir, Some(dev));
        if let Some(error) = inner.held.get(&id).and_then(|held| held.error.clone()) {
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
            },
        );
        self.persist(&inner)?;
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
        self.emit_changed(&inner, &id);
        Ok(self.record_in(&inner, &id).expect("the app is held"))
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

    fn persist(&self, inner: &Inner) -> Result<(), String> {
        let ordered: Map<String, Value> = js::ordered(
            inner
                .state
                .iter()
                .map(|(id, entry)| (id.clone(), serde_json::to_value(entry).unwrap_or_default())),
        )
        .into_iter()
        .collect();
        let text = serde_json::to_string_pretty(&ordered).map_err(|e| e.to_string())? + "\n";
        let file = &self.options.state_file;
        atomic_write(file, text.as_bytes()).map_err(|e| e.to_string())
    }

    /// Reads one folder into the catalogue. A held app whose code changed
    /// is an update; one whose facts grew waits for a review.
    fn scan_one(&self, inner: &mut Inner, id: &str, dir: &Path, dev: Option<DevLink>) {
        let previous = inner.held.get(id);
        let previous_signature = previous.and_then(|p| p.signature.clone());
        let fallback = previous.map(|p| (p.manifest.clone(), p.facts.clone()));
        match self.read_one(inner, id, dir, dev.clone(), previous_signature) {
            Ok((held, change)) => {
                let revision = revision_of(&held);
                inner.held.insert(id.to_string(), held);
                if let Some(change) = change {
                    self.options.log.write(
                        &format!("app:{id}"),
                        LogLevel::Info,
                        &format!("{} to revision {revision}", change.words()),
                    );
                }
            }
            Err(error) => {
                let (manifest, facts) = fallback.unwrap_or_else(|| (placeholder(id), None));
                self.options
                    .log
                    .write(&format!("app:{id}"), LogLevel::Error, &error);
                inner.held.insert(
                    id.to_string(),
                    Held {
                        manifest,
                        facts,
                        enabled: false,
                        review: None,
                        error: Some(error),
                        dev,
                        signature: None,
                    },
                );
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
    ) -> Result<(Held, Option<Change>), String> {
        let manifest = read_manifest(dir)?;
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
        let persisted = inner.state.get(id).cloned();
        let signature = folder_signatures(dir, &named_code(&manifest)).ok();
        let mut change = match (&previous, &signature) {
            (Some(before), Some(now)) if before.code != now.code => Some(Change::Update),
            (Some(before), Some(now)) if before.text != now.text => Some(Change::Prompt),
            _ => None,
        };
        let mut held = Held {
            manifest,
            facts: persisted.as_ref().map(|p| p.facts.clone()),
            enabled: persisted.as_ref().is_some_and(|p| p.enabled),
            review: None,
            error: None,
            dev: None,
            signature,
        };
        if let (true, Some(accepted)) = (held.enabled, held.facts.clone()) {
            let now = consent_facts(&held.manifest, &files)?;
            let additions: Vec<String> = now
                .iter()
                .filter(|fact| !accepted.contains(fact))
                .cloned()
                .collect();
            if !additions.is_empty() {
                held.review = Some(additions);
                change = Some(Change::Review);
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
