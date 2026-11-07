//! What one fenced process reaches, as every system's sandbox takes it: a
//! process keeps the folders it started with.

use std::path::PathBuf;

use indexmap::IndexSet;
use toolkit::paths::{is_inside_any, real};

use crate::{Floor, RunPolicy};

/// Each path as the file system names it once its links are followed; a
/// path that does not exist is left out.
pub(crate) struct Reach {
    /// Folders it reads beyond the ones it writes.
    pub read: Vec<PathBuf>,
    /// Folders and files it writes.
    pub write: Vec<PathBuf>,
    /// What nothing it was given opens: the data root as a whole and the
    /// floor's paths outside it. A folder given inside one of them is
    /// reached again.
    pub hidden: Vec<PathBuf>,
}

pub(crate) fn reach(floor: &Floor, policy: &RunPolicy) -> Reach {
    let existing = |path: &PathBuf| path.exists().then(|| real(path));
    let write: Vec<PathBuf> = policy
        .folders
        .write
        .iter()
        .filter_map(existing)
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
        hidden,
    }
}
