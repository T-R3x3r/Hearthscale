//! Time-ordered session ids, so the store lists newest-first without
//! parsing.

use uuid::Uuid;

/// UUIDv7: 48 bits of milliseconds, then random. Sorts by creation time.
pub fn uuidv7() -> String {
    Uuid::now_v7().to_string()
}
