// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! `srt-win` — the Windows sandbox account for the Hearthscale harness.
//!
//! `install` provisions a group and its one account. Every fenced
//! process runs as that account, launched from a non-elevated broker
//! via the Secondary Logon service, under a token fixed at spawn (see
//! `token.rs`): the WFP fence blocks the account's egress except the
//! installed loopback range, and the kept grants (`keep.rs`) give the
//! account the folders its holders name until they are released.
//!
//! Windows-only. Building on other platforms yields an empty crate so
//! a host-target `cargo check` does not error.

#![cfg(windows)]

mod cli;
pub use cli::run_from_args;

mod sam;
mod sid;
mod util;
mod wfp;

mod job;
mod launch;
mod self_protect;
mod token;
mod winsta;

mod acl;
mod ambient;
mod keep;
mod path_id;
mod reg;
mod state_db;

mod dpapi;
mod install;
mod logon;
mod runner;
mod user;

pub use keep::{Request, forget, holders};

/// The exit code of `exec` when the account cannot start in the working
/// folder; it prints one JSON line on stderr, whose `message` says why.
pub const EXIT_WORKING_FOLDER: i32 = 16;

/// The words of an `exec` that exited with [`EXIT_WORKING_FOLDER`]: the
/// `message` of its JSON line among the error output.
pub fn working_folder_words(stderr: &str) -> Option<String> {
    stderr.lines().find_map(|line| {
        let line: serde_json::Value = serde_json::from_str(line.trim()).ok()?;
        line.get("message")?.as_str().map(str::to_owned)
    })
}

/// Where the sandbox account reads the helpers from: the copies of this
/// program the fence places, which `uninstall` removes with the account.
/// The ProgramData folder is the one the shell names, not the variable a
/// process may carry.
pub fn helper_dir() -> anyhow::Result<std::path::PathBuf> {
    use anyhow::Context;
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{
        FOLDERID_ProgramData, KF_FLAG_DONT_VERIFY, SHGetKnownFolderPath,
    };
    let found = unsafe { SHGetKnownFolderPath(&FOLDERID_ProgramData, KF_FLAG_DONT_VERIFY, None) }
        .context("the ProgramData folder")?;
    let base = unsafe { found.to_string() };
    unsafe { CoTaskMemFree(Some(found.0 as *const std::ffi::c_void)) };
    let base = base.context("the ProgramData folder is not UTF-16")?;
    Ok(std::path::PathBuf::from(base).join("hearthscale"))
}

/// The install as a caller in the same process reads it: whether it is
/// complete, and the loopback ports the fence's proxy may listen on.
pub struct Status {
    pub provisioned: bool,
    pub proxy_port_range: (u16, u16),
}

/// The install as `status` reports it. Without elevation the filter
/// engine cannot be read, and the range is the default one.
pub fn status() -> anyhow::Result<Status> {
    let filters = wfp::filter_status(&wfp::DEFAULT_SUBLAYER_GUID)?;
    let (low, high) = wfp::DEFAULT_PROXY_PORT_RANGE;
    let [low, high] = filters.port_range.unwrap_or([low, high]);
    Ok(Status {
        provisioned: install::provisioned(),
        proxy_port_range: (low, high),
    })
}

/// Converges the kept grants of `holders` for the sandbox account: each
/// holder ends up holding exactly the read, write and add-entry grants
/// and the denies it names, until a later `keep` of the same name or a
/// `forget`. Answers the best-effort stamps that were skipped, and adds
/// to `warnings` what is left for a later run, which the caller reports:
/// the library prints nothing.
pub fn keep(holders: &[Request], warnings: &mut Vec<String>) -> anyhow::Result<Vec<String>> {
    let sid = install::account_sid(user::SANDBOX_ACCOUNT)?
        .ok_or_else(|| anyhow::anyhow!("the account is not provisioned; run `srt-win install`"))?;
    keep::keep_all(holders, &sid, warnings)
}
