//! `hearthp`: the platform daemon and the `hearthscale` command, one
//! program with one entry. `serve` runs the daemon; `sandbox`, `fsck`,
//! `logs`, `pack`, `publish`, `import`, `backup`, `restore` and `pair`
//! with an endpoint id run alone; every other command is a client of the
//! running daemon, found through the discovery file of the data root. On
//! Linux the fence also starts this program inside its sandbox, ahead of
//! each fenced command; `read` starts it to take the text out of a PDF
//! or an office document.

mod boot;
mod cli;
mod discovery;
mod format;
mod log;
mod outlet;
mod paths;

use std::process::ExitCode;

fn main() -> ExitCode {
    #[cfg(target_os = "linux")]
    if std::env::args_os()
        .nth(1)
        .is_some_and(|word| word == fence::INSIDE)
    {
        return fence::inside(std::env::args_os().skip(2));
    }
    if std::env::args_os()
        .nth(1)
        .is_some_and(|word| word == extract::CHILD)
    {
        return extract::child(std::env::args_os().skip(2));
    }
    let argv: Vec<String> = std::env::args_os()
        .skip(1)
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect();
    cli::run(argv)
}
