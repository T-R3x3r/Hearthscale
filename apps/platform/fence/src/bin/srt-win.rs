//! The Windows sandbox helper, built from the `srt-win` library beside
//! `hearthp`: the fence copies it where the sandbox account can read it
//! and starts every fenced command through its `exec`.

#[cfg(windows)]
fn main() {
    std::process::exit(srt_win::run_from_args(std::env::args_os()));
}

#[cfg(not(windows))]
fn main() {
    eprintln!("srt-win: Windows only");
    std::process::exit(2);
}
