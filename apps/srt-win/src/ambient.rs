// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! Install-time ambient write-deny targets.
//!
//! The per-account FS model's confinement premise — "a fresh local
//! account has no inherent rights on real-user files" — holds under
//! inheritance-protected profiles but NOT in Windows' stock
//! world-writable corners: directories whose DACLs grant
//! Users/Authenticated Users write access to every local account,
//! the sandbox account included. `srt-win install` stamps each of
//! these with `(D;OICI;WriteDeny;;;<group-SID>)` (scoped to the
//! sandbox group, which holds the account; reads unaffected) and records them in the registry (`AmbientDenies`);
//! `uninstall` removes them. Keyed on the GROUP, no recompose of the
//! account's kept grants touches them, so a grant, deny or release
//! can never strip an install-time deny.
//!
//! Deliberately NOT in this list:
//! - Drive roots (`C:\`, `D:\`): their stock DACL gives Authenticated
//!   Users Modify on every folder below, which the command's token
//!   holds deny-only (`token.rs`), so no write goes through it; a
//!   stamp there would rewrite DACLs volume-wide, as
//!   `SetNamedSecurityInfoW` materializes inheritable ACEs onto every
//!   unprotected descendant.
//! - Third-party subtrees that sever inheritance and grant Users or
//!   Everyone (`C:\ProgramData\<app>` with its own permissive protected
//!   DACL): unreachable by any ancestor stamp, and the token keeps both
//!   groups, as no program starts without them. A `WRITE_RESTRICTED`
//!   token would confine writes to the account's grants, but it breaks
//!   Schannel (LSA refuses it).

use anyhow::{Context, Result};
use std::path::Path;

/// The fixed world-writable system list, resolved against this
/// machine's environment; a missing `ProgramData`, `PUBLIC` or
/// `SystemRoot` variable is an error. Entries that do not exist on
/// this SKU are omitted (e.g. `FxsTmp` is absent on some arm64 builds;
/// `SysWOW64` twins exist only where WOW64 is installed).
///
/// Sources: stock Windows 11 DACLs, verified by probing sandboxed
/// writes (each of these accepted a write from the sandbox account
/// with zero grants): `%ProgramData%` (`Users:(WD,AD)` + CREATOR
/// OWNER), `%PUBLIC%`, and the classic `Users`-writable spool/temp
/// dirs under `%SystemRoot%`.
pub fn ambient_deny_targets() -> Result<Vec<String>> {
    let var = |name: &str| {
        std::env::var(name).with_context(|| format!("the {name} environment variable is not set"))
    };
    let program_data = var("ProgramData")?;
    let public = var("PUBLIC")?;
    let system_root = var("SystemRoot")?;
    let sr = |tail: &str| -> String { format!("{system_root}\\{tail}") };

    let candidates: Vec<String> = vec![
        program_data,
        public,
        sr("Temp"),
        sr("Tasks"),
        sr("tracing"),
        sr(r"Registration\CRMLog"),
        sr(r"System32\FxsTmp"),
        sr(r"System32\com\dmp"),
        sr(r"System32\spool\PRINTERS"),
        sr(r"System32\spool\drivers\color"),
        sr(r"SysWOW64\FxsTmp"),
        sr(r"SysWOW64\com\dmp"),
        sr(r"SysWOW64\Tasks"),
    ];
    Ok(candidates
        .into_iter()
        .filter(|p| Path::new(p).is_dir())
        .collect())
}
