//! The platform's durable files: the JSONL session store and its SQLite
//! index, the content-addressed assets, the global sequence, and the
//! data-root lock.

pub mod assets;
pub mod clock;
pub mod disk;
pub mod ids;
pub mod index;
pub mod jsonl;
pub mod lock;
mod log_port;
pub mod seq;
pub mod sessions;

use std::fmt;

/// A failure of the store, in words.
#[derive(Debug)]
pub enum Error {
    Io(std::io::Error),
    Sqlite(rusqlite::Error),
    Json(serde_json::Error),
    /// The session refuses every append until the daemon starts again.
    Frozen,
    Message(String),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Io(e) => e.fmt(f),
            Error::Sqlite(e) => e.fmt(f),
            Error::Json(e) => e.fmt(f),
            Error::Frozen => f.write_str(
                "This conversation is not saved until Hearthscale starts again: a save failed on a full disk and could not be undone.",
            ),
            Error::Message(m) => f.write_str(m),
        }
    }
}

impl std::error::Error for Error {}

impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Error::Io(e)
    }
}

impl From<rusqlite::Error> for Error {
    fn from(e: rusqlite::Error) -> Self {
        Error::Sqlite(e)
    }
}

impl From<serde_json::Error> for Error {
    fn from(e: serde_json::Error) -> Self {
        Error::Json(e)
    }
}

pub type Result<T> = std::result::Result<T, Error>;
