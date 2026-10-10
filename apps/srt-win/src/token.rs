// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! Restricted-token construction for the runner→child lockdown.
//!
//! Token shape (the one that keeps Windows TLS working while
//! isolating one run's processes from another's):
//!   - `SidsToDisable = [BUILTIN\Administrators, Authenticated Users,
//!     INTERACTIVE, Performance Log Users]` — each turns
//!     `SE_GROUP_USE_FOR_DENY_ONLY`: it still matches a deny ACE and
//!     never grants. Admins is belt-and-braces: the runner runs as the
//!     sandbox account and normally lacks Admins; this covers a machine
//!     where the account was added to Admins out-of-band. The other
//!     three give write on folders nobody gave the account:
//!     Authenticated Users on every folder that inherits a drive root's
//!     stock DACL (`C:\temp`, `C:\dev`, each folder of a second drive),
//!     INTERACTIVE on `C:\Users\Public` and on folders installers copy
//!     its DACL to, Performance Log Users on `C:\PerfLogs`. A command
//!     cannot open WMI, whose namespaces admit Authenticated Users
//!     (`tasklist /fi`, `Get-CimInstance`). `Users` and `Everyone` stay
//!     enabled: with either deny-only no program starts, as the system's
//!     own folders and objects admit a process through them.
//!     **The logon SID is left ENABLED.**
//!   - `LUA_TOKEN` flag — the token reads as a normal limited-user
//!     token to NT components.
//!   - All privileges deleted except `SeChangeNotifyPrivilege`.
//!   - Integrity Level = Medium (same as a normal user process).
//!   - No `RestrictingSids` array — `WRITE_RESTRICTED` breaks
//!     Schannel (LSA refuses the token). Every run is the same
//!     account, so the folders a run reaches are the account's kept
//!     grants ([`crate::keep`]); the processes and objects of one run
//!     stay apart from another's through the logon SID (below).
//!   - Default DACL = `[SYSTEM:GENERIC_ALL, <each logon SID>:GENERIC_ALL,
//!     OWNER RIGHTS (S-1-3-4):READ_CONTROL]`. The logon SID is new for
//!     each `CreateProcessWithLogonW` (seclogon mints a fresh
//!     `S-1-5-5-*` per exec), so objects one exec creates are opened
//!     only by processes of that same exec — another exec, and the
//!     real user, get nothing. `OWNER RIGHTS:READ_CONTROL` suppresses
//!     the owner's implicit `WRITE_DAC` so a child cannot rewrite the
//!     DACL of an object it created.

use anyhow::{Context, Result, anyhow};
use std::ffi::c_void;
use std::mem::size_of;
use windows::Win32::Foundation::{HANDLE, LUID};
use windows::Win32::Security::{
    ACL, ACL_REVISION, AddAccessAllowedAce, AllocateAndInitializeSid, CreateRestrictedToken,
    DuplicateTokenEx, FreeSid, GetLengthSid, GetTokenInformation, InitializeAcl, LUA_TOKEN,
    LUID_AND_ATTRIBUTES, LookupPrivilegeValueW, PSID, SID_AND_ATTRIBUTES, SID_IDENTIFIER_AUTHORITY,
    SecurityImpersonation, SetTokenInformation, TOKEN_ALL_ACCESS, TOKEN_DEFAULT_DACL, TOKEN_GROUPS,
    TOKEN_INFORMATION_CLASS, TOKEN_MANDATORY_LABEL, TOKEN_PRIVILEGES, TokenDefaultDacl,
    TokenGroups, TokenIntegrityLevel, TokenPrimary, TokenPrivileges,
};
use windows::Win32::System::SystemServices::SE_GROUP_LOGON_ID;
use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

use crate::sid::LocalPsid;
use crate::util::{pcwstr, wstr};

/// Medium IL (`SECURITY_MANDATORY_MEDIUM_RID`). The sandbox child
/// runs at Medium — same as normal user processes — so Schannel /
/// LSA / registry edge cases that fire at Low IL don't apply.
pub const IL_MEDIUM: u32 = 0x2000;

/// The groups [`make_sandbox_token`] turns deny-only:
/// `BUILTIN\Administrators`, so an elevated broker still produces a
/// non-admin child, then Authenticated Users, INTERACTIVE and
/// Performance Log Users (see the module doc).
const SIDS_TO_DISABLE: [&str; 4] = ["S-1-5-32-544", "S-1-5-11", "S-1-5-4", "S-1-5-32-559"];

/// `SE_GROUP_INTEGRITY` attribute (winnt.h). Required on the
/// `TOKEN_MANDATORY_LABEL.Label.Attributes` field.
const SE_GROUP_INTEGRITY: u32 = 0x0000_0020;

const GENERIC_ALL: u32 = 0x1000_0000;
const READ_CONTROL: u32 = 0x0002_0000;
const SID_SYSTEM: &str = "S-1-5-18";
const SID_OWNER_RIGHTS: &str = "S-1-3-4";

/// Every `SE_GROUP_LOGON_ID` SID in `token`'s `TokenGroups`, copied
/// into owned byte buffers (each is a self-relative SID; cast
/// `.as_ptr()` to `PSID` for Win32 calls). `SE_GROUP_LOGON_ID` is a
/// 2-bit value (`0xC000_0000`); both bits are required, not `!= 0`.
fn logon_sids_of(token: HANDLE) -> Result<Vec<Vec<u8>>> {
    let buf = get_token_info(token, TokenGroups)?;
    unsafe {
        let tg = &*(buf.as_ptr() as *const TOKEN_GROUPS);
        Ok(
            std::slice::from_raw_parts(tg.Groups.as_ptr(), tg.GroupCount as usize)
                .iter()
                .filter(|g| g.Attributes & (SE_GROUP_LOGON_ID as u32) == SE_GROUP_LOGON_ID as u32)
                .map(|g| {
                    let len = GetLengthSid(g.Sid) as usize;
                    std::slice::from_raw_parts(g.Sid.0 as *const u8, len).to_vec()
                })
                .collect(),
        )
    }
}

/// Open this process's primary token with full access.
pub fn open_self_token() -> Result<HANDLE> {
    unsafe {
        let mut h = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_ALL_ACCESS, &mut h)
            .context("OpenProcessToken")?;
        Ok(h)
    }
}

/// Build the restricted child token from `base` (see the module
/// doc). Returns a non-primary token; the caller duplicates to
/// primary via [`to_primary`].
pub fn make_sandbox_token(base: HANDLE) -> Result<HANDLE> {
    // The logon SID stays enabled so it can key the default DACL
    // (below) and the child can attach the broker-granted
    // station/desktop.
    let sids = SIDS_TO_DISABLE
        .iter()
        .map(|s| LocalPsid::from_string(s))
        .collect::<Result<Vec<_>>>()?;
    let disable: Vec<SID_AND_ATTRIBUTES> = sids
        .iter()
        .map(|sid| SID_AND_ATTRIBUTES {
            Sid: sid.as_psid(),
            Attributes: 0,
        })
        .collect();

    // Privileges to delete: everything in `base` except
    // SeChangeNotifyPrivilege.
    let to_delete = privileges_except(base, &["SeChangeNotifyPrivilege"])?;

    let mut out = HANDLE::default();
    unsafe {
        CreateRestrictedToken(
            base,
            LUA_TOKEN,
            Some(&disable),
            if to_delete.is_empty() {
                None
            } else {
                Some(&to_delete)
            },
            None, // RestrictingSids — WRITE_RESTRICTED breaks Schannel
            &mut out,
        )
        .context("CreateRestrictedToken(SIDS_TO_DISABLE)")?;
    }
    // `sids` (which backs the disable-array PSIDs) drops here.

    // Default DACL = SYSTEM + every logon SID + OWNER RIGHTS. The
    // logon SID is new per exec, so this scopes child-created object
    // access to the same run.
    let logon_sids = logon_sids_of(base)?;
    let system = LocalPsid::from_string(SID_SYSTEM)?;
    let owner_rights = LocalPsid::from_string(SID_OWNER_RIGHTS)?;
    let mut dacl: Vec<(PSID, u32)> = vec![(system.as_psid(), GENERIC_ALL)];
    for s in &logon_sids {
        dacl.push((PSID(s.as_ptr() as *mut c_void), GENERIC_ALL));
    }
    dacl.push((owner_rights.as_psid(), READ_CONTROL));

    // RAII-own `out` so a `?` from set_il/set_default_dacl below
    // closes it.
    let guard = crate::util::OwnedHandle(out);
    set_il(guard.raw(), IL_MEDIUM)?;
    set_default_dacl(guard.raw(), &dacl)?;
    // `logon_sids`/`system`/`owner_rights` (which back the dacl
    // PSIDs) drop here, after the DACL is copied into the token.
    Ok(guard.into_raw())
}

/// Duplicate to a primary token (`CreateProcessAsUserW` requires a
/// primary).
pub fn to_primary(token: HANDLE) -> Result<HANDLE> {
    unsafe {
        let mut out = HANDLE::default();
        DuplicateTokenEx(
            token,
            TOKEN_ALL_ACCESS,
            None,
            SecurityImpersonation,
            TokenPrimary,
            &mut out,
        )
        .context("DuplicateTokenEx(primary)")?;
        Ok(out)
    }
}

/// Set the token's integrity level via a mandatory-label SID built
/// with `AllocateAndInitializeSid` (so [`FreeSid`] is the correct
/// release fn — the one place in this crate where it is).
fn set_il(tok: HANDLE, rid: u32) -> Result<()> {
    unsafe {
        let ml_auth = SID_IDENTIFIER_AUTHORITY {
            Value: [0, 0, 0, 0, 0, 16],
        };
        let mut sid = PSID::default();
        AllocateAndInitializeSid(&ml_auth, 1, rid, 0, 0, 0, 0, 0, 0, 0, &mut sid)
            .context("AllocateAndInitializeSid(mandatory label)")?;
        let tml = TOKEN_MANDATORY_LABEL {
            Label: SID_AND_ATTRIBUTES {
                Sid: sid,
                Attributes: SE_GROUP_INTEGRITY,
            },
        };
        let r = SetTokenInformation(
            tok,
            TokenIntegrityLevel,
            &tml as *const _ as *const c_void,
            size_of::<TOKEN_MANDATORY_LABEL>() as u32 + GetLengthSid(sid),
        );
        // Free regardless of outcome.
        FreeSid(sid);
        r.context("SetTokenInformation(IntegrityLevel)")?;
        Ok(())
    }
}

/// Rewrite the token's default DACL from `entries` — the `(SID, mask)`
/// pairs objects the child *creates* (process, thread, mutex, …)
/// carry.
fn set_default_dacl(tok: HANDLE, entries: &[(PSID, u32)]) -> Result<()> {
    // Sized ACL: header + per-ACE (8-byte fixed prefix + SID body).
    const ACE_FIXED: usize = 8;
    let mut total = size_of::<ACL>();
    for (s, _) in entries {
        total += ACE_FIXED + unsafe { GetLengthSid(*s) } as usize;
    }
    total = (total + 3) & !3;
    let mut buf = vec![0u8; total];
    let acl = buf.as_mut_ptr() as *mut ACL;
    unsafe {
        InitializeAcl(acl, total as u32, ACL_REVISION).context("InitializeAcl(default DACL)")?;
        for (s, mask) in entries {
            AddAccessAllowedAce(acl, ACL_REVISION, *mask, *s)
                .context("AddAccessAllowedAce(default DACL)")?;
        }
        let tdd = TOKEN_DEFAULT_DACL { DefaultDacl: acl };
        SetTokenInformation(
            tok,
            TokenDefaultDacl,
            &tdd as *const _ as *const c_void,
            size_of::<TOKEN_DEFAULT_DACL>() as u32,
        )
        .context("SetTokenInformation(DefaultDacl)")?;
    }
    Ok(())
}

fn get_token_info(tok: HANDLE, cls: TOKEN_INFORMATION_CLASS) -> Result<Vec<u8>> {
    unsafe {
        let mut len = 0u32;
        let _ = GetTokenInformation(tok, cls, None, 0, &mut len);
        if len == 0 {
            return Err(anyhow!("GetTokenInformation({cls:?}) sizing returned 0"));
        }
        let mut buf = vec![0u8; len as usize];
        GetTokenInformation(
            tok,
            cls,
            Some(buf.as_mut_ptr() as *mut c_void),
            len,
            &mut len,
        )
        .with_context(|| format!("GetTokenInformation({cls:?})"))?;
        Ok(buf)
    }
}

/// Every privilege LUID in `base` except those named in `keep`.
fn privileges_except(base: HANDLE, keep: &[&str]) -> Result<Vec<LUID_AND_ATTRIBUTES>> {
    let keep_luids: Vec<LUID> = keep
        .iter()
        .filter_map(|n| {
            let mut l = LUID::default();
            let w = wstr(n);
            unsafe { LookupPrivilegeValueW(None, pcwstr(&w), &mut l).ok()? };
            Some(l)
        })
        .collect();
    let buf = get_token_info(base, TokenPrivileges)?;
    unsafe {
        let tp = &*(buf.as_ptr() as *const TOKEN_PRIVILEGES);
        let arr = std::slice::from_raw_parts(tp.Privileges.as_ptr(), tp.PrivilegeCount as usize);
        Ok(arr
            .iter()
            .filter(|p| {
                !keep_luids
                    .iter()
                    .any(|k| k.LowPart == p.Luid.LowPart && k.HighPart == p.Luid.HighPart)
            })
            .map(|p| LUID_AND_ATTRIBUTES {
                Luid: p.Luid,
                Attributes: Default::default(),
            })
            .collect())
    }
}
