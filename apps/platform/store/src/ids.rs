//! Identifier minting for the session log: time-ordered session ids so the
//! store lists newest-first without parsing, and short ids for entries,
//! turns and parts; the store mints an entry id again while its session
//! already holds it.

use std::fmt::Write;

use uuid::Uuid;

/// UUIDv7: 48 bits of milliseconds, then random. Sorts by creation time.
pub fn uuidv7() -> String {
    Uuid::now_v7().to_string()
}

/// 8 hex characters: an entry id, a turn id, a part id.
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
