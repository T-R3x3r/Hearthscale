//! The traits through which the platform's crates reach what the daemon
//! supplies.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogLevel {
    Info,
    Warn,
    Error,
}

/// The daemon's local log: one line per event. Prompts, tool arguments and
/// file paths never enter it. A write that fails loses the line, never the
/// caller's work.
pub trait Log: Send + Sync {
    fn write(&self, source: &str, level: LogLevel, message: &str);
}
