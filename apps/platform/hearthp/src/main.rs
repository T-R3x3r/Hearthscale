//! `hearthp`: the platform daemon and the `hearthscale` command, one
//! program with one entry. `serve` runs the daemon; `sandbox`, `fsck`,
//! `logs`, `pack`, `publish` and `import` run alone; every other command
//! is a client of the running daemon, found through the discovery file of
//! the data root.

mod boot;
mod cli;
mod discovery;
mod format;
mod log;
mod outlet;
mod paths;

use std::process::ExitCode;

fn main() -> ExitCode {
    let argv: Vec<String> = std::env::args_os()
        .skip(1)
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect();
    cli::run(argv)
}
