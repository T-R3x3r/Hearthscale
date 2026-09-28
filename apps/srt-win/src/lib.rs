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
// The by-handle guards for a folder that an elevated step takes over:
// an open that refuses a reparse point, then the owner and the DACL
// written through that handle.
pub use acl::{open_for_security_no_follow, set_handle_dacl_from_sddl, set_handle_owner_admins};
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
