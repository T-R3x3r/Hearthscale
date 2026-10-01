//! The platform's durable files: the JSONL session store and its SQLite
//! index, the content-addressed assets, the global sequence, and the
//! data-root lock.

pub mod assets;
pub mod clock;
pub mod files;
pub mod ids;
pub mod index;
pub mod jsonl;
pub mod lock;
pub mod seq;
pub mod sessions;

use std::fmt;

/// A failure of the store, in words.
#[derive(Debug)]
pub enum Error {
    Io(std::io::Error),
    Sqlite(rusqlite::Error),
    Json(serde_json::Error),
    Message(String),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Io(e) => e.fmt(f),
            Error::Sqlite(e) => e.fmt(f),
            Error::Json(e) => e.fmt(f),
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
