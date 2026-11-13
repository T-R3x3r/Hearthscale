//! The file events of each place, which are hints only: a change settles
//! for 300 ms, then the folders it names are listed again and a new
//! folder is walked. An error or a lost event (a watch whose buffer ran
//! over) arms the place again and walks it whole. The device is watched
//! on Windows only, where one watch covers a drive; elsewhere a watch
//! takes one handle for each folder, and the sweep every 30 minutes keeps
//! the device current.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Weak;
use std::time::Duration;

use contract::index::{IndexPlace, IndexPlaceKind};
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use ports::LogLevel;
use tokio::sync::mpsc;
use tokio::task::JoinHandle;

use crate::Index;

const SETTLE: Duration = Duration::from_millis(300);

/// A place's running watch; dropping it stops it.
pub(crate) struct Armed {
    _watchers: Vec<RecommendedWatcher>,
    events: JoinHandle<()>,
}

impl Drop for Armed {
    fn drop(&mut self) {
        self.events.abort();
    }
}

enum Signal {
    Path(PathBuf),
    Lost,
}

impl Index {
    /// Watches a place, in place of its watch before.
    pub(crate) fn arm(&self, place: &IndexPlace) {
        if place.kind == IndexPlaceKind::Device && !cfg!(windows) {
            return;
        }
        let (sender, mut signals) = mpsc::unbounded_channel::<Signal>();
        let mut watchers = Vec::new();
        for root in self.roots(place) {
            let sender = sender.clone();
            let made =
                notify::recommended_watcher(
                    move |event: notify::Result<notify::Event>| match event {
                        Ok(event) if event.need_rescan() => {
                            let _ = sender.send(Signal::Lost);
                        }
                        Ok(event) if !matches!(event.kind, EventKind::Access(_)) => {
                            for path in event.paths {
                                let _ = sender.send(Signal::Path(path));
                            }
                        }
                        Ok(_) => {}
                        Err(_) => {
                            let _ = sender.send(Signal::Lost);
                        }
                    },
                );
            match made.and_then(|mut watcher| {
                watcher.watch(&root, RecursiveMode::Recursive)?;
                Ok(watcher)
            }) {
                Ok(watcher) => watchers.push(watcher),
                Err(e) => self.log.write(
                    "index",
                    LogLevel::Warn,
                    &format!(
                        "a watch of a place could not start, so the sweep keeps it current: {e}"
                    ),
                ),
            }
        }
        let index: Weak<Index> = self.me.clone();
        let id = place.id.clone();
        let events = tokio::spawn(async move {
            while let Some(first) = signals.recv().await {
                tokio::time::sleep(SETTLE).await;
                let mut lost = matches!(first, Signal::Lost);
                let mut paths: HashSet<PathBuf> = HashSet::new();
                if let Signal::Path(path) = first {
                    paths.insert(path);
                }
                while let Ok(more) = signals.try_recv() {
                    match more {
                        Signal::Path(path) => {
                            paths.insert(path);
                        }
                        Signal::Lost => lost = true,
                    }
                }
                let Some(index) = index.upgrade() else {
                    return;
                };
                if lost {
                    index.log.write(
                        "index",
                        LogLevel::Info,
                        "index: a watch lost events, so its place is walked again",
                    );
                    index.reconcile_lost(&id);
                    if let Some(place) = index.places.get(&id) {
                        index.arm(&place);
                    }
                    return;
                }
                for path in paths {
                    index.changed(path);
                }
            }
        });
        toolkit::locked(&self.watchers).insert(
            place.id.clone(),
            Armed {
                _watchers: watchers,
                events,
            },
        );
    }
}
