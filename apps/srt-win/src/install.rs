// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! Install-time state: one **DPAPI credential blob per account** and
//! the **setup marker**, in `HKLM\SOFTWARE\Hearthscale\Sandbox`
//! ([`crate::reg`]); the protected `%ProgramData%\hearthscale\sandbox`
//! directory (group-denied) holding the per-account lease locks.
//!
//! Written by the elevated `srt-win install` step (after
//! [`crate::user::provision_account`]) and read by the non-elevated
//! broker at `srt-win exec` / `srt-win status` time.

use anyhow::{Context, Result, anyhow};

use crate::state_db;
use crate::{dpapi, user};

/// Bumped on schema-incompatible changes to the marker/account rows.
/// The broker compares this to the on-disk marker and refuses with a
/// "re-run `srt-win install`" message on mismatch; `install` treats a
/// stale marker as a partial install and completes the missing steps.
pub const SETUP_VERSION: u32 = 1;

#[derive(Debug, Clone)]
pub struct SetupInfo {
    pub group_sid: String,
    pub marker_version: u32,
    pub created_at_unix: u64,
}

/// Guard the one piece of install state that must stay on the
/// FILESYSTEM: `%ProgramData%\hearthscale\sandbox` and its `leases\`
/// subdirectory. The broker (real user) takes an exclusive lock on
/// `leases\<account>.lock` for a leased run's life; the sandbox
/// accounts must not be able to touch it, so the group is DENY'd.
///
/// `%ProgramData%`'s default DACL lets standard users pre-create
/// directories — including as junctions targeting a victim tree — so
/// the elevated install takes ownership and rewrites the DACL by
/// HANDLE with no-follow semantics (a planted reparse point is
/// removed, never followed). The DACL is deliberately multi-user:
/// SYSTEM/Administrators full; BUILTIN\Users modify (so the broker
/// can take the lease locks); sandbox group explicit DENY.
pub fn provision_machine_store(sandbox_group_sid: &str) -> Result<std::path::PathBuf> {
    let dir = state_db::machine_store_dir()?;
    std::fs::create_dir_all(&dir)
        .with_context(|| format!("create machine state dir {}", dir.display()))?;
    let dir_str = dir
        .to_str()
        .ok_or_else(|| anyhow::anyhow!("machine state dir is not UTF-8"))?;
    if !crate::util::enable_privilege("SeTakeOwnershipPrivilege")? {
        anyhow::bail!("SeTakeOwnershipPrivilege not held — machine store requires elevation");
    }
    crate::util::enable_privilege("SeRestorePrivilege")?;
    let h = match crate::acl::open_for_security_no_follow(dir_str) {
        Ok(h) => h,
        Err(e) if format!("{e:#}").contains("reparse point") => {
            std::fs::remove_dir(&dir)
                .with_context(|| format!("remove planted reparse point {}", dir.display()))?;
            std::fs::create_dir_all(&dir)
                .with_context(|| format!("recreate machine state dir {}", dir.display()))?;
            crate::acl::open_for_security_no_follow(dir_str)?
        }
        Err(e) => return Err(e),
    };
    crate::acl::set_handle_owner_admins(&h, "machine state dir")
        .context("take ownership of machine state dir")?;
    // 0x1301bf = FILE_GENERIC_READ|WRITE|EXECUTE + DELETE ("modify"
    // minus FILE_DELETE_CHILD).
    let sddl = format!(
        "D:P(D;OICI;FA;;;{sandbox_group_sid})\
         (A;OICI;FA;;;SY)\
         (A;OICI;FA;;;BA)\
         (A;OICI;0x1301bf;;;BU)"
    );
    crate::acl::set_handle_dacl_from_sddl(&h, &sddl, "machine state dir")?;
    drop(h);
    // The lease-lock directory inherits the DACL above.
    std::fs::create_dir_all(leases_dir()?).context("create leases dir")?;
    Ok(dir)
}

/// `%ProgramData%\hearthscale\sandbox\leases` — one `<name>.lock` per
/// account, exclusively locked by the broker for a leased run's life.
pub fn leases_dir() -> Result<std::path::PathBuf> {
    Ok(state_db::machine_store_dir()?.join("leases"))
}

/// The lease-lock path for `account`.
pub fn lease_lock_path(account: &str) -> Result<std::path::PathBuf> {
    Ok(leases_dir()?.join(format!("{account}.lock")))
}

/// Outcome of [`take_lease`].
pub enum LeaseOutcome {
    /// The exclusive lock was taken. Keep the `File` alive for the
    /// broker's whole life — the kernel frees the lock when the
    /// process ends.
    Acquired(std::fs::File),
    /// Another broker already holds the lease.
    Busy,
}

/// Take an exclusive, fail-immediately lock on `account`'s lease
/// file. A held lock returns [`LeaseOutcome::Busy`]; other open/lock
/// errors propagate. The broker (real user) is a `BUILTIN\Users`
/// member and the leases dir grants Users modify, so this works
/// non-elevated; the sandbox group is DENY'd, so no account can
/// interfere.
pub fn take_lease(account: &str) -> Result<LeaseOutcome> {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::{ERROR_LOCK_VIOLATION, HANDLE};
    use windows::Win32::Storage::FileSystem::{
        LOCK_FILE_FLAGS, LOCKFILE_EXCLUSIVE_LOCK, LOCKFILE_FAIL_IMMEDIATELY, LockFileEx,
    };
    use windows::Win32::System::IO::OVERLAPPED;
    let path = lease_lock_path(account)?;
    let file = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(&path)
        .with_context(|| format!("open lease lock {}", path.display()))?;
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
    match r {
        Ok(()) => Ok(LeaseOutcome::Acquired(file)),
        Err(e) if e.code() == ERROR_LOCK_VIOLATION.to_hresult() => Ok(LeaseOutcome::Busy),
        Err(e) => Err(anyhow!("LockFileEx({}): {e}", path.display())),
    }
}

/// Lease `preferred`, or when another broker holds it, the next free
/// pool account; while every one is held, wait for one. Brokers of
/// several platforms on one machine share the pool, and only the lease
/// locks see all of them. Returns the leased account and its lock.
pub fn lease_pool_account(preferred: &str) -> Result<(String, std::fs::File)> {
    let mut names = vec![preferred.to_string()];
    names.extend(
        (1..=user::POOL_SIZE)
            .map(user::pool_account)
            .filter(|n| n != preferred),
    );
    loop {
        for name in &names {
            if let LeaseOutcome::Acquired(file) = take_lease(name)? {
                return Ok((name.clone(), file));
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
}

/// Store one account's SID and its DPAPI-encrypted password. The
/// `Cred` subkey is created with an explicit SYSTEM/Admins-full,
/// Users-read, sandbox-group-DENY DACL (atomic with creation), so an
/// account can never read any account's credential blob.
pub fn write_account_cred(u: &user::ProvisionedUser, group_sid: &str) -> Result<()> {
    let blob = dpapi::protect_machine(u.password.as_bytes())?;
    let (acct, _) = crate::reg::Key::create(&crate::reg::account_key(&u.username), None)?;
    acct.set_sz("Sid", &u.sid)?;
    let cred_sddl = format!("O:BAD:P(D;;KA;;;{group_sid})(A;;KA;;;SY)(A;;KA;;;BA)(A;;KR;;;BU)");
    let cred =
        crate::reg::ensure_key_with_dacl(&crate::reg::account_cred_key(&u.username), &cred_sddl)?;
    cred.set_binary("Blob", &blob)
}

/// Write the base marker LAST (the commit point a crashed install
/// never reaches): group SID, creation time, then `MarkerVersion`.
pub fn write_marker(group_sid: &str) -> Result<()> {
    let (base, _) = crate::reg::Key::create(crate::reg::BASE, None)?;
    base.set_sz("GroupSid", group_sid)?;
    base.set_qword(
        "CreatedAt",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
    )?;
    base.set_dword("MarkerVersion", SETUP_VERSION)?;
    Ok(())
}

/// Outcome of [`set_ambient_denies`].
#[derive(Debug, Default)]
pub struct AmbientReport {
    /// Paths whose deny ACE is on disk (freshly stamped or
    /// re-converged on re-install).
    pub applied: Vec<String>,
    /// Paths whose stamp failed. `status` shows `present: false`, and
    /// a later install retries.
    pub failed: Vec<String>,
}

/// The recorded ambient-deny target list (HKLM `AmbientDenies`
/// MULTI_SZ). Empty when no install has run. Admin-written, so
/// trustworthy as read.
pub fn ambient_recorded_paths() -> Result<Vec<String>> {
    let Some(base) = crate::reg::Key::open(crate::reg::BASE, false)? else {
        return Ok(Vec::new());
    };
    Ok(base.get_multi_sz("AmbientDenies")?.unwrap_or_default())
}

/// Whether the install-time ambient write-deny step is complete:
/// every CURRENT target is both recorded and carrying its on-disk
/// deny ACE for the group SID. An install that died mid-list falls
/// through the install early-out and finishes the remainder.
pub fn ambient_complete(group_sid: &str, raw_targets: &[String]) -> bool {
    let recorded = match ambient_recorded_paths() {
        Ok(v) => v,
        Err(_) => return false,
    };
    raw_targets.iter().all(|raw| {
        let Ok((canon, _)) = crate::path_id::canonicalize_path(raw) else {
            return true;
        };
        recorded.contains(&canon)
            && crate::acl::sandbox_deny_present(&canon, group_sid).unwrap_or(false)
    })
}

/// Stamp the ambient write-denies: apply `(D;OICI;WriteDeny)` for the
/// GROUP SID directly on each static env-derived target (per path
/// best-effort), then record the applied set in the registry. A deny
/// keyed on the group covers every account, and no session recompose
/// touches the group SID, so the floor cannot be stripped by a run.
/// Under the session init lock; SeRestorePrivilege enabled for
/// TrustedInstaller-owned targets.
pub fn set_ambient_denies(group_sid: &str, raw_paths: &[String]) -> Result<AmbientReport> {
    let _lock = state_db::acquire_session_lock()?;
    if let Err(e) = crate::util::enable_privilege("SeRestorePrivilege") {
        eprintln!("srt-win: ambient deny: enable SeRestorePrivilege: {e:#}");
    }
    let mut report = AmbientReport::default();
    let deny_only = crate::acl::SbAceSet {
        deny: Some(crate::acl::DenyMask::WriteDeny),
        ..Default::default()
    };
    let mut recorded = ambient_recorded_paths()?;
    for raw in raw_paths {
        let canon = match crate::path_id::canonicalize_path(raw) {
            Ok((c, _)) => c,
            Err(e) => {
                eprintln!("srt-win: warning: ambient deny target '{raw}': {e:#}");
                report.failed.push(raw.clone());
                continue;
            }
        };
        match crate::acl::apply_sandbox_aces(&canon, group_sid, deny_only) {
            Ok(()) => {
                if !recorded.contains(&canon) {
                    recorded.push(canon.clone());
                }
                report.applied.push(canon);
            }
            Err(e) => {
                eprintln!("srt-win: warning: ambient deny stamp '{canon}': {e:#}");
                report.failed.push(canon);
            }
        }
    }
    let (base, _) = crate::reg::Key::create(crate::reg::BASE, None)?;
    base.set_multi_sz("AmbientDenies", &recorded)?;
    Ok(report)
}

/// Remove the ambient write-denies (uninstall): per RECORDED path,
/// strip the group SID's ACEs directly; a failed removal keeps its
/// entry so a later uninstall/install retries. Returns how many paths
/// carried a deny that was removed.
pub fn clear_ambient_denies(group_sid: &str) -> Result<usize> {
    let _lock = state_db::acquire_session_lock()?;
    if let Err(e) = crate::util::enable_privilege("SeRestorePrivilege") {
        eprintln!("srt-win: ambient deny: enable SeRestorePrivilege: {e:#}");
    }
    let recorded = ambient_recorded_paths()?;
    let mut removed = 0usize;
    let mut kept: Vec<String> = Vec::new();
    for canon in recorded {
        let had = crate::acl::sandbox_deny_present(&canon, group_sid).unwrap_or(false);
        match crate::acl::apply_sandbox_aces(&canon, group_sid, crate::acl::SbAceSet::default()) {
            Ok(()) => {
                if had {
                    removed += 1;
                }
            }
            Err(e) => {
                eprintln!("srt-win: warning: ambient deny removal '{canon}': {e:#}");
                kept.push(canon);
            }
        }
    }
    if let Some(base) = crate::reg::Key::open(crate::reg::BASE, true)? {
        base.set_multi_sz("AmbientDenies", &kept)?;
    }
    if !kept.is_empty() {
        eprintln!(
            "srt-win: warning: {} ambient deny path(s) could not be \
             cleared and stay recorded (retry via uninstall/install)",
            kept.len(),
        );
    }
    Ok(removed)
}

/// Read the install record. `Ok(None)` when no install has run (key
/// or marker absent). Trustworthy as read: only administrators can
/// write `HKLM\SOFTWARE`.
pub fn read_setup() -> Result<Option<SetupInfo>> {
    let Some(base) = crate::reg::Key::open(crate::reg::BASE, false)? else {
        return Ok(None);
    };
    let (Some(marker_version), Some(group_sid)) =
        (base.get_dword("MarkerVersion")?, base.get_sz("GroupSid")?)
    else {
        // Partial write (install crashed before the marker commit
        // point) or manual tamper by an admin — either way the
        // repair is re-running the elevated install.
        return Ok(None);
    };
    Ok(Some(SetupInfo {
        group_sid,
        marker_version,
        created_at_unix: base.get_qword("CreatedAt")?.unwrap_or(0),
    }))
}

/// The stored SID of `account`, if provisioned.
pub fn account_sid(account: &str) -> Result<Option<String>> {
    let Some(acct) = crate::reg::Key::open(&crate::reg::account_key(account), false)? else {
        return Ok(None);
    };
    acct.get_sz("Sid")
}

/// Decrypted account credential, as the broker needs it for the
/// two-hop launch. Zeroed on drop so the cleartext doesn't linger
/// past the `CreateProcessWithLogonW` call.
pub struct SandboxCred {
    pub user: String,
    pub pw: String,
}

impl Drop for SandboxCred {
    fn drop(&mut self) {
        // SAFETY: writing zeros into the String's bytes keeps it
        // valid UTF-8.
        unsafe { self.pw.as_mut_vec() }.fill(0);
    }
}

/// Decrypt and return `account`'s credential. Fails if the caller
/// cannot read the `Cred` key — by design, the sandbox group is
/// DENY'd on it and so an account cannot call this to learn a
/// password. Also checks the marker version matches.
pub fn read_cred(account: &str) -> Result<SandboxCred> {
    let info =
        read_setup()?.ok_or_else(|| anyhow!("no sandbox setup record — run `srt-win install`"))?;
    if info.marker_version != SETUP_VERSION {
        return Err(anyhow!(
            "setup marker version mismatch (have {}, expected {}); \
             re-run `srt-win install`",
            info.marker_version,
            SETUP_VERSION,
        ));
    }
    let blob = read_cred_blob(account)?;
    let pw = String::from_utf8(dpapi::unprotect(&blob)?).context("password is not UTF-8")?;
    Ok(SandboxCred {
        user: account.to_string(),
        pw,
    })
}

/// The DPAPI blob from `HKLM\…\Accounts\<account>\Cred\Blob`. A
/// missing key/value means the install is incomplete; the repair is
/// the elevated re-run either way.
pub(crate) fn read_cred_blob(account: &str) -> Result<Vec<u8>> {
    let key =
        crate::reg::Key::open(&crate::reg::account_cred_key(account), false)?.ok_or_else(|| {
            anyhow!(
                "no credential key for '{account}' — run `srt-win \
                 install` (elevated) to (re)provision it"
            )
        })?;
    key.get_binary("Blob")?.ok_or_else(|| {
        anyhow!("credential key for '{account}' present but Blob value missing — re-run install")
    })
}

/// Whether `account`'s credential blob exists AND decrypts.
pub fn cred_present(account: &str) -> bool {
    read_cred_blob(account)
        .and_then(|b| dpapi::unprotect(&b))
        .map(|pw| !pw.is_empty())
        .unwrap_or(false)
}

/// Remove the whole install record (identity, marker, every account
/// credential) — the registry tree goes in one call. Idempotent.
pub fn clear_setup() -> Result<()> {
    crate::reg::delete_tree()
}
