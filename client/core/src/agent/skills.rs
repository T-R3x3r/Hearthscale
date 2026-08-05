//! `agent/skills/<name>/SKILL.md` — folders of instructions the model loads
//! when a task matches one (`docs/mvp/06-agent-harness.md` §6.3).
//!
//! The format is the published Agent Skills specification, so a skill written
//! for another harness works here unchanged. Two rules follow from that and
//! are worth stating: **unknown keys are ignored**, never fatal — skills in the
//! wild carry a top-level `version` the specification does not define — and a
//! skill whose `name` is missing or does not match its directory is **skipped
//! loudly** rather than half-registered, because a skill the model cannot know
//! when to reach for is not a working skill.
//!
//! The disclosure is in three tiers, and which tier a thing lands in is the
//! whole design. The **index** (name and description) sits in the system
//! prompt, so the model knows the capability exists. The **body** comes back
//! from `skill(name)` as a tool result in the conversation tail, so activating
//! a skill leaves the prompt prefix byte-identical and costs nothing in
//! re-prefill. The skill's **sibling files** are merely listed, and cost
//! nothing at all until the model reads one.

use std::path::{Path, PathBuf};

/// Specification limits. Enforced rather than trusted: the index is prompt
/// prefix, so one skill with a 40 KB description would evict the conversation.
const MAX_NAME_CHARS: usize = 64;
const MAX_DESCRIPTION_CHARS: usize = 1024;

/// A body is a tool result, so it is bounded like every other tool result.
const MAX_BODY_BYTES: usize = 16 * 1024;

/// Enough of a directory listing to reference; past this the skill is
/// organised in a way a small model will not navigate anyway.
const MAX_SIBLING_FILES: usize = 40;

/// One installed skill, as discovered.
#[derive(Debug, Clone)]
pub struct Skill {
    pub name: String,
    pub description: String,
    /// The skill's own directory — the root of its sibling files.
    pub dir: PathBuf,
}

/// A directory under `skills/` that is not a usable skill, and why. Surfaced
/// through `hearthd agent skills`: a skill that silently does not load is
/// indistinguishable from one the model chose not to use.
#[derive(Debug, Clone)]
pub struct Skipped {
    pub dir: String,
    pub reason: String,
}

/// What one scan of the skills directory found. Taken at turn start and held
/// for the turn, like the tool list — the prompt must not change mid-turn.
#[derive(Debug, Clone, Default)]
pub struct SkillSet {
    skills: Vec<Skill>,
    skipped: Vec<Skipped>,
}

/// The prompt segment plus anything the user should be told about it.
#[derive(Debug, Clone, Default)]
pub struct Index {
    /// `None` when no skills are installed — the everyday case, and an empty
    /// heading is prefix tokens that buy nothing.
    pub text: Option<String>,
    /// What the budget cost, for `hearthd agent skills`. Deliberately not in
    /// the prompt: the model can do nothing with it.
    pub note: Option<String>,
}

impl SkillSet {
    /// Scan `dir`. A missing directory is the empty set — the everyday case
    /// until someone installs a skill.
    pub fn discover(dir: &Path) -> Self {
        let mut set = Self::default();
        let Ok(entries) = std::fs::read_dir(dir) else {
            return set;
        };

        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let folder = entry.file_name().to_string_lossy().into_owned();
            match read_skill(&path, &folder) {
                Ok(skill) => set.skills.push(skill),
                Err(reason) => set.skipped.push(Skipped { dir: folder, reason }),
            }
        }

        // `read_dir` order is the filesystem's, which is not stable across
        // machines; the index is prompt prefix, so it must not be either.
        set.skills.sort_by(|a, b| a.name.cmp(&b.name));
        set.skipped.sort_by(|a, b| a.dir.cmp(&b.dir));
        set
    }

    pub fn skills(&self) -> &[Skill] {
        &self.skills
    }

    pub fn skipped(&self) -> &[Skipped] {
        &self.skipped
    }

    pub fn find(&self, name: &str) -> Option<&Skill> {
        self.skills.iter().find(|skill| skill.name == name)
    }

    pub fn names(&self) -> Vec<&str> {
        self.skills.iter().map(|skill| skill.name.as_str()).collect()
    }

    /// The index, degraded to fit. Descriptions go before names do: a skill
    /// the model cannot name is unusable, while one it cannot read a
    /// description for is merely less discoverable.
    pub fn index(&self, context_length: Option<u32>) -> Index {
        if self.skills.is_empty() {
            return Index::default();
        }

        let budget = budget_bytes(context_length);
        let full = render(&self.skills, true);
        if full.len() <= budget {
            return Index { text: Some(full), note: None };
        }

        let names_only = render(&self.skills, false);
        if names_only.len() <= budget {
            return Index {
                text: Some(names_only),
                note: Some(format!(
                    "{} skill description(s) dropped from the prompt — over the index budget. \
                     The names remain, and skill(name) still returns the whole body.",
                    self.skills.len()
                )),
            };
        }

        // Even bare names overflow. Keep as many as fit rather than nothing,
        // and say how many were left out — a silent cut reads as "that skill
        // is not installed".
        let mut kept: Vec<Skill> = Vec::new();
        for skill in &self.skills {
            let mut trial = kept.clone();
            trial.push(skill.clone());
            if render(&trial, false).len() > budget {
                break;
            }
            kept = trial;
        }
        let dropped = self.skills.len() - kept.len();
        Index {
            text: (!kept.is_empty()).then(|| render(&kept, false)),
            note: Some(format!(
                "{dropped} of {} skills are not in the prompt at all — the index does not fit \
                 this model's context. Install fewer skills, or shorten their names.",
                self.skills.len()
            )),
        }
    }
}

impl Skill {
    /// The instructions themselves, minus the frontmatter, plus a listing of
    /// the files beside them. Returned as a tool result, never appended to the
    /// prompt.
    pub fn body(&self) -> Result<String, String> {
        let path = self.dir.join("SKILL.md");
        let text = std::fs::read_to_string(&path)
            .map_err(|error| format!("could not read {}: {error}", path.display()))?;

        let mut body = super::tools::clamp(
            strip_frontmatter(&text).trim(),
            MAX_BODY_BYTES,
            "\n… [skill truncated — it is too long to load in full]",
        );

        // The third disclosure tier: free until used. Absolute paths, because
        // read_file takes absolute paths and a small model will not join them
        // itself.
        let siblings = self.sibling_files();
        if !siblings.is_empty() {
            body.push_str("\n\nFiles bundled with this skill, readable with read_file:\n");
            for file in siblings {
                body.push_str(&format!("  {}\n", file.display()));
            }
        }
        Ok(body)
    }

    /// Everything under the skill's directory except `SKILL.md` itself, which
    /// is already in the result.
    fn sibling_files(&self) -> Vec<PathBuf> {
        let mut files = Vec::new();
        let mut queue = vec![self.dir.clone()];
        while let Some(dir) = queue.pop() {
            let Ok(entries) = std::fs::read_dir(&dir) else { continue };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    queue.push(path);
                } else if path.file_name().is_some_and(|name| name != "SKILL.md") {
                    files.push(path);
                }
                if files.len() >= MAX_SIBLING_FILES {
                    files.sort();
                    return files;
                }
            }
        }
        files.sort();
        files
    }
}

/// Parse and validate one directory as a skill.
fn read_skill(dir: &Path, folder: &str) -> Result<Skill, String> {
    let path = dir.join("SKILL.md");
    let text =
        std::fs::read_to_string(&path).map_err(|_| "no SKILL.md in this directory".to_owned())?;
    let fields =
        frontmatter(&text).ok_or_else(|| "SKILL.md has no --- frontmatter block".to_owned())?;

    let name = fields
        .iter()
        .find(|(key, _)| key == "name")
        .map(|(_, value)| value.trim().to_owned())
        .ok_or_else(|| "frontmatter has no `name`".to_owned())?;
    let description = fields
        .iter()
        .find(|(key, _)| key == "description")
        .map(|(_, value)| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| {
            "frontmatter has no `description` — without one the model cannot know when to use \
             this skill"
                .to_owned()
        })?;

    if name.chars().count() > MAX_NAME_CHARS {
        return Err(format!("`name` is longer than {MAX_NAME_CHARS} characters"));
    }
    if !name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
        return Err(format!("`name` ({name}) must be lowercase letters, digits and hyphens"));
    }
    if !name.eq_ignore_ascii_case(folder) {
        return Err(format!("`name` ({name}) does not match the directory ({folder})"));
    }
    if description.chars().count() > MAX_DESCRIPTION_CHARS {
        return Err(format!("`description` is longer than {MAX_DESCRIPTION_CHARS} characters"));
    }

    Ok(Skill { name, description, dir: dir.to_path_buf() })
}

/// One line per skill. `name: description`, or bare names when the budget
/// forced the descriptions out.
fn render(skills: &[Skill], with_descriptions: bool) -> String {
    let mut text = String::from(
        "Skills installed on this machine. When a task matches one, call skill with its name \
         first and follow what it returns.\n",
    );
    for skill in skills {
        if with_descriptions {
            text.push_str(&format!("- {}: {}\n", skill.name, skill.description));
        } else {
            text.push_str(&format!("- {}\n", skill.name));
        }
    }
    text
}

/// Roughly 1% of the model's window, on the same tokens ≈ bytes / 3.75 basis
/// the tool budget uses. Floored so a small window still lists a few skills —
/// an index that never fits is a feature that never works.
fn budget_bytes(context_length: Option<u32>) -> usize {
    const FLOOR: usize = 750; // ≈200 tokens
    match context_length {
        Some(length) => ((length as usize / 100) * 15 / 4).max(FLOOR),
        None => FLOOR,
    }
}

/// The `key: value` pairs of a leading `---` block, as they appear. A vector
/// rather than a map because duplicates are the file's problem to have, not
/// ours to silently resolve, and only two keys are ever looked up.
///
/// Hand-parsed rather than pulling in a YAML crate: two scalar fields do not
/// justify a dependency, and everything else in the block is ignored by design.
fn frontmatter(text: &str) -> Option<Vec<(String, String)>> {
    let text = strip_bom(text);
    let rest = text.strip_prefix("---\n").or_else(|| text.strip_prefix("---\r\n"))?;
    let end = rest.lines().position(|line| line.trim_end() == "---")?;
    let block: Vec<&str> = rest.lines().take(end).collect();

    let mut fields = Vec::new();
    let mut index = 0;
    while index < block.len() {
        let line = block[index];
        index += 1;
        // Indented lines belong to the key above — a nested map (`metadata:`)
        // or a block scalar's body. Either way, collected below or skipped.
        if line.starts_with([' ', '\t']) || line.trim().is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once(':') else { continue };
        let key = key.trim().to_owned();
        let value = value.trim();

        // `|` and `>` open a block scalar: the value is the indented lines
        // that follow, joined. Common for a long description.
        if value == "|" || value == ">" || value == "|-" || value == ">-" {
            let mut folded = Vec::new();
            while index < block.len() && block[index].starts_with([' ', '\t']) {
                folded.push(block[index].trim());
                index += 1;
            }
            fields.push((key, folded.join(" ")));
            continue;
        }
        fields.push((key, unquote(value).to_owned()));
    }
    Some(fields)
}

fn unquote(value: &str) -> &str {
    for quote in ['"', '\''] {
        if let Some(inner) = value.strip_prefix(quote).and_then(|v| v.strip_suffix(quote)) {
            return inner;
        }
    }
    value
}

/// Notepad and PowerShell both write a UTF-8 BOM, and a skill whose file
/// begins with one would otherwise be reported as having no frontmatter at
/// all — a baffling error for a file that visibly starts with `---`.
fn strip_bom(text: &str) -> &str {
    text.strip_prefix('\u{feff}').unwrap_or(text)
}

/// The instructions without the frontmatter block.
fn strip_frontmatter(text: &str) -> &str {
    let text = strip_bom(text);
    let Some(rest) = text.strip_prefix("---\n").or_else(|| text.strip_prefix("---\r\n")) else {
        return text;
    };
    match rest.split_once("\n---") {
        Some((_, body)) => body.trim_start_matches(['\r', '\n']),
        None => text,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Write a skill directory whose `SKILL.md` is exactly `text`.
    fn install(root: &Path, folder: &str, text: &str) {
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("SKILL.md"), text).unwrap();
    }

    fn valid(name: &str) -> String {
        format!(
            "---\nname: {name}\ndescription: Processes invoices. Use when the user mentions \
             invoices or billing.\n---\n\n# {name}\n\nStep one.\n"
        )
    }

    #[test]
    fn a_missing_directory_is_no_skills() {
        let dir = tempfile::tempdir().unwrap();
        let set = SkillSet::discover(&dir.path().join("skills"));
        assert!(set.skills().is_empty());
        assert!(set.index(Some(32_768)).text.is_none());
    }

    #[test]
    fn discovery_reads_name_and_description() {
        let dir = tempfile::tempdir().unwrap();
        install(dir.path(), "processing-invoices", &valid("processing-invoices"));

        let set = SkillSet::discover(dir.path());
        assert_eq!(set.names(), ["processing-invoices"]);
        assert!(set.find("processing-invoices").unwrap().description.contains("invoices"));
    }

    #[test]
    fn unknown_keys_are_ignored_rather_than_fatal() {
        // `version` at the top level is not in the specification, but skills
        // in the wild carry it; rejecting them would be our bug, not theirs.
        let dir = tempfile::tempdir().unwrap();
        install(
            dir.path(),
            "a-skill",
            "---\nversion: 2.1\nname: a-skill\nlicense: MIT\ndescription: Does a thing.\n\
             metadata:\n  version: 2.1\nallowed-tools: read_file write_file\n---\nBody.\n",
        );

        let set = SkillSet::discover(dir.path());
        assert_eq!(set.names(), ["a-skill"], "skipped: {:?}", set.skipped());
    }

    #[test]
    fn a_file_saved_with_a_byte_order_mark_still_parses() {
        // Notepad and PowerShell both write one. Without this the skill is
        // reported as having no frontmatter, which is baffling for a file that
        // visibly starts with `---`.
        let dir = tempfile::tempdir().unwrap();
        install(dir.path(), "a-skill", &format!("\u{feff}{}", valid("a-skill")));

        let set = SkillSet::discover(dir.path());
        assert_eq!(set.names(), ["a-skill"], "skipped: {:?}", set.skipped());
        assert!(!set.find("a-skill").unwrap().body().unwrap().contains("description:"));
    }

    #[test]
    fn a_name_that_does_not_match_its_directory_is_skipped_loudly() {
        let dir = tempfile::tempdir().unwrap();
        install(dir.path(), "invoices", &valid("processing-invoices"));

        let set = SkillSet::discover(dir.path());
        assert!(set.skills().is_empty());
        let reason = &set.skipped()[0].reason;
        assert!(reason.contains("does not match the directory"), "got: {reason}");
    }

    #[test]
    fn a_skill_without_a_description_is_skipped_loudly() {
        let dir = tempfile::tempdir().unwrap();
        install(dir.path(), "a-skill", "---\nname: a-skill\n---\nBody.\n");

        let set = SkillSet::discover(dir.path());
        assert!(set.skills().is_empty());
        assert!(set.skipped()[0].reason.contains("description"));
    }

    #[test]
    fn a_block_scalar_description_is_folded_into_one_line() {
        let dir = tempfile::tempdir().unwrap();
        install(
            dir.path(),
            "a-skill",
            "---\nname: a-skill\ndescription: >-\n  Processes invoices.\n  Use when billing \
             comes up.\n---\nBody.\n",
        );

        let set = SkillSet::discover(dir.path());
        assert_eq!(
            set.find("a-skill").unwrap().description,
            "Processes invoices. Use when billing comes up."
        );
    }

    #[test]
    fn the_index_is_ordered_the_same_way_every_scan() {
        // The index is prompt prefix; filesystem order is not stable across
        // machines, and an unstable prefix is a cold prefill every turn.
        let dir = tempfile::tempdir().unwrap();
        for name in ["zebra", "alpha", "middle"] {
            install(dir.path(), name, &valid(name));
        }
        let text = SkillSet::discover(dir.path()).index(Some(32_768)).text.unwrap();
        assert!(text.find("alpha").unwrap() < text.find("middle").unwrap());
        assert!(text.find("middle").unwrap() < text.find("zebra").unwrap());
    }

    #[test]
    fn the_budget_drops_descriptions_before_names() {
        let dir = tempfile::tempdir().unwrap();
        for index in 0..12 {
            let name = format!("skill-number-{index}");
            install(
                dir.path(),
                &name,
                &format!(
                    "---\nname: {name}\ndescription: {}\n---\nBody.\n",
                    "a very long description that exists purely to overflow the index budget "
                        .repeat(4)
                ),
            );
        }

        let index = SkillSet::discover(dir.path()).index(Some(4_096));
        let text = index.text.expect("names must survive");
        for number in 0..12 {
            assert!(text.contains(&format!("skill-number-{number}")), "a name was dropped first");
        }
        assert!(!text.contains("overflow the index budget"), "descriptions must go first");
        assert!(index.note.expect("the trim is reported").contains("dropped"));
    }

    #[test]
    fn the_body_strips_frontmatter_and_lists_siblings() {
        let dir = tempfile::tempdir().unwrap();
        install(dir.path(), "a-skill", &valid("a-skill"));
        std::fs::create_dir_all(dir.path().join("a-skill/references")).unwrap();
        std::fs::write(dir.path().join("a-skill/references/table.csv"), "x,y\n").unwrap();

        let body = SkillSet::discover(dir.path()).find("a-skill").unwrap().body().unwrap();
        assert!(body.starts_with("# a-skill"), "frontmatter must not reach the model: {body}");
        assert!(!body.contains("description:"));
        assert!(body.contains("table.csv"), "siblings are the third disclosure tier: {body}");
    }
}
