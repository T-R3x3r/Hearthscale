//! Short random identifiers: an entry id, a turn id, a part id, a call
//! id, and the random hex of tokens and temporary names; and bytes as
//! lowercase hex, and back. The store mints an entry id again while its session
//! already holds it.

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
    hex(&buf)
}

/// Bytes as lowercase hex, two characters each.
pub fn hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .fold(String::with_capacity(bytes.len() * 2), |mut out, b| {
            let _ = write!(out, "{b:02x}");
            out
        })
}

/// The bytes hex text names, two characters each in either case; none
/// for text that is not hex.
pub fn from_hex(text: &str) -> Option<Vec<u8>> {
    if !text.len().is_multiple_of(2) {
        return None;
    }
    (0..text.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(text.get(at..at + 2)?, 16).ok())
        .collect()
}
