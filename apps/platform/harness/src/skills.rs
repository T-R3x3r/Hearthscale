//! Agent Skills: folders of `<name>/SKILL.md` in the published format,
//! disclosed progressively. The prompt carries the name and the
//! description, cut to a length; the body arrives as a tool result when
//! the model reads the skill's folder, which it reaches as a read-only
//! root of its own, so `references/` and `scripts/` beside it resolve.
//! A `title` key names the skill in words; without it the name does.
//! Unknown frontmatter keys are accepted and ignored, and a UTF-8 BOM is
//! stripped before a hand-authored file is parsed. An app's own skill wins
//! a name over the person's, and every collision is reported. A skill the
//! person switched off, `<data>/skills.json`, is carried by no agent;
//! Settings still lists it.

use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use ports::contract::harness::{SkillCollision, SkillIndex, SkillRow, SkillSource};
use ports::contract::session::{MountMode, RootKind, SessionRoot};
use serde_json::{Value, json};
use toolkit::files::atomic_write;
use toolkit::js;

use crate::prompt::sha256;
use crate::roots::resolved;
use crate::size::SMALL;
use toolkit::tokens::tokens_of;

/// Whose folder is being scanned.
pub enum SkillOrigin {
    User,
    App(String),
}

/// The index one agent carries has at least this much room.
const INDEX_FLOOR_TOKENS: u64 = 150;

/// The longest description the index shows for one skill.
const DESCRIPTION_CHARS: usize = 250;

pub fn owner(row: &SkillRow) -> &str {
    row.app.as_deref().unwrap_or("user")
}

/// A text with every run of white space made one space, then trimmed.
pub fn flat(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut space = false;
    for c in text.chars() {
        if js::is_space(c) {
            space = true;
            continue;
        }
        if space && !out.is_empty() {
            out.push(' ');
        }
        space = false;
        out.push(c);
    }
    out
}

/// A text made one line by `flat` and cut to `most` characters, with `…`
/// where it was cut.
pub fn clipped(text: &str, most: usize) -> String {
    let flat = flat(text);
    if js::length(&flat) <= most {
        flat
    } else {
        format!("{}…", js::slice(&flat, 0, most.saturating_sub(1)))
    }
}

/// A skill's name in words: "summarise-notes" is "Summarise notes".
fn title_of(name: &str) -> String {
    let mut words = String::new();
    let mut dash = false;
    for c in name.chars() {
        if c == '-' || c == '_' {
            dash = true;
            continue;
        }
        if dash {
            words.push(' ');
            dash = false;
        }
        words.push(c);
    }
    if dash {
        words.push(' ');
    }
    let words = js::trim(&words);
    let mut chars = words.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

/// The skills the person switched off, by `<owner>/<name>`.
pub struct SkillSwitches {
    file: PathBuf,
    off: Mutex<BTreeSet<String>>,
}

impl SkillSwitches {
    /// Reads the switches; a file that does not parse stops the boot with
    /// its path.
    pub fn load(file: PathBuf) -> Result<SkillSwitches, String> {
        let mut off = BTreeSet::new();
        if let Ok(text) = std::fs::read_to_string(&file) {
            let parsed: Value = serde_json::from_str(&text)
                .map_err(|e| format!("{} does not parse: {e}", file.display()))?;
            let listed = parsed.get("off").and_then(Value::as_array);
            let keys: Option<Vec<String>> =
                listed.and_then(|list| list.iter().map(|k| k.as_str().map(String::from)).collect());
            let Some(keys) = keys else {
                return Err(format!(
                    "{}: \"off\" is a list of \"<owner>/<name>\"",
                    file.display()
                ));
            };
            off.extend(keys);
        }
        Ok(SkillSwitches {
            file,
            off: Mutex::new(off),
        })
    }

    fn held(&self) -> std::sync::MutexGuard<'_, BTreeSet<String>> {
        self.off.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The row as the person set it.
    pub fn mark(&self, mut row: SkillRow) -> SkillRow {
        row.enabled = !self
            .held()
            .contains(&format!("{}/{}", owner(&row), row.name));
        row
    }

    pub fn set(&self, owner: &str, name: &str, enabled: bool) -> Result<(), String> {
        let mut keys: Vec<String> = {
            let mut off = self.held();
            let key = format!("{owner}/{name}");
            if enabled {
                off.remove(&key);
            } else {
                off.insert(key);
            }
            off.iter().cloned().collect()
        };
        js::sort(&mut keys);
        let text = format!("{}\n", js::stringify_pretty(&json!({ "off": keys })));
        atomic_write(&self.file, text.as_bytes()).map_err(|e| e.to_string())
    }
}

/// The `key: value` pairs of a leading `---` block.
fn frontmatter(text: &str) -> HashMap<String, String> {
    let mut meta = HashMap::new();
    if !text.starts_with("---") {
        return meta;
    }
    let Some(end) = text[3..].find("\n---").map(|at| at + 3) else {
        return meta;
    };
    for line in text[3..end].split('\n') {
        if let Some(cut) = line.find(':') {
            meta.insert(
                js::trim(&line[..cut]).to_string(),
                js::trim(&line[cut + 1..]).to_string(),
            );
        }
    }
    meta
}

/// The skills of one folder; a subfolder without a readable SKILL.md is
/// not a skill.
pub fn scan_skills(dir: &Path, origin: &SkillOrigin) -> Vec<SkillRow> {
    let Ok(listing) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for folder in listing.flatten() {
        if !folder.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        let path = dir.join(folder.file_name());
        let Ok(raw) = std::fs::read_to_string(path.join("SKILL.md")) else {
            continue;
        };
        let meta = frontmatter(raw.strip_prefix('\u{FEFF}').unwrap_or(&raw));
        let name = meta
            .get("name")
            .cloned()
            .unwrap_or_else(|| folder.file_name().to_string_lossy().into_owned());
        let (source, app) = match origin {
            SkillOrigin::User => (SkillSource::User, None),
            SkillOrigin::App(app) => (SkillSource::App, Some(app.clone())),
        };
        out.push(SkillRow {
            title: meta
                .get("title")
                .filter(|title| !title.is_empty())
                .cloned()
                .unwrap_or_else(|| title_of(&name)),
            description: meta.get("description").cloned().unwrap_or_default(),
            name,
            path: path.to_string_lossy().into_owned(),
            source,
            app,
            enabled: true,
        });
    }
    out
}

/// Merges lists in precedence order: the first claim on a name is kept and
/// every later one is reported. The result is sorted by name so its bytes
/// stay stable across scans.
pub fn merge_skills(lists: Vec<Vec<SkillRow>>) -> SkillIndex {
    let mut known: Vec<SkillRow> = Vec::new();
    let mut collisions: Vec<SkillCollision> = Vec::new();
    for entry in lists.into_iter().flatten() {
        let Some(clash) = known.iter().find(|k| k.name == entry.name) else {
            known.push(entry);
            continue;
        };
        let kept = owner(clash).to_string();
        match collisions.iter_mut().find(|c| c.name == entry.name) {
            Some(seen) => seen.dropped.push(owner(&entry).into()),
            None => collisions.push(SkillCollision {
                name: entry.name.clone(),
                kept,
                dropped: vec![owner(&entry).into()],
            }),
        }
    }
    known.sort_by(|a, b| js::locale_compare(&a.name, &b.name));
    SkillIndex {
        skills: known,
        collisions,
    }
}

/// The root handle of a skill folder: stable for one path.
pub fn skill_handle(path: &str) -> String {
    format!("skill-{}", &sha256(&resolved(Path::new(path)))[..8])
}

/// The read-only roots the model reads skills through.
pub fn skill_roots(skills: &[SkillRow]) -> Vec<SessionRoot> {
    skills
        .iter()
        .map(|s| SessionRoot {
            handle: skill_handle(&s.path),
            path: resolved(Path::new(&s.path)),
            mode: MountMode::Read,
            kind: RootKind::Skill,
        })
        .collect()
}

/// The index layer: one line per skill under the ceiling, the rest counted
/// in a closing line; for a small model, shorter lines under a lower
/// ceiling, after a head that says to read a fitting skill first. Empty
/// with no skills.
pub fn skills_index(skills: &[SkillRow], ceiling: u64, small: bool) -> String {
    if skills.is_empty() {
        return String::new();
    }
    let (head, ceiling, chars) = if small {
        (
            "Skills are steps to follow, not tools. When one fits the task, first read its SKILL.md with the read tool, root as given and path SKILL.md, then follow it.",
            ceiling.min(SMALL.skill_tokens),
            SMALL.skill_chars,
        )
    } else {
        (
            "Skills you can use. Read one with the read tool, root as given and path SKILL.md; its references/ and scripts/ sit beside it in that root.",
            ceiling,
            DESCRIPTION_CHARS,
        )
    };
    let room = INDEX_FLOOR_TOKENS.max(ceiling);
    let lines: Vec<String> = skills
        .iter()
        .map(|s| {
            format!(
                "- {} (root {}): {}",
                s.name,
                skill_handle(&s.path),
                clipped(&s.description, chars)
            )
        })
        .collect();
    let render = |n: usize| {
        let mut out = vec![head.to_string()];
        out.extend(lines[..n].iter().cloned());
        if n < lines.len() {
            out.push(format!("({} more skills)", lines.len() - n));
        }
        out.join("\n")
    };
    let mut kept = lines.len();
    while kept > 0 && tokens_of(&render(kept)) > room {
        kept -= 1;
    }
    render(kept)
}
