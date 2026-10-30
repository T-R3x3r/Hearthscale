//! Path containment, shared by every root-confined check. Windows paths
//! compare case-insensitively, matching the filesystem. A check that keeps
//! a path inside a root or out of a protected folder compares the real
//! path as well as the written one, at the time of the check, so a link,
//! a junction, a short name or another case of letters leads nowhere the
//! written path does not.

use std::ffi::OsString;
use std::path::{Component, MAIN_SEPARATOR_STR, Path, PathBuf};

/// The most links one resolution follows by their text. Each system
/// follows fewer in one path, so a path that needs more opens nowhere.
const MAX_LINKS: usize = 64;

/// The absolute form of a path with `.` and `..` folded away by its text
/// alone; no link is followed.
pub fn resolve(path: &Path) -> PathBuf {
    let absolute = std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());
    let mut out = PathBuf::new();
    for component in absolute.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other),
        }
    }
    out
}

/// A path in the form two paths compare in.
fn comparable(path: &Path) -> String {
    let p = resolve(path).to_string_lossy().into_owned();
    if cfg!(windows) { p.to_lowercase() } else { p }
}

/// True when `path` is `root` or lies inside it.
pub fn is_inside(path: &Path, root: &Path) -> bool {
    let p = comparable(path);
    let r = comparable(root);
    if p == r {
        return true;
    }
    if r.ends_with(MAIN_SEPARATOR_STR) {
        p.starts_with(&r)
    } else {
        p.starts_with(&format!("{r}{MAIN_SEPARATOR_STR}"))
    }
}

pub fn is_inside_any(path: &Path, roots: &[PathBuf]) -> bool {
    roots.iter().any(|root| is_inside(path, root))
}

/// True when both paths name the same file.
pub fn same_path(a: &Path, b: &Path) -> bool {
    comparable(a) == comparable(b)
}

/// The real path of `path` now: each link and junction on the way
/// followed, each short name long and each name in the case the file
/// system keeps. The part that does not exist yet stays as written below
/// the real path of the part that does, and a link that leads to nothing
/// yet is followed to the path it names.
pub fn real(path: &Path) -> PathBuf {
    let mut links = MAX_LINKS;
    real_within(&resolve(path), &mut links)
}

fn real_within(path: &Path, links: &mut usize) -> PathBuf {
    let mut probe = path.to_path_buf();
    let mut below: Vec<OsString> = Vec::new();
    loop {
        if let Ok(found) = dunce::canonicalize(&probe) {
            return joined(found, &below);
        }
        if *links > 0
            && let Ok(named) = std::fs::read_link(&probe)
            && let Some(parent) = probe.parent()
        {
            *links -= 1;
            let from = real_within(parent, links);
            return joined(followed(&from, &named, links), &below);
        }
        let (Some(parent), Some(name)) = (probe.parent(), probe.file_name()) else {
            return path.to_path_buf();
        };
        below.push(name.to_os_string());
        probe = parent.to_path_buf();
    }
}

/// `base` with the names of `below`, which holds the deepest name first.
fn joined(mut base: PathBuf, below: &[OsString]) -> PathBuf {
    for name in below.iter().rev() {
        base.push(name);
    }
    base
}

/// The real path the text of a link leads to from the real folder that
/// holds the link: a `..` steps up from the real path reached so far, as
/// the system steps through a link.
fn followed(from: &Path, named: &Path, links: &mut usize) -> PathBuf {
    let mut at = from.to_path_buf();
    for part in dunce::simplified(named).components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                at = real_within(&at, links);
                at.pop();
            }
            other => at.push(other),
        }
    }
    real_within(&at, links)
}

/// The real path a link or junction on the way to `path` leads to, or
/// none when the path is its own real path.
pub fn link_target(path: &Path) -> Option<PathBuf> {
    let landing = real(path);
    (!same_path(&landing, path)).then_some(landing)
}

/// True when `path` lies inside `root` both as written and by the real
/// paths of the two: a link inside the root that leads out of it is
/// outside.
pub fn is_within(path: &Path, root: &Path) -> bool {
    is_inside(path, root) && is_inside(&real(path), &real(root))
}

/// True when `path` lies inside one of `roots` both as written and by the
/// real paths of the two.
pub fn is_within_any(path: &Path, roots: &[PathBuf]) -> bool {
    let landing = real(path);
    roots
        .iter()
        .any(|root| is_inside(path, root) && is_inside(&landing, &real(root)))
}

/// True when `path` lies inside an entry of `set` as written, or by the
/// real paths of the two: a link, a junction or a short name that leads
/// into an entry reaches it.
pub fn reaches_any(path: &Path, set: &[PathBuf]) -> bool {
    if is_inside_any(path, set) {
        return true;
    }
    let landing = real(path);
    set.iter().any(|entry| is_inside(&landing, &real(entry)))
}

/// Why a path of the deny-read set is not opened, in words true for it:
/// one that reaches the platform's data root holds Hearthscale's own data,
/// and any other credentials or another program's secrets.
pub fn denied_words(path: &Path, data_root: &Path) -> &'static str {
    if reaches_any(path, &[data_root.to_path_buf()]) {
        "This path holds Hearthscale\u{2019}s own data, so it is not opened."
    } else {
        "This path holds credentials or another program\u{2019}s secrets, so it is not opened."
    }
}

/// True when the path is a file that exists; a folder or a missing path
/// is not one.
pub fn is_one_file(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|m| m.is_file())
}

/// The path a name given inside a one-file root resolves to: its base
/// name, "." or "" name the file itself, and nothing else lies inside it.
pub fn in_one_file(file: &Path, path: &str) -> Option<PathBuf> {
    let name = file
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let named = if cfg!(windows) {
        path.to_lowercase() == name.to_lowercase()
    } else {
        path == name
    };
    (path.is_empty() || path == "." || named).then(|| resolve(file))
}
