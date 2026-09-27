// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! Cross-broker state DB for the per-exec ACEs — refcount additive
//! account ACEs (grant ALLOW / traverse ALLOW / deny DENY) keyed on
//! the **trustee SID** so the LAST broker to release a `(sid, path)`
//! can drop the ACE.
//!
//! - SESSION store (`%LOCALAPPDATA%\hearthscale\sandbox\state.db`,
//!   per-user): brokers / ace_holders / working_aces. These rows
//!   DRIVE ACL mutations on the owning user's files, so they are
//!   only trustworthy while only that user (and admins) can write
//!   them — the directory is stamped real-user-only on every open.
//! - MACHINE state (`HKLM\SOFTWARE\Hearthscale\Sandbox` — see
//!   `crate::reg` — plus the lease locks under
//!   `%ProgramData%\hearthscale\sandbox`): install-owned. Not this
//!   module's concern beyond [`machine_store_dir`].
//!
//! ## Trustee SID in the key
//!
//! Each pool account gets its own SID, and one path can carry ACEs
//! for more than one account across concurrent runs. So the row key
//! is `(sid, canonical_path, kind)`: [`recompose_at`] converges only
//! the named SID's ACEs on a path, leaving other accounts' ACEs
//! untouched. Crash recovery recomposes each orphaned row under its
//! OWN `sid`.
//!
//! ## Disk-is-truth invariant
//!
//! A row is a refcount edge + `file_id` identity check. It NEVER
//! asserts on-disk state. Every add/drop/crash-recover routes
//! through [`recompose_at`], which reads the live `working_aces`
//! rows for `(sid, path)` and converges the on-disk ACEs for that SID
//! to exactly that set (walk-and-filter, no PROTECTED rewrite, no SD
//! snapshot). A poisoned row therefore degrades to "the account has
//! an extra ACE the user can manually remove", never to
//! attacker-chosen permissions on the user's own files.
//!
//! ## Locking and crash safety
//!
//! Every op runs under an exclusive file lock on `.acl-init.lock` in
//! the per-user session dir (a file lock, not a named mutex: the
//! sandbox child shares the broker's session and could create-first
//! squat a well-known named object; the lock file lives in a
//! directory the child is DENY'd, so there is nothing to squat, and
//! the kernel drops the lock when a holder dies). Crash-recovery runs
//! unconditionally at every acquire. There is deliberately NO single
//! enclosing transaction: each path's (FS mutation + row change)
//! commits independently. The one ordering rule is record-first:
//! upsert, THEN `SetNamedSecurityInfoW`.

use anyhow::{Context, Result, anyhow, bail};
use rusqlite::{Connection, OptionalExtension, params};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use windows::Win32::Foundation::{FILETIME, HANDLE, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{
    GetCurrentProcess, GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    WaitForSingleObject,
};

use crate::acl::{self, SbAce};
use crate::path_id::{self, FileId};

/// Holder PID — the process that owns a set of ACEs (a `srt-win
/// exec` broker). Newtype to avoid confusing it with arbitrary PIDs
/// at call sites.
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub struct HolderPid(pub u32);

impl std::str::FromStr for HolderPid {
    type Err = std::num::ParseIntError;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        s.parse::<u32>().map(HolderPid)
    }
}

/// Per-user session DB (brokers / ace_holders / working_aces).
const SESSION_SCHEMA_VERSION: i64 = 1;

const SESSION_SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS brokers (
  pid                 INTEGER PRIMARY KEY,
  process_create_time INTEGER NOT NULL,
  started_at          INTEGER NOT NULL
);
-- Additive explicit ACEs keyed on the trustee SID. kind ∈
-- {'grant','traverse','deny','deny_fdc','deny_delete'}. Stores no
-- original_sd — release is a walk-and-filter that drops the SID's
-- ACEs. One row per (sid, path, kind). Refcounted via ace_holders.
CREATE TABLE IF NOT EXISTS working_aces (
  sid            TEXT NOT NULL,
  canonical_path TEXT NOT NULL,
  kind           TEXT NOT NULL,
  file_id        BLOB NOT NULL,
  -- The effective mask currently on disk: the MAX across live
  -- holders' want_mask (recomputed on every holder add/drop).
  mask           TEXT NOT NULL,
  PRIMARY KEY (sid, canonical_path, kind)
);
CREATE TABLE IF NOT EXISTS ace_holders (
  sid            TEXT    NOT NULL,
  canonical_path TEXT    NOT NULL,
  kind           TEXT    NOT NULL,
  pid            INTEGER NOT NULL REFERENCES brokers(pid) ON DELETE CASCADE,
  want_mask      TEXT    NOT NULL,
  PRIMARY KEY (sid, canonical_path, kind, pid)
);
CREATE INDEX IF NOT EXISTS ace_holders_by_pid ON ace_holders (pid);
-- Filesystem objects a per-exec deny created (empty file at a
-- non-existent deny target + any missing intermediate dirs).
-- Placeholders are PERMANENT once created (never deleted by release
-- or recover). A later holder denying the same or a descendant path
-- discovers and holds the full ancestor chain
-- (`Locked::placeholder_ancestors_of`).
CREATE TABLE IF NOT EXISTS placeholders (
  canonical_path TEXT PRIMARY KEY
);
"#;

/// Outcome of a crash-recovery pass.
#[derive(Debug, Default)]
pub struct RecoveryReport {
    pub dead_brokers: u32,
    /// Orphaned `working_aces` rows whose ACE was revoked.
    pub aces_revoked: u32,
}

/// RAII guard for the init lock — an exclusive `LockFileEx` range
/// lock on `.acl-init.lock` inside the per-user session dir.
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
            LOCK_FILE_FLAGS, LOCKFILE_EXCLUSIVE_LOCK, LOCKFILE_FAIL_IMMEDIATELY, LockFileEx,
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
            // Never truncate: the file's only role is carrying the
            // kernel byte-range lock; its content is irrelevant.
            .truncate(false)
            .open(&path)
            .with_context(|| format!("open init-lock file {}", path.display()))?;
        // Bounded, not infinite: crash-recovery under this lock is
        // sub-second and real contention is a handful of concurrent
        // acl ops for ONE user, so a minute means a wedged holder —
        // fail the op loudly rather than hang.
        const ACQUIRE_TIMEOUT_MS: u64 = 60_000;
        const POLL_MS: u64 = 100;
        let deadline =
            std::time::Instant::now() + std::time::Duration::from_millis(ACQUIRE_TIMEOUT_MS);
        loop {
            let mut ov = OVERLAPPED::default();
            let r = unsafe {
                LockFileEx(
                    HANDLE(file.as_raw_handle()),
                    LOCK_FILE_FLAGS(LOCKFILE_EXCLUSIVE_LOCK.0 | LOCKFILE_FAIL_IMMEDIATELY.0),
                    None,
                    1,
                    0,
                    &mut ov,
                )
            };
            if r.is_ok() {
                return Ok(Self { file });
            }
            if std::time::Instant::now() >= deadline {
                bail!(
                    "init lock {} not acquired within {ACQUIRE_TIMEOUT_MS}ms — \
                     another srt-win/broker is holding it (wedged?)",
                    path.display(),
                );
            }
            std::thread::sleep(std::time::Duration::from_millis(POLL_MS));
        }
    }
}

/// The one seam through which install-time flows (ambient deny
/// stamping/clearing) serialize against this user's brokers —
/// acquire the session init lock without opening the session DB.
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

/// Open (creating if needed) the per-user SESSION DB. Stamps the
/// parent directory real-user-only (plus a sandbox-group DENY) on
/// EVERY open: rows here DRIVE ACL mutations, so a sandbox account
/// must not be able to seed them.
pub fn open_db() -> Result<Connection> {
    let dir = session_store_dir()?;
    std::fs::create_dir_all(&dir).with_context(|| format!("create_dir_all {}", dir.display()))?;
    let dir_str = dir.to_str().ok_or_else(|| {
        anyhow!(
            "state-DB directory path '{}' is not representable as \
             UTF-8 (contains unpaired surrogates); not supported",
            dir.display()
        )
    })?;
    // Include the sandbox-group DENY when the install has provisioned
    // the group. The lookup distinguishes "group genuinely absent"
    // (install never run → DENY skipped, broker-only allow set still
    // excludes the accounts) from a transient SAM/LSA failure — the
    // latter is surfaced rather than silently dropping a security ACE.
    let deny_sid = match crate::sid::lookup_account_sid(crate::user::SANDBOX_GROUP) {
        Ok(s) => Some(s),
        Err(e) => match crate::sid::sid_account_exists("S-1-5-32-545") {
            // BUILTIN\Users always maps; if it does, SAM is up
            // and the sandbox group is genuinely absent.
            Ok(crate::sid::SidExistence::Mapped) => None,
            _ => {
                eprintln!(
                    "srt-win: WARNING: cannot resolve '{}' to add the \
                     state-dir DENY ACE ({e:#}); the broker-only allow \
                     set still excludes the accounts, but the explicit \
                     DENY is omitted for this stamp",
                    crate::user::SANDBOX_GROUP,
                );
                None
            }
        },
    };
    if let Err(e) = acl::stamp_dir_inheriting(dir_str, deny_sid.as_deref()) {
        eprintln!(
            "srt-win: WARNING: failed to stamp state-DB dir {} \
             broker-only: {e:#}",
            dir.display()
        );
    }
    open_db_at(
        &dir.join("state.db"),
        SESSION_SCHEMA_SQL,
        SESSION_SCHEMA_VERSION,
    )
}

/// Open at an arbitrary path with the given schema + version.
/// A schema mismatch renames the old DB aside and recreates a fresh
/// one — no migration.
pub(crate) fn open_db_at(
    path: &std::path::Path,
    schema_sql: &str,
    schema_version: i64,
) -> Result<Connection> {
    if path.exists() {
        let probe = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY);
        if let Ok(c) = probe {
            // A garbage (non-SQLite) file fails the pragma — mark it
            // ver -1 so it takes the rename-away path below.
            let ver: i64 = c
                .query_row("PRAGMA user_version", [], |r| r.get(0))
                .unwrap_or(-1);
            drop(c);
            if ver != 0 && ver != schema_version {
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
                             (likely a running srt-win/broker); close \
                             it and retry",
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
                eprintln!(
                    "srt-win: state DB at schema v{ver} found, expected \
                     v{schema_version}; renamed to {} and created fresh. \
                     `srt-win acl recover` will sweep any leftover account \
                     ACEs once the prior holders are gone.",
                    bak.display(),
                );
            }
        }
    }
    let conn = Connection::open(path).with_context(|| format!("sqlite open {}", path.display()))?;
    // WAL = concurrent readers + single writer + crash safety.
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "busy_timeout", 5000)?;
    conn.execute_batch(schema_sql).context("apply schema")?;
    conn.pragma_update(None, "user_version", schema_version)?;
    Ok(conn)
}

/// The machine-wide store dir: `%ProgramData%\hearthscale\sandbox` —
/// hosts the per-account lease locks (`leases\<name>.lock`). Created
/// (and ACL'd) by the elevated install
/// (`install::provision_machine_store`).
pub fn machine_store_dir() -> Result<PathBuf> {
    state_dir_from_base(std::env::var_os("ProgramData"), "ProgramData")
}

/// The per-user SESSION dir: `%LOCALAPPDATA%\hearthscale\sandbox` —
/// ACL-bookkeeping state (`state.db`). Per-user by design: these rows
/// DRIVE ACL mutations on the owning user's files, so they must only
/// be writable by that user (and admins). Stamped real-user-only on
/// every [`open_db`].
pub fn session_store_dir() -> Result<PathBuf> {
    state_dir_from_base(std::env::var_os("LOCALAPPDATA"), "LOCALAPPDATA")
}

/// Errors if `var` is unset, empty, or yields a non-absolute path — a
/// relative state dir would put the ACL-protected DB in the CWD.
fn state_dir_from_base(base: Option<std::ffi::OsString>, var: &str) -> Result<PathBuf> {
    let base = base
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| anyhow!("{var} not set or empty"))?;
    let dir = base.join("hearthscale").join("sandbox");
    if !dir.is_absolute() {
        bail!(
            "state-DB directory '{}' is not absolute \
             ({var}='{}'); refusing relative state path",
            dir.display(),
            base.display()
        );
    }
    Ok(dir)
}

/// Run `f` under the init mutex with the DB open. Crash recovery is
/// run first.
pub fn with_init_lock<R>(
    holder_pid: HolderPid,
    force_recover: bool,
    f: impl FnOnce(&mut Locked) -> Result<R>,
) -> Result<(R, RecoveryReport)> {
    let (_mutex, conn, report) = locked_recovered(force_recover)?;
    let mut locked = Locked { conn, holder_pid };
    let out = f(&mut locked)?;
    Ok((out, report))
}

fn locked_recovered(force_recover: bool) -> Result<(InitMutex, Connection, RecoveryReport)> {
    let mutex = InitMutex::acquire()?;
    let conn = open_db()?;
    let report = crash_recovery(&conn, force_recover)?;
    Ok((mutex, conn, report))
}

/// View inside `with_init_lock`. Owns the `Connection`; each method
/// commits independently. `holder_pid` is the `srt-win exec` broker
/// that owns the stamps for one run.
pub struct Locked {
    conn: Connection,
    holder_pid: HolderPid,
}

impl Locked {
    /// Record `self.holder_pid` in `brokers`. The row's
    /// `process_create_time` is the HOLDER's, so crash-recovery
    /// checks whether the holder is still alive.
    ///
    /// UPSERT, not `INSERT OR REPLACE`: with `foreign_keys=ON` and
    /// the CASCADE on `ace_holders.pid`, REPLACE would drop this
    /// pid's holds. `ON CONFLICT DO UPDATE` leaves child rows intact.
    pub fn register_broker(&self) -> Result<()> {
        let ct = pid_create_time(self.holder_pid.0)
            .with_context(|| format!("read create-time of holder pid {}", self.holder_pid.0))?;
        let now = unix_now();
        self.conn
            .execute(
                "INSERT INTO brokers (pid, process_create_time, started_at) \
                 VALUES (?1, ?2, ?3) \
                 ON CONFLICT(pid) DO UPDATE SET \
                   process_create_time = excluded.process_create_time, \
                   started_at          = excluded.started_at",
                params![self.holder_pid.0 as i64, ct, now],
            )
            .context("INSERT brokers")?;
        Ok(())
    }

    /// Remove the holder's `brokers` row. CASCADE drops its
    /// `holders` rows.
    pub fn unregister_broker(&self) -> Result<()> {
        self.conn
            .execute(
                "DELETE FROM brokers WHERE pid = ?1",
                params![self.holder_pid.0 as i64],
            )
            .context("DELETE brokers")?;
        Ok(())
    }

    /// Register the holder, run `f`, and on per-path failure roll
    /// back any ACEs `f` freshly added (then drop the broker row if
    /// it now holds nothing). All-or-nothing for [`apply_aces`].
    fn with_broker_registration(
        &self,
        sid: &str,
        f: impl FnOnce(&Self) -> Result<(Vec<AceWitness>, usize)>,
    ) -> Result<(Vec<AceWitness>, usize)> {
        self.register_broker()?;
        let (witnesses, failed) = f(self)?;
        if failed > 0 {
            for w in witnesses.iter().filter(|w| w.holder_added) {
                if let Err(e) = self.release_one_ace(&w.canon, w.ace.kind(), sid) {
                    eprintln!(
                        "srt-win: WARNING: rollback {} '{}': {e:#}; \
                         ACE left in place",
                        w.ace.kind(),
                        w.canon
                    );
                }
            }
            if self.my_ace_holds().map(|h| h.is_empty()).unwrap_or(false) {
                let _ = self.unregister_broker();
            }
        }
        Ok((witnesses, failed))
    }

    /// Apply additive account ACEs on each `(canon, ace)` for `sid`,
    /// all-or-nothing per batch. `Deny` targets implicitly add a
    /// `(parent, DenyFdc)` entry.
    pub fn apply_aces(
        &self,
        sid: &str,
        targets: &[(String, SbAce)],
    ) -> Result<(Vec<AceWitness>, usize)> {
        self.with_broker_registration(sid, |db| {
            let mut witnesses = Vec::with_capacity(targets.len());
            let mut failed = 0usize;
            let mut one = |canon: &str, ace: SbAce| -> bool {
                match db.ensure_ace(canon, ace, sid) {
                    Ok(w) => {
                        witnesses.push(w);
                        true
                    }
                    Err(e) => {
                        eprintln!("srt-win: {} '{canon}': {e:#}", ace.kind());
                        failed += 1;
                        false
                    }
                }
            };
            for (canon, ace) in targets {
                if one(canon, *ace)
                    && matches!(ace, SbAce::Deny(_) | SbAce::DenyDelete)
                    && let Some(p) = path_id::canonical_parent_of(canon)
                {
                    one(&p, SbAce::DenyFdc);
                }
            }
            Ok((witnesses, failed))
        })
    }

    /// Apply additive account ACEs best-effort for `sid`: register
    /// the holder, stamp each target independently, and DROP a row
    /// whose on-disk stamp failed (so no orphan lingers). Returns one
    /// line per skipped stamp, for the caller to print. Used for read
    /// grants and ancestor `Traverse` grants, where an unwritable path
    /// (e.g. a volume root owned by SYSTEM, a folder under Program
    /// Files) must not fail the exec — the account keeps what the
    /// path's own DACL allows and still traverses via
    /// `SeChangeNotifyPrivilege`.
    pub fn apply_aces_lenient(
        &self,
        sid: &str,
        targets: &[(String, SbAce)],
    ) -> Result<Vec<String>> {
        self.register_broker()?;
        let mut skipped = Vec::new();
        for (canon, ace) in targets {
            if let Err(e) = self.ensure_ace(canon, *ace, sid) {
                skipped.push(format!(
                    "srt-win: {} '{canon}': {e:#} (best-effort, skipped)",
                    ace.kind()
                ));
                let _ = self.release_one_ace(canon, ace.kind(), sid);
            }
        }
        Ok(skipped)
    }

    /// Disk-first single-ACE converge. Record-first upsert (holder
    /// row plus `working_aces` row) then [`recompose_at`].
    fn ensure_ace(&self, canon: &str, want: SbAce, sid: &str) -> Result<AceWitness> {
        let (cur_id, links, is_dir) = path_id::capture_id_and_links(canon)
            .with_context(|| format!("capture file_id+links '{canon}'"))?;
        // Hardlink guard: NTFS hardlinks share one SD across distinct
        // canonical paths, but `ace_holders` is PATH-keyed. Refuse
        // Deny on multi-link files; Grant/Traverse are fail-open.
        if matches!(want, SbAce::Deny(_)) && !is_dir && links > 1 {
            bail!(
                "deny refused: '{canon}' has {links} hardlink(s); \
                 ace_holders rows are path-keyed, so releasing an \
                 alias would prematurely strip the shared deny ACE"
            );
        }
        let prior: Option<Vec<u8>> = self
            .conn
            .prepare_cached(
                "SELECT file_id FROM working_aces \
                 WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
            )?
            .query_row(params![sid, canon, want.kind()], |r| r.get(0))
            .optional()
            .context("SELECT working_aces")?;
        if let Some(fid) = &prior
            && FileId::from_bytes(fid)? != cur_id
        {
            bail!(
                "'{canon}': file_id changed since prior {} — path \
                 was substituted (refusing)",
                want.kind()
            );
        }
        let already_held: bool = self
            .conn
            .prepare_cached(
                "SELECT 1 FROM ace_holders WHERE \
                 sid = ?1 AND canonical_path = ?2 AND kind = ?3 AND pid = ?4 \
                 LIMIT 1",
            )?
            .exists(params![sid, canon, want.kind(), self.holder_pid.0 as i64])
            .context("SELECT ace_holders (held?)")?;
        self.conn
            .prepare_cached(
                "INSERT INTO ace_holders \
                 (sid, canonical_path, kind, pid, want_mask) \
                 VALUES (?1, ?2, ?3, ?4, ?5) \
                 ON CONFLICT(sid, canonical_path, kind, pid) \
                 DO UPDATE SET want_mask = excluded.want_mask",
            )?
            .execute(params![
                sid,
                canon,
                want.kind(),
                self.holder_pid.0 as i64,
                want.as_str()
            ])
            .context("UPSERT ace_holders")?;
        let holder_added = !already_held;
        let eff = self.effective_ace(sid, canon, want.kind())?.unwrap_or(want);
        self.conn
            .prepare_cached(
                "INSERT INTO working_aces \
                 (sid, canonical_path, kind, file_id, mask) \
                 VALUES (?1, ?2, ?3, ?4, ?5) \
                 ON CONFLICT(sid, canonical_path, kind) DO UPDATE SET \
                   file_id = excluded.file_id, \
                   mask    = excluded.mask",
            )?
            .execute(params![
                sid,
                canon,
                want.kind(),
                cur_id.as_bytes().as_slice(),
                eff.as_str()
            ])
            .context("UPSERT working_aces")?;
        recompose_at(&self.conn, sid, canon)?;
        Ok(AceWitness {
            canon: canon.to_string(),
            ace: eff,
            already: prior.is_some(),
            holder_added,
            _sealed: (),
        })
    }

    /// `MAX(want_mask)` across live holders of `(sid, canon, kind)`.
    fn effective_ace(&self, sid: &str, canon: &str, kind: &str) -> Result<Option<SbAce>> {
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

    /// Release one `(sid, canon, kind)` hold; recompute the effective
    /// ACE from the remaining holders (downgrade / revoke).
    fn release_one_ace(&self, canon: &str, kind: &str, sid: &str) -> Result<AceRelease> {
        self.conn
            .prepare_cached(
                "DELETE FROM ace_holders WHERE sid = ?1 AND canonical_path = ?2 \
                 AND kind = ?3 AND pid = ?4",
            )?
            .execute(params![sid, canon, kind, self.holder_pid.0 as i64])
            .context("DELETE ace_holders (self)")?;
        let row: Option<(Vec<u8>, String)> = self
            .conn
            .prepare_cached(
                "SELECT file_id, mask FROM working_aces \
                 WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
            )?
            .query_row(params![sid, canon, kind], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        let Some((fid, stored)) = row else {
            return Ok(AceRelease::NoRow);
        };
        let new_eff = self.effective_ace(sid, canon, kind)?;
        // Row update first (record-first), then converge disk.
        match new_eff {
            Some(e) => self
                .conn
                .execute(
                    "UPDATE working_aces SET mask = ?4 \
                     WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
                    params![sid, canon, kind, e.as_str()],
                )
                .context("UPDATE working_aces (downgrade)")?,
            None => self
                .conn
                .execute(
                    "DELETE FROM working_aces \
                     WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
                    params![sid, canon, kind],
                )
                .context("DELETE working_aces")?,
        };
        let want_id = FileId::from_bytes(&fid)?;
        match identity_gate(canon, want_id) {
            IdGate::Match => {
                recompose_at(&self.conn, sid, canon)?;
                Ok(match new_eff {
                    Some(e) if e.as_str() == stored => AceRelease::StillHeld,
                    Some(_) => AceRelease::Downgraded,
                    None => AceRelease::Revoked,
                })
            }
            IdGate::Mismatch if kind == "grant" || kind == "traverse" => {
                // The granted object moved. The ALLOW ACE travels
                // with the inode → the account still has access at the
                // new path. Chase by file_id and revoke there.
                Ok(match path_id::locate_by_file_id(&want_id) {
                    Some(at) => {
                        eprintln!(
                            "srt-win: {kind} '{canon}': file_id moved \
                             to '{at}'; revoking there"
                        );
                        recompose_at(&self.conn, sid, &at)?;
                        AceRelease::Relocated { moved_to: at }
                    }
                    None => {
                        eprintln!(
                            "srt-win: {kind} '{canon}': file_id not \
                             found on volume; dropping row"
                        );
                        AceRelease::Missing
                    }
                })
            }
            IdGate::Mismatch => {
                eprintln!(
                    "srt-win: {kind} '{canon}': file_id mismatch — \
                     path substituted; not touching ACE on the \
                     foreign object (fail-closed)"
                );
                Ok(AceRelease::Mismatch)
            }
            IdGate::Unreadable => {
                eprintln!("srt-win: {kind} '{canon}': open failed; dropping row");
                Ok(AceRelease::Missing)
            }
        }
    }

    /// `(sid, canon, kind)` rows held by this holder.
    fn my_ace_holds(&self) -> Result<Vec<(String, String, String)>> {
        query_vec(
            &self.conn,
            "SELECT sid, canonical_path, kind FROM ace_holders WHERE pid = ?1",
            params![self.holder_pid.0 as i64],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
    }

    /// Release EVERY ACE hold of `self.holder_pid` (all kinds, all
    /// SIDs), recomposing each `(sid, path)` from the remaining
    /// holders, and unregister the broker. Per-path
    /// catch-and-continue. This is what a per-exec run calls at exit.
    pub fn release_aces(&self) -> Result<(Vec<(String, AceRelease)>, usize)> {
        let holds = self.my_ace_holds()?;
        let mut out = Vec::with_capacity(holds.len());
        let mut failed = 0usize;
        for (sid, canon, kind) in &holds {
            match self.release_one_ace(canon, kind, sid) {
                Ok(r) => out.push((canon.clone(), r)),
                Err(e) => {
                    eprintln!(
                        "srt-win: WARNING: release {kind} '{canon}': \
                         {e:#}; ACE left in place"
                    );
                    failed += 1;
                }
            }
        }
        self.unregister_broker()?;
        Ok((out, failed))
    }

    /// Record a placeholder component a per-exec deny is about to
    /// create (see the `placeholders` table comment). Idempotent;
    /// called intent-first — before the on-disk create.
    pub fn record_placeholder(&self, canon: &str) -> Result<()> {
        self.conn
            .prepare_cached(
                "INSERT OR IGNORE INTO placeholders (canonical_path) \
                 VALUES (?1)",
            )?
            .execute(params![canon])
            .with_context(|| format!("INSERT placeholders '{canon}'"))?;
        Ok(())
    }

    /// Every recorded placeholder that is a STRICT ancestor of
    /// `canon` — the discovery half of the full-chain hold (see the
    /// `placeholders` table comment).
    pub fn placeholder_ancestors_of(&self, canon: &str) -> Result<Vec<String>> {
        let all: Vec<String> = query_vec(
            &self.conn,
            "SELECT canonical_path FROM placeholders",
            [],
            |r| r.get(0),
        )?;
        let cb = canon.as_bytes();
        Ok(all
            .into_iter()
            .filter(|p| cb.get(p.len()) == Some(&b'\\') && canon.starts_with(p.as_str()))
            .collect())
    }
}

/// Read all `working_aces` rows for `(sid, canon)` and converge the
/// on-disk ACEs for `sid` to exactly that set. The single chokepoint
/// for account ACE state.
fn recompose_at(conn: &Connection, sid: &str, canon: &str) -> Result<()> {
    let rows: Vec<(String, String)> = query_vec(
        conn,
        "SELECT kind, mask FROM working_aces \
         WHERE sid = ?1 AND canonical_path = ?2",
        params![sid, canon],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let mut set = acl::SbAceSet::default();
    for (k, m) in &rows {
        match SbAce::parse(k, m)? {
            SbAce::Grant(g) => set.grant = Some(g),
            SbAce::Traverse => set.traverse = true,
            SbAce::Deny(d) => set.deny = Some(d),
            SbAce::DenyFdc => set.deny_fdc = true,
            SbAce::DenyDelete => set.deny_delete = true,
        }
    }
    acl::apply_sandbox_aces(canon, sid, set)
        .with_context(|| format!("recompose '{canon}' for {sid} ({set:?})"))
}

/// Sealed proof that [`Locked::apply_aces`] converged `canon` to
/// carry `ace` for the account.
#[must_use]
#[allow(clippy::manual_non_exhaustive)]
#[derive(Debug)]
pub struct AceWitness {
    pub canon: String,
    pub ace: SbAce,
    /// A row already existed (another holder, or a re-apply).
    pub already: bool,
    pub holder_added: bool,
    _sealed: (),
}

/// Per-path outcome of [`Locked::release_aces`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AceRelease {
    /// ACE removed (last holder); row deleted.
    Revoked,
    /// Other holders remain at the SAME effective mask; ACE
    /// untouched.
    StillHeld,
    /// Other holders remain at a NARROWER mask; ACE re-applied at the
    /// new MAX(want_mask).
    Downgraded,
    /// `file_id` mismatch; for grant/traverse the ACE was revoked at
    /// the relocated path. Row deleted.
    Relocated { moved_to: String },
    /// `file_id` mismatch — row deleted, ACE on the foreign object
    /// not touched.
    Mismatch,
    /// Path no longer opens — row deleted.
    Missing,
    /// Holder row removed but no `working_aces` row found.
    NoRow,
}

impl AceRelease {
    pub fn as_str(&self) -> &'static str {
        match self {
            AceRelease::Revoked => "revoked",
            AceRelease::StillHeld => "stillHeld",
            AceRelease::Downgraded => "downgraded",
            AceRelease::Relocated { .. } => "relocated",
            AceRelease::Mismatch => "mismatch",
            AceRelease::Missing => "missing",
            AceRelease::NoRow => "noRow",
        }
    }
}

/// Prune dead brokers and revoke any account ACEs they orphaned.
/// Each orphan recomposes under its OWN `sid` (the row carries it),
/// so a crashed run's account ACEs are swept without a global setup
/// SID.
fn crash_recovery(conn: &Connection, force: bool) -> Result<RecoveryReport> {
    let mut report = RecoveryReport::default();

    // 1. Find dead brokers.
    let dead: Vec<i64> = query_vec(
        conn,
        "SELECT pid, process_create_time FROM brokers",
        [],
        |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)),
    )?
    .into_iter()
    .filter(|&(pid, ct)| !is_process_alive(pid as u32, ct))
    .map(|(pid, _)| pid)
    .collect();
    // 2. Delete dead brokers in one short tx; CASCADE drops their
    //    holder rows.
    if !dead.is_empty() {
        report.dead_brokers = dead.len() as u32;
        let tx = conn
            .unchecked_transaction()
            .context("begin prune-dead tx")?;
        for pid_i in &dead {
            tx.execute("DELETE FROM brokers WHERE pid = ?1", params![pid_i])
                .context("DELETE dead broker")?;
        }
        tx.commit().context("commit prune-dead")?;
    }

    // 3. Orphaned account ACEs: any working_aces row with zero
    //    ace_holders (its holder died — CASCADE dropped the holder
    //    row above). Re-converge the `(sid, path)` under the row's
    //    own SID.
    let orphan_aces: Vec<(String, String, String, Vec<u8>)> = query_vec(
        conn,
        "SELECT g.sid, g.canonical_path, g.kind, g.file_id \
         FROM working_aces g \
         LEFT JOIN ace_holders h \
           ON h.sid = g.sid \
          AND h.canonical_path = g.canonical_path \
          AND h.kind = g.kind \
         WHERE h.canonical_path IS NULL",
        [],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    for (sid, canon, kind, fid) in orphan_aces {
        conn.execute(
            "DELETE FROM working_aces \
             WHERE sid = ?1 AND canonical_path = ?2 AND kind = ?3",
            params![&sid, &canon, &kind],
        )
        .context("DELETE working_aces (orphan)")?;
        let want = FileId::from_bytes(&fid)?;
        match identity_gate(&canon, want) {
            IdGate::Match => {
                if let Err(e) = recompose_at(conn, &sid, &canon) {
                    eprintln!("srt-win: orphaned {kind} '{canon}': recompose failed ({e:#})");
                    continue;
                }
            }
            IdGate::Mismatch if kind == "grant" || kind == "traverse" => {
                if let Some(at) = path_id::locate_by_file_id(&want) {
                    let _ = recompose_at(conn, &sid, &at);
                }
            }
            _ => {} // gone/substituted — nothing on disk to do
        }
        report.aces_revoked += 1;
    }
    let _ = force; // reserved for a future "force-recompose" mode
    Ok(report)
}

enum IdGate {
    Match,
    Mismatch,
    Unreadable,
}

/// `(path, file_id)` identity check.
fn identity_gate(path: &str, expect: FileId) -> IdGate {
    match path_id::capture_file_id(path) {
        Ok(cur) if cur == expect => IdGate::Match,
        Ok(_) => IdGate::Mismatch,
        Err(e) => {
            if path_id::is_not_found(&e) {
                IdGate::Mismatch
            } else {
                eprintln!(
                    "srt-win: '{path}': cannot read file_id ({e:#}); \
                     leaving row (use `acl recover --force`)"
                );
                IdGate::Unreadable
            }
        }
    }
}

/// True if `pid` refers to a live process whose CreationTime matches
/// `expected_create_filetime`. PID-recycle guard.
fn is_process_alive(pid: u32, expected_create_filetime: i64) -> bool {
    if pid == std::process::id() {
        return true;
    }
    let h = match unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION
                | windows::Win32::System::Threading::PROCESS_SYNCHRONIZE,
            false,
            pid,
        )
    } {
        Ok(h) if !h.is_invalid() => h,
        Ok(_) => return true,
        Err(e) => {
            return (e.code().0 as u32 & 0xFFFF) != 87;
        }
    };
    let h = crate::util::OwnedHandle(h);
    match process_create_time(h.raw()) {
        Ok(ct) => {
            ct == expected_create_filetime
                && unsafe { WaitForSingleObject(h.raw(), 0) } != WAIT_OBJECT_0
        }
        Err(_) => true,
    }
}

/// Creation FILETIME (as i64) of an arbitrary PID.
fn pid_create_time(pid: u32) -> Result<i64> {
    if pid == std::process::id() {
        return process_create_time(unsafe { GetCurrentProcess() });
    }
    let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }
        .with_context(|| format!("OpenProcess({pid}) for create-time"))?;
    if h.is_invalid() {
        bail!("OpenProcess({pid}) returned invalid handle");
    }
    let h = crate::util::OwnedHandle(h);
    process_create_time(h.raw())
}

/// FILETIME (100-ns since 1601-01-01) → i64 for storage.
fn process_create_time(h: HANDLE) -> Result<i64> {
    let mut create = FILETIME::default();
    let mut exit = FILETIME::default();
    let mut kernel = FILETIME::default();
    let mut user = FILETIME::default();
    unsafe {
        GetProcessTimes(h, &mut create, &mut exit, &mut kernel, &mut user)
            .context("GetProcessTimes")?;
    }
    Ok(((create.dwHighDateTime as i64) << 32) | (create.dwLowDateTime as i64))
}

fn unix_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}
