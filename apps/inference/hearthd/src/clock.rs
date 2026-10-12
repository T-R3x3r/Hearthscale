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

/// Milliseconds since the Unix epoch.
pub fn unix_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// The day of a Unix second as `2026-09-28`, in UTC.
pub fn date(at: u64) -> String {
    // Days to a civil date, after Howard Hinnant's `civil_from_days`.
    let z = (at / 86_400) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

/// A Unix millisecond in ISO 8601, in UTC: `2026-10-12T09:37:00.000Z`.
/// Two such times compare as their text does.
pub fn iso(millis: u64) -> String {
    let seconds = millis / 1000;
    let day = seconds % 86_400;
    format!(
        "{}T{:02}:{:02}:{:02}.{:03}Z",
        date(seconds),
        day / 3600,
        day % 3600 / 60,
        day % 60,
        millis % 1000
    )
}
