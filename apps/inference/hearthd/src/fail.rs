//! A failure with a code the contract names, carried through `anyhow` so a
//! route can answer `{ error: { code, message } }` for it.

use std::fmt;

#[derive(Debug)]
pub struct Fail {
    pub code: &'static str,
    pub message: String,
    /// How the runtime's process ended, where its end is the failure.
    pub ended: Option<Ended>,
}

/// How a runtime's process ended: the code it exited with or the signal
/// that ended it, and the source position of the line that says why.
#[derive(Debug, Clone, Default)]
pub struct Ended {
    pub exit_code: Option<i64>,
    pub signal: Option<i32>,
    pub place: Option<String>,
}

impl Ended {
    /// The end of a process from its status and the line that says why.
    pub fn of(status: std::process::ExitStatus, line: &str) -> Ended {
        #[cfg(unix)]
        let signal = std::os::unix::process::ExitStatusExt::signal(&status);
        #[cfg(not(unix))]
        let signal = None;
        Ended {
            exit_code: status.code().map(|code| exit_code(code.into())),
            signal,
            place: crate::diagnostics::place(line),
        }
    }
}

/// An exit code as the system states it: Windows states a code such as
/// 0xC0000005 unsigned.
pub fn exit_code(code: i64) -> i64 {
    if cfg!(windows) && (i64::from(i32::MIN)..0).contains(&code) {
        i64::from(code as i32 as u32)
    } else {
        code
    }
}

/// How the runtime's process of a failure ended, where the failure says.
pub fn ended(error: &anyhow::Error) -> Ended {
    error
        .downcast_ref::<Fail>()
        .and_then(|failure| failure.ended.clone())
        .unwrap_or_default()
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
        ended: None,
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
