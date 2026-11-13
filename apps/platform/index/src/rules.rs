//! What the index never reads: hidden names and the folders, files and
//! drive folders `exclusions.json` names, and the deny-read set. The
//! folder and file names apply to every place; the drive folders, such as
//! the system's own and each user's program data, only to the device.
//! Patterns match names whole, a `*` standing for any run of characters,
//! and on Windows without regard to case.

use std::collections::HashSet;
use std::path::{MAIN_SEPARATOR_STR, Path, PathBuf};

use serde::Deserialize;

const EXCLUSIONS: &str = include_str!("../exclusions.json");

#[cfg(windows)]
const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
#[cfg(windows)]
const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;

#[derive(Deserialize)]
struct Exclusions {
    folders: Vec<String>,
    files: Vec<String>,
    device: Drives,
}

#[derive(Deserialize)]
struct Drives {
    windows: Vec<String>,
    linux: Vec<String>,
    macos: Vec<String>,
}

pub(crate) struct Rules {
    folders: HashSet<String>,
    files: Vec<String>,
    /// Each drive pattern as its names below a drive's root.
    device: Vec<Vec<String>>,
    deepest: usize,
    /// The deny-read set, in the form paths compare in.
    deny: Vec<String>,
}

/// A name in the form names compare in.
fn folded(name: &str) -> String {
    if cfg!(windows) {
        name.to_lowercase()
    } else {
        name.to_string()
    }
}

/// A path in the form paths compare in, with a separator at its end.
pub(crate) fn comparable(path: &Path) -> String {
    let mut text = folded(&path.to_string_lossy());
    if !text.ends_with(MAIN_SEPARATOR_STR) {
        text.push_str(MAIN_SEPARATOR_STR);
    }
    text
}

/// Whether a pattern with `*` wildcards matches a name whole.
fn matches(pattern: &str, name: &str) -> bool {
    let pattern: Vec<char> = pattern.chars().collect();
    let name: Vec<char> = name.chars().collect();
    let (mut p, mut n) = (0, 0);
    let mut star: Option<(usize, usize)> = None;
    while n < name.len() {
        if p < pattern.len() && pattern[p] != '*' && pattern[p] == name[n] {
            p += 1;
            n += 1;
        } else if p < pattern.len() && pattern[p] == '*' {
            star = Some((p, n));
            p += 1;
        } else if let Some((at, from)) = star {
            p = at + 1;
            n = from + 1;
            star = Some((at, from + 1));
        } else {
            return false;
        }
    }
    pattern[p..].iter().all(|c| *c == '*')
}

impl Rules {
    pub(crate) fn new(deny_read: &[PathBuf]) -> Rules {
        let data: Exclusions =
            serde_json::from_str(EXCLUSIONS).expect("exclusions.json is well formed");
        let drives = if cfg!(windows) {
            data.device.windows
        } else if cfg!(target_os = "macos") {
            data.device.macos
        } else {
            data.device.linux
        };
        let device: Vec<Vec<String>> = drives
            .iter()
            .map(|pattern| pattern.split('/').map(folded).collect())
            .collect();
        Rules {
            folders: data.folders.iter().map(|name| folded(name)).collect(),
            files: data.files.iter().map(|name| folded(name)).collect(),
            deepest: device.iter().map(Vec::len).max().unwrap_or(0),
            device,
            deny: deny_read.iter().map(|path| comparable(path)).collect(),
        }
    }

    /// Whether an entry of a folder is left out of every place: a hidden
    /// name, a named folder, or a named file.
    pub(crate) fn skips(&self, name: &str, folder: bool, attributes: u32) -> bool {
        if name.starts_with('.') || hidden(attributes) {
            return true;
        }
        let name = folded(name);
        if folder {
            self.folders.contains(&name)
        } else {
            self.files.iter().any(|pattern| matches(pattern, &name))
        }
    }

    /// Whether an entry at the names below a drive's root is a folder or a
    /// file the device leaves out.
    pub(crate) fn skips_on_device(&self, below: &[String]) -> bool {
        below.len() <= self.deepest
            && self.device.iter().any(|pattern| {
                pattern.len() == below.len()
                    && pattern
                        .iter()
                        .zip(below)
                        .all(|(pattern, name)| matches(pattern, &folded(name)))
            })
    }

    /// How deep below a drive's root a drive pattern reaches.
    pub(crate) fn device_depth(&self) -> usize {
        self.deepest
    }

    /// Whether a folder in the form paths compare in may hold a path of
    /// the deny-read set.
    pub(crate) fn may_hold_denied(&self, folder: &str) -> bool {
        self.deny.iter().any(|denied| denied.starts_with(folder))
    }

    /// Whether a path lies in the deny-read set.
    pub(crate) fn denied(&self, path: &Path) -> bool {
        let path = comparable(path);
        self.deny.iter().any(|denied| path.starts_with(denied))
    }
}

#[cfg(windows)]
fn hidden(attributes: u32) -> bool {
    attributes & (FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM) != 0
}

#[cfg(not(windows))]
fn hidden(_attributes: u32) -> bool {
    false
}
