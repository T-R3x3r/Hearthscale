//! Who may do what: the append-only authority log, attachments and their
//! tokens, grants, levels, the principals a request carries, how a route
//! answers a refusal, and the OS keychain that holds the platform's
//! secrets.

pub mod grants;
pub mod http;
pub mod levels;
pub mod log;
pub mod principals;
pub mod secrets;
pub mod tokens;

use std::fmt;
use std::path::Path;

use contract::surface::ErrorCode;

use crate::principals::Refusal;

/// A failure of an authority change: a refusal with its code, or a fault
/// in words.
#[derive(Debug)]
pub enum Error {
    Refused(Refusal),
    Failed(String),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Refused(refusal) => f.write_str(&refusal.message),
            Error::Failed(message) => f.write_str(message),
        }
    }
}

impl std::error::Error for Error {}

impl From<Refusal> for Error {
    fn from(refusal: Refusal) -> Self {
        Error::Refused(refusal)
    }
}

impl Error {
    /// A refusal with its code and words.
    pub fn refused(code: ErrorCode, message: impl Into<String>) -> Error {
        Error::Refused(Refusal::new(code, message))
    }
}

/// A failed save of one of the platform's own files in the data folder,
/// in words; a failure the system names no known kind for keeps its own
/// message.
pub fn save_failure(e: std::io::Error, file: &Path) -> Error {
    use std::io::ErrorKind;
    match e.kind() {
        ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem | ErrorKind::ResourceBusy => {
            let folder = file
                .parent()
                .map(|p| p.display().to_string())
                .unwrap_or_default();
            let name = file
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            Error::Failed(format!(
                "The change was not saved: the data folder {folder} or {name} is read-only, or another program is using it."
            ))
        }
        ErrorKind::StorageFull => Error::Refused(Refusal::new(
            ErrorCode::StorageFull,
            "The change was not saved: the disk is full.",
        )),
        _ => Error::Failed(e.to_string()),
    }
}
