//! The index: one index of the places a person keeps on the device, for
//! every app to search, and a store of the documents apps put.
//!
//! A place is a folder the person added or an app that may read it asked
//! for, or the device, every fixed local drive (`places.json` is their
//! record). `files.db` is derived from the places: every file by its
//! name, folder, size and time; the words of the files the index reads,
//! as passages; and the meaning of each passage, as a vector from the
//! device's embedding model on a Hearthscale Server. `search.db` keeps the
//! documents apps put, which an app finds alone.
//!
//! Three queues do the work. The words queue walks the places and reads
//! each new or changed file in a child process, so words are searchable
//! within minutes; the meanings queue sends each passage without a vector
//! to the Server, so meanings follow; the pages queue has the device's
//! vision model read the pictures of pages with no text. All three wait
//! while a conversation's turn runs, while the device runs on its battery
//! and while it saves power. File events are hints: the
//! index also walks each place when its watch starts, after a lost event,
//! on a resume from sleep and every 30 minutes. A changed file is read
//! again only when its content's hash changed, and a new file with the
//! content of one that went takes over its passages as a rename.
//!
//! A search reads both stores and fuses their orders, filtered by what
//! its asker may read at that moment.

mod agent;
mod files;
mod matrix;
mod meanings;
mod passages;
mod places;
mod power;
mod puts;
mod routes;
mod rules;
mod scans;
mod search;
mod text;
mod walk;
mod watch;
mod words;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, RwLock, Weak};
use std::time::{Duration, Instant, SystemTime};

use contract::backend::IndexDocument;
use contract::index::{
    IndexMeanings, IndexPause, IndexPlace, IndexPlaceAdd, IndexPlaceKind, IndexPlaceStatus,
    IndexStatus, IndexSwitch, IndexUnread,
};
use models::Models;
use ports::{Log, LogLevel};
use tokio::sync::{Notify, mpsc};

use crate::files::FilesDb;
use crate::matrix::{Key, Matrix};
use crate::places::{Drives, Holder, Places, drives, roots_of};
use crate::puts::PutsDb;
use crate::rules::{Rules, comparable};
use crate::walk::Walk;

pub use routes::{routes, search_routes};
pub use search::{Asker, Query};

/// Whether an app may read a place on disk now.
pub type Reach = Arc<dyn Fn(&str, &Path) -> bool + Send + Sync>;
/// Whether an installed app names `index` among its uses; none for an app
/// that is not installed or whose manifest does not read now.
pub type Uses = Arc<dyn Fn(&str) -> Option<bool> + Send + Sync>;
/// Whether a conversation's turn runs now.
pub type Busy = Arc<dyn Fn() -> bool + Send + Sync>;
/// Tells the windows that the index changed.
pub type Emit = Arc<dyn Fn() + Send + Sync>;
/// Tells the platform that a place left the index, by its id.
pub type Gone = Arc<dyn Fn(&str) -> Result<(), String> + Send + Sync>;

/// How often the index walks every place.
const SWEEP: Duration = Duration::from_secs(30 * 60);
/// How often the index looks at the clock for a resume from sleep.
const TICK: Duration = Duration::from_secs(60);
/// How long a status answer serves before it is counted again.
const STATUS_AGE: Duration = Duration::from_millis(1500);
/// How long the index waits between two `index.changed` events.
const TELL_GAP: Duration = Duration::from_secs(2);
/// The least time between two whole walks of a place whose watch lost
/// events.
const LOST_GAP: Duration = Duration::from_secs(5 * 60);
/// How often a paused queue looks again.
const PAUSE_LOOK: Duration = Duration::from_secs(2);
/// Below this much memory the meanings are kept as bits.
const LOW_MEMORY: u64 = 10 << 30;

/// What the index opens with.
pub struct IndexOptions {
    pub data_root: PathBuf,
    pub models: Arc<Models>,
    pub log: Arc<dyn Log>,
    pub reach: Reach,
    pub uses: Uses,
    pub busy: Busy,
    pub emit: Emit,
    pub gone: Gone,
    pub deny_read: Vec<PathBuf>,
}

/// One piece of walking work.
enum Job {
    /// Every root of a place.
    Place(String),
    /// A folder and every folder below it.
    Deep(String, PathBuf),
    /// One folder's own files.
    List(String, PathBuf),
    /// A path that may be a folder that went.
    Lost(String, PathBuf),
}

/// What the index does now, for the status.
#[derive(Default)]
struct Live {
    scanning: HashSet<String>,
    /// When each place's last whole walk started.
    walked: HashMap<String, Instant>,
    /// The places whose whole walk after lost events waits for its gap.
    owed_walks: HashSet<String>,
    /// The places whose pages with no text the person asked to be read.
    scans_asked: HashSet<String>,
    reading: Option<String>,
    unavailable: Option<String>,
    embedder: Option<(String, String)>,
    switching: Option<IndexSwitch>,
    status: Option<(Instant, IndexStatus)>,
    told: Option<Instant>,
    owed: bool,
}

pub struct Index {
    files: FilesDb,
    puts: PutsDb,
    places: Places,
    /// The device's fixed drives, as the last sweep found them.
    drives: RwLock<Drives>,
    rules: Rules,
    matrix: RwLock<Option<Matrix>>,
    bits_only: bool,
    models: Arc<Models>,
    log: Arc<dyn Log>,
    reach: Reach,
    uses: Uses,
    busy: Busy,
    emit: Emit,
    gone: Gone,
    live: Mutex<Live>,
    jobs: mpsc::UnboundedSender<Job>,
    words: Notify,
    meanings: Notify,
    scans: Notify,
    watchers: Mutex<HashMap<String, watch::Armed>>,
    me: Weak<Index>,
}

impl Index {
    /// Opens the stores in the data root and starts the queues, the
    /// watches and the sweeps; the first walk of each place follows.
    pub fn open(options: IndexOptions) -> Result<Arc<Index>, String> {
        let files = FilesDb::open(&options.data_root.join("files.db"))?;
        let puts = PutsDb::open(&options.data_root.join("search.db"))?;
        let places = Places::load(options.data_root.join("places.json"))?;
        let memory = {
            let mut system = sysinfo::System::new();
            system.refresh_memory();
            system.total_memory()
        };
        let (jobs, queued) = mpsc::unbounded_channel();
        let index = Arc::new_cyclic(|me| Index {
            files,
            puts,
            places,
            drives: RwLock::new(drives()),
            rules: Rules::new(&options.deny_read),
            matrix: RwLock::new(None),
            bits_only: memory < LOW_MEMORY,
            models: options.models,
            log: options.log,
            reach: options.reach,
            uses: options.uses,
            busy: options.busy,
            emit: options.emit,
            gone: options.gone,
            live: Mutex::new(Live::default()),
            jobs,
            words: Notify::new(),
            meanings: Notify::new(),
            scans: Notify::new(),
            watchers: Mutex::new(HashMap::new()),
            me: me.clone(),
        });
        tokio::spawn(walks(index.me.clone(), queued));
        tokio::spawn(words::run(index.me.clone()));
        tokio::spawn(meanings::run(index.me.clone()));
        tokio::spawn(scans::run(index.me.clone()));
        tokio::spawn(sweeps(index.me.clone()));
        for place in index.places.list() {
            index.arm(&place);
            index.reconcile(&place.id);
        }
        Ok(index)
    }

    fn roots(&self, place: &IndexPlace) -> Vec<PathBuf> {
        roots_of(
            place,
            &self.drives.read().unwrap_or_else(|e| e.into_inner()),
        )
    }

    fn live(&self) -> MutexGuard<'_, Live> {
        toolkit::locked(&self.live)
    }

    fn warn(&self, message: &str) {
        self.log
            .write("index", LogLevel::Warn, &format!("index: {message}"));
    }

    /// Tells the windows that the index changed, at most once in two
    /// seconds; a change inside the gap is told at its end.
    fn changed_now(&self) {
        let wait = {
            let mut live = self.live();
            live.status = None;
            match live.told {
                Some(told) if told.elapsed() < TELL_GAP => {
                    if live.owed {
                        return;
                    }
                    live.owed = true;
                    Some(TELL_GAP - told.elapsed())
                }
                _ => {
                    live.told = Some(Instant::now());
                    None
                }
            }
        };
        match wait {
            None => (self.emit)(),
            Some(wait) => {
                let index = self.me.clone();
                tokio::spawn(async move {
                    tokio::time::sleep(wait).await;
                    if let Some(index) = index.upgrade() {
                        {
                            let mut live = index.live();
                            live.owed = false;
                            live.told = Some(Instant::now());
                            live.status = None;
                        }
                        (index.emit)();
                    }
                });
            }
        }
    }

    /// Why the queues wait now.
    fn paused(&self) -> Option<IndexPause> {
        if (self.busy)() {
            Some(IndexPause::Chat)
        } else {
            power::pause()
        }
    }

    /// Waits while the queues pause.
    async fn unpaused(&self) {
        let mut told = false;
        while self.paused().is_some() {
            if !told {
                self.changed_now();
                told = true;
            }
            tokio::time::sleep(PAUSE_LOOK).await;
        }
        if told {
            self.changed_now();
        }
    }

    fn matrix_remove(&self, keys: impl IntoIterator<Item = Key>) {
        let mut matrix = self.matrix.write().unwrap_or_else(|e| e.into_inner());
        if let Some(matrix) = matrix.as_mut() {
            for key in keys {
                matrix.remove(key);
            }
        }
    }

    // Places.

    pub fn places(&self) -> Vec<IndexPlace> {
        self.places.list()
    }

    /// Adds a place for the person: a folder, or the device.
    pub fn add_place(&self, add: &IndexPlaceAdd) -> Result<IndexPlace, String> {
        let path = match add {
            IndexPlaceAdd::Folder { path } => Some(self.folder_of(Path::new(path))?),
            IndexPlaceAdd::Device => None,
        };
        self.hold(path.as_deref(), Holder::Person)
    }

    /// The folder a person or an app names, as the index keeps it.
    fn folder_of(&self, path: &Path) -> Result<PathBuf, String> {
        if !path.is_absolute() {
            return Err(format!("{} is not an absolute path", path.display()));
        }
        let folder = dunce::canonicalize(path).map_err(|e| format!("{}: {e}", path.display()))?;
        if !folder.is_dir() {
            return Err(format!("{} is not a folder", folder.display()));
        }
        if self.rules.denied(&folder) {
            return Err(format!(
                "{} holds credentials or the data of a program, so it is never indexed",
                folder.display()
            ));
        }
        Ok(folder)
    }

    fn hold(&self, path: Option<&Path>, holder: Holder<'_>) -> Result<IndexPlace, String> {
        let (place, fresh) = self.places.hold(path, holder)?;
        if fresh {
            if let Some(path) = path
                && self.owner_of(path, Some(&place.id)).is_some()
            {
                self.files.hand_over(&path.to_string_lossy(), &place.id)?;
            }
            self.arm(&place);
            self.reconcile(&place.id);
            let index = self.me.clone();
            tokio::spawn(async move {
                let Some(index) = index.upgrade() else {
                    return;
                };
                if let Err(e) = index.models.install_index_models().await {
                    index.warn(&format!("the index's models could not be installed: {e}"));
                }
                index.meanings.notify_one();
            });
        }
        self.changed_now();
        Ok(place)
    }

    /// Removes a place whoever holds it; answers whether there was one.
    pub fn remove_place(&self, id: &str) -> Result<bool, String> {
        let Some(place) = self.places.remove(id)? else {
            return Ok(false);
        };
        self.place_gone(&place)?;
        Ok(true)
    }

    /// Lets the files of a place that went go, or hands them to the place
    /// around it, which walks them with its own rules, and tells the
    /// platform that the place went.
    fn place_gone(&self, place: &IndexPlace) -> Result<(), String> {
        toolkit::locked(&self.watchers).remove(&place.id);
        (self.gone)(&place.id)?;
        let outer = place
            .path
            .as_deref()
            .and_then(|path| self.owner_of(Path::new(path), None));
        match (outer, &place.path) {
            (Some((outer, _)), Some(path)) => {
                self.files.hand_over(path, &outer)?;
                self.queue(Job::Deep(outer, PathBuf::from(path)));
            }
            _ => {
                let lost = self.files.lose_place(&place.id)?;
                self.matrix_remove(lost.into_iter().map(Key::Passage));
                self.words.notify_one();
            }
        }
        self.changed_now();
        Ok(())
    }

    /// The deepest place a path lies in, other than one named, with that
    /// place's root above the path.
    fn owner_of(&self, path: &Path, other_than: Option<&str>) -> Option<(String, PathBuf)> {
        let at = comparable(path);
        let mut best: Option<(String, PathBuf, usize)> = None;
        for place in self.places.list() {
            if Some(place.id.as_str()) == other_than {
                continue;
            }
            for root in self.roots(&place) {
                let held = comparable(&root);
                if at.starts_with(&held)
                    && best
                        .as_ref()
                        .is_none_or(|(_, _, depth)| held.len() > *depth)
                {
                    best = Some((place.id.clone(), root, held.len()));
                }
            }
        }
        best.map(|(id, root, _)| (id, root))
    }

    // Apps.

    /// Holds a folder for an app that may read it, as the person's place
    /// is held.
    pub fn watch(&self, app: &str, at: &Path) -> Result<(), String> {
        if !(self.reach)(app, at) {
            return Err(format!("{} is not a place this app may read", at.display()));
        }
        let folder = self.folder_of(at)?;
        self.hold(Some(&folder), Holder::App(app)).map(|_| ())
    }

    /// Lets go of an app's hold of a folder; answers whether it held it.
    pub fn unwatch(&self, app: &str, at: &Path) -> Result<bool, String> {
        let folder = dunce::canonicalize(at).unwrap_or_else(|_| at.to_path_buf());
        let id = Places::id_of(&folder);
        let Some(place) = self.places.get(&id) else {
            return Ok(false);
        };
        if !place.apps.iter().any(|held| held == app) {
            return Ok(false);
        }
        if let Some(gone) = self.places.release(&id, app)? {
            self.place_gone(&gone)?;
        }
        self.changed_now();
        Ok(true)
    }

    /// Brings the index in line with the apps and their grants: an app
    /// whose manifest reads and no longer names the index loses its
    /// documents and its holds, and an app loses the hold of a place it may
    /// no longer read. An app whose manifest does not read now keeps both;
    /// its removal forgets them.
    pub fn refresh(&self) {
        match self.puts.apps() {
            Ok(apps) => {
                for app in apps.iter().filter(|app| (self.uses)(app) == Some(false)) {
                    self.forget(app);
                }
            }
            Err(e) => self.warn(&e),
        }
        for place in self.places.list() {
            for app in &place.apps {
                let reads = place
                    .path
                    .as_deref()
                    .is_some_and(|path| (self.reach)(app, Path::new(path)));
                if (self.uses)(app) != Some(false) && reads {
                    continue;
                }
                match self.places.release(&place.id, app) {
                    Ok(Some(gone)) => {
                        if let Err(e) = self.place_gone(&gone) {
                            self.warn(&e);
                        }
                    }
                    Ok(None) => {}
                    Err(e) => self.warn(&e),
                }
            }
        }
        self.changed_now();
    }

    /// The embedding model of the device may have changed.
    pub fn models_changed(&self) {
        self.meanings.notify_one();
        self.scans.notify_one();
    }

    /// Puts a document in place of what the app put under its source;
    /// answers the passages it holds. Its words are searchable at once,
    /// its meaning once the meanings queue reaches it.
    pub fn put(&self, app: &str, document: &IndexDocument) -> Result<usize, String> {
        let (count, replaced) = self.puts.put(app, document)?;
        self.matrix_remove(replaced.into_iter().map(Key::Chunk));
        self.meanings.notify_one();
        Ok(count)
    }

    /// Removes the document the app put under a source; answers whether
    /// there was one.
    pub fn remove(&self, app: &str, source: &str) -> Result<bool, String> {
        let (removed, chunks) = self.puts.remove(app, source)?;
        self.matrix_remove(chunks.into_iter().map(Key::Chunk));
        Ok(removed)
    }

    /// Removes every document of an app and lets go of its places.
    pub fn forget(&self, app: &str) {
        match self.puts.forget(app) {
            Ok(chunks) => self.matrix_remove(chunks.into_iter().map(Key::Chunk)),
            Err(e) => self.warn(&e),
        }
        for place in self.places.list() {
            if place.apps.iter().any(|held| held == app) {
                match self.places.release(&place.id, app) {
                    Ok(Some(gone)) => {
                        if let Err(e) = self.place_gone(&gone) {
                            self.warn(&e);
                        }
                    }
                    Ok(None) => {}
                    Err(e) => self.warn(&e),
                }
            }
        }
    }

    // Walking.

    fn queue(&self, job: Job) {
        let _ = self.jobs.send(job);
    }

    /// Walks every root of a place.
    fn reconcile(&self, id: &str) {
        self.queue(Job::Place(id.to_string()));
    }

    /// Walks a place whose watch lost events: at once, unless its last
    /// whole walk started less than five minutes ago; then once that gap
    /// has passed.
    fn reconcile_lost(&self, id: &str) {
        let wait = {
            let mut live = self.live();
            let since = live.walked.get(id).map(Instant::elapsed);
            match since.filter(|since| *since < LOST_GAP) {
                None => None,
                Some(_) if live.owed_walks.contains(id) => return,
                Some(since) => {
                    live.owed_walks.insert(id.to_string());
                    Some(LOST_GAP - since)
                }
            }
        };
        let Some(wait) = wait else {
            self.reconcile(id);
            return;
        };
        let index = self.me.clone();
        let id = id.to_string();
        tokio::spawn(async move {
            tokio::time::sleep(wait).await;
            if let Some(index) = index.upgrade() {
                index.live().owed_walks.remove(&id);
                index.reconcile(&id);
            }
        });
    }

    /// A path an event named: the folder that holds it is listed again, a
    /// folder walked, and a folder that went loses its files. A path whose
    /// names the rules leave out is passed over at once.
    fn changed(&self, path: PathBuf) {
        let Some((place, root)) = self.owner_of(&path, None) else {
            return;
        };
        let device = self
            .places
            .get(&place)
            .is_some_and(|held| held.kind == IndexPlaceKind::Device);
        let names: Vec<String> = path
            .strip_prefix(&root)
            .map(|below| {
                below
                    .iter()
                    .map(|name| name.to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        let left_out = names.iter().enumerate().any(|(at, name)| {
            self.rules.skips(name, at + 1 < names.len(), 0)
                || (device && self.rules.skips_on_device(&names[..=at]))
        });
        if left_out {
            return;
        }
        if path.is_dir() {
            self.queue(Job::Deep(place, path));
            return;
        }
        if let Some(parent) = path.parent() {
            self.queue(Job::List(place.clone(), parent.to_path_buf()));
        }
        if !path.exists() {
            self.queue(Job::Lost(place, path));
        }
    }

    /// Runs one walking job on a blocking thread.
    async fn walk(&self, job: Job) {
        let (place_id, targets) = match job {
            Job::Place(id) => {
                let Some(place) = self.places.get(&id) else {
                    return;
                };
                self.live().walked.insert(id.clone(), Instant::now());
                let roots = self.roots(&place);
                (id, roots.into_iter().map(|root| (root, true)).collect())
            }
            Job::Deep(id, path) => (id, vec![(path, true)]),
            Job::List(id, path) => (id, vec![(path, false)]),
            Job::Lost(id, path) => {
                let seen = stamp();
                let result = self
                    .files
                    .writer()
                    .transaction()
                    .map_err(|e| e.to_string())
                    .and_then(|tx| {
                        FilesDb::lose_unseen(&tx, &id, &path.to_string_lossy(), seen)?;
                        tx.commit().map_err(|e| e.to_string())
                    });
                if let Err(e) = result {
                    self.warn(&e);
                }
                self.words.notify_one();
                return;
            }
        };
        let Some(place) = self.places.get(&place_id) else {
            return;
        };
        self.live().scanning.insert(place_id.clone());
        self.changed_now();
        let device = place.kind == IndexPlaceKind::Device;
        let roots = self.roots(&place);
        let mounts = if device {
            self.drives
                .read()
                .unwrap_or_else(|e| e.into_inner())
                .mounts
                .clone()
        } else {
            Vec::new()
        };
        let deeper: HashSet<String> = self
            .places
            .list()
            .into_iter()
            .filter(|other| other.id != place.id)
            .filter_map(|other| other.path)
            .map(|path| comparable(Path::new(&path)))
            .filter(|path| {
                roots
                    .iter()
                    .any(|root| path.starts_with(&comparable(root)) && *path != comparable(root))
            })
            .collect();
        let mut waiting = 0;
        for (target, deep) in targets {
            let Some(root) = roots
                .iter()
                .find(|root| comparable(&target).starts_with(&comparable(root)))
                .cloned()
            else {
                continue;
            };
            let Some(index) = self.me.upgrade() else {
                return;
            };
            let place_id = place_id.clone();
            let deeper = deeper.clone();
            let mounts = mounts.clone();
            let walked = tokio::task::spawn_blocking(move || {
                let held = || index.places.get(&place_id).is_some();
                let stopped = || {
                    while index.paused().is_some() {
                        std::thread::sleep(PAUSE_LOOK);
                    }
                    !held()
                };
                let walk = Walk {
                    place: &place_id,
                    root: &root,
                    device,
                    rules: &index.rules,
                    deeper: &deeper,
                    mounts: &mounts,
                    stopped: &stopped,
                    held: &held,
                    seen: stamp(),
                };
                if walk.leaves_out(&target) {
                    return Ok(Some(0));
                }
                walk.run(&index.files, &target, deep)
            })
            .await;
            match walked {
                Ok(Ok(found)) => waiting += found.unwrap_or(0),
                Ok(Err(e)) => self.warn(&e),
                Err(e) => self.warn(&e.to_string()),
            }
        }
        self.live().scanning.remove(&place_id);
        if waiting > 0 {
            self.log.write(
                "index",
                LogLevel::Info,
                &format!("index: a walk found {waiting} files to read"),
            );
        }
        self.words.notify_one();
        self.changed_now();
    }

    // Status.

    pub fn status(&self) -> Result<IndexStatus, String> {
        if let Some((at, status)) = &self.live().status
            && at.elapsed() < STATUS_AGE
        {
            return Ok(status.clone());
        }
        let active = self.files.active()?;
        let counts = self.files.counts(active.as_deref())?;
        let status = {
            let live = self.live();
            IndexStatus {
                places: self
                    .places
                    .list()
                    .into_iter()
                    .map(|place| {
                        let counts = counts.get(&place.id).cloned().unwrap_or_default();
                        IndexPlaceStatus {
                            scanning: live.scanning.contains(&place.id),
                            place,
                            files: counts.files,
                            read: counts.read,
                            waiting: counts.waiting,
                            unread: counts.unread,
                            cloud: counts.cloud,
                            blank: counts.blank,
                            passages: counts.passages,
                            meanings: counts.meanings,
                        }
                    })
                    .collect(),
                reading: live.reading.clone(),
                paused: self.paused(),
                meanings: IndexMeanings {
                    model: live.embedder.as_ref().map(|(model, _)| model.clone()),
                    server: live.embedder.as_ref().map(|(_, server)| server.clone()),
                    unavailable: live.unavailable.clone(),
                    switching: live.switching.clone(),
                },
            }
        };
        self.live().status = Some((Instant::now(), status.clone()));
        Ok(status)
    }

    /// The files of a place the index could not read, or read in part.
    pub fn unread(&self, place: &str) -> Result<Option<Vec<IndexUnread>>, String> {
        const MOST: usize = 1000;
        if self.places.get(place).is_none() {
            return Ok(None);
        }
        Ok(Some(
            self.files
                .unread_of(place, MOST)?
                .into_iter()
                .map(|(path, reason)| IndexUnread { path, reason })
                .collect(),
        ))
    }
}

/// A walk's mark: the time it started, in milliseconds.
fn stamp() -> i64 {
    SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |since| since.as_millis() as i64)
}

/// Runs the walking jobs one at a time, the same job once.
async fn walks(index: Weak<Index>, mut queued: mpsc::UnboundedReceiver<Job>) {
    while let Some(first) = queued.recv().await {
        let mut jobs = vec![first];
        while let Ok(more) = queued.try_recv() {
            jobs.push(more);
        }
        let mut done: HashSet<(u8, String, PathBuf)> = HashSet::new();
        for job in jobs {
            let key = match &job {
                Job::Place(id) => (0, id.clone(), PathBuf::new()),
                Job::Deep(id, path) => (1, id.clone(), path.clone()),
                Job::List(id, path) => (2, id.clone(), path.clone()),
                Job::Lost(id, path) => (3, id.clone(), path.clone()),
            };
            if !done.insert(key) {
                continue;
            }
            let Some(index) = index.upgrade() else {
                return;
            };
            index.walk(job).await;
        }
    }
}

/// Walks every place every 30 minutes, and at once after the device
/// slept: a tick of the clock that came far later than asked for.
async fn sweeps(index: Weak<Index>) {
    let mut last_sweep = SystemTime::now();
    let mut last_tick = SystemTime::now();
    loop {
        tokio::time::sleep(TICK).await;
        let now = SystemTime::now();
        let slept = now
            .duration_since(last_tick)
            .is_ok_and(|gap| gap > TICK * 3);
        let due = now.duration_since(last_sweep).is_ok_and(|gap| gap >= SWEEP);
        last_tick = now;
        if !(slept || due) {
            continue;
        }
        last_sweep = now;
        let Some(index) = index.upgrade() else {
            return;
        };
        if let Ok(found) = tokio::task::spawn_blocking(drives).await {
            *index.drives.write().unwrap_or_else(|e| e.into_inner()) = found;
        }
        for place in index.places.list() {
            if slept {
                index.arm(&place);
            }
            index.reconcile(&place.id);
        }
    }
}
