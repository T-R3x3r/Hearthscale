//! The wall clock as records stamp it.

/// A span of seconds in words, to the largest whole unit: "40 seconds",
/// "6 minutes", "2 hours".
pub fn duration_words(seconds: u64) -> String {
    let (count, unit) = match seconds {
        s if s < 120 => (s, "second"),
        s if s < 2 * 3600 => (s / 60, "minute"),
        s => (s / 3600, "hour"),
    };
    format!("{count} {unit}{}", if count == 1 { "" } else { "s" })
}

/// Seconds since the Unix epoch.
pub fn unix_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
