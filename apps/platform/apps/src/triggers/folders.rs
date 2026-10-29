//! The watches of the folder triggers, kept in `folder-watches.json` so
//! they outlive the backend that asked for them and the platform's
//! restarts. A watch is on a place inside a mount of its app, its `data`
//! folder or a folder or file the person granted. It ends when the backend
//! unwatches it, when the mount is no longer the app's, when the app is
//! disabled or removed, or when its trigger is no longer declared; a kept
//! watch that cannot be armed again, as when its folder is gone or a link
//! now leads it out of its mount, is logged and ends. A watch follows no
//! link: a change counts by the real path of its folder and its own name,
//! so a link's own entry is a change of the folder it lies in, and a
//! change beneath a link that leads out of the place is dropped.
//! The changes under a place are gathered until they stand still for
//! 300 ms, or for at most 3 s; then each path that changed fires the
//! trigger once, or, past 100 paths, one change of the place marked
//! `many` stands for them all.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use contract::app::{FolderChange, FolderFire};
use contract::schema::True;
use indexmap::IndexMap;
use notify::event::ModifyKind;
use notify::{Config, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use ports::Log;
use serde::{Deserialize, Serialize};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use toolkit::paths::{is_inside, is_within, real, same_path};

use super::{Triggers, declares, read_kept, write_kept};
use contract::app::AppState;

/// How long changes stand still before they fire.
const SETTLE: Duration = Duration::from_millis(300);

/// The longest changes are gathered before they fire.
const GATHER: Duration = Duration::from_secs(3);

/// The most watches one app keeps.
const MOST_WATCHES: usize = 64;

/// The most paths one gathering fires for one by one.
const MOST_CHANGES: usize = 100;

/// A place a backend watches: the handle of the mount it lies in, the
/// mount's own path when the watch began, and the place on disk.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WatchPlace {
    pub root: String,
    pub mount: String,
    pub place: PathBuf,
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
struct Watch {
    app: String,
    trigger: String,
    #[serde(flatten)]
    at: WatchPlace,
}

type Key = (String, String, PathBuf);

impl Watch {
    fn key(&self) -> Key {
        (
            self.app.clone(),
            self.trigger.clone(),
            self.at.place.clone(),
        )
    }

    /// The path of a place inside the watch's mount, its parts joined by
    /// `/`.
    fn inside(&self, target: &Path) -> Option<String> {
        let below = target.strip_prefix(&self.at.mount).ok()?;
        Some(
            below
                .iter()
                .map(|part| part.to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/"),
        )
    }

    /// Whether a path that changed lies in the place, as written and by
    /// the real path of its folder with its own name: a link's own entry
    /// is a change of its folder, and nothing beneath a link that leads
    /// out of the place is.
    fn holds(&self, target: &Path) -> bool {
        let place = &self.at.place;
        if !is_inside(target, place) {
            return false;
        }
        match (target.parent(), target.file_name()) {
            (Some(folder), Some(name)) if !same_path(target, place) => {
                is_inside(&real(folder).join(name), &real(place))
            }
            _ => true,
        }
    }

    /// What a path under the place that was seen to change fires with: a
    /// path made and gone again fires nothing.
    fn fired(&self, target: &Path, seen: Seen) -> Option<FolderFire> {
        if !self.holds(target) {
            return None;
        }
        let there = std::fs::symlink_metadata(target).is_ok();
        let change = match (seen, there) {
            (Seen::Made, false) => return None,
            (Seen::Made | Seen::Moved, true) => FolderChange::Created,
            (_, true) => FolderChange::Changed,
            (_, false) => FolderChange::Removed,
        };
        Some(FolderFire {
            root: self.at.root.clone(),
            path: self.inside(target)?,
            change,
            many: None,
        })
    }

    /// Adds a change to a gathering: a path inside the place, seen first,
    /// while the gathering holds no more than fire one by one.
    fn gather(&self, paths: &mut IndexMap<PathBuf, Seen>, (path, seen): (PathBuf, Seen)) {
        if paths.len() <= MOST_CHANGES && !paths.contains_key(&path) && self.holds(&path) {
            paths.insert(path, seen);
        }
    }

    /// The one change that stands for a gathering of more paths than
    /// fire one by one.
    fn many(&self) -> Option<FolderFire> {
        Some(FolderFire {
            root: self.at.root.clone(),
            path: self.inside(&self.at.place)?,
            change: FolderChange::Changed,
            many: Some(True),
        })
    }
}

/// What the first event of a path in a gathering said.
#[derive(Clone, Copy)]
enum Seen {
    Made,
    Gone,
    Moved,
    Changed,
}

/// An armed watch; dropping it stops its work.
struct Armed {
    _watcher: RecommendedWatcher,
    events: JoinHandle<()>,
}

impl Drop for Armed {
    fn drop(&mut self) {
        self.events.abort();
    }
}

pub(super) struct Folders {
    file: PathBuf,
    kept: Mutex<Vec<Watch>>,
    armed: Mutex<HashMap<Key, Armed>>,
}

impl Folders {
    pub(super) fn open(data_root: &Path, log: &dyn Log) -> Self {
        let file = data_root.join("folder-watches.json");
        let kept = read_kept(&file, log, "every folder watch is gone");
        Folders {
            file,
            kept: Mutex::new(kept),
            armed: Mutex::new(HashMap::new()),
        }
    }

    fn kept(&self) -> MutexGuard<'_, Vec<Watch>> {
        self.kept.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn armed(&self) -> MutexGuard<'_, HashMap<Key, Armed>> {
        self.armed.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl Triggers {
    fn save_watches(&self, kept: &[Watch]) {
        if let Err(e) = write_kept(&self.folders.file, &kept) {
            self.log.write("triggers", ports::LogLevel::Error, &e);
        }
    }

    /// Watches a place inside one of the app's mounts for one of its folder
    /// triggers; a place it watches for the trigger already stays watched.
    pub fn watch(&self, app: &str, trigger: &str, at: WatchPlace) -> Result<(), String> {
        let declared = self
            .catalogue
            .record(app)
            .is_some_and(|r| r.state == AppState::Enabled && declares(&r, trigger, "folder"));
        if !declared {
            return Err(format!(
                "the manifest declares no folder trigger \"{trigger}\""
            ));
        }
        let watch = Watch {
            app: app.to_string(),
            trigger: trigger.to_string(),
            at,
        };
        let named = watch.inside(&watch.at.place).unwrap_or_default();
        if !watch.at.place.exists() {
            return Err(format!(
                "\"{named}\" does not exist in \"{}\"",
                watch.at.root
            ));
        }
        let mut kept = self.folders.kept();
        if kept.iter().any(|w| w.key() == watch.key()) {
            return Ok(());
        }
        if kept.iter().filter(|w| w.app == app).count() >= MOST_WATCHES {
            return Err(format!(
                "an app keeps at most {MOST_WATCHES} folder watches"
            ));
        }
        let armed = self.arm(&watch)?;
        self.folders.armed().insert(watch.key(), armed);
        kept.push(watch);
        self.save_watches(&kept);
        Ok(())
    }

    /// Ends the app's watches of one folder trigger: the one on a place,
    /// or every one when no place is named. Answers whether any ended.
    pub fn unwatch(&self, app: &str, trigger: &str, place: Option<&Path>) -> bool {
        self.watches_retain(|a, t, at| {
            !(a == app && t == trigger && place.is_none_or(|p| p == at.place))
        })
    }

    /// Keeps the watches `keep` names by their app, trigger and place;
    /// answers whether any ended.
    pub(super) fn watches_retain(&self, keep: impl Fn(&str, &str, &WatchPlace) -> bool) -> bool {
        let mut kept = self.folders.kept();
        let before = kept.len();
        let mut armed = self.folders.armed();
        kept.retain(|w| {
            let stays = keep(&w.app, &w.trigger, &w.at);
            if !stays {
                armed.remove(&w.key());
            }
            stays
        });
        drop(armed);
        let ended = kept.len() != before;
        if ended {
            self.save_watches(&kept);
        }
        ended
    }

    /// Arms every kept watch that is not armed.
    pub(super) fn arm_watches(&self) {
        let mut kept = self.folders.kept();
        let before = kept.len();
        kept.retain(|watch| {
            if self.folders.armed().contains_key(&watch.key()) {
                return true;
            }
            match self.arm(watch) {
                Ok(armed) => {
                    self.folders.armed().insert(watch.key(), armed);
                    true
                }
                Err(e) => {
                    self.warn(&watch.app, &format!("a folder watch ended: {e}"));
                    false
                }
            }
        });
        if kept.len() != before {
            self.save_watches(&kept);
        }
    }

    /// Watches a place: the changes under it, gathered until they stand
    /// still, fire the watch's trigger.
    fn arm(&self, watch: &Watch) -> Result<Armed, String> {
        let place = &watch.at.place;
        if !is_within(place, Path::new(&watch.at.mount)) {
            return Err(format!(
                "{} leads out of the mount \"{}\"",
                place.display(),
                watch.at.root
            ));
        }
        let (sender, mut changed) = mpsc::unbounded_channel::<(PathBuf, Seen)>();
        let mut watcher = RecommendedWatcher::new(
            move |event: notify::Result<notify::Event>| {
                let Ok(event) = event else {
                    return;
                };
                let seen = match event.kind {
                    EventKind::Access(_) => return,
                    EventKind::Create(_) => Seen::Made,
                    EventKind::Remove(_) => Seen::Gone,
                    EventKind::Modify(ModifyKind::Name(_)) => Seen::Moved,
                    _ => Seen::Changed,
                };
                for path in event.paths {
                    let _ = sender.send((path, seen));
                }
            },
            Config::default().with_follow_symlinks(false),
        )
        .map_err(|e| e.to_string())?;
        let mode = if place.is_dir() {
            RecursiveMode::Recursive
        } else {
            RecursiveMode::NonRecursive
        };
        watcher
            .watch(place, mode)
            .map_err(|e| format!("{}: {e}", place.display()))?;
        let me = self.me.clone();
        let held = watch.clone();
        let events = tokio::spawn(async move {
            while let Some(first) = changed.recv().await {
                let mut paths = IndexMap::new();
                held.gather(&mut paths, first);
                let began = Instant::now();
                while began.elapsed() < GATHER {
                    match tokio::time::timeout(SETTLE, changed.recv()).await {
                        Ok(Some(next)) => held.gather(&mut paths, next),
                        Ok(None) => return,
                        Err(_) => break,
                    }
                }
                let Some(triggers) = me.upgrade() else {
                    return;
                };
                let fires: Vec<FolderFire> = if paths.len() > MOST_CHANGES {
                    held.many().into_iter().collect()
                } else {
                    paths
                        .into_iter()
                        .filter_map(|(path, seen)| held.fired(&path, seen))
                        .collect()
                };
                for fire in fires {
                    match serde_json::to_value(fire) {
                        Ok(data) => triggers.deliver(&held.app, &held.trigger, "folder", data),
                        Err(e) => triggers.warn(&held.app, &format!("a change did not fire: {e}")),
                    }
                }
            }
        });
        Ok(Armed {
            _watcher: watcher,
            events,
        })
    }
}
