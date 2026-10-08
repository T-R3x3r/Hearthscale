// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! The kept grants: every account ACE a holder asked for, refcounted
//! so the LAST holder of a `(sid, path, kind)` drops its ACE.
//!
//! A holder is a name the caller chooses, such as the folders one app
//! or one conversation reaches. [`Locked::converge`] brings one
//! holder's rows to exactly the set it asks for; [`Locked::forget`]
//! releases holders. Grants stay on disk between runs and across
//! restarts, so a run whose holders already hold their sets writes no
//! ACL ([`holder_current`]).
//!
//! The DB (`%LOCALAPPDATA%\hearthscale\sandbox\state.db`) is per-user:
//! its rows DRIVE ACL mutations on the owning user's files, so its
//! directory is stamped real-user-only on every open.
//!
//! ## Disk follows the rows
//!
//! Every change routes through [`recompose_at`], which converges the
//! account's on-disk ACEs on one path to exactly its `working_aces`
//! rows. A row is written before the disk (`done = 0`) and marked
//! `done = 1` after; a row being revoked keeps an empty mask until its
//! ACE is gone. A walk cut off halfway (a first grant on a large tree
//! takes minutes) therefore leaves rows the next lock holder finishes
//! ([`Locked::finish_pending`]), never an ACE nobody knows about.
//!
//! ## Locking
//!
//! Every change, the set-up of a new DB included, runs under an
//! exclusive file lock on `.acl-init.lock` beside the DB (a file
//! lock, not a named mutex: a sandbox child could squat a well-known
//! named object, while the lock file lives in a directory the account
//! is denied, and the kernel drops the lock when its holder dies). The
//! lock is waited for without a deadline, because the walk of a large
//! tree runs under it.

use anyhow::{Context, Result, anyhow, bail};
use rusqlite::{Connection, OptionalExtension, params};
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use windows::Win32::Foundation::HANDLE;

use crate::acl::{self, SbAce};
use crate::path_id::{self, FileId};

const SCHEMA_VERSION: i64 = 2;

const SCHEMA_SQL: &str = r#"
-- One row per holder. `request` is the canonical request last
-- converged in full; it is empty while a converge is under way.
CREATE TABLE IF NOT EXISTS holders (
  name    TEXT PRIMARY KEY,
  request TEXT NOT NULL
);
-- What is on disk, per (sid, path, kind). `mask` is the MAX of the
-- holders' want_mask, or empty while the ACE is being revoked; `done`
-- is 1 once the disk carries `mask`.
CREATE TABLE IF NOT EXISTS working_aces (
  sid            TEXT    NOT NULL,
  canonical_path TEXT    NOT NULL,
  kind           TEXT    NOT NULL,
  file_id        BLOB    NOT NULL,
  mask           TEXT    NOT NULL,
  done           INTEGER NOT NULL,
  PRIMARY KEY (sid, canonical_path, kind)
);
CREATE TABLE IF NOT EXISTS ace_holders (
  holder         TEXT NOT NULL REFERENCES holders(name) ON DELETE CASCADE,
  sid            TEXT NOT NULL,
  canonical_path TEXT NOT NULL,
  kind           TEXT NOT NULL,
  want_mask      TEXT NOT NULL,
  PRIMARY KEY (holder, sid, canonical_path, kind)
);
"#;

/// RAII guard for the lock — an exclusive `LockFileEx` range lock on
/// `.acl-init.lock` inside the DB's directory.
struct InitMutex {
    file: std::fs::File,
}
impl Drop for InitMutex {
    fn drop(&mut self) {
        use std::os::windows::io::AsRawHandle;
        use windows::Win32::Storage::FileSystem::UnlockFile;
        unsafe {
            let _ = UnlockFile(HANDLE(self.file.as_raw_handle()), 0, 0, 1, 0);
        }
    }
}

impl InitMutex {
    fn acquire() -> Result<Self> {
        use std::os::windows::io::AsRawHandle;
        use windows::Win32::Storage::FileSystem::{
            LOCK_FILE_FLAGS, LOCKFILE_EXCLUSIVE_LOCK, LockFileEx,
        };
        use windows::Win32::System::IO::OVERLAPPED;
        let dir = session_store_dir()?;
        std::fs::create_dir_all(&dir)
            .with_context(|| format!("create_dir_all {}", dir.display()))?;
        let path = dir.join(".acl-init.lock");
        let file = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            // The file only carries the kernel byte-range lock.
            .truncate(false)
            .open(&path)
            .with_context(|| format!("open lock file {}", path.display()))?;
        let mut ov = OVERLAPPED::default();
        unsafe {
            LockFileEx(
                HANDLE(file.as_raw_handle()),
                LOCK_FILE_FLAGS(LOCKFILE_EXCLUSIVE_LOCK.0),
                None,
                1,
                0,
                &mut ov,
            )
        }
        .with_context(|| format!("lock {}", path.display()))?;
        Ok(Self { file })
    }
}

/// The one seam through which install-time flows (ambient deny
/// stamping/clearing) serialize against the kept grants — acquire the
/// lock without opening the DB.
pub fn acquire_session_lock() -> Result<impl Drop> {
    InitMutex::acquire()
}

/// `prepare → query_map → collect` with one error context.
fn query_vec<T, P: rusqlite::Params>(
    conn: &Connection,
    sql: &str,
    p: P,
    row: impl FnMut(&rusqlite::Row<'_>) -> rusqlite::Result<T>,
) -> Result<Vec<T>> {
    let mut s = conn
        .prepare(sql)
        .with_context(|| format!("prepare: {sql}"))?;
    let it = s
        .query_map(p, row)
        .with_context(|| format!("query: {sql}"))?;
    let mut v = Vec::new();
    for r in it {
        v.push(r.with_context(|| format!("row: {sql}"))?);
    }
    Ok(v)
}

/// Open (creating if needed) the DB. Stamps the parent directory
/// real-user-only (plus a sandbox-group DENY) on EVERY open: rows
/// here DRIVE ACL mutations, so the account must not be able to seed
/// them. What goes wrong on the way without stopping the open is added
/// to `warnings`, in the words the helper prints.
pub fn open_db(warnings: &mut Vec<String>) -> Result<Connection> {
    open(warnings, false)
}

/// Open the DB; a DB not yet at [`SCHEMA_VERSION`] is set up under the
/// lock, which `held` says the caller already holds. The switch into
/// WAL reads the header and then upgrades to a write, and SQLite never
/// waits on a busy upgrade: two openers that set up a new DB at once
/// fail one of them with "database is locked".
fn open(warnings: &mut Vec<String>, held: bool) -> Result<Connection> {
    let path = stamped_dir(warnings)?.join("state.db");
    if let Some(conn) = open_set_up(&path)? {
        return Ok(conn);
    }
    let _mutex = if held {
        None
    } else {
        Some(InitMutex::acquire()?)
    };
    open_db_at(&path, warnings)
}

/// The DB at `path` when it is already at [`SCHEMA_VERSION`]; such an
/// open writes nothing.
fn open_set_up(path: &std::path::Path) -> Result<Option<Connection>> {
    if !path.exists() {
        return Ok(None);
    }
    let conn = Connection::open(path).with_context(|| format!("sqlite open {}", path.display()))?;
    let ver: Option<i64> = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).ok();
    if ver != Some(SCHEMA_VERSION) {
        return Ok(None);
    }
    configure(&conn)?;
    Ok(Some(conn))
}

/// The settings each connection holds for itself.
fn configure(conn: &Connection) -> Result<()> {
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "busy_timeout", 5000)?;
    Ok(())
}

/// The DB's directory, created and stamped real-user-only.
fn stamped_dir(warnings: &mut Vec<String>) -> Result<PathBuf> {
    let dir = session_store_dir()?;
    std::fs::create_dir_all(&dir).with_context(|| format!("create_dir_all {}", dir.display()))?;
    let dir_str = dir.to_str().ok_or_else(|| {
        anyhow!(
            "state-DB directory path '{}' is not representable as \
             UTF-8 (contains unpaired surrogates); not supported",
            dir.display()
        )
    })?;
    // The sandbox-group DENY is added when the group resolves; without
    // it the real-user-only allow set still excludes the account.
    let deny_sid = crate::sid::lookup_account_sid(crate::user::SANDBOX_GROUP).ok();
    if let Err(e) = acl::stamp_dir_inheriting(dir_str, deny_sid.as_deref()) {
        warnings.push(format!(
            "srt-win: WARNING: failed to stamp state-DB dir {} \
             real-user-only: {e:#}",
            dir.display()
        ));
    }
    Ok(dir)
}

/// Open the DB at `path` with [`SCHEMA_SQL`] at [`SCHEMA_VERSION`],
/// under the lock. A schema mismatch renames the old DB aside and
/// recreates a fresh one — no migration.
fn open_db_at(path: &std::path::Path, warnings: &mut Vec<String>) -> Result<Connection> {
    if path.exists() {
        let probe = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY);
        if let Ok(c) = probe {
            // A garbage (non-SQLite) file fails the pragma — mark it
            // ver -1 so it takes the rename-away path below.
            let ver: i64 = c
                .query_row("PRAGMA user_version", [], |r| r.get(0))
                .unwrap_or(-1);
            drop(c);
            if ver != 0 && ver != SCHEMA_VERSION {
                let dir = path
                    .parent()
                    .ok_or_else(|| anyhow!("state DB path '{}' has no parent", path.display()))?;
                let stem = path
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("state.db");
                let ts = unix_now();
                let bak = dir.join(format!("{stem}.v{ver}.{ts}.bak"));
                std::fs::rename(path, &bak).map_err(|e| {
                    if e.raw_os_error() == Some(32) {
                        anyhow!(
                            "rename incompatible state DB {} → {}: {e} \
                             — the DB is open in another process \
                             (likely a running srt-win); close it and \
                             retry",
                            path.display(),
                            bak.display()
                        )
                    } else {
                        anyhow::Error::new(e).context(format!(
                            "rename incompatible state DB {} → {}",
                            path.display(),
                            bak.display()
                        ))
                    }
                })?;
                for ext in ["-wal", "-shm"] {
                    let p = dir.join(format!("{stem}{ext}"));
                    let to = dir.join(format!("{stem}.v{ver}.{ts}.bak{ext}"));
                    let _ = std::fs::rename(&p, &to);
                }
                warnings.push(format!(
                    "srt-win: state DB at schema v{ver} found, expected \
                     v{SCHEMA_VERSION}; renamed to {} and created fresh",
                    bak.display(),
                ));
            }
        }
    }
    let conn = Connection::open(path).with_context(|| format!("sqlite open {}", path.display()))?;
    // WAL = concurrent readers + single writer + crash safety.
    conn.pragma_update(None, "journal_mode", "WAL")?;
    configure(&conn)?;
    conn.execute_batch(SCHEMA_SQL).context("apply schema")?;
    conn.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    Ok(conn)
}

/// The per-user DB dir: `%LOCALAPPDATA%\hearthscale\sandbox`.
pub fn session_store_dir() -> Result<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| anyhow!("LOCALAPPDATA not set or empty"))?;
    let dir = base.join("hearthscale").join("sandbox");
    if !dir.is_absolute() {
        bail!(
            "state-DB directory '{}' is not absolute (LOCALAPPDATA='{}'); \
             refusing relative state path",
            dir.display(),
            base.display()
        );
    }
    Ok(dir)
}

/// Whether `holder` already holds exactly what `request` names: that
/// canonical request was converged in full, every row it holds is on
/// disk, and every path still holds the object its ACE was written
/// on. Needs no lock.
pub fn holder_current(conn: &Connection, holder: &str, request: &str) -> Result<bool> {
    let stored: Option<String> = conn
        .query_row(
            "SELECT request FROM holders WHERE name = ?1",
            params![holder],
            |r| r.get(0),
        )
        .optional()
        .context("SELECT holders")?;
    if stored.as_deref() != Some(request) {
        return Ok(false);
    }
    let rows: Vec<(String, Option<Vec<u8>>, Option<i64>)> = query_vec(
        conn,
        "SELECT h.canonical_path, w.file_id, w.done FROM ace_holders h \
         LEFT JOIN working_aces w \
           ON w.sid = h.sid \
          AND w.canonical_path = h.canonical_path \
          AND w.kind = h.kind \
         WHERE h.holder = ?1",
        params![holder],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    for (canon, fid, done) in rows {
        let (Some(fid), Some(1)) = (fid, done) else {
            return Ok(false);
        };
        match path_id::capture_file_id(&canon) {
            Ok(cur) if cur == FileId::from_bytes(&fid)? => {}
            _ => return Ok(false),
        }
    }
    Ok(true)
}

/// The name of every holder. Needs no lock.
pub fn holder_names(conn: &Connection) -> Result<Vec<String>> {
    query_vec(conn, "SELECT name FROM holders", [], |r| r.get(0))
}

/// Run `f` under the lock with the DB open, after finishing whatever
/// an earlier run left half-written. What goes wrong without stopping
/// the run is added to `warnings`, whether `f` succeeds or fails.
pub fn with_lock<R>(warnings: &mut Vec<String>, f: impl FnOnce(&Locked) -> Result<R>) -> Result<R> {
    let _mutex = InitMutex::acquire()?;
    let locked = Locked {
        conn: open(warnings, true)?,
        warnings: RefCell::new(Vec::new()),
    };
    locked.finish_pending();
    let outcome = f(&locked);
    warnings.append(&mut locked.warnings.borrow_mut());
    outcome
}

/// One row a holder asks for: the ACE on a path, and whether a failure
/// to write it fails the converge.
pub struct Want {
    pub canon: String,
    pub ace: SbAce,
    pub strict: bool,
}

/// The paths one converge writes, by `(sid, path)`: the file id to
/// write each with, and the wants held there with whether their row is
/// fresh.
type Writes<'a> = BTreeMap<(String, String), (Vec<u8>, Vec<(&'a Want, bool)>)>;

/// The DB under the lock. Each method commits as it goes.
pub struct Locked {
    conn: Connection,
    /// The paths left for a later run, in the words the helper prints.
    warnings: RefCell<Vec<String>>,
}

impl Locked {
    pub fn conn(&self) -> &Connection {
        &self.conn
    }

    fn warn(&self, line: String) {
        self.warnings.borrow_mut().push(line);
    }

    /// Bring `holder` to exactly `wants` for `sid`, then record
    /// `request` as converged. Rows no longer asked for are released,
    /// and each path the change touches is written once. A strict row
    /// that cannot be written fails the converge once every other row
    /// was tried; a lenient one is left out and named in the returned
    /// lines.
    pub fn converge(
        &self,
        holder: &str,
        sid: &str,
        request: &str,
        wants: &[Want],
    ) -> Result<Vec<String>> {
        self.conn
            .execute(
                "INSERT INTO holders (name, request) VALUES (?1, '') \
                 ON CONFLICT(name) DO UPDATE SET request = ''",
                params![holder],
            )
            .context("UPSERT holders")?;
        let mut writes: Writes = BTreeMap::new();
        for (row_sid, canon, kind) in self.rows_of(holder)? {
            let asked = row_sid == sid
                && wants
                    .iter()
                    .any(|w| w.canon == canon && w.ace.kind() == kind);
            if !asked && let Some(fid) = self.unhold(holder, &row_sid, &canon, &kind)? {
                writes.entry((row_sid, canon)).or_insert((fid, Vec::new()));
            }
        }
        let mut skipped = Vec::new();
        let mut failed = Vec::new();
        let mut note = |w: &Want, e: &anyhow::Error| {
            let line = format!("{} '{}': {e:#}", w.ace.kind(), w.canon);
            if w.strict {
                failed.push(line);
            } else {
                skipped.push(line);
            }
        };
        for w in wants {
            match self.hold(holder, sid, &w.canon, w.ace) {
                Ok(None) => {}
                Ok(Some((fid, fresh))) => {
                    let slot = writes
                        .entry((sid.to_string(), w.canon.clone()))
                        .or_insert((fid.clone(), Vec::new()));
                    slot.0 = fid;
                    slot.1.push((w, fresh));
                }
                Err(e) => note(w, &e),
            }
        }
        for ((row_sid, canon), (fid, held)) in &writes {
            let Err(e) = self.settle(row_sid, canon, fid) else {
                continue;
            };
            if held.is_empty() {
                self.warn(format!(
                    "srt-win: release '{canon}': {e:#} (finished later)"
                ));
                continue;
            }
            let present = acl::sandbox_ace_present(canon, row_sid).unwrap_or(true);
            for (w, fresh) in held {
                if *fresh {
                    self.take_back(holder, row_sid, canon, w.ace.kind(), present)?;
                }
                note(w, &e);
            }
        }
        if !failed.is_empty() {
            bail!(
                "{} of {} path(s) could not be stamped: {}",
                failed.len(),
                wants.len(),
                failed.join("; ")
            );
        }
        self.conn
            .execute(
                "UPDATE holders SET request = ?2 WHERE name = ?1",
                params![holder, request],
            )
            .context("UPDATE holders")?;
        Ok(skipped)
    }

    /// Release every holder whose name starts with one of `prefixes`,
    /// writing each path it touches once; the number released.
    pub fn forget(&self, prefixes: &[String]) -> Result<usize> {
        let names: Vec<String> = holder_names(&self.conn)?
            .into_iter()
            .filter(|n| prefixes.iter().any(|p| n.starts_with(p.as_str())))
            .collect();
        let mut writes: BTreeMap<(String, String), Vec<u8>> = BTreeMap::new();
        for name in &names {
            for (sid, canon, kind) in self.rows_of(name)? {
                if let Some(fid) = self.unhold(name, &sid, &canon, &kind)? {
                    writes.entry((sid, canon)).or_insert(fid);
                }
            }
            self.conn
                .execute("DELETE FROM holders WHERE name = ?1", params![name])
                .context("DELETE holders")?;
        }
        for ((sid, canon), fid) in &writes {
            if let Err(e) = self.settle(sid, canon, fid) {
                self.warn(format!(
                    "srt-win: release '{canon}': {e:#} (finished later)"
                ));
            }
        }
        Ok(names.len())
    }

    /// `(sid, canon, kind)` rows `holder` holds.
    fn rows_of(&self, holder: &str) -> Result<Vec<(String, String, String)>> {
        query_vec(
            &self.conn,
            "SELECT sid, canonical_path, kind FROM ace_holders WHERE holder = ?1",
            params![holder],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
    }

    /// Record `holder`'s hold of `want` on `canon`. Returns the file id
    /// to write the path with when the disk must change, and whether its
    /// on-disk row is fresh; `None` when the disk already carries the
    /// effective mask. A row written on another object (the folder was
    /// replaced) is settled first, so the new object gets its ACE anew.
    fn hold(
        &self,
        holder: &str,
        sid: &str,
        canon: &str,
        want: SbAce,
    ) -> Result<Option<(Vec<u8>, bool)>> {
        let (cur_id, links, is_dir) = path_id::capture_id_and_links(canon)
            .with_context(|| format!("capture file_id+links '{canon}'"))?;
        // NTFS hardlinks share one SD across distinct canonical paths,
        // but the rows are path-keyed: a deny on a multi-link file
        // could be stripped through an alias.
        if matches!(want, SbAce::Deny(_)) && !is_dir && links > 1 {
            bail!("deny refused: '{canon}' has {links} hardlink(s)");
        }
        let kind = want.kind();
        if let Some((fid, _, _)) = self.working_row(sid, canon, kind)?
            && FileId::from_bytes(&fid)? != cur_id
        {
            self.settle(sid, canon, &fid)?;
        }
        let prior = self.working_row(sid, canon, kind)?;
        self.conn
            .prepare_cached(
                "INSERT INTO ace_holders (holder, sid, canonical_path, kind, want_mask) \
                 VALUES (?1, ?2, ?3, ?4, ?5) \
                 ON CONFLICT(holder, sid, canonical_path, kind) \
                 DO UPDATE SET want_mask = excluded.want_mask",
            )?
            .execute(params![holder, sid, canon, kind, want.as_str()])
            .context("UPSERT ace_holders")?;
        let eff = self.effective(sid, canon, kind)?.unwrap_or(want);
        if let Some((_, mask, 1)) = &prior
            && mask == eff.as_str()
        {
            return Ok(None);
        }
        let fid = cur_id.as_bytes().to_vec();
        self.conn
            .prepare_cached(
                "INSERT INTO working_aces (sid, canonical_path, kind, file_id, mask, done) \
                 VALUES (?1, ?2, ?3, ?4, ?5, 0) \
                 ON CONFLICT(sid, canonical_path, kind) DO UPDATE SET \
                   file_id = excluded.file_id, mask = excluded.mask, done = 0",
            )?
            .execute(params![sid, canon, kind, fid, eff.as_str()])
            .context("UPSERT working_aces")?;
        Ok(Some((fid, prior.is_none())))
    }

    /// Drop `holder`'s hold on `(sid, canon, kind)` and record what the
    /// remaining holders want. Returns the file id to write the path
    /// with when the disk must change.
    fn unhold(&self, holder: &str, sid: &str, canon: &str, kind: &str) -> Result<Option<Vec<u8>>> {
        self.conn
            .prepare_cached(
                "DELETE FROM ace_holders \
                 WHERE holder = ?1 AND sid = ?2 AND canonical_path = ?3 AND kind = ?4",
            )?
            .execute(params![holder, sid, canon, kind])
            .context("DELETE ace_holders")?;
        let Some((fid, mask, _)) = self.working_row(sid, canon, kind)? else {
            return Ok(None);
        };
        let new_mask = self
            .effective(sid, canon, kind)?
            .map(|e| e.as_str())
            .unwrap_or("");
        if new_mask == mask {
            return Ok(None);
        }
        self.conn
            .execute(
                "UPDATE working_aces SET mask = ?4, done = 0 \
                 WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
                params![sid, canon, kind, new_mask],
            )
            .context("UPDATE working_aces (release)")?;
        Ok(Some(fid))
    }

    /// Take back a fresh hold whose write failed: its rows go when the
    /// object carries no ACE of the account (nothing reached the disk),
    /// else it is released like any hold, so an ACE the write left
    /// halfway is still revoked.
    fn take_back(
        &self,
        holder: &str,
        sid: &str,
        canon: &str,
        kind: &str,
        present: bool,
    ) -> Result<()> {
        if present {
            if let Some(fid) = self.unhold(holder, sid, canon, kind)?
                && let Err(e) = self.settle(sid, canon, &fid)
            {
                self.warn(format!(
                    "srt-win: release {kind} '{canon}': {e:#} (finished later)"
                ));
            }
            return Ok(());
        }
        self.conn
            .execute(
                "DELETE FROM ace_holders \
                 WHERE holder = ?1 AND sid = ?2 AND canonical_path = ?3 AND kind = ?4",
                params![holder, sid, canon, kind],
            )
            .context("DELETE ace_holders (unwritten)")?;
        self.conn
            .execute(
                "DELETE FROM working_aces WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
                params![sid, canon, kind],
            )
            .context("DELETE working_aces (unwritten)")?;
        Ok(())
    }

    /// Bring the disk at `canon` to its rows when the path still holds
    /// the object `fid` names. When it holds another one, the rows are
    /// dropped, and a grant that moved with its object is taken off it
    /// there; a deny that moved stays on its object, which is the safe
    /// side.
    fn settle(&self, sid: &str, canon: &str, fid: &[u8]) -> Result<()> {
        let want = FileId::from_bytes(fid)?;
        match path_id::capture_file_id(canon) {
            Ok(cur) if cur == want => return recompose_at(&self.conn, sid, canon),
            Ok(_) => {}
            Err(e) if path_id::is_not_found(&e) => {}
            Err(e) => return Err(e.context(format!("read file_id '{canon}'"))),
        }
        let kinds: Vec<String> = query_vec(
            &self.conn,
            "SELECT kind FROM working_aces WHERE sid = ?1 AND canonical_path = ?2",
            params![sid, canon],
            |r| r.get(0),
        )?;
        let grants_only = kinds.iter().all(|k| k == "grant" || k == "traverse");
        self.conn
            .execute(
                "DELETE FROM working_aces WHERE sid = ?1 AND canonical_path = ?2",
                params![sid, canon],
            )
            .context("DELETE working_aces (replaced)")?;
        if grants_only && let Some(at) = path_id::locate_by_file_id(&want) {
            recompose_at(&self.conn, sid, &at)?;
        }
        Ok(())
    }

    /// Finish every path a cut-off run left half-written. A path that
    /// fails stays pending for the next lock holder.
    fn finish_pending(&self) {
        let pending = match query_vec(
            &self.conn,
            "SELECT sid, canonical_path, MIN(file_id) FROM working_aces \
             WHERE done = 0 GROUP BY sid, canonical_path",
            [],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Vec<u8>>(2)?,
                ))
            },
        ) {
            Ok(p) => p,
            Err(e) => {
                self.warn(format!("srt-win: pending grants: {e:#}"));
                return;
            }
        };
        for (sid, canon, fid) in pending {
            if let Err(e) = self.settle(&sid, &canon, &fid) {
                self.warn(format!("srt-win: pending '{canon}': {e:#} (retried later)"));
            }
        }
    }

    /// `(file_id, mask, done)` of the on-disk row.
    fn working_row(
        &self,
        sid: &str,
        canon: &str,
        kind: &str,
    ) -> Result<Option<(Vec<u8>, String, i64)>> {
        self.conn
            .prepare_cached(
                "SELECT file_id, mask, done FROM working_aces \
                 WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
            )?
            .query_row(params![sid, canon, kind], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .optional()
            .context("SELECT working_aces")
    }

    /// `MAX(want_mask)` across the holders of `(sid, canon, kind)`.
    fn effective(&self, sid: &str, canon: &str, kind: &str) -> Result<Option<SbAce>> {
        let masks: Vec<String> = query_vec(
            &self.conn,
            "SELECT want_mask FROM ace_holders \
             WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
            params![sid, canon, kind],
            |r| r.get(0),
        )?;
        masks
            .iter()
            .map(|m| SbAce::parse(kind, m))
            .reduce(|a, b| Ok(a?.max(b?)))
            .transpose()
    }
}

/// Converge the account's on-disk ACEs on `canon` to exactly its live
/// `working_aces` rows, then mark them on disk and drop the revoked
/// ones. The single chokepoint for account ACE state.
fn recompose_at(conn: &Connection, sid: &str, canon: &str) -> Result<()> {
    let rows: Vec<(String, String)> = query_vec(
        conn,
        "SELECT kind, mask FROM working_aces \
         WHERE sid = ?1 AND canonical_path = ?2 AND mask != ''",
        params![sid, canon],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let mut set = acl::SbAceSet::default();
    for (k, m) in &rows {
        match SbAce::parse(k, m)? {
            SbAce::Grant(g) => set.grant = Some(g),
            SbAce::Traverse => set.traverse = true,
            SbAce::Create => set.create = true,
            SbAce::Deny(d) => set.deny = Some(d),
            SbAce::DenyFdc => set.deny_fdc = true,
        }
    }
    acl::apply_sandbox_aces(canon, sid, set)
        .with_context(|| format!("recompose '{canon}' for {sid} ({set:?})"))?;
    conn.execute(
        "UPDATE working_aces SET done = 1 WHERE sid = ?1 AND canonical_path = ?2 AND mask != ''",
        params![sid, canon],
    )
    .context("UPDATE working_aces (done)")?;
    conn.execute(
        "DELETE FROM working_aces WHERE sid = ?1 AND canonical_path = ?2 AND mask = ''",
        params![sid, canon],
    )
    .context("DELETE working_aces (revoked)")?;
    Ok(())
}

fn unix_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}
