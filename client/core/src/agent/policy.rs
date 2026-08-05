//! Tiers, modes, `policy.json` and the folder allowlist — the agent's
//! security boundary (`docs/mvp/06-agent-harness.md` §1).
//!
//! Permission is decided per **tier**, not per tool: a tier is declared by the
//! tool itself, so an unknown (later, MCP) tool is still governed. Path
//! containment is **lexical**, never `canonicalize`-based — `canonicalize`
//! fails on paths that do not exist yet, which is every file `write_file` will
//! later create.

use std::collections::BTreeMap;
use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::protocol::AgentMode;

/// Installed skills, relative to the agent directory. Named here rather than
/// only in `Config` because the read carve-out below and the path the daemon
/// hands the loop must be the same directory — two spellings of it is one
/// spelling too many.
pub const SKILLS_DIR: &str = "skills";

/// What a tool can do to the machine, declared by the tool itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Tier {
    #[serde(rename = "read local")]
    ReadLocal,
    #[serde(rename = "write local")]
    WriteLocal,
    #[serde(rename = "execute")]
    Execute,
    #[serde(rename = "external")]
    External,
}

/// What the loop does with a tool call before running it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    Allow,
    Ask,
    Deny,
}

/// A durable answer stored in `policy.json`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StoredRule {
    Allow,
    Deny,
}

/// One granted folder. `write` is opt-in: a read grant must not quietly
/// become a write grant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Folder {
    pub path: PathBuf,
    #[serde(default)]
    pub write: bool,
}

/// Durable grants plus the folder allowlist. Starts empty on purpose: the
/// agent can reach nothing until the user grants a folder, so the failure mode
/// is an agent that says it has no access — never one that quietly reads a
/// home directory.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Policy {
    #[serde(default)]
    tiers: BTreeMap<Tier, StoredRule>,
    #[serde(default)]
    folders: Vec<Folder>,
    /// The agent's own directory, refused unconditionally in both directions:
    /// a grant covering it would let `write_file` edit `policy.json`, and the
    /// agent granting itself permissions is the exact escalation this file
    /// exists to prevent. Derived from the load path, never stored.
    #[serde(skip)]
    denied_root: Option<PathBuf>,
}

impl Policy {
    /// A missing file is the empty policy; a corrupt one is treated the same
    /// way rather than repaired — the empty policy is the most restrictive
    /// state, so a parse failure can never widen access.
    pub fn load(path: &Path) -> Self {
        let mut policy: Self = match std::fs::read_to_string(path) {
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|error| {
                tracing::warn!(%error, "policy.json is corrupt; treating it as empty");
                Self::default()
            }),
            Err(_) => Self::default(),
        };
        policy.denied_root = path.parent().map(Path::to_path_buf);
        policy
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(path, serde_json::to_string_pretty(self).expect("policy serialises"))
    }

    /// The mode's baseline, adjusted by stored rules. A stored denial beats
    /// every mode; a stored grant may only **loosen** a decision, never
    /// tighten it, and never past `manual` — a checkbox ticked in one
    /// conversation cannot un-restrict another that was deliberately set to
    /// ask about everything.
    pub fn decide(&self, mode: AgentMode, tier: Tier) -> Decision {
        if self.tiers.get(&tier) == Some(&StoredRule::Deny) {
            return Decision::Deny;
        }

        let base = match mode {
            AgentMode::Manual => Decision::Ask,
            AgentMode::Auto if tier == Tier::ReadLocal => Decision::Allow,
            AgentMode::Auto => Decision::Ask,
            // `execute` stays behind a prompt deliberately — it is the one
            // tier the folder allowlist cannot constrain.
            AgentMode::Trusted if tier == Tier::Execute => Decision::Ask,
            AgentMode::Trusted => Decision::Allow,
            AgentMode::Bypass => Decision::Allow,
        };

        if base == Decision::Ask
            && mode != AgentMode::Manual
            && self.tiers.get(&tier) == Some(&StoredRule::Allow)
        {
            return Decision::Allow;
        }
        base
    }

    /// Resolve a tool-supplied path against the allowlist for reading. `Ok`
    /// is the normalized path to actually use; `Err` is a refusal written for
    /// the model, which reads it verbatim — a refusal that explains itself
    /// gets a sensible retry, one that does not gets the same call again.
    pub fn check_path(&self, raw: &str) -> Result<PathBuf, String> {
        // The one carve-out in the denylist: an installed skill's own files.
        // A skill that cannot reference the scripts and templates beside it is
        // not a working skill, and no grant would ever cover this directory
        // because no user thinks to grant it. Reads only — `check_path_writable`
        // never consults this, so a skill still cannot rewrite itself.
        if let Some(path) = self.skills_read(raw) {
            return Ok(path);
        }
        let path = self.admissible(raw)?;
        if self.folders.iter().any(|folder| contains(&folder.path, &path)) {
            Ok(path)
        } else {
            Err(format!("{raw} is outside the folders you can access. Granted: {}", self.granted()))
        }
    }

    /// `Some` when `raw` names something inside `agent/skills/`, which is
    /// readable without a grant.
    fn skills_read(&self, raw: &str) -> Option<PathBuf> {
        let root = self.denied_root.as_deref()?.join(SKILLS_DIR);
        let path = normalize(raw).ok()?;
        contains(&root, &path).then_some(path)
    }

    /// As [`check_path`], but the covering grant must be writable.
    pub fn check_path_writable(&self, raw: &str) -> Result<PathBuf, String> {
        let path = self.admissible(raw)?;
        if self.folders.iter().any(|folder| folder.write && contains(&folder.path, &path)) {
            return Ok(path);
        }
        if self.folders.iter().any(|folder| contains(&folder.path, &path)) {
            return Err(format!(
                "{raw} is in a read-only folder. Ask the user for write access with \
                 request_directory before changing anything there."
            ));
        }
        Err(format!("{raw} is outside the folders you can access. Granted: {}", self.granted()))
    }

    /// Normalized and not inside the agent's own directory — the one place no
    /// grant can reach.
    fn admissible(&self, raw: &str) -> Result<PathBuf, String> {
        let path = normalize(raw)?;
        if self.denied_root.as_deref().is_some_and(|denied| contains(denied, &path)) {
            return Err(format!(
                "{raw} is inside Hearthscale's own configuration, which no grant covers."
            ));
        }
        Ok(path)
    }

    pub fn folders(&self) -> &[Folder] {
        &self.folders
    }

    pub fn grant_folder(&mut self, raw: &str, write: bool) -> Result<(), String> {
        let path = self.admissible(raw)?;
        match self.folders.iter_mut().find(|existing| existing.path == path) {
            // Widening an existing grant is fine; narrowing is `revoke`'s job.
            Some(existing) => existing.write |= write,
            None => self.folders.push(Folder { path, write }),
        }
        Ok(())
    }

    pub fn revoke_folder(&mut self, raw: &str) {
        // Compare normalized when possible, but fall back to the raw string so
        // an entry that no longer normalizes can still be removed.
        let normalized = normalize(raw).ok();
        self.folders.retain(|folder| {
            Some(&folder.path) != normalized.as_ref() && folder.path != Path::new(raw)
        });
    }

    /// Durable "stop asking about this tier" — the `remember` checkbox.
    /// Allows only: a durable deny from one card would silently disable a
    /// whole tier everywhere, which is a settings-scale decision.
    pub fn allow_tier(&mut self, tier: Tier) {
        // Never overwrite a stored denial — denials beat everything.
        self.tiers.entry(tier).or_insert(StoredRule::Allow);
    }

    /// The granted roots as one line, for prompts and refusals.
    pub fn granted(&self) -> String {
        if self.folders.is_empty() {
            "none yet — ask the user to grant a folder with request_directory".to_owned()
        } else {
            self.folders
                .iter()
                .map(|f| {
                    format!(
                        "{}{}",
                        f.path.display(),
                        if f.write { " (writable)" } else { " (read-only)" }
                    )
                })
                .collect::<Vec<_>>()
                .join(", ")
        }
    }
}

/// Lexically resolve a path the model supplied. Refuses relative paths
/// outright — on Windows that includes drive-relative forms like `\foo` and
/// `C:foo`, which `is_absolute` already rejects — and refuses `..` that would
/// climb past the root.
fn normalize(raw: &str) -> Result<PathBuf, String> {
    let path = Path::new(raw);
    if !path.is_absolute() {
        return Err(format!("{raw} is not an absolute path. Give the full path, from the root."));
    }

    let mut resolved = PathBuf::new();
    let mut depth = 0usize;
    for component in path.components() {
        match component {
            Component::Prefix(_) | Component::RootDir => resolved.push(component),
            Component::CurDir => {}
            Component::Normal(part) => {
                resolved.push(part);
                depth += 1;
            }
            Component::ParentDir => {
                if depth == 0 {
                    return Err(format!("{raw} climbs above the filesystem root."));
                }
                resolved.pop();
                depth -= 1;
            }
        }
    }
    Ok(resolved)
}

/// Component-wise prefix check; case-insensitive on Windows, where the
/// filesystem is.
fn contains(root: &Path, path: &Path) -> bool {
    let mut path_components = path.components();
    for root_component in root.components() {
        match path_components.next() {
            Some(path_component) if same(&root_component, &path_component) => {}
            _ => return false,
        }
    }
    true
}

#[cfg(windows)]
fn same(a: &Component<'_>, b: &Component<'_>) -> bool {
    a.as_os_str().eq_ignore_ascii_case(b.as_os_str())
}

#[cfg(not(windows))]
fn same(a: &Component<'_>, b: &Component<'_>) -> bool {
    a == b
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An absolute path in the platform's own syntax, so containment tests
    /// exercise the real component parser rather than a portable fiction.
    fn abs(tail: &str) -> String {
        #[cfg(windows)]
        return format!("C:\\{}", tail.replace('/', "\\"));
        #[cfg(not(windows))]
        return format!("/{tail}");
    }

    fn granted() -> Policy {
        let mut policy = Policy::default();
        policy.grant_folder(&abs("Users/simon/Documents"), false).unwrap();
        policy
    }

    #[test]
    fn empty_policy_refuses_everything_and_says_why() {
        let error = Policy::default().check_path(&abs("Users/simon/notes.md")).unwrap_err();
        assert!(error.contains("outside the folders"), "got: {error}");
        assert!(error.contains("none yet"), "the refusal must say how to fix it: {error}");
    }

    #[test]
    fn a_granted_folder_admits_its_descendants_only() {
        let policy = granted();
        assert!(policy.check_path(&abs("Users/simon/Documents/tax/2026.xlsx")).is_ok());
        assert!(policy.check_path(&abs("Users/simon/Desktop/other.md")).is_err());
    }

    #[test]
    fn a_sibling_with_the_granted_name_as_prefix_is_outside() {
        // `/Users/simon/Documents-old` starts with the granted string but is a
        // different directory; byte-prefix comparison would wave it through.
        let error = granted().check_path(&abs("Users/simon/Documents-old/x.md")).unwrap_err();
        assert!(error.contains("outside"), "got: {error}");
    }

    #[test]
    fn dot_dot_cannot_escape_a_granted_root() {
        let policy = granted();
        let escape = abs("Users/simon/Documents/../../other/secrets.txt");
        let error = policy.check_path(&escape).unwrap_err();
        assert!(error.contains("outside"), "lexical resolution must precede containment: {error}");

        // `..` that stays inside the grant is fine.
        assert!(policy.check_path(&abs("Users/simon/Documents/a/../b.md")).is_ok());
    }

    #[test]
    fn relative_paths_are_refused_outright() {
        let error = granted().check_path("notes.md").unwrap_err();
        assert!(error.contains("absolute"), "got: {error}");
    }

    #[cfg(windows)]
    #[test]
    fn drive_relative_paths_are_refused() {
        // `\Users\...` is relative to the current drive and `C:notes.md` to
        // the drive's current directory; neither is absolute, both must be
        // refused for the same reason as `notes.md`.
        assert!(granted().check_path("\\Users\\simon\\Documents\\a.md").is_err());
        assert!(granted().check_path("C:notes.md").is_err());
    }

    #[cfg(windows)]
    #[test]
    fn containment_ignores_case_like_the_filesystem_does() {
        assert!(granted().check_path("c:\\users\\SIMON\\documents\\Report.docx").is_ok());
    }

    #[test]
    fn climbing_above_the_root_is_refused() {
        let raw = format!("{}{}", abs(""), "../../../etc/passwd");
        assert!(granted().check_path(&raw).is_err());
    }

    #[test]
    fn a_stored_denial_beats_every_mode() {
        let mut policy = Policy::default();
        policy.tiers.insert(Tier::External, StoredRule::Deny);
        for mode in [AgentMode::Manual, AgentMode::Auto, AgentMode::Trusted, AgentMode::Bypass] {
            assert_eq!(policy.decide(mode, Tier::External), Decision::Deny, "mode {mode:?}");
        }
    }

    #[test]
    fn a_stored_grant_loosens_ask_but_never_manual() {
        let mut policy = Policy::default();
        policy.tiers.insert(Tier::WriteLocal, StoredRule::Allow);

        assert_eq!(policy.decide(AgentMode::Auto, Tier::WriteLocal), Decision::Allow);
        assert_eq!(policy.decide(AgentMode::Trusted, Tier::WriteLocal), Decision::Allow);
        // Manual means "ask about everything" and a grant must not undo that.
        assert_eq!(policy.decide(AgentMode::Manual, Tier::WriteLocal), Decision::Ask);
    }

    #[test]
    fn the_mode_table_matches_the_plan() {
        let policy = Policy::default();
        use AgentMode::*;
        use Decision::*;
        use Tier::*;
        let table = [
            (Manual, ReadLocal, Ask),
            (Manual, Execute, Ask),
            (Auto, ReadLocal, Allow),
            (Auto, WriteLocal, Ask),
            (Auto, External, Ask),
            (Trusted, WriteLocal, Allow),
            (Trusted, Execute, Ask),
            (Trusted, External, Allow),
            (Bypass, Execute, Allow),
        ];
        for (mode, tier, expected) in table {
            assert_eq!(policy.decide(mode, tier), expected, "{mode:?} × {tier:?}");
        }
    }

    #[test]
    fn survives_a_round_trip_through_disk() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("agent").join("policy.json");

        let mut policy = Policy::default();
        policy.grant_folder(&abs("Users/simon/Documents"), true).unwrap();
        policy.tiers.insert(Tier::External, StoredRule::Deny);
        policy.save(&path).unwrap();

        let reloaded = Policy::load(&path);
        assert_eq!(reloaded.folders(), policy.folders());
        assert_eq!(reloaded.decide(AgentMode::Bypass, Tier::External), Decision::Deny);
    }

    #[test]
    fn a_read_grant_does_not_admit_writes() {
        let policy = granted();
        let target = abs("Users/simon/Documents/notes.md");
        assert!(policy.check_path(&target).is_ok());
        let error = policy.check_path_writable(&target).unwrap_err();
        assert!(error.contains("read-only"), "the refusal must name the cause: {error}");
        assert!(error.contains("request_directory"), "and the fix: {error}");
    }

    #[test]
    fn granting_write_widens_and_revoke_removes() {
        let mut policy = granted();
        policy.grant_folder(&abs("Users/simon/Documents"), true).unwrap();
        assert_eq!(policy.folders().len(), 1, "re-granting must widen, not duplicate");
        assert!(policy.check_path_writable(&abs("Users/simon/Documents/a.md")).is_ok());

        policy.revoke_folder(&abs("Users/simon/Documents"));
        assert!(policy.check_path(&abs("Users/simon/Documents/a.md")).is_err());
    }

    #[test]
    fn the_agent_directory_is_refused_even_when_granted() {
        // A grant covering the agent dir would let write_file edit
        // policy.json — the agent granting itself permissions.
        let dir = tempfile::tempdir().unwrap();
        let agent_dir = dir.path().join("agent");
        std::fs::create_dir_all(&agent_dir).unwrap();
        let policy_path = agent_dir.join("policy.json");

        let mut policy = Policy::default();
        policy.grant_folder(dir.path().to_str().unwrap(), true).unwrap();
        policy.save(&policy_path).unwrap();

        let reloaded = Policy::load(&policy_path);
        let target = agent_dir.join("policy.json");
        for result in [
            reloaded.check_path(target.to_str().unwrap()),
            reloaded.check_path_writable(target.to_str().unwrap()),
        ] {
            let error = result.unwrap_err();
            assert!(error.contains("configuration"), "got: {error}");
        }
        // The rest of the granted folder stays reachable.
        assert!(reloaded.check_path(dir.path().join("notes.md").to_str().unwrap()).is_ok());
    }

    #[test]
    fn skills_are_readable_without_a_grant_and_writable_by_nobody() {
        // The one carve-out. A skill's bundled files must be readable — no
        // user would ever think to grant that directory — while every write
        // under the agent directory, `skills/` included, stays refused.
        let dir = tempfile::tempdir().unwrap();
        let agent_dir = dir.path().join("agent");
        std::fs::create_dir_all(&agent_dir).unwrap();
        let policy = Policy::load(&agent_dir.join("policy.json"));

        let reference = agent_dir.join(SKILLS_DIR).join("filing/references/rates.csv");
        let reference = reference.to_str().unwrap();
        assert!(policy.check_path(reference).is_ok(), "with no grant at all, and no folders");
        assert!(policy.check_path_writable(reference).is_err());

        // The carve-out is exactly one directory wide: its parent is not in it.
        let sibling = agent_dir.join("policy.json");
        assert!(policy.check_path(sibling.to_str().unwrap()).is_err());
        let memory = agent_dir.join("memory.md");
        assert!(
            policy.check_path(memory.to_str().unwrap()).is_err(),
            "memory is reachable only through remember, which takes no path"
        );
    }

    #[test]
    fn the_skills_carve_out_cannot_be_escaped_with_dot_dot() {
        let dir = tempfile::tempdir().unwrap();
        let agent_dir = dir.path().join("agent");
        std::fs::create_dir_all(&agent_dir).unwrap();
        let policy = Policy::load(&agent_dir.join("policy.json"));

        let escape = agent_dir.join(SKILLS_DIR).join("../policy.json");
        let error = policy.check_path(escape.to_str().unwrap()).unwrap_err();
        assert!(error.contains("configuration"), "lexical resolution comes first: {error}");
    }

    #[test]
    fn remember_never_overwrites_a_denial() {
        let mut policy = Policy::default();
        policy.tiers.insert(Tier::Execute, StoredRule::Deny);
        policy.allow_tier(Tier::Execute);
        assert_eq!(policy.decide(AgentMode::Bypass, Tier::Execute), Decision::Deny);

        policy.allow_tier(Tier::WriteLocal);
        assert_eq!(policy.decide(AgentMode::Auto, Tier::WriteLocal), Decision::Allow);
    }

    #[test]
    fn a_corrupt_policy_file_is_the_empty_policy() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("policy.json");
        std::fs::write(&path, "{ not json").unwrap();

        let policy = Policy::load(&path);
        assert!(policy.folders().is_empty(), "corruption must fail closed, not open");
    }

    #[test]
    fn revoking_removes_the_grant() {
        let mut policy = granted();
        policy.revoke_folder(&abs("Users/simon/Documents"));
        assert!(policy.check_path(&abs("Users/simon/Documents/a.md")).is_err());
    }
}
