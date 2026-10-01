//! Path containment, shared by every root-confined check. Windows paths
//! compare case-insensitively, matching the filesystem.

use std::path::{Component, MAIN_SEPARATOR_STR, Path, PathBuf};

/// The absolute form of a path with `.` and `..` folded away, as Node's
/// `path.resolve` gives it; no link is followed.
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

/// The real path a link or junction on the way to `path` leads to, or
/// none when the path is its own real path. A path that does not exist yet
/// is checked through its nearest existing ancestor.
pub fn link_target(path: &Path) -> Option<PathBuf> {
    let mut probe = resolve(path);
    loop {
        if let Ok(real) = dunce::canonicalize(&probe) {
            return (!same_path(&real, &probe)).then_some(real);
        }
        let parent = probe.parent()?.to_path_buf();
        if parent == probe {
            return None;
        }
        probe = parent;
    }
}
