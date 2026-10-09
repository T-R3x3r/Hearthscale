//! The permission level, `<data>/levels.json`: what runs without asking,
//! per app over a global default. A level silences the card, never the
//! record. Bypass all permissions is an app's own level only, never the
//! global one. A change takes effect only once it is written, and changes
//! are written one after another. A file that does not parse stops the
//! boot with its path.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use contract::authority::PermissionLevel;
use contract::surface::ErrorCode;
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use toolkit::files::atomic_write;

use crate::principals::Refusal;
use crate::{Error, save_failure};

/// What the file holds: the global level and the apps that set their own.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Levels {
    pub global: PermissionLevel,
    pub apps: IndexMap<String, PermissionLevel>,
}

pub struct LevelStore {
    file: PathBuf,
    /// The levels on disk; held while a change is written, so changes run
    /// one after another.
    state: Mutex<Levels>,
}

impl LevelStore {
    pub fn load(file: &Path) -> Result<LevelStore, String> {
        let state = if file.exists() {
            read(file)?
        } else {
            Levels {
                global: PermissionLevel::Manual,
                apps: IndexMap::new(),
            }
        };
        Ok(LevelStore {
            file: file.to_path_buf(),
            state: Mutex::new(state),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Levels> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn get(&self) -> Levels {
        self.lock().clone()
    }

    /// The level one app runs under: its own, or the global one.
    pub fn level_for(&self, app: &str) -> PermissionLevel {
        let state = self.lock();
        state.apps.get(app).copied().unwrap_or(state.global)
    }

    /// One assignment: the global level, or one app's entry, which `None`
    /// deletes so the app follows the global level again.
    pub fn set(&self, app: Option<&str>, level: Option<PermissionLevel>) -> Result<(), Error> {
        let mut state = self.lock();
        let mut next = state.clone();
        match (app, level) {
            (None, None) => {
                return Err(
                    Refusal::new(ErrorCode::Invalid, "the global level cannot be cleared").into(),
                );
            }
            (None, Some(PermissionLevel::Bypass)) => {
                return Err(Refusal::new(
                    ErrorCode::Invalid,
                    "Bypass all permissions is set for one app only",
                )
                .into());
            }
            (None, Some(global)) => next.global = global,
            (Some(app), None) => {
                next.apps.shift_remove(app);
            }
            (Some(app), Some(level)) => {
                next.apps.insert(app.to_string(), level);
            }
        }
        let mut text =
            serde_json::to_vec_pretty(&next).map_err(|e| Error::Failed(e.to_string()))?;
        text.push(b'\n');
        atomic_write(&self.file, &text).map_err(|e| save_failure(e, &self.file))?;
        *state = next;
        Ok(())
    }
}

fn level_of(value: &Value) -> Option<PermissionLevel> {
    serde_json::from_value(value.clone()).ok()
}

fn read(file: &Path) -> Result<Levels, String> {
    let shown = file.display();
    let parsed: Value = fs::read_to_string(file)
        .map_err(|e| e.to_string())
        .and_then(|text| serde_json::from_str(&text).map_err(|e| e.to_string()))
        .map_err(|e| format!("{shown} does not parse: {e}"))?;
    let global = parsed
        .get("global")
        .and_then(level_of)
        .filter(|level| *level != PermissionLevel::Bypass)
        .ok_or_else(|| format!("{shown} names no global level"))?;
    let mut apps = IndexMap::new();
    if let Some(Value::Object(listed)) = parsed.get("apps") {
        for (app, level) in listed {
            let level =
                level_of(level).ok_or_else(|| format!("{shown}: \"{app}\" has no valid level"))?;
            apps.insert(app.clone(), level);
        }
    }
    Ok(Levels { global, apps })
}
