//! Memory: the roots an agent keeps durable facts in, one store per app
//! and project under `<data>/roots/<app>/project-<id>/`, and one user-wide
//! store per app under `<data>/roots/<app>/user/` for the conversations
//! outside projects, which the person switches on per app on the Memory
//! page. A store holds `index.md`, one line per fact, and one
//! Markdown file per fact; only the index enters a prompt, fenced as notes
//! to weigh and check. Every change keeps the previous version of the file
//! under `.previous/`, so a bad one can be undone. The Memory switch, on by
//! default, takes every memory root away.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::{DateTime, SecondsFormat, Utc};
use ports::contract::app::{AgentDefinition, AgentRoot};
use ports::contract::events::PlatformEvent;
use ports::contract::harness::{MemoryFile, MemoryStore};
use ports::contract::session::{MountMode, RootKind, SessionRoot};
use ports::outlet::Outlet;
use serde_json::{Value, json};
use toolkit::files::{atomic_write, node_words};
use toolkit::js;
use toolkit::paths::is_inside;

use crate::roots::joined;

/// The folder previous versions live in, beside the files they were.
const PREVIOUS: &str = ".previous";

/// What an agent that names memory is told while the Memory switch is off.
const SWITCHED_OFF: &str = "You keep no notes in this conversation: the person switched memory off for every agent on the Memory page of Settings. When the person asks you to remember something, say this, and never say that you noted or saved it.";

/// What an agent that names memory is told in a conversation outside a
/// project while the person has not switched its app on under the
/// user-wide notes.
const PROJECTS_ONLY: &str = "You keep no notes in this conversation: you keep notes only in the conversations of a project, or in every conversation once the person switches this app on under Your user-wide notes on the Memory page of Settings. When the person asks you to remember something, say this, and never say that you noted or saved it.";

/// Whether an agent names the `memory` root.
fn names_memory(agent: &AgentDefinition) -> bool {
    agent
        .roots
        .iter()
        .flatten()
        .any(|r| *r == AgentRoot::Memory)
}

struct Settings {
    enabled: bool,
    user_wide: Vec<String>,
}

/// An app id: lowercase kebab-case.
fn is_app_id(id: &str) -> bool {
    let mut chars = id.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// A store's scope: the app's user-wide notes, or one project's.
fn is_scope(scope: &str) -> bool {
    scope == "user"
        || scope.strip_prefix("project-").is_some_and(|id| {
            !id.is_empty()
                && id
                    .chars()
                    .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase() || c == '-')
        })
}

/// A name inside a store: a relative path with no climb and no reach into
/// the previous versions.
fn check_name(name: &str) -> Result<String, String> {
    let clean = name.replace('\\', "/");
    let clean = clean.trim_start_matches('/').to_string();
    if clean.is_empty() || clean.split('/').any(|part| part == ".." || part.is_empty()) {
        return Err("the name is a path inside the store".into());
    }
    if clean == PREVIOUS || clean.starts_with(".previous/") {
        return Err("previous versions are restored with undo".into());
    }
    Ok(clean)
}

fn iso(at: std::time::SystemTime) -> String {
    DateTime::<Utc>::from(at).to_rfc3339_opts(SecondsFormat::Millis, true)
}

pub struct Memory {
    data_root: PathBuf,
    outlet: Arc<dyn Outlet>,
    settings: Mutex<Settings>,
}

impl Memory {
    /// Reads the settings; a file that does not parse stops the boot with
    /// its path rather than loading as defaults and being overwritten.
    pub fn load(data_root: PathBuf, outlet: Arc<dyn Outlet>) -> Result<Memory, String> {
        let file = data_root.join("memory.json");
        let mut settings = Settings {
            enabled: true,
            user_wide: Vec::new(),
        };
        if let Ok(raw) = std::fs::read_to_string(&file) {
            let parsed: Value = serde_json::from_str(&raw)
                .map_err(|e| format!("{} does not parse ({e})", file.display()))?;
            settings.enabled = parsed.get("enabled") != Some(&Value::Bool(false));
            settings.user_wide = parsed
                .get("userWide")
                .and_then(Value::as_array)
                .map(|apps| {
                    apps.iter()
                        .filter_map(|a| a.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
        }
        Ok(Memory {
            data_root,
            outlet,
            settings: Mutex::new(settings),
        })
    }

    fn held(&self) -> std::sync::MutexGuard<'_, Settings> {
        self.settings.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn roots_dir(&self) -> PathBuf {
        self.data_root.join("roots")
    }

    fn save(&self, settings: &Settings) -> Result<(), String> {
        let text = js::stringify_pretty(&json!({
            "enabled": settings.enabled,
            "userWide": settings.user_wide,
        }));
        atomic_write(&self.data_root.join("memory.json"), text.as_bytes())
            .map_err(|e| e.to_string())
    }

    pub fn enabled(&self) -> bool {
        self.held().enabled
    }

    pub fn user_wide(&self) -> Vec<String> {
        self.held().user_wide.clone()
    }

    pub fn set_enabled(&self, enabled: bool) -> Result<(), String> {
        let mut settings = self.held();
        settings.enabled = enabled;
        self.save(&settings)
    }

    pub fn set_user_wide(&self, app: &str, on: bool) -> Result<(), String> {
        let store = self.store_path(app, "user")?;
        let mut settings = self.held();
        settings.user_wide.retain(|a| a != app);
        if on {
            settings.user_wide.push(app.to_string());
            std::fs::create_dir_all(&store).map_err(|e| node_words(&e, "mkdir", &store))?;
        }
        self.save(&settings)
    }

    /// The folder of one store. An app id or a scope that is not one names
    /// no store, so no path leaves the roots folder.
    fn store_path(&self, app: &str, scope: &str) -> Result<PathBuf, String> {
        if !is_app_id(app) || !is_scope(scope) {
            return Err(format!("no memory store {app}/{scope}"));
        }
        Ok(self.roots_dir().join(app).join(scope))
    }

    /// The memory root of one session: the project's store, or the app's
    /// user-wide store outside a project while the person switched it on
    /// for the app; none when memory is off, the agent does not name
    /// `memory`, or neither applies.
    pub fn root_for(
        &self,
        app: &str,
        agent: &AgentDefinition,
        project: Option<&str>,
    ) -> Result<Option<SessionRoot>, String> {
        let (enabled, user_wide) = {
            let settings = self.held();
            (
                settings.enabled,
                settings.user_wide.iter().any(|a| a == app),
            )
        };
        if !enabled || !names_memory(agent) {
            return Ok(None);
        }
        let scope = match project {
            Some(project) => format!("project-{project}"),
            None if user_wide => "user".to_string(),
            None => return Ok(None),
        };
        let path = self.store_path(app, &scope)?;
        std::fs::create_dir_all(&path).map_err(|e| node_words(&e, "mkdir", &path))?;
        Ok(Some(SessionRoot {
            handle: "memory".into(),
            path: path.to_string_lossy().into_owned(),
            mode: MountMode::ReadWrite,
            kind: RootKind::Memory,
        }))
    }

    /// Why an agent that names `memory` keeps no notes in a session, in
    /// the words its prompt carries; none where it has a memory root or
    /// names none.
    pub fn unkept(
        &self,
        app: &str,
        agent: &AgentDefinition,
        project: Option<&str>,
    ) -> Option<&'static str> {
        if !names_memory(agent) {
            return None;
        }
        let settings = self.held();
        if !settings.enabled {
            return Some(SWITCHED_OFF);
        }
        (project.is_none() && !settings.user_wide.iter().any(|a| a == app)).then_some(PROJECTS_ONLY)
    }

    /// The index of one store, or none while none is written.
    pub fn index(&self, path: &str) -> Option<String> {
        std::fs::read_to_string(Path::new(path).join("index.md")).ok()
    }

    /// The store a path lies in: its app, its scope and its folder.
    fn store_of(&self, path: &Path) -> Option<(String, PathBuf)> {
        let roots = self.roots_dir();
        if !is_inside(path, &roots) {
            return None;
        }
        let depth = toolkit::paths::resolve(&roots).components().count();
        let parts: Vec<String> = toolkit::paths::resolve(path)
            .components()
            .skip(depth)
            .map(|c| c.as_os_str().to_string_lossy().into_owned())
            .collect();
        if parts.len() < 2 {
            return None;
        }
        Some((parts[0].clone(), roots.join(&parts[0]).join(&parts[1])))
    }

    /// Keeps the current version of a file about to change. Nothing happens
    /// for a path outside every store.
    pub fn keep_previous(&self, target: &Path) -> Result<(), String> {
        let Some((_, store)) = self.store_of(target) else {
            return Ok(());
        };
        if !std::fs::metadata(target).is_ok_and(|m| m.is_file()) {
            return Ok(());
        }
        let inside = toolkit::paths::resolve(target)
            .strip_prefix(toolkit::paths::resolve(&store))
            .map(Path::to_path_buf)
            .unwrap_or_default();
        let kept = store.join(PREVIOUS).join(inside);
        if let Some(parent) = kept.parent() {
            std::fs::create_dir_all(parent).map_err(|e| node_words(&e, "mkdir", parent))?;
        }
        std::fs::copy(target, &kept)
            .map(|_| ())
            .map_err(|e| node_words(&e, "copyfile", target))
    }

    /// Announces a change under a store, by whoever made it.
    pub fn changed(&self, target: &Path) {
        if let Some((app, _)) = self.store_of(target) {
            self.outlet.emit(PlatformEvent::RootChanged {
                app,
                path: target.to_string_lossy().into_owned(),
            });
        }
    }

    /// Every store on disk, with its files.
    pub fn stores(&self) -> Vec<MemoryStore> {
        let roots = self.roots_dir();
        let mut out = Vec::new();
        let mut apps = folders(&roots);
        js::sort(&mut apps);
        for app in apps {
            let mut scopes = folders(&roots.join(&app));
            js::sort(&mut scopes);
            for scope in scopes {
                let path = roots.join(&app).join(&scope);
                out.push(MemoryStore {
                    project: scope.strip_prefix("project-").map(String::from),
                    files: files(&path, &path),
                    path: path.to_string_lossy().into_owned(),
                    app: app.clone(),
                    scope,
                });
            }
        }
        out
    }

    fn checked_store(&self, app: &str, scope: &str) -> Result<PathBuf, String> {
        let path = self.store_path(app, scope)?;
        if !std::fs::metadata(&path).is_ok_and(|m| m.is_dir()) {
            return Err(format!("no memory store {app}/{scope}"));
        }
        Ok(path)
    }

    pub fn read(&self, app: &str, scope: &str, name: &str) -> Result<String, String> {
        let root = self.checked_store(app, scope)?;
        let path = joined(&root, &check_name(name)?);
        std::fs::read_to_string(&path).map_err(|e| node_words(&e, "open", &path))
    }

    /// The person's own write: the previous version is kept like any
    /// other.
    pub fn write(&self, app: &str, scope: &str, name: &str, text: &str) -> Result<(), String> {
        let root = self.checked_store(app, scope)?;
        let target = joined(&root, &check_name(name)?);
        self.keep_previous(&target)?;
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(|e| node_words(&e, "mkdir", parent))?;
        }
        atomic_write(&target, text.as_bytes()).map_err(|e| node_words(&e, "open", &target))?;
        self.changed(&target);
        Ok(())
    }

    pub fn delete(&self, app: &str, scope: &str, name: &str) -> Result<(), String> {
        let root = self.checked_store(app, scope)?;
        let target = joined(&root, &check_name(name)?);
        self.keep_previous(&target)?;
        match std::fs::remove_file(&target) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                return Err(node_words(&e, "rm", &target));
            }
            _ => {}
        }
        self.changed(&target);
        Ok(())
    }

    /// Puts the previous version back; the version it replaces is kept.
    pub fn undo(&self, app: &str, scope: &str, name: &str) -> Result<(), String> {
        let root = self.checked_store(app, scope)?;
        let clean = check_name(name)?;
        let kept = joined(&root.join(PREVIOUS), &clean);
        let Ok(previous) = std::fs::read(&kept) else {
            return Err(format!("no previous version of {clean}"));
        };
        let target = joined(&root, &clean);
        self.keep_previous(&target)?;
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(|e| node_words(&e, "mkdir", parent))?;
        }
        atomic_write(&target, &previous).map_err(|e| node_words(&e, "open", &target))?;
        self.changed(&target);
        Ok(())
    }
}

/// The names of the folders in a folder; none for one that cannot be read.
fn folders(dir: &Path) -> Vec<String> {
    std::fs::read_dir(dir)
        .map(|listing| {
            listing
                .flatten()
                .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default()
}

/// The files of a store, every folder below it walked, the previous
/// versions left out.
fn files(root: &Path, dir: &Path) -> Vec<MemoryFile> {
    let Ok(listing) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut entries: Vec<std::fs::DirEntry> = listing.flatten().collect();
    entries.sort_by(|a, b| {
        js::locale_compare(
            &a.file_name().to_string_lossy(),
            &b.file_name().to_string_lossy(),
        )
    });
    let mut out = Vec::new();
    for entry in entries {
        let name = entry.file_name().to_string_lossy().into_owned();
        if dir == root && name == PREVIOUS {
            continue;
        }
        let full = dir.join(&name);
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            out.extend(files(root, &full));
            continue;
        }
        if !kind.is_file() {
            continue;
        }
        let Ok(info) = std::fs::metadata(&full) else {
            continue;
        };
        let inside = full
            .strip_prefix(root)
            .map(|p| {
                p.components()
                    .map(|c| c.as_os_str().to_string_lossy().into_owned())
                    .collect::<Vec<_>>()
                    .join("/")
            })
            .unwrap_or_default();
        let previous =
            std::fs::metadata(joined(&root.join(PREVIOUS), &inside)).is_ok_and(|m| m.is_file());
        out.push(MemoryFile {
            bytes: info.len(),
            updated_at: info.modified().map(iso).unwrap_or_default(),
            name: inside,
            previous,
        });
    }
    out
}
