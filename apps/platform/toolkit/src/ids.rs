//! Short random identifiers: an entry id, a turn id, a part id, a call
//! id, and the random hex of tokens and temporary names. The store mints
//! an entry id again while its session already holds it.

use std::fmt::Write;

/// 8 hex characters.
pub fn short_id() -> String {
    random_hex(4)
}

/// `bytes` bytes from the operating system's random source, as lowercase
/// hex.
pub fn random_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    getrandom::fill(&mut buf).expect("the operating system's random source answers");
    buf.iter()
        .fold(String::with_capacity(bytes * 2), |mut out, b| {
            let _ = write!(out, "{b:02x}");
            out
        })
}
