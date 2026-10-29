//! The skills an app adds while it runs, with `ctx.skills`: the platform
//! keeps each as `<data>/app-skills/<app>/<name>/SKILL.md`, a folder no
//! app reaches as a file. The app's own agents carry them after the skills
//! of its package, the composer's `/` lists them and Settings shows them
//! as the app's; they go when the app is removed.

use std::path::PathBuf;
use std::sync::Mutex;

use ports::contract::backend::AppSkill;
use toolkit::files::{atomic_write, node_words};
use toolkit::js;

use crate::skills::{SkillOrigin, scan_skills};

/// The most skills one app keeps.
const MOST_SKILLS: usize = 100;

/// The longest name, title and description, in characters, and the
/// largest body, in bytes of UTF-8.
const NAME_CHARS: usize = 64;
const TITLE_CHARS: usize = 80;
const DESCRIPTION_CHARS: usize = 1024;
const BODY_BYTES: usize = 64 * 1024;

/// Whether a name is one Windows keeps for a device, which no folder
/// takes there: con, prn, aux, nul, and com or lpt with a digit 1 to 9.
fn reserved(name: &str) -> bool {
    let bytes = name.as_bytes();
    matches!(name, "con" | "prn" | "aux" | "nul")
        || (bytes.len() == 4
            && (name.starts_with("com") || name.starts_with("lpt"))
            && matches!(bytes[3], b'1'..=b'9'))
}

/// Whether a name is lowercase kebab-case: letters and digits in words
/// joined by single dashes.
fn kebab(name: &str) -> bool {
    !name.is_empty()
        && name.split('-').all(|word| {
            !word.is_empty() && word.bytes().all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9'))
        })
}

/// Why one line of a skill does not fit, or none.
fn line_problem(key: &str, text: &str, most: usize) -> Option<String> {
    let count = text.chars().count();
    if js::trim(text).is_empty() || count > most {
        return Some(format!("\"{key}\" has 1 to {most} characters"));
    }
    if text.chars().any(char::is_control) {
        return Some(format!("\"{key}\" is one line"));
    }
    None
}

/// The text after a `SKILL.md`'s leading `---` block.
fn body_of(text: &str) -> &str {
    let Some(rest) = text.strip_prefix("---") else {
        return text;
    };
    match rest.find("\n---") {
        Some(end) => {
            let after = &rest[end + 4..];
            after.strip_prefix('\n').unwrap_or(after)
        }
        None => text,
    }
}

pub struct AppSkills {
    dir: PathBuf,
    /// Held while a skill is added or removed, so the count holds.
    changing: Mutex<()>,
}

impl AppSkills {
    pub fn new(dir: PathBuf) -> AppSkills {
        AppSkills {
            dir,
            changing: Mutex::new(()),
        }
    }

    /// The folder that holds an app's skills.
    pub fn folder(&self, app: &str) -> PathBuf {
        self.dir.join(app)
    }

    /// Adds a skill of an app, or replaces the one of the same name.
    pub fn add(&self, app: &str, skill: &AppSkill) -> Result<(), String> {
        if !kebab(&skill.name) || skill.name.chars().count() > NAME_CHARS {
            return Err(format!(
                "\"name\" is lowercase kebab-case of at most {NAME_CHARS} characters, such as weekly-review"
            ));
        }
        if reserved(&skill.name) {
            return Err(format!(
                "\"{}\" is a name Windows keeps for a device, so no skill takes it",
                skill.name
            ));
        }
        for (key, text, most) in [
            ("title", &skill.title, TITLE_CHARS),
            ("description", &skill.description, DESCRIPTION_CHARS),
        ] {
            if let Some(problem) = line_problem(key, text, most) {
                return Err(problem);
            }
        }
        if js::trim(&skill.body).is_empty() || skill.body.len() > BODY_BYTES {
            return Err(format!(
                "\"body\" holds 1 to {} KiB of text",
                BODY_BYTES / 1024
            ));
        }
        let _held = self.changing.lock().unwrap_or_else(|e| e.into_inner());
        let folder = self.folder(app).join(&skill.name);
        if !folder.exists() && self.list(app).len() >= MOST_SKILLS {
            return Err(format!("an app keeps at most {MOST_SKILLS} skills"));
        }
        std::fs::create_dir_all(&folder).map_err(|e| node_words(&e, "mkdir", &folder))?;
        let file = folder.join("SKILL.md");
        let text = format!(
            "---\nname: {}\ntitle: {}\ndescription: {}\n---\n{}",
            skill.name, skill.title, skill.description, skill.body
        );
        atomic_write(&file, text.as_bytes()).map_err(|e| node_words(&e, "open", &file))
    }

    /// Removes a skill of an app; answers whether it had one by that name.
    pub fn remove(&self, app: &str, name: &str) -> Result<bool, String> {
        if !kebab(name) {
            return Ok(false);
        }
        let _held = self.changing.lock().unwrap_or_else(|e| e.into_inner());
        let folder = self.folder(app).join(name);
        match std::fs::remove_dir_all(&folder) {
            Ok(()) => Ok(true),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(node_words(&e, "rmdir", &folder)),
        }
    }

    /// The skills an app added, by name.
    pub fn list(&self, app: &str) -> Vec<AppSkill> {
        let mut rows = scan_skills(&self.folder(app), &SkillOrigin::App(app.to_string()));
        rows.sort_by(|a, b| js::locale_compare(&a.name, &b.name));
        rows.into_iter()
            .filter_map(|row| {
                let text =
                    std::fs::read_to_string(PathBuf::from(&row.path).join("SKILL.md")).ok()?;
                Some(AppSkill {
                    body: body_of(&text).to_string(),
                    name: row.name,
                    title: row.title,
                    description: row.description,
                })
            })
            .collect()
    }

    /// Every skill of an app goes, as the app does.
    pub fn forget(&self, app: &str) {
        let _held = self.changing.lock().unwrap_or_else(|e| e.into_inner());
        let _ = std::fs::remove_dir_all(self.folder(app));
    }
}
