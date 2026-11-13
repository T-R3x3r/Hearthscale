//! The watches of the shared index. A watch is on a folder or a file the
//! app may read, kept in `search.db`. It is armed while its app runs and
//! may read its place, rests while its app does not run, and goes with its
//! documents once the app may no longer read the place; the index checks
//! this at its start and at each change of a grant or an app. Armed, it
//! indexes every text file under its place that changed, or whose app's
//! embedding card changed, since it was last indexed, and removes the
//! documents of the files that are gone; then it does the same for each
//! path a change names once changes stand still for 300 ms. A file is
//! named by `file:<mount>/<path>`; names that start with a dot, links and
//! junctions are passed over, so nothing outside the place is read.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, UNIX_EPOCH};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use ports::CancellationToken;
use rusqlite::{OptionalExtension, params};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;

use crate::{Index, Standing, file_document, remove_under, text_of};

const SETTLE: Duration = Duration::from_millis(300);

/// A running watch; dropping it stops its work.
pub(crate) struct Armed {
    _watcher: RecommendedWatcher,
    cancel: CancellationToken,
    events: JoinHandle<()>,
}

impl Drop for Armed {
    fn drop(&mut self) {
        self.cancel.cancel();
        self.events.abort();
    }
}

/// Where a watch lies: the mount handle and the path inside it the app
/// named, and the place on disk they name.
#[derive(Clone)]
struct Place {
    app: String,
    root: String,
    path: String,
    at: PathBuf,
}

impl Place {
    /// The source of a file or folder at or under the place.
    fn source_of(&self, target: &Path) -> String {
        let below = target
            .strip_prefix(&self.at)
            .map(|rest| {
                rest.iter()
                    .map(|part| part.to_string_lossy().into_owned())
                    .collect::<Vec<_>>()
                    .join("/")
            })
            .unwrap_or_default();
        let inside: Vec<&str> = [self.path.as_str(), below.as_str()]
            .into_iter()
            .filter(|part| !part.is_empty())
            .collect();
        if inside.is_empty() {
            format!("file:{}", self.root)
        } else {
            format!("file:{}/{}", self.root, inside.join("/"))
        }
    }

    /// Whether a path under the place has a name that starts with a dot.
    fn hidden(&self, target: &Path) -> bool {
        target.strip_prefix(&self.at).is_ok_and(|rest| {
            rest.iter()
                .any(|part| part.to_string_lossy().starts_with('.'))
        })
    }
}

impl Index {
    /// Watches a place the app may read, under the mount handle and path
    /// the app named it by.
    pub fn watch(&self, app: &str, root: &str, path: &str, at: &Path) -> Result<(), String> {
        if !(self.reach)(app, at) {
            return Err(format!("{} is not a place this app may read", at.display()));
        }
        self.db()
            .execute(
                "INSERT OR REPLACE INTO watches (app, root, path, place) VALUES (?1, ?2, ?3, ?4)",
                params![app, root, path, at.to_string_lossy()],
            )
            .map_err(|e| e.to_string())?;
        self.arm(Place {
            app: app.into(),
            root: root.into(),
            path: path.into(),
            at: at.to_path_buf(),
        })
    }

    /// Stops a watch and removes the documents it indexed; answers whether
    /// there was one.
    pub fn unwatch(&self, app: &str, at: &Path) -> Result<bool, String> {
        self.watching().remove(&(app.to_string(), at.to_path_buf()));
        let mut db = self.db();
        let tx = db.transaction().map_err(|e| e.to_string())?;
        let place = at.to_string_lossy();
        let held: Option<(String, String)> = tx
            .query_row(
                "SELECT root, path FROM watches WHERE app = ?1 AND place = ?2",
                params![app, place],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some((root, path)) = held else {
            return Ok(false);
        };
        let watched = Place {
            app: app.into(),
            root,
            path,
            at: at.to_path_buf(),
        };
        remove_under(&tx, app, &watched.source_of(at))?;
        tx.execute(
            "DELETE FROM watches WHERE app = ?1 AND place = ?2",
            params![app, place],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(true)
    }

    /// Brings the index in line with the apps and their grants: the
    /// documents and watches of an app that no longer stands for the index
    /// go; a watch on a place its app may no longer read goes with its
    /// documents; the watches of an app that does not run rest; and every
    /// other kept watch is armed.
    pub fn refresh(&self) {
        self.forget_gone();
        for place in self.kept() {
            let key = (place.app.clone(), place.at.clone());
            let done = if !(self.reach)(&place.app, &place.at) {
                self.unwatch(&place.app, &place.at).map(|_| ())
            } else if !matches!((self.stand)(&place.app), Standing::Runs) {
                self.watching().remove(&key);
                Ok(())
            } else if self.watching().contains_key(&key) {
                Ok(())
            } else {
                self.arm(place.clone())
            };
            if let Err(e) = done {
                self.warn(&place.app, &format!("{}: {e}", place.at.display()));
            }
        }
    }

    /// Indexes the watched places again of each app whose embedding card
    /// is now another one, so their passages carry its vectors. An app with
    /// no card has none noted, so the card's return is a change too.
    pub fn models_changed(&self) {
        let apps: HashSet<String> = self.watching().keys().map(|(app, _)| app.clone()).collect();
        for app in apps {
            let Some(card) = self
                .models
                .embedder()
                .ok()
                .map(|embedder| embedder.identity)
            else {
                self.cards().remove(&app);
                continue;
            };
            if self.cards().get(&app) == Some(&card) {
                continue;
            }
            self.cards().insert(app.clone(), card);
            let places: Vec<Place> = self
                .kept()
                .into_iter()
                .filter(|place| place.app == app)
                .collect();
            for place in places {
                self.watching()
                    .remove(&(place.app.clone(), place.at.clone()));
                if let Err(e) = self.arm(place.clone()) {
                    self.warn(&place.app, &format!("{}: {e}", place.at.display()));
                }
            }
        }
    }

    /// The watches `search.db` keeps.
    fn kept(&self) -> Vec<Place> {
        let db = self.db();
        let statement = db.prepare("SELECT app, root, path, place FROM watches");
        let Ok(mut statement) = statement else {
            return Vec::new();
        };
        let rows = statement.query_map([], |row| {
            Ok(Place {
                app: row.get(0)?,
                root: row.get(1)?,
                path: row.get(2)?,
                at: PathBuf::from(row.get::<_, String>(3)?),
            })
        });
        match rows {
            Ok(rows) => rows.flatten().collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Arms a watch: its first walk brings the place in line with the
    /// app's embedding card, which the index notes for the app.
    fn arm(&self, place: Place) -> Result<(), String> {
        if let Some(card) = self
            .models
            .embedder()
            .ok()
            .map(|embedder| embedder.identity)
        {
            self.cards().insert(place.app.clone(), card);
        }
        let (sender, mut changed) = mpsc::unbounded_channel::<PathBuf>();
        let mut watcher =
            notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
                if let Ok(event) = event
                    && !matches!(event.kind, EventKind::Access(_))
                {
                    for path in event.paths {
                        let _ = sender.send(path);
                    }
                }
            })
            .map_err(|e| e.to_string())?;
        let mode = if place.at.is_dir() {
            RecursiveMode::Recursive
        } else {
            RecursiveMode::NonRecursive
        };
        watcher
            .watch(&place.at, mode)
            .map_err(|e| format!("{}: {e}", place.at.display()))?;
        let cancel = CancellationToken::new();
        let index = self.me.clone();
        let held = place.clone();
        let stop = cancel.clone();
        let events = tokio::spawn(async move {
            let Some(first) = index.upgrade() else {
                return;
            };
            first.reconcile(&held, &held.at, &stop).await;
            drop(first);
            while let Some(path) = changed.recv().await {
                let mut paths = HashSet::from([path]);
                tokio::time::sleep(SETTLE).await;
                while let Ok(more) = changed.try_recv() {
                    paths.insert(more);
                }
                let Some(index) = index.upgrade() else {
                    return;
                };
                for path in paths {
                    if !held.hidden(&path) {
                        index.reconcile(&held, &path, &stop).await;
                    }
                }
            }
        });
        let key = (place.app.clone(), place.at.clone());
        self.watching().insert(
            key,
            Armed {
                _watcher: watcher,
                cancel,
                events,
            },
        );
        Ok(())
    }

    /// Brings the documents of a path under a watch in line with the disk:
    /// a file indexed again when it changed, a folder walked, and the
    /// documents of what is gone removed.
    async fn reconcile(&self, place: &Place, target: &Path, cancel: &CancellationToken) {
        let source = place.source_of(target);
        let walked = {
            let target = target.to_path_buf();
            let place = place.clone();
            tokio::task::spawn_blocking(move || files_under(&place, &target)).await
        };
        let Ok(files) = walked else {
            return;
        };
        let mut found = HashSet::new();
        for file in files {
            if cancel.is_cancelled() {
                return;
            }
            let named = place.source_of(&file);
            if let Err(e) = self.index_file(&place.app, &named, &file, cancel).await {
                self.warn(&place.app, &format!("{}: {e}", file.display()));
            }
            found.insert(named);
        }
        if let Err(e) = self.remove_missing(&place.app, &source, &found) {
            self.warn(&place.app, &e);
        }
    }

    /// Indexes one file again when its size, its last change or the
    /// app's embedding card differ from what its document was stamped
    /// with. While no embedding card answers, as while the Server is
    /// stopped, a file that did not change keeps its passages and their
    /// vectors.
    async fn index_file(
        &self,
        app: &str,
        source: &str,
        file: &Path,
        cancel: &CancellationToken,
    ) -> Result<(), String> {
        let card = self
            .models
            .embedder()
            .ok()
            .map(|embedder| embedder.identity);
        let on_disk = stamp_of(file);
        let stamp = on_disk
            .as_ref()
            .map(|stamp| format!("{stamp}:{}", card.as_deref().unwrap_or_default()));
        let held: Option<String> = self
            .db()
            .query_row(
                "SELECT stamp FROM documents WHERE app = ?1 AND source = ?2",
                params![app, source],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .flatten();
        let unchanged = match (&on_disk, &held) {
            (Some(now), Some(held)) if card.is_none() => held
                .strip_prefix(now.as_str())
                .is_some_and(|rest| rest.starts_with(':')),
            (Some(_), Some(held)) => stamp.as_ref() == Some(held),
            _ => false,
        };
        if unchanged {
            return Ok(());
        }
        match text_of(file) {
            Some(text) => self
                .store(
                    app,
                    &file_document(source.into(), file, text),
                    stamp,
                    cancel,
                )
                .await
                .map(|_| ()),
            None => self.remove(app, source).map(|_| ()),
        }
    }

    /// Removes the documents at or under a source that are not among the
    /// sources found.
    fn remove_missing(
        &self,
        app: &str,
        source: &str,
        found: &HashSet<String>,
    ) -> Result<(), String> {
        let held: Vec<String> = {
            let db = self.db();
            let mut statement = db
                .prepare(
                    "SELECT source FROM documents WHERE app = ?1
                     AND (source = ?2 OR substr(source, 1, length(?3)) = ?3)",
                )
                .map_err(|e| e.to_string())?;
            let rows = statement
                .query_map(params![app, source, format!("{source}/")], |row| row.get(0))
                .map_err(|e| e.to_string())?;
            rows.collect::<Result<_, _>>().map_err(|e| e.to_string())?
        };
        for gone in held.iter().filter(|s| !found.contains(*s)) {
            self.remove(app, gone)?;
        }
        Ok(())
    }
}

/// The files at or under a path inside the place, passing over names that
/// start with a dot, links and junctions; a path whose real place lies
/// outside the watched place has none.
fn files_under(place: &Place, target: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    if !toolkit::paths::is_within(target, &place.at) {
        return files;
    }
    let mut folders = vec![target.to_path_buf()];
    while let Some(folder) = folders.pop() {
        if place.hidden(&folder) {
            continue;
        }
        let Ok(meta) = std::fs::symlink_metadata(&folder) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_file() {
            files.push(folder);
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&folder) else {
            continue;
        };
        for entry in entries.flatten() {
            if !entry.file_name().to_string_lossy().starts_with('.') {
                folders.push(entry.path());
            }
        }
    }
    files
}

/// A file's size and last change, which with the embedding card tell
/// whether it must be indexed again.
fn stamp_of(file: &Path) -> Option<String> {
    let meta = std::fs::metadata(file).ok()?;
    let changed = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(format!("{}:{}", meta.len(), changed.as_nanos()))
}
