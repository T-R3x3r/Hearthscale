//! The folders a server reaches, by the POSIX paths it sees: `/app` is
//! its package and `/home` its data folder. A path is mapped to the real
//! one, its links followed, and refused when it lands outside the
//! package, the folders a link in the package may lead to and the data
//! folder, or, for a write, outside the data folder.

use std::path::{Path, PathBuf};

use toolkit::paths::is_inside;

/// The folder every path a server names starts in.
pub(super) const HOME: &str = "/home";

/// The words of a path the server may not reach so.
pub(super) fn denied(syscall: &str, path: &str) -> String {
    format!("EACCES: permission denied, {syscall} '{path}'")
}

/// A path with its `.` and `..` parts resolved and its empty parts
/// dropped, as absolute; `..` at the root stays at the root.
pub(super) fn normalize(path: &str) -> String {
    let mut parts: Vec<&str> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            part => parts.push(part),
        }
    }
    format!("/{}", parts.join("/"))
}

/// `relative` taken from the folder `base`.
pub(super) fn join(base: &str, relative: &str) -> String {
    normalize(&format!("{base}/{relative}"))
}

/// The folder a path is in.
pub(super) fn dirname(path: &str) -> &str {
    match path.rfind('/') {
        Some(0) | None => "/",
        Some(at) => &path[..at],
    }
}

/// The entry of a package as the path it is imported by.
pub(super) fn entry(entry: &str) -> Result<String, String> {
    let path = join("/app", entry);
    if path.starts_with("/app/") {
        Ok(path)
    } else {
        Err("the entry leaves the folder".into())
    }
}

/// Whether a name can be one part of a path on this machine.
fn usable(part: &str) -> bool {
    !part.contains('\0') && (cfg!(not(windows)) || !part.contains(['\\', ':']))
}

/// What a path may be reached for.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Reach {
    Read,
    Write,
}

pub(super) struct Folders {
    package: PathBuf,
    readable: Vec<PathBuf>,
    data: PathBuf,
}

impl Folders {
    /// The folders as they are on disk, with the data folder made when it
    /// is missing; a `readable` folder that does not exist reaches nothing.
    pub fn new(package: &Path, readable: &[PathBuf], data: &Path) -> Result<Folders, String> {
        std::fs::create_dir_all(data).map_err(|e| format!("{}: {e}", data.display()))?;
        let real = |path: &Path| {
            std::fs::canonicalize(path).map_err(|e| format!("{}: {e}", path.display()))
        };
        Ok(Folders {
            package: real(package)?,
            readable: readable
                .iter()
                .filter_map(|p| std::fs::canonicalize(p).ok())
                .collect(),
            data: real(data)?,
        })
    }

    /// The real path a server's path names, when the server may reach it
    /// for `reach`. Every link on the way is followed; the last part's
    /// only with `follow`, so a link itself can be read or removed.
    pub fn locate(
        &self,
        path: &str,
        reach: Reach,
        follow: bool,
        syscall: &str,
    ) -> Result<PathBuf, String> {
        let normal = normalize(path);
        let mut parts = normal.split('/').skip(1);
        let base = match parts.next() {
            Some("app") => &self.package,
            Some("home") => &self.data,
            _ => return Err(denied(syscall, path)),
        };
        let parts: Vec<&str> = parts.collect();
        if !parts.iter().all(|p| usable(p)) {
            return Err(denied(syscall, path));
        }
        let (walked, last) = match parts.split_last() {
            Some((last, walked)) if !follow => (walked, Some(*last)),
            _ => (&parts[..], None),
        };
        let mut real = real_prefix(base, walked);
        if let Some(last) = last {
            real.push(last);
        }
        // A write follows the whole path, so a link on the way, dangling
        // or not, is refused unless the place it leads to lies in the data
        // folder; `real_prefix` leaves a dangling last link unfollowed, so
        // its text is followed here. A write that does not follow acts on
        // the link itself, and a read's containment is already by the real
        // path of the part that exists.
        let inside = match reach {
            Reach::Write if follow => {
                let landing = toolkit::paths::real(&joined_lexical(base, &parts));
                is_inside(&landing, &self.data)
            }
            Reach::Write => real.starts_with(&self.data),
            Reach::Read => [&self.package, &self.data]
                .into_iter()
                .chain(&self.readable)
                .any(|root| real.starts_with(root)),
        };
        if inside {
            Ok(real)
        } else {
            Err(denied(syscall, path))
        }
    }

    /// Whether a real path is the data folder itself, which a server may
    /// write in but not remove or rename.
    pub fn is_data(&self, real: &Path) -> bool {
        real == self.data
    }
}

/// `base` with each part appended by its text, no link followed.
fn joined_lexical(base: &Path, parts: &[&str]) -> PathBuf {
    let mut path = base.to_path_buf();
    path.extend(parts);
    path
}

/// `base` joined with `parts`, with the longest part of it that exists
/// replaced by its real path, its links followed.
fn real_prefix(base: &Path, parts: &[&str]) -> PathBuf {
    for kept in (0..=parts.len()).rev() {
        let mut candidate = base.to_path_buf();
        candidate.extend(&parts[..kept]);
        if let Ok(mut real) = std::fs::canonicalize(&candidate) {
            real.extend(&parts[kept..]);
            return real;
        }
    }
    let mut whole = base.to_path_buf();
    whole.extend(parts);
    whole
}
