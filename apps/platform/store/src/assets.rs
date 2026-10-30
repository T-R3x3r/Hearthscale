//! The content-addressed asset store: bytes under
//! `<data>/assets/<xx>/<sha256>`, fanned out by the hash's first two
//! characters, and the authoritative registry `<data>/assets.db` beside
//! them, with one reference per owner. The core is the sole writer.
//! Publication writes bytes to a partial file, hashes, fsyncs, renames into
//! place, and commits the row and the first reference in one transaction
//! before it answers. Bytes that arrive in parts, such as an upload's, go
//! to the partial file as they come, hashed on the way, once the room for
//! the length their sender states is there, counted in flight while they
//! come, so uploads at once share the room. Cleanup runs at boot and after
//! every release, serialised with publication. Missing bytes for a
//! referenced asset are a storage error, never grounds for a sweep.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read as _, Write as _};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use contract::asset::{Asset, AssetOwner, AssetOwnerKind, AssetReference};
use rusqlite::{Connection, OptionalExtension, params};
use sha2::{Digest, Sha256};
use toolkit::ids::hex;

use crate::disk::{STORAGE_FLOOR_BYTES, free_bytes};
use crate::sessions::SessionStore;
use crate::{Error, Result};
use toolkit::ids::random_hex;

const FORMAT: i64 = 1;

/// One owner, a session or an app, holds at most this share of the room
/// the assets have: what they hold and the free space of their volume
/// above the floor.
const OWNER_SHARE: u64 = 4;

/// A partial file older than this belongs to no publication in progress.
const PARTIAL_AGE: Duration = Duration::from_secs(3600);

const SCHEMA: &str = "
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER) STRICT;
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  bytes INTEGER NOT NULL,
  media_type TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS asset_refs (
  asset_id TEXT NOT NULL REFERENCES assets (id),
  owner_kind TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  name TEXT,
  PRIMARY KEY (asset_id, owner_kind, owner_id)
) STRICT;
CREATE INDEX IF NOT EXISTS asset_refs_owner ON asset_refs (owner_kind, owner_id);
";

fn is_sha256(id: &str) -> bool {
    id.len() == 64 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// The id an asset of these bytes has: their SHA-256, in hex.
pub fn id_of(data: &[u8]) -> String {
    hex(&Sha256::digest(data))
}

/// Whether a folder name is one of the asset store's shards.
pub fn is_shard(name: &str) -> bool {
    name.len() == 2 && name.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn owner_kind(word: String) -> rusqlite::Result<AssetOwnerKind> {
    match word.as_str() {
        "app" => Ok(AssetOwnerKind::App),
        "session" => Ok(AssetOwnerKind::Session),
        _ => Err(rusqlite::Error::InvalidColumnType(
            0,
            format!("owner_kind {word}"),
            rusqlite::types::Type::Text,
        )),
    }
}

pub struct AssetStore {
    dir: PathBuf,
    /// Publication and cleanup, one after another; absent once closed.
    db: Mutex<Option<Connection>>,
    /// The assets arriving now, always taken before `db` where both are.
    flight: Arc<Mutex<InFlight>>,
}

/// The assets arriving now: the bytes still to come of all of them, which
/// the free disk does not show yet, and the bytes each owner's arriving
/// assets will hold, which its share does not count yet.
#[derive(Default)]
struct InFlight {
    left: u64,
    owners: HashMap<(&'static str, String), u64>,
}

fn lock_flight(flight: &Mutex<InFlight>) -> MutexGuard<'_, InFlight> {
    flight.lock().unwrap_or_else(|e| e.into_inner())
}

/// An owner as the bytes in flight are counted by.
fn key_of(owner: &AssetOwner) -> (&'static str, String) {
    (owner.kind.as_str(), owner.id.clone())
}

impl AssetStore {
    pub fn open(data_root: &Path) -> Result<AssetStore> {
        let db = Connection::open(data_root.join("assets.db"))?;
        db.execute_batch(SCHEMA)?;
        let format: Option<i64> = db
            .query_row("SELECT value FROM meta WHERE key = 'format'", [], |r| {
                r.get(0)
            })
            .optional()?;
        match format {
            None => {
                db.execute(
                    "INSERT INTO meta (key, value) VALUES ('format', ?)",
                    [FORMAT],
                )?;
            }
            Some(value) if value != FORMAT => {
                return Err(Error::Message(format!(
                    "assets.db is format {value}; this daemon reads format {FORMAT}"
                )));
            }
            Some(_) => {}
        }
        Ok(AssetStore {
            dir: data_root.join("assets"),
            db: Mutex::new(Some(db)),
            flight: Arc::default(),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Option<Connection>> {
        self.db.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn with_db<T>(&self, run: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
        let mut guard = self.lock();
        let db = guard
            .as_mut()
            .ok_or_else(|| Error::Message("the asset store is closed".into()))?;
        run(db)
    }

    pub fn init(&self) -> Result<()> {
        fs::create_dir_all(self.dir.join(".partial"))?;
        self.with_db(|db| self.sweep(db))
    }

    /// The path of an asset's bytes.
    pub fn path(&self, id: &str) -> PathBuf {
        self.dir.join(&id[..2.min(id.len())]).join(id)
    }

    /// Every asset the registry holds, for the person-run check.
    pub fn all(&self) -> Result<Vec<Asset>> {
        self.with_db(|db| {
            let ids: Vec<String> = db
                .prepare("SELECT id FROM assets")?
                .query_map([], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            let mut all = Vec::with_capacity(ids.len());
            for id in ids {
                all.extend(asset(db, &id)?);
            }
            Ok(all)
        })
    }

    pub fn get(&self, id: &str) -> Result<Option<Asset>> {
        self.with_db(|db| asset(db, id))
    }

    /// The bytes of the assets an owner holds.
    pub fn held_by(&self, owner: &AssetOwner) -> Result<u64> {
        self.with_db(|db| owner_bytes(db, owner))
    }

    /// Whether an owner holds a reference to the asset.
    pub fn held(&self, id: &str, owner: &AssetOwner) -> Result<bool> {
        self.with_db(|db| held(db, id, owner))
    }

    /// Publishes bytes for an owner. Answers the asset, or refuses in words
    /// when the volume would fall under its floor or the owner would hold
    /// more than its share of the assets' room. Bytes already held are not
    /// written twice; the owner's reference is added.
    pub fn publish(
        &self,
        data: &[u8],
        media_type: &str,
        owner: &AssetOwner,
        name: Option<&str>,
    ) -> Result<Asset> {
        let flight = lock_flight(&self.flight);
        self.with_db(|db| {
            let id = id_of(data);
            let known = self.admit(db, &flight, &id, data.len() as u64, owner, false)?;
            if !known {
                let partial = self.dir.join(".partial").join(random_hex(8));
                let mut file = File::create(&partial)?;
                file.write_all(data)?;
                file.sync_all()?;
                drop(file);
                fs::create_dir_all(self.dir.join(&id[..2]))?;
                fs::rename(&partial, self.path(&id))?;
            }
            refer(db, &id, data.len() as u64, media_type, owner, name, known)
        })
    }

    /// Publishes the bytes of a file on the store's volume for an owner,
    /// as [`AssetStore::publish`] does, and moves the file into the store;
    /// the file is gone after, also when the publication is refused.
    pub fn publish_file(
        &self,
        file: &Path,
        media_type: &str,
        owner: &AssetOwner,
        name: Option<&str>,
    ) -> Result<Asset> {
        let flight = lock_flight(&self.flight);
        let published = self.with_db(|db| {
            let mut hash = Sha256::new();
            let mut read = File::open(file)?;
            let mut buffer = vec![0u8; 1 << 16];
            let mut size = 0u64;
            loop {
                let n = read.read(&mut buffer)?;
                if n == 0 {
                    break;
                }
                hash.update(&buffer[..n]);
                size += n as u64;
            }
            drop(read);
            let id = hex(&hash.finalize());
            let known = self.admit(db, &flight, &id, size, owner, true)?;
            if !known {
                fs::OpenOptions::new().write(true).open(file)?.sync_all()?;
                fs::create_dir_all(self.dir.join(&id[..2]))?;
                fs::rename(file, self.path(&id))?;
            }
            refer(db, &id, size, media_type, owner, name, known)
        });
        drop(flight);
        if file.exists() {
            let _ = fs::remove_file(file);
        }
        published
    }

    /// Adds an owner's reference to an asset the store holds, under a
    /// name, refused as a publication is when the owner would hold more
    /// than its share.
    pub fn share(&self, id: &str, owner: &AssetOwner, name: Option<&str>) -> Result<Asset> {
        let flight = lock_flight(&self.flight);
        self.with_db(|db| {
            let Some(held) = asset(db, id)? else {
                return Err(Error::Message(format!("there is no asset {id}")));
            };
            self.admit(db, &flight, id, held.bytes, owner, false)?;
            refer(db, id, held.bytes, &held.media_type, owner, name, true)
        })
    }

    /// Whether bytes of `size` with this id may be published for an owner:
    /// refused when bytes not on the volume yet would take it under its
    /// floor, or the owner would hold more than its share; answers whether
    /// the store holds them already. `written` says the bytes lie on the
    /// volume already.
    fn admit(
        &self,
        db: &Connection,
        flight: &InFlight,
        id: &str,
        size: u64,
        owner: &AssetOwner,
        written: bool,
    ) -> Result<bool> {
        let known = asset(db, id)?.is_some();
        let counted = if known && held(db, id, owner)? {
            0
        } else {
            size
        };
        let new = if known || written { 0 } else { size };
        self.fits(db, flight, new, counted, owner)?;
        Ok(known)
    }

    /// Refuses in words `new` bytes the volume would not hold above its
    /// floor beside the bytes still to arrive, or `counted` more bytes of
    /// the owner's, beside its assets arriving, past its share of the room
    /// the assets have.
    fn fits(
        &self,
        db: &Connection,
        flight: &InFlight,
        new: u64,
        counted: u64,
        owner: &AssetOwner,
    ) -> Result<()> {
        let free = free_bytes(&self.dir)
            .saturating_sub(STORAGE_FLOOR_BYTES)
            .saturating_sub(flight.left);
        if new > free {
            return Err(Error::Message(format!(
                "the disk has room for {} MB more",
                free / 1024 / 1024
            )));
        }
        let share = total_bytes(db)?.saturating_add(free) / OWNER_SHARE;
        let arriving = flight.owners.get(&key_of(owner)).copied().unwrap_or(0);
        if owner_bytes(db, owner)? + arriving + counted > share {
            return Err(Error::Message(format!(
                "the {}'s assets would take more than {} MB, a quarter of the room the disk leaves them",
                owner.kind.as_str(),
                share / 1024 / 1024
            )));
        }
        Ok(())
    }

    /// Starts a new asset of `size` bytes for an owner, which arrive in
    /// parts; refused in words, before any of them, where the volume or
    /// the owner's share has no room for them.
    pub fn arrive(&self, size: u64, owner: &AssetOwner) -> Result<Arriving> {
        let mut flight = lock_flight(&self.flight);
        self.with_db(|db| self.fits(db, &flight, size, size, owner))?;
        let path = self.dir.join(".partial").join(random_hex(8));
        let file = File::create(&path)?;
        flight.left += size;
        *flight.owners.entry(key_of(owner)).or_default() += size;
        Ok(Arriving {
            file: Some(file),
            path,
            hash: Sha256::new(),
            length: size,
            left: size,
            flight: self.flight.clone(),
            owner: key_of(owner),
            counted: true,
        })
    }

    /// Publishes an asset whose stated bytes have all arrived, for an
    /// owner, as [`AssetStore::publish`] does.
    pub fn publish_arrived(
        &self,
        mut arrived: Arriving,
        media_type: &str,
        owner: &AssetOwner,
        name: Option<&str>,
    ) -> Result<Asset> {
        if arrived.left > 0 {
            return Err(Error::Message(format!(
                "the upload ended after {} of the {} bytes it stated",
                arrived.length - arrived.left,
                arrived.length
            )));
        }
        if let Some(file) = arrived.file.take() {
            file.sync_all()?;
        }
        let id = hex(&std::mem::take(&mut arrived.hash).finalize());
        // Its bytes lie on the volume now, and its owner's share counts
        // them from here as an asset of the owner's.
        arrived.uncount();
        let flight = lock_flight(&self.flight);
        self.with_db(|db| {
            let known = self.admit(db, &flight, &id, arrived.length, owner, true)?;
            if !known {
                fs::create_dir_all(self.dir.join(&id[..2]))?;
                fs::rename(&arrived.path, self.path(&id))?;
            }
            refer(db, &id, arrived.length, media_type, owner, name, known)
        })
    }

    /// Drops one owner's reference; the bytes go when none is left.
    pub fn release(&self, id: &str, owner: &AssetOwner) -> Result<()> {
        self.with_db(|db| {
            db.execute(
                "DELETE FROM asset_refs WHERE asset_id = ? AND owner_kind = ? AND owner_id = ?",
                params![id, owner.kind.as_str(), owner.id],
            )?;
            self.sweep(db)
        })
    }

    /// Drops every reference an owner held.
    pub fn release_all(&self, owner: &AssetOwner) -> Result<()> {
        self.with_db(|db| {
            db.execute(
                "DELETE FROM asset_refs WHERE owner_kind = ? AND owner_id = ?",
                params![owner.kind.as_str(), owner.id],
            )?;
            self.sweep(db)
        })
    }

    /// Unlinks the bytes of every asset without a reference, then its row,
    /// and removes a file no row names.
    fn sweep(&self, db: &Connection) -> Result<()> {
        let orphans: Vec<String> = db
            .prepare(
                "SELECT id FROM assets WHERE NOT EXISTS (SELECT 1 FROM asset_refs WHERE asset_id = assets.id)",
            )?
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        for id in orphans {
            remove_if_present(&self.path(&id))?;
            db.execute("DELETE FROM assets WHERE id = ?", [&id])?;
        }
        for shard in fs::read_dir(&self.dir)? {
            let shard = shard?;
            let shard_name = shard.file_name().to_string_lossy().into_owned();
            if !is_shard(&shard_name) {
                continue;
            }
            for file in fs::read_dir(shard.path())? {
                let file = file?;
                let name = file.file_name().to_string_lossy().into_owned();
                if !is_sha256(&name) || asset(db, &name)?.is_some() {
                    continue;
                }
                remove_if_present(&file.path())?;
            }
        }
        for file in fs::read_dir(self.dir.join(".partial"))? {
            let file = file?;
            let age = SystemTime::now()
                .duration_since(file.metadata()?.modified()?)
                .unwrap_or_default();
            if age > PARTIAL_AGE {
                remove_if_present(&file.path())?;
            }
        }
        Ok(())
    }

    pub fn close(&self) {
        *self.lock() = None;
    }
}

/// A new asset's bytes as they arrive: a partial file on the store's
/// volume, the hash of what came, and the length its sender stated, which
/// the bytes may not pass and which the store counts in flight. The file
/// and the count go with it unless it is published.
pub struct Arriving {
    file: Option<File>,
    path: PathBuf,
    hash: Sha256,
    length: u64,
    left: u64,
    flight: Arc<Mutex<InFlight>>,
    owner: (&'static str, String),
    /// Whether the store still counts it in flight.
    counted: bool,
}

impl Arriving {
    /// Takes the next bytes; bytes past the stated length are refused.
    pub fn write(&mut self, bytes: &[u8]) -> Result<()> {
        let count = bytes.len() as u64;
        if count > self.left {
            return Err(Error::Message(format!(
                "the upload holds more than the {} bytes it stated",
                self.length
            )));
        }
        let file = self
            .file
            .as_mut()
            .ok_or_else(|| Error::Message("the upload has ended".into()))?;
        file.write_all(bytes)?;
        self.hash.update(bytes);
        self.left -= count;
        if self.counted {
            lock_flight(&self.flight).left -= count;
        }
        Ok(())
    }

    /// Takes it off the bytes in flight.
    fn uncount(&mut self) {
        if !std::mem::take(&mut self.counted) {
            return;
        }
        let mut flight = lock_flight(&self.flight);
        flight.left -= self.left;
        if let Some(held) = flight.owners.get_mut(&self.owner) {
            *held -= self.length;
            if *held == 0 {
                flight.owners.remove(&self.owner);
            }
        }
    }
}

impl Drop for Arriving {
    fn drop(&mut self) {
        self.uncount();
        self.file = None;
        let _ = remove_if_present(&self.path);
    }
}

/// Commits an asset whose bytes are in place, unless the store `known`
/// holds it, and the owner's reference to it, in one transaction.
fn refer(
    db: &mut Connection,
    id: &str,
    size: u64,
    media_type: &str,
    owner: &AssetOwner,
    name: Option<&str>,
    known: bool,
) -> Result<Asset> {
    let tx = db.transaction()?;
    if !known {
        tx.execute(
            "INSERT INTO assets (id, bytes, media_type) VALUES (?, ?, ?)",
            params![id, size as i64, media_type],
        )?;
    }
    tx.execute(
        "INSERT OR REPLACE INTO asset_refs (asset_id, owner_kind, owner_id, name) VALUES (?, ?, ?, ?)",
        params![id, owner.kind.as_str(), owner.id, name],
    )?;
    tx.commit()?;
    asset(db, id)?.ok_or_else(|| Error::Message(format!("asset {id} was not kept")))
}

fn remove_if_present(path: &Path) -> Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

fn asset(db: &Connection, id: &str) -> Result<Option<Asset>> {
    if !is_sha256(id) {
        return Ok(None);
    }
    let row: Option<(String, i64, String)> = db
        .query_row(
            "SELECT id, bytes, media_type FROM assets WHERE id = ?",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((id, bytes, media_type)) = row else {
        return Ok(None);
    };
    let references = db
        .prepare("SELECT owner_kind, owner_id, name FROM asset_refs WHERE asset_id = ?")?
        .query_map([&id], |r| {
            Ok(AssetReference {
                owner: AssetOwner {
                    kind: owner_kind(r.get(0)?)?,
                    id: r.get(1)?,
                },
                name: r.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Some(Asset {
        id,
        bytes: bytes as u64,
        media_type,
        references,
    }))
}

fn held(db: &Connection, id: &str, owner: &AssetOwner) -> Result<bool> {
    Ok(db
        .query_row(
            "SELECT 1 FROM asset_refs WHERE asset_id = ? AND owner_kind = ? AND owner_id = ?",
            params![id, owner.kind.as_str(), owner.id],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

/// The bytes an owner's references hold, counted once per owner.
fn owner_bytes(db: &Connection, owner: &AssetOwner) -> Result<u64> {
    let total: i64 = db.query_row(
        "SELECT COALESCE(SUM(a.bytes), 0) FROM asset_refs r JOIN assets a ON a.id = r.asset_id
         WHERE r.owner_kind = ? AND r.owner_id = ?",
        params![owner.kind.as_str(), owner.id],
        |r| r.get(0),
    )?;
    Ok(total as u64)
}

fn total_bytes(db: &Connection) -> Result<u64> {
    let total: i64 = db.query_row("SELECT COALESCE(SUM(bytes), 0) FROM assets", [], |r| {
        r.get(0)
    })?;
    Ok(total as u64)
}

/// Whether an app, or one of its own sessions, holds an asset: a helper's
/// and an archived one's count.
pub fn app_holds(assets: &AssetStore, sessions: &SessionStore, app: &str, id: &str) -> bool {
    let Ok(Some(asset)) = assets.get(id) else {
        return false;
    };
    asset.references.iter().any(|r| match r.owner.kind {
        AssetOwnerKind::App => r.owner.id == app,
        AssetOwnerKind::Session => sessions
            .summary(&r.owner.id)
            .ok()
            .flatten()
            .is_some_and(|s| s.app == app),
    })
}
