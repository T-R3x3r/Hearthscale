//! A failure with a code the contract names, carried through `anyhow` so a
//! route can answer `{ error: { code, message } }` for it.

use std::fmt;

#[derive(Debug)]
pub struct Fail {
    pub code: &'static str,
    pub message: String,
}

impl fmt::Display for Fail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for Fail {}

pub fn fail(code: &'static str, message: impl Into<String>) -> anyhow::Error {
    anyhow::Error::new(Fail {
        code,
        message: message.into(),
    })
}

/// The code of a failure: the one a coded failure carries, else
/// `engine_failed`.
pub fn code(error: &anyhow::Error) -> &'static str {
    error
        .downcast_ref::<Fail>()
        .map_or("engine_failed", |failure| failure.code)
}

/// The words of a failure, without the code a coded one carries in front.
pub fn message(error: &anyhow::Error) -> String {
    match error.downcast_ref::<Fail>() {
        Some(failure) => failure.message.clone(),
        None => format!("{error:#}"),
    }
}
