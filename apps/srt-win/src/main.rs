// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! `srt-win` binary — a thin shim over [`srt_win::run_from_args`].
//! The CLI dispatch lives in `cli.rs`.

#[cfg(windows)]
fn main() {
    std::process::exit(srt_win::run_from_args(std::env::args_os()));
}

#[cfg(not(windows))]
fn main() {
    eprintln!("srt-win: Windows only");
    std::process::exit(2);
}
