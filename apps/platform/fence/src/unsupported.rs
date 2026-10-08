//! macOS and Linux: this platform has no sandbox of its own there, so the
//! probe reports the fence as not enforced with the reason, and no command
//! is fenced.

use std::sync::Arc;

use ports::Log;

use crate::{Floor, Opened, RunPolicy, Wrapped};

const NONE: &str = "this platform has no sandbox provider";

/// Commands run unfenced and reach every folder, the home root included.
pub const REACHES_HOME: bool = true;

/// The elevated set-up step, which only Windows has.
pub async fn setup() -> Result<(bool, String), String> {
    Err("the elevated setup step exists on Windows only".into())
}

pub struct Sandbox;

impl Sandbox {
    pub fn new(_floor: Floor, _log: Arc<dyn Log>) -> Sandbox {
        Sandbox
    }

    pub async fn open(&self) -> Result<Opened, String> {
        Err(NONE.into())
    }

    pub async fn ready(&self, _label: &str, _policy: &RunPolicy) -> Result<(), String> {
        Err(NONE.into())
    }

    pub async fn wrap(
        &self,
        _command: &str,
        _policy: &RunPolicy,
        _proxy: (&str, &str),
        _label: &str,
        _on_wait: Option<&(dyn Fn(&str) + Send + Sync)>,
        _env: &[(String, String)],
    ) -> Result<Wrapped, String> {
        Err(NONE.into())
    }

    pub async fn forget(&self, _owner: &str) -> Result<(), String> {
        Err(NONE.into())
    }

    pub async fn forget_gone(
        &self,
        _gone: &(dyn Fn(&str) -> bool + Send + Sync),
    ) -> Result<(), String> {
        Err(NONE.into())
    }
}
