//! What one fenced process reaches, as every system's sandbox takes it: a
//! process keeps the folders it started with.

use std::path::PathBuf;

use indexmap::IndexSet;
use toolkit::paths::{is_inside_any, real};

use crate::{Floor, RunPolicy};

/// Each path as the file system names it once its links are followed; a
/// path that does not exist is left out, but for a new path it may make,
/// whose folder exists.
pub(crate) struct Reach {
    /// Folders it reads beyond the ones it writes.
    pub read: Vec<PathBuf>,
    /// Folders and files it writes.
    pub write: Vec<PathBuf>,
    /// Paths that do not exist yet, each of which it may make, and
    /// nothing else in their folders.
    pub create: Vec<PathBuf>,
    /// What nothing it was given opens: the data root as a whole and the
    /// floor's paths outside it. A folder given inside one of them is
    /// reached again.
    pub hidden: Vec<PathBuf>,
}

/// A container is given only what exists, so each new path the process may
/// make is made here, as an empty file, or as a folder where it ends in a
/// separator, and given alone.
#[cfg(not(target_os = "macos"))]
pub(crate) fn make_new(reach: &mut Reach) {
    let made = reach.create.drain(..).filter(|path| {
        if crate::text(path).ends_with(std::path::MAIN_SEPARATOR) {
            std::fs::create_dir(path).is_ok()
        } else {
            std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(path)
                .is_ok()
        }
    });
    reach.write.extend(made.collect::<Vec<_>>());
}

pub(crate) fn reach(floor: &Floor, policy: &RunPolicy) -> Reach {
    let existing = |path: &PathBuf| path.exists().then(|| real(path));
    let (made, create): (Vec<PathBuf>, Vec<PathBuf>) = policy
        .folders
        .create
        .iter()
        .cloned()
        .partition(|p| p.exists());
    let write: Vec<PathBuf> = policy
        .folders
        .write
        .iter()
        .chain(&made)
        .filter_map(existing)
        .collect::<IndexSet<_>>()
        .into_iter()
        .collect();
    let create: Vec<PathBuf> = create
        .iter()
        .filter_map(|p| {
            let folder = p.parent()?;
            folder.exists().then(|| real(folder)).map(|folder| {
                let name = folder.join(p.file_name().unwrap_or_default());
                if crate::text(p).ends_with(std::path::MAIN_SEPARATOR) {
                    name.join("")
                } else {
                    name
                }
            })
        })
        .collect::<IndexSet<_>>()
        .into_iter()
        .collect();
    let read: Vec<PathBuf> = policy
        .folders
        .read
        .iter()
        .filter_map(existing)
        .filter(|p| !is_inside_any(p, &write))
        .collect::<IndexSet<_>>()
        .into_iter()
        .collect();
    let data_root = std::slice::from_ref(&floor.data_root);
    let hidden: Vec<PathBuf> = floor
        .deny_read
        .iter()
        .filter(|p| !is_inside_any(p, data_root))
        .chain(data_root)
        .filter_map(existing)
        .collect::<IndexSet<_>>()
        .into_iter()
        .collect();
    Reach {
        read,
        write,
        create,
        hidden,
    }
}
