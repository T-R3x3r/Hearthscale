//! The places the index reads, kept in `places.json` in the data root,
//! which is their record: each folder the person added or an app asked
//! for, and the device. A place stays while the person or an app holds
//! it. The device is every fixed local drive; `HEARTHSCALE_DRIVES`, a list
//! of folders split as `PATH` is, names the folders that stand for the
//! drives instead.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use contract::index::{IndexPlace, IndexPlaceKind};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use toolkit::ids::hex;
use toolkit::locked;

pub(crate) const DEVICE: &str = "device";
const DRIVES_VARIABLE: &str = "HEARTHSCALE_DRIVES";

#[derive(Default, Serialize, Deserialize)]
struct PlacesFile {
    places: Vec<IndexPlace>,
}

pub(crate) struct Places {
    file: PathBuf,
    held: Mutex<Vec<IndexPlace>>,
}

/// A folder place's id: the same for the same path.
fn folder_id(path: &Path) -> String {
    let digest = Sha256::digest(crate::rules::comparable(path).as_bytes());
    format!("folder-{}", &hex(&digest)[..12])
}

/// Who holds a place.
pub(crate) enum Holder<'a> {
    Person,
    App(&'a str),
}

impl Places {
    pub(crate) fn load(file: PathBuf) -> Result<Places, String> {
        let held = match std::fs::read(&file) {
            Ok(bytes) => {
                serde_json::from_slice::<PlacesFile>(&bytes)
                    .map_err(|e| format!("{}: {e}", file.display()))?
                    .places
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(e) => return Err(format!("{}: {e}", file.display())),
        };
        Ok(Places {
            file,
            held: Mutex::new(held),
        })
    }

    pub(crate) fn list(&self) -> Vec<IndexPlace> {
        locked(&self.held).clone()
    }

    pub(crate) fn get(&self, id: &str) -> Option<IndexPlace> {
        locked(&self.held)
            .iter()
            .find(|place| place.id == id)
            .cloned()
    }

    fn save(&self, places: &[IndexPlace]) -> Result<(), String> {
        let text = serde_json::to_vec_pretty(&PlacesFile {
            places: places.to_vec(),
        })
        .map_err(|e| e.to_string())?;
        toolkit::files::atomic_write(&self.file, &text)
            .map_err(|e| format!("{}: {e}", self.file.display()))
    }

    /// Holds a place for the person or an app: a folder by its path, or
    /// the device with none; answers it and whether it is new.
    pub(crate) fn hold(
        &self,
        path: Option<&Path>,
        holder: Holder<'_>,
    ) -> Result<(IndexPlace, bool), String> {
        let mut held = locked(&self.held);
        let id = path.map_or_else(|| DEVICE.to_string(), folder_id);
        let fresh = !held.iter().any(|place| place.id == id);
        if fresh {
            held.push(IndexPlace {
                id: id.clone(),
                kind: if path.is_some() {
                    IndexPlaceKind::Folder
                } else {
                    IndexPlaceKind::Device
                },
                path: path.map(|path| path.to_string_lossy().into_owned()),
                added: chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
                person: false,
                apps: Vec::new(),
            });
        }
        let place = held
            .iter_mut()
            .find(|place| place.id == id)
            .expect("the place is held");
        match holder {
            Holder::Person => place.person = true,
            Holder::App(app) => {
                if !place.apps.iter().any(|held| held == app) {
                    place.apps.push(app.to_string());
                }
            }
        }
        let answer = place.clone();
        self.save(&held)?;
        Ok((answer, fresh))
    }

    /// Lets go of a place for an app; answers the place when nobody holds
    /// it any more and it is gone.
    pub(crate) fn release(&self, id: &str, app: &str) -> Result<Option<IndexPlace>, String> {
        let mut held = locked(&self.held);
        let Some(place) = held.iter_mut().find(|place| place.id == id) else {
            return Ok(None);
        };
        place.apps.retain(|held| held != app);
        let gone = (!place.person && place.apps.is_empty()).then(|| place.clone());
        held.retain(|place| place.person || !place.apps.is_empty());
        self.save(&held)?;
        Ok(gone)
    }

    /// Removes a place whoever holds it; answers it.
    pub(crate) fn remove(&self, id: &str) -> Result<Option<IndexPlace>, String> {
        let mut held = locked(&self.held);
        let gone = held.iter().find(|place| place.id == id).cloned();
        if gone.is_some() {
            held.retain(|place| place.id != id);
            self.save(&held)?;
        }
        Ok(gone)
    }

    /// The id of a folder place at a path.
    pub(crate) fn id_of(path: &Path) -> String {
        folder_id(path)
    }
}

/// The device's fixed local drives: where each is mounted, and of those
/// the ones no other lies above, which a walk starts from. A walk crosses
/// into another file system only where a fixed drive is mounted.
#[derive(Clone)]
pub(crate) struct Drives {
    pub roots: Vec<PathBuf>,
    pub mounts: Vec<PathBuf>,
}

/// The device's fixed local drives, or the folders `HEARTHSCALE_DRIVES`
/// names.
pub(crate) fn drives() -> Drives {
    if let Some(named) = std::env::var_os(DRIVES_VARIABLE).filter(|named| !named.is_empty()) {
        let roots: Vec<PathBuf> = std::env::split_paths(&named).collect();
        return Drives {
            mounts: roots.clone(),
            roots,
        };
    }
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let mut mounts: Vec<PathBuf> = disks
        .list()
        .iter()
        .filter(|disk| !disk.is_removable())
        .map(|disk| disk.mount_point().to_path_buf())
        .collect();
    mounts.sort();
    mounts.dedup();
    let roots = mounts
        .iter()
        .filter(|root| {
            !mounts
                .iter()
                .any(|other| other != *root && root.starts_with(other))
        })
        .cloned()
        .collect();
    Drives { roots, mounts }
}

/// The folders a place reads from: a folder place's own, or the device's
/// drives.
pub(crate) fn roots_of(place: &IndexPlace, drives: &Drives) -> Vec<PathBuf> {
    match (&place.kind, &place.path) {
        (IndexPlaceKind::Folder, Some(path)) => vec![PathBuf::from(path)],
        _ => drives.roots.clone(),
    }
}
