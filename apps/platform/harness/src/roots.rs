//! The folders a session's tools reach, by the handle the model names: the
//! well-known roots the agent's manifest names (`home` read-only,
//! `workspace` read-write under the data root), the folders and files the
//! person granted the app, and the folders and files attached to the
//! session. A file root holds one file and nothing else. Read at call
//! time, because a grant can arrive while a turn runs.

use std::path::{Path, PathBuf};

use ports::contract::app::{AgentDefinition, AgentRoot};
use ports::contract::authority::{Grant, Right};
use ports::contract::session::{MountMode, RootKind, SessionRoot};
use ports::policy::Target;
use toolkit::fence::fenced;
use toolkit::paths::{
    in_one_file, is_inside, is_inside_any, is_one_file, real, resolve, same_path,
};

use crate::prompt::sha256;

/// Whether a path a model names is absolute: on Windows a drive with a
/// separator, or a leading separator alone.
pub fn is_absolute(path: &str) -> bool {
    if cfg!(windows) {
        let bytes = path.as_bytes();
        path.starts_with(['/', '\\'])
            || (bytes.len() >= 3
                && bytes[0].is_ascii_alphabetic()
                && bytes[1] == b':'
                && (bytes[2] == b'/' || bytes[2] == b'\\'))
    } else {
        path.starts_with('/')
    }
}

/// `resolve(path)` as a string.
pub fn resolved(path: &Path) -> String {
    resolve(path).to_string_lossy().into_owned()
}

/// A path as the model is shown it: with forward slashes on Windows, the
/// form bash, Python and every tool read, and one a quote in a command
/// does not break.
pub fn slashed(path: &str) -> String {
    if cfg!(windows) {
        path.replace('\\', "/")
    } else {
        path.to_string()
    }
}

/// `rest` joined beneath `base` and resolved; a leading separator of
/// `rest` still joins beneath `base`.
pub fn joined(base: &Path, rest: &str) -> PathBuf {
    resolve(&base.join(rest.trim_start_matches(['/', '\\'])))
}

/// The person's home folder.
pub fn home() -> PathBuf {
    std::env::home_dir().unwrap_or_default()
}

/// Eight hex characters that stay the same for one path.
fn path_key(path: &str) -> String {
    sha256(&resolved(Path::new(path)))[..8].to_string()
}

/// The last part of a path, or none for a drive or the root of the file
/// system.
fn base_name(path: &str) -> Option<String> {
    Path::new(path)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
}

/// The name the person knows a granted or attached folder by, which its
/// handle does not carry.
fn folder_name(root: &SessionRoot) -> Option<String> {
    (root.kind == RootKind::Folder)
        .then(|| base_name(&root.path))
        .flatten()
}

/// The handle a granted or attached folder gets: stable for one path.
pub fn folder_handle(path: &str) -> String {
    format!("folder-{}", path_key(path))
}

/// The handle a granted or attached file gets: stable for one path.
pub fn file_handle(path: &str) -> String {
    format!("file-{}", path_key(path))
}

/// The root a folder attached to a session gets.
pub fn folder_root(path: String, mode: MountMode) -> SessionRoot {
    SessionRoot {
        handle: folder_handle(&path),
        path,
        mode,
        kind: RootKind::Folder,
    }
}

/// The root of its own a file attached to a session gets, read and write.
pub fn file_root(path: String) -> SessionRoot {
    SessionRoot {
        handle: file_handle(&path),
        path,
        mode: MountMode::ReadWrite,
        kind: RootKind::File,
    }
}

/// The deepest read-write root of `reach` that holds a path.
pub fn writable_holder<'a>(reach: &'a [SessionRoot], path: &Path) -> Option<&'a SessionRoot> {
    deepest(
        reach
            .iter()
            .filter(|r| r.mode == MountMode::ReadWrite && root_holds(r, path)),
    )
}

/// The root a session filed in a project reaches the project's folder by.
pub fn project_root(folder: &str) -> SessionRoot {
    SessionRoot {
        handle: "project".into(),
        path: folder.into(),
        mode: MountMode::ReadWrite,
        kind: RootKind::Project,
    }
}

/// Whether a root reaches a path: the one file of a file root, and
/// anything inside any other root.
pub fn root_holds(root: &SessionRoot, path: &Path) -> bool {
    if root.kind == RootKind::File {
        same_path(path, Path::new(&root.path))
    } else {
        is_inside(path, Path::new(&root.path))
    }
}

pub struct Roots {
    data_root: PathBuf,
}

impl Roots {
    pub fn new(data_root: PathBuf) -> Roots {
        Roots { data_root }
    }

    pub fn workspace_dir(&self, app: &str) -> PathBuf {
        self.data_root.join("workspace").join(app)
    }

    pub fn ensure_workspace(&self, app: &str) -> std::io::Result<PathBuf> {
        let dir = self.workspace_dir(app);
        std::fs::create_dir_all(&dir)?;
        Ok(dir)
    }

    /// The roots one session reaches now, from the agent's well-known
    /// roots, the app's file grants and the session's attached roots. A
    /// folder or a file granted and attached appears once, with the wider
    /// mode.
    pub fn roots_for(
        &self,
        app: &str,
        agent: &AgentDefinition,
        attached: &[SessionRoot],
        grants: &[Grant],
    ) -> Vec<SessionRoot> {
        let mut roots = Vec::new();
        for name in agent.roots.iter().flatten() {
            match name {
                AgentRoot::Home => roots.push(SessionRoot {
                    handle: "home".into(),
                    path: home().to_string_lossy().into_owned(),
                    mode: MountMode::Read,
                    kind: RootKind::Home,
                }),
                AgentRoot::Workspace => roots.push(SessionRoot {
                    handle: "workspace".into(),
                    path: self.workspace_dir(app).to_string_lossy().into_owned(),
                    mode: MountMode::ReadWrite,
                    kind: RootKind::Workspace,
                }),
                AgentRoot::Memory => {}
            }
        }
        let mut granted: Vec<SessionRoot> = Vec::new();
        let mut place = |path: &str, mode: MountMode, file: bool| {
            let handle = if file {
                file_handle(path)
            } else {
                folder_handle(path)
            };
            let root = SessionRoot {
                handle: handle.clone(),
                path: resolved(Path::new(path)),
                mode,
                kind: if file {
                    RootKind::File
                } else {
                    RootKind::Folder
                },
            };
            match granted.iter_mut().find(|r| r.handle == handle) {
                Some(held) if held.mode == MountMode::ReadWrite || mode == MountMode::Read => {}
                Some(held) => *held = root,
                None => granted.push(root),
            }
        };
        for grant in grants {
            if grant.right != Right::FsWrite && grant.right != Right::FsRead {
                continue;
            }
            let mode = if grant.right == Right::FsWrite {
                MountMode::ReadWrite
            } else {
                MountMode::Read
            };
            place(&grant.subject, mode, is_one_file(Path::new(&grant.subject)));
        }
        for root in attached {
            place(&root.path, root.mode, root.kind == RootKind::File);
        }
        roots.extend(granted);
        roots
    }
}

/// Whether a root reaches a real path by its own real path.
fn root_reaches(root: &SessionRoot, landing: &Path) -> bool {
    let held = real(Path::new(&root.path));
    if root.kind == RootKind::File {
        same_path(landing, &held)
    } else {
        is_inside(landing, &held)
    }
}

/// The deepest of the roots; the first of equal depth.
fn deepest<'a>(roots: impl Iterator<Item = &'a SessionRoot>) -> Option<&'a SessionRoot> {
    roots.fold(None, |best, r| match best {
        Some(b) if toolkit::js::length(&b.path) >= toolkit::js::length(&r.path) => Some(b),
        _ => Some(r),
    })
}

/// A path in the root that holds it as written, while its real path lies
/// in that root too. A link or a short name that leads elsewhere places
/// the real path: in the deepest root that reaches it, or outside every
/// root.
fn placed(roots: &[SessionRoot], written: Option<&SessionRoot>, target: &Path) -> Target {
    let landing = real(target);
    if let Some(root) = written
        && root_reaches(root, &landing)
    {
        return Target::Inside {
            root: root.clone(),
            path: target.to_string_lossy().into_owned(),
        };
    }
    let path = landing.to_string_lossy().into_owned();
    match deepest(roots.iter().filter(|r| root_reaches(r, &landing))) {
        Some(root) => Target::Inside {
            root: root.clone(),
            path,
        },
        None => Target::Outside(path),
    }
}

/// The absolute path a root handle and a path name, confined to the root,
/// or the reason in words it cannot be resolved. An absolute path is taken
/// as it is: inside a root it resolves there, outside every root it is
/// answered as outside, for the policy to decide. A relative path that
/// climbs out of its root is refused before any file is touched, and so is
/// one that names nothing and starts with the root's handle or its folder's
/// name where the root holds nothing of that name, with the path it means.
/// A file root holds its one file, named by its base name, "." or "". A
/// path whose real path leaves the root it names is placed by its real
/// path.
pub fn resolve_in(roots: &[SessionRoot], handle: &str, path: &str) -> Target {
    let expanded = match path.strip_prefix('~') {
        Some(rest) => joined(&home(), rest).to_string_lossy().into_owned(),
        None => path.to_string(),
    };
    if is_absolute(&expanded) {
        let target = resolve(Path::new(&expanded));
        let within = deepest(roots.iter().filter(|r| root_holds(r, &target)));
        return placed(roots, within, &target);
    }
    let Some(root) = roots.iter().find(|r| r.handle == handle) else {
        let known = roots
            .iter()
            .map(|r| match folder_name(r) {
                Some(name) => format!("{} for the folder \"{name}\"", r.handle),
                None => r.handle.clone(),
            })
            .collect::<Vec<_>>()
            .join(", ");
        let known = if known.is_empty() {
            "none".into()
        } else {
            known
        };
        return Target::Refused(format!(
            "\"{handle}\" is not a root this session reaches (the roots are: {known})"
        ));
    };
    if root.kind == RootKind::File {
        let file = Path::new(&root.path);
        let name = base_name(&root.path).unwrap_or_default();
        return match in_one_file(file, path) {
            Some(file) => placed(roots, Some(root), &file),
            None => Target::Refused(format!(
                "the root \"{handle}\" is the one file {name}; name it by the path \"{name}\""
            )),
        };
    }
    let target = joined(
        Path::new(&root.path),
        if path.is_empty() { "." } else { path },
    );
    let mut parts = path.split(['/', '\\']);
    let first = parts.next().unwrap_or("");
    let rest: Vec<&str> = parts.collect();
    if names_root(root, first)
        && !rest.is_empty()
        && !target.exists()
        && !Path::new(&root.path).join(first).exists()
    {
        return Target::Refused(format!(
            "\"{path}\" starts with the root itself; paths are relative to the root \"{handle}\": use \"{}\"",
            rest.join("/")
        ));
    }
    if !is_inside(&target, Path::new(&root.path)) {
        return Target::Refused(format!("\"{path}\" leaves the root \"{handle}\""));
    }
    placed(roots, Some(root), &target)
}

/// Whether one part of a relative path names the root it is taken in: by
/// its handle, or by its folder's name in any case.
fn names_root(root: &SessionRoot, part: &str) -> bool {
    part == root.handle
        || folder_name(root).is_some_and(|name| name.to_lowercase() == part.to_lowercase())
}

/// A body's words for a path that names nothing. A relative path was taken
/// inside its root, which a model that meant a file elsewhere needs to
/// hear; a path that names the root itself gets the call that reaches the
/// root.
pub fn nothing_at(root: &SessionRoot, path: &str, asked: &str) -> String {
    let within = if is_absolute(asked) || asked.starts_with('~') {
        String::new()
    } else if names_root(root, asked.trim_end_matches(['/', '\\'])) {
        format!(
            " \"{asked}\" is the root \"{}\" itself. To reach that folder, call again with root \"{}\" and path \"\".",
            root.handle, root.handle
        )
    } else {
        format!(
            " The path was taken inside the root \"{}\" ({}); name a file anywhere else by its absolute path.",
            root.handle, root.path
        )
    };
    format!("Nothing is at {path}.{within}")
}

/// The resolution a tool body works with: a refusal, or the path with its
/// root. A path outside every root reaches a body only when the policy let
/// it through, as a root of its own.
pub fn resolve_for_body(
    roots: &[SessionRoot],
    handle: &str,
    path: &str,
) -> Result<(SessionRoot, String), String> {
    match resolve_in(roots, handle, path) {
        Target::Inside { root, path } => Ok((root, path)),
        Target::Outside(path) => Err(format!(
            "{path} is outside every folder this session reaches"
        )),
        Target::Refused(words) => Err(words),
        Target::None => Err(format!("\"{handle}\" names no path")),
    }
}

/// The memory root's own words: whose notes they are and how they are kept.
const MEMORY_WORDS: &str = "The memory root holds your notes from earlier sessions: keep or forget a note with the memory tool, and read a note's file when its index line matters.";

/// The refusal a file tool gives for a root it may not write, or none. A
/// memory root is written by the memory tool alone.
pub fn write_refusal(root: &SessionRoot) -> Option<String> {
    if root.kind == RootKind::Memory {
        return Some("notes are kept with the memory tool; the file tools only read them".into());
    }
    (root.mode != MountMode::ReadWrite)
        .then(|| format!("the root \"{}\" is read only", root.handle))
}

/// The entries a folder's listing in the turn block names at most.
const LISTED_ENTRIES: usize = 20;

/// The first entries of a folder in name order, folders with a trailing
/// slash, for the turn block: their names fenced as untrusted, one to a
/// line; none for a folder that cannot be read. Names that start with a
/// dot and the deny-read set are left out.
pub fn listing_words(root: &SessionRoot, deny: &[PathBuf]) -> Option<String> {
    let folder = Path::new(&root.path);
    let mut entries: Vec<(String, bool)> = std::fs::read_dir(folder)
        .ok()?
        .flatten()
        .map(|e| {
            (
                e.file_name().to_string_lossy().into_owned(),
                e.file_type().is_ok_and(|t| t.is_dir()),
            )
        })
        .filter(|(name, _)| !name.starts_with('.') && !is_inside_any(&folder.join(name), deny))
        .collect();
    entries.sort_by(|a, b| toolkit::js::locale_compare(&a.0, &b.0));
    let named = match folder_name(root) {
        Some(name) => format!("The folder \"{name}\" ({})", root.handle),
        None => format!("The folder {} ({})", slashed(&root.path), root.handle),
    };
    if entries.is_empty() {
        return Some(format!("{named} is empty."));
    }
    let shown: Vec<String> = entries
        .iter()
        .take(LISTED_ENTRIES)
        .map(|(name, dir)| {
            if *dir {
                format!("{name}/")
            } else {
                name.clone()
            }
        })
        .collect();
    let names = fenced(&format!("folder {}", root.handle), &shown.join("\n"));
    Some(if entries.len() > LISTED_ENTRIES {
        format!(
            "{named} holds {} entries, the first {LISTED_ENTRIES} by name:\n{names}",
            entries.len()
        )
    } else {
        format!("{named} holds:\n{names}")
    })
}

/// The folder a session's commands start in: its one read-write attached
/// folder, when it has exactly one.
pub fn start_folder(attached: &[SessionRoot]) -> Option<&SessionRoot> {
    let mut folders = attached
        .iter()
        .filter(|r| r.kind == RootKind::Folder && r.mode == MountMode::ReadWrite);
    match (folders.next(), folders.next()) {
        (Some(only), None) => Some(only),
        _ => None,
    }
}

/// The roots as the prompt lists them for the model, the roots attached to
/// the session first, each with its path. Skill roots are named by the
/// skills index instead; a file root says which one file it holds and the
/// path that names it, a folder says its name, the home folder and an
/// attached folder that the person's files are there, the workspace that
/// the person does not see it, and the root named by `start` that bash
/// starts there.
pub fn root_words(roots: &[SessionRoot], attached: &[SessionRoot], start: Option<&str>) -> String {
    let listed: Vec<&SessionRoot> = roots.iter().filter(|r| r.kind != RootKind::Skill).collect();
    if listed.is_empty() {
        return "This session reaches no folders.".into();
    }
    let is_attached = |r: &SessionRoot| attached.iter().any(|a| a.handle == r.handle);
    let (first, rest): (Vec<&SessionRoot>, Vec<&SessionRoot>) =
        listed.iter().copied().partition(|r| is_attached(r));
    let lines: Vec<String> = first
        .into_iter()
        .chain(rest)
        .map(|r| {
            let writable = r.mode == MountMode::ReadWrite;
            let mode = if writable {
                "read and write"
            } else {
                "read only"
            };
            let path = slashed(&r.path);
            let head = match (r.kind, folder_name(r)) {
                (RootKind::File, _) => {
                    let name = base_name(&r.path).unwrap_or_default();
                    format!(
                        "- {}: the one file {path} ({mode}); its path is \"{name}\"",
                        r.handle
                    )
                }
                (RootKind::Home, _) => {
                    format!(
                        "- {}: the person's home folder, where their files are, at {path} ({mode})",
                        r.handle
                    )
                }
                (RootKind::Workspace, _) => {
                    format!("- {}: your private scratch folder at {path} ({mode})", r.handle)
                }
                (_, Some(name)) => format!(
                    "- {}: the folder \"{name}\" at {path} ({mode})",
                    r.handle
                ),
                (_, None) => format!("- {}: {path} ({mode})", r.handle),
            };
            let mut more: Vec<&str> = Vec::new();
            if r.kind == RootKind::Folder && is_attached(r) {
                more.push(if writable {
                    "The person attached it to this conversation: their files are here, and the results they ask for go here."
                } else {
                    "The person attached it to this conversation: their files are here."
                });
            }
            if r.kind == RootKind::Workspace {
                more.push("The person does not see it.");
            }
            if start == Some(r.handle.as_str()) {
                more.push("Your bash commands start here.");
            }
            if more.is_empty() {
                head
            } else {
                format!("{head}. {}", more.join(" "))
            }
        })
        .collect();
    let what = if listed.iter().any(|r| r.kind == RootKind::File) {
        "folders and files"
    } else {
        "folders"
    };
    let mut parts = vec![format!(
        "The {what} your file tools reach, each by the root handle you pass as \"root\":\n{}",
        lines.join("\n")
    )];
    if listed.iter().any(|r| r.kind == RootKind::Memory) {
        parts.push(MEMORY_WORDS.into());
    }
    parts.join("\n\n")
}
