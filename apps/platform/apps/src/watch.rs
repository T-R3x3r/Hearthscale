//! The watches of the catalogue's folders: one recursive watch on the apps
//! folder as a whole, and one on each dev-link's folder. A folder is read
//! again only when the sizes and newest times of what it holds stand still
//! across two windows of 300 ms. An access changes nothing and arms no
//! read: on Linux the catalogue's own read of a folder is one. A
//! dev-link's watch closes with its link, and a read it had armed then
//! changes nothing.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::Duration;

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;

use crate::catalogue::Catalogue;
use crate::package::folder_signatures;

const SETTLE: Duration = Duration::from_millis(300);

struct Watch {
    _watcher: RecommendedWatcher,
    live: Arc<AtomicBool>,
    events: JoinHandle<()>,
}

/// The watches by the dev-link they belong to; the apps folder's has none.
#[derive(Default)]
pub(crate) struct Watches {
    held: Mutex<HashMap<Option<String>, Watch>>,
}

impl Watches {
    fn held(&self) -> MutexGuard<'_, HashMap<Option<String>, Watch>> {
        self.held.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Whether a dev-link's folder is watched.
    pub(crate) fn holds(&self, id: &str) -> bool {
        self.held().contains_key(&Some(id.to_string()))
    }

    /// Watches a folder: the apps folder, whose first level names the app,
    /// or a dev-link's folder, which is the app. A folder that cannot be
    /// watched is read only at the start and on a link.
    pub(crate) fn watch(&self, catalogue: Weak<Catalogue>, dir: &Path, dev: Option<String>) {
        let (sender, mut changed) = mpsc::unbounded_channel::<PathBuf>();
        let watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
            if let Ok(event) = event
                && !matches!(event.kind, EventKind::Access(_))
            {
                for path in event.paths {
                    let _ = sender.send(path);
                }
            }
        });
        let Ok(mut watcher) = watcher else {
            return;
        };
        if watcher.watch(dir, RecursiveMode::Recursive).is_err() {
            return;
        }
        let live = Arc::new(AtomicBool::new(true));
        let root = dir.to_path_buf();
        let named = dev.clone();
        let alive = live.clone();
        let events = tokio::spawn(async move {
            let mut pending: HashMap<String, JoinHandle<()>> = HashMap::new();
            while let Some(path) = changed.recv().await {
                let folder = match &named {
                    Some(id) => id.clone(),
                    None => match path.strip_prefix(&root).ok().and_then(|p| p.iter().next()) {
                        Some(first) => first.to_string_lossy().into_owned(),
                        None => continue,
                    },
                };
                if folder.is_empty() || folder.ends_with(".deleting") {
                    continue;
                }
                let dir = if named.is_some() {
                    root.clone()
                } else {
                    root.join(&folder)
                };
                if let Some(armed) = pending.remove(&folder) {
                    armed.abort();
                }
                pending.retain(|_, armed| !armed.is_finished());
                let timer = tokio::spawn(settle(
                    catalogue.clone(),
                    folder.clone(),
                    dir,
                    alive.clone(),
                ));
                pending.insert(folder, timer);
            }
        });
        let old = self.held().insert(
            dev,
            Watch {
                _watcher: watcher,
                live,
                events,
            },
        );
        if let Some(old) = old {
            old.live.store(false, Ordering::SeqCst);
            old.events.abort();
        }
    }

    /// Closes a dev-link's watch; the reads it armed change nothing.
    pub(crate) fn close(&self, id: &str) {
        if let Some(watch) = self.held().remove(&Some(id.to_string())) {
            watch.live.store(false, Ordering::SeqCst);
            watch.events.abort();
        }
    }
}

/// Waits for a folder to hold still, then hands what it holds to the
/// catalogue. The handover runs on its own, so a later change of the
/// folder never cuts a read under way.
async fn settle(catalogue: Weak<Catalogue>, id: String, dir: PathBuf, live: Arc<AtomicBool>) {
    tokio::time::sleep(SETTLE).await;
    loop {
        let Some(held) = catalogue.upgrade() else {
            return;
        };
        let named = held.named_of(&id);
        drop(held);
        let before = folder_signatures(&dir, &named).ok();
        tokio::time::sleep(SETTLE).await;
        if !live.load(Ordering::SeqCst) {
            return;
        }
        let now = folder_signatures(&dir, &named).ok();
        if before != now {
            tokio::time::sleep(SETTLE).await;
            continue;
        }
        let Some(catalogue) = catalogue.upgrade() else {
            return;
        };
        tokio::spawn(async move { catalogue.settled(&id, &dir, now).await });
        return;
    }
}
