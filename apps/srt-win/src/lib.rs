// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! `srt-win` — the Windows sandbox account for the Hearthscale harness.
//!
//! `install` provisions a group and its one account. Every fenced
//! process runs as that account, launched from a non-elevated broker
//! via the Secondary Logon service, under a token fixed at spawn (see
//! [`token`]): the WFP fence blocks the account's egress except the
//! installed loopback range, and the kept grants ([`keep`]) give the
//! account the folders its holders name until they are released.
//!
//! Windows-only. Building on other platforms yields an empty crate so
//! a host-target `cargo check` does not error.

#![cfg(windows)]

pub mod cli;
pub use cli::run_from_args;

pub mod sam;
pub mod sid;
pub mod util;
pub mod wfp;

pub mod job;
pub mod launch;
pub mod self_protect;
pub mod token;
pub mod winsta;

pub mod acl;
pub mod ambient;
pub mod keep;
pub mod path_id;
pub mod reg;
pub mod state_db;

pub mod dpapi;
pub mod install;
pub mod logon;
pub mod runner;
pub mod user;
