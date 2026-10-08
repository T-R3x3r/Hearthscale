//! Projects: one folder per project under its app's workspace, recorded in
//! `<data>/projects.json` with the instructions the project's sessions
//! read. Which sessions belong to a project lives on the sessions, in
//! their filing entry, never here. A rename moves the folder; a delete
//! drops the record and leaves the folder where it is.

use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use contract::catalogue::ProjectRecord;
use contract::schema::JsNumber;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use store::clock::now_iso;
use toolkit::files::atomic_write;
use toolkit::js;
use uuid::Uuid;

/// What the file holds of a project: the record without its folder.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Stored {
    id: String,
    app: String,
    name: String,
    instructions: String,
    rank: JsNumber,
    created_at: String,
}

pub struct ProjectStore {
    file: PathBuf,
    workspace: PathBuf,
    projects: Mutex<Vec<Stored>>,
}

/// A project name is its folder name, so it must be one Windows and POSIX
/// both accept: no path separators or reserved characters, no leading or
/// trailing space, no trailing dot, at most 80 characters.
fn valid_name(name: &str) -> bool {
    let length = js::length(name);
    name == js::trim(name)
        && name != "."
        && name != ".."
        && !name.ends_with('.')
        && (1..=80).contains(&length)
        && !name.chars().any(|c| "<>:\"/\\|?*".contains(c))
        && !name.chars().any(|c| (c as u32) < 32)
}

impl ProjectStore {
    /// Reads the file; one that does not parse stops the boot with its path
    /// rather than loading as empty and being overwritten. `workspace`
    /// holds each app's workspace folder.
    pub fn load(file: PathBuf, workspace: PathBuf) -> Result<ProjectStore, String> {
        let projects = match fs::read_to_string(&file) {
            Err(_) => Vec::new(),
            Ok(text) => {
                let parsed: Value = serde_json::from_str(&text)
                    .map_err(|e| format!("{} does not parse ({e})", file.display()))?;
                if !parsed.is_array() {
                    return Err(format!("{} is not a list", file.display()));
                }
                serde_json::from_value(parsed)
                    .map_err(|e| format!("{} does not parse ({e})", file.display()))?
            }
        };
        Ok(ProjectStore {
            file,
            workspace,
            projects: Mutex::new(projects),
        })
    }

    fn held(&self) -> MutexGuard<'_, Vec<Stored>> {
        self.projects.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn with_folder(&self, p: &Stored) -> ProjectRecord {
        ProjectRecord {
            id: p.id.clone(),
            app: p.app.clone(),
            name: p.name.clone(),
            instructions: p.instructions.clone(),
            rank: p.rank,
            created_at: p.created_at.clone(),
            folder: self
                .workspace
                .join(&p.app)
                .join(&p.name)
                .to_string_lossy()
                .into_owned(),
        }
    }

    /// The projects, the highest rank first, of one app or of every app.
    pub fn list(&self, app: Option<&str>) -> Vec<ProjectRecord> {
        let mut found: Vec<Stored> = self
            .held()
            .iter()
            .filter(|p| app.is_none_or(|a| p.app == a))
            .cloned()
            .collect();
        found.sort_by(|a, b| b.rank.0.total_cmp(&a.rank.0));
        found.iter().map(|p| self.with_folder(p)).collect()
    }

    pub fn get(&self, id: &str) -> Option<ProjectRecord> {
        self.held()
            .iter()
            .find(|p| p.id == id)
            .map(|p| self.with_folder(p))
    }

    /// Why a conversation of an app's agent cannot be filed in a project,
    /// or none when it can: the project is the app's own, and only the
    /// default agent's conversations are filed.
    pub fn file_refusal(&self, project: &str, app: &str, agent: &str) -> Option<&'static str> {
        if self.get(project).is_none_or(|p| p.app != app) {
            return Some("no such project in this app");
        }
        (agent != "agent")
            .then_some("only the default agent’s conversations are filed into projects")
    }

    /// Names are unique per app without regard to case.
    fn taken(projects: &[Stored], app: &str, name: &str, except: Option<&str>) -> bool {
        let key = name.to_lowercase();
        projects
            .iter()
            .any(|p| p.app == app && Some(p.id.as_str()) != except && p.name.to_lowercase() == key)
    }

    pub fn create(&self, app: &str, name: &str) -> Result<ProjectRecord, String> {
        if !valid_name(name) {
            return Err("that is not a valid folder name".into());
        }
        let mut projects = self.held();
        if ProjectStore::taken(&projects, app, name, None) {
            return Err(format!("a project named \"{name}\" already exists"));
        }
        let folder = self.workspace.join(app).join(name);
        fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let record = Stored {
            id: Uuid::new_v4().to_string(),
            app: app.to_string(),
            name: name.to_string(),
            instructions: String::new(),
            rank: JsNumber(chrono_millis()),
            created_at: now_iso(),
        };
        projects.push(record.clone());
        self.save(&projects)?;
        Ok(self.with_folder(&record))
    }

    /// Renames the record and its folder together.
    pub fn rename(&self, id: &str, name: &str) -> Result<ProjectRecord, String> {
        let mut projects = self.held();
        let Some(at) = projects.iter().position(|p| p.id == id) else {
            return Err("no such project".into());
        };
        if !valid_name(name) {
            return Err("that is not a valid folder name".into());
        }
        let app = projects[at].app.clone();
        if ProjectStore::taken(&projects, &app, name, Some(id)) {
            return Err(format!("a project named \"{name}\" already exists"));
        }
        let root = self.workspace.join(&app);
        if projects[at].name != name {
            let from = root.join(&projects[at].name);
            if from.exists() {
                fs::rename(&from, root.join(name)).map_err(|e| e.to_string())?;
            } else {
                fs::create_dir_all(root.join(name)).map_err(|e| e.to_string())?;
            }
        }
        projects[at].name = name.to_string();
        self.save(&projects)?;
        Ok(self.with_folder(&projects[at]))
    }

    /// Writes the instructions and the rank a patch names.
    pub fn update(
        &self,
        id: &str,
        instructions: Option<String>,
        rank: Option<f64>,
    ) -> Result<ProjectRecord, String> {
        let mut projects = self.held();
        let Some(record) = projects.iter_mut().find(|p| p.id == id) else {
            return Err("no such project".into());
        };
        if let Some(instructions) = instructions {
            record.instructions = instructions;
        }
        if let Some(rank) = rank {
            record.rank = JsNumber(rank);
        }
        let record = record.clone();
        self.save(&projects)?;
        Ok(self.with_folder(&record))
    }

    pub fn delete(&self, id: &str) -> Result<bool, String> {
        let mut projects = self.held();
        let before = projects.len();
        projects.retain(|p| p.id != id);
        if projects.len() == before {
            return Ok(false);
        }
        self.save(&projects)?;
        Ok(true)
    }

    fn save(&self, projects: &[Stored]) -> Result<(), String> {
        let value = serde_json::to_value(projects).map_err(|e| e.to_string())?;
        atomic_write(&self.file, js::stringify_pretty(&value).as_bytes()).map_err(|e| e.to_string())
    }
}

/// The milliseconds since the epoch, as `Date.now()` answers them.
fn chrono_millis() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0.0, |d| d.as_millis() as f64)
}
