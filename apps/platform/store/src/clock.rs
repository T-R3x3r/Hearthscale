//! Moments as every file and answer writes them.

use chrono::{DateTime, SecondsFormat, Utc};

/// Now, as `2026-10-01T12:00:00.000Z`: UTC with milliseconds.
pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// A moment of the system's clock, as `now_iso` writes one.
pub fn iso_of(at: std::time::SystemTime) -> String {
    DateTime::<Utc>::from(at).to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// The milliseconds since the epoch a moment written by `now_iso` names.
pub fn millis_of(iso: &str) -> Option<i64> {
    DateTime::parse_from_rfc3339(iso)
        .ok()
        .map(|t| t.timestamp_millis())
}
