//! The fence on macOS: every fenced process starts under sandbox-exec with
//! a profile written for it (see `seatbelt`), which keeps it to the
//! system's folders and its own, lets it reach the fence's proxy on
//! loopback and nothing else, and keeps it from the keychain's services.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use contract::events::FenceTry;
use ports::Log;

use crate::posix::{self, KEEPS};
pub use crate::posix::{REACHES_HOME, setup, temp_name};
use crate::proxy::{FenceProxy, ProxyPass};
use crate::runs::{RunOutcome, find_bash, shell_quote};
use crate::seatbelt::{Profile, profile};
use crate::{Floor, Opened, RunPolicy, Wrapped};

const SANDBOX_EXEC: &str = "/usr/bin/sandbox-exec";

/// The folders of people and of the machine's temporary files, which a
/// fenced process reads only where it was given them.
const PEOPLE: [&str; 5] = [
    "/Users",
    "/Volumes",
    "/private/tmp",
    "/private/var/folders",
    "/private/var/root",
];

pub struct Sandbox {
    floor: Floor,
}

impl Sandbox {
    pub fn new(floor: Floor, _log: Arc<dyn Log>) -> Sandbox {
        Sandbox { floor }
    }

    pub async fn open(&self, _proxy: &Arc<FenceProxy>) -> Result<Opened, String> {
        posix::hold_temp(&self.floor.temp_dir)?;
        if !Path::new(SANDBOX_EXEC).is_file() {
            return Err(format!("{SANDBOX_EXEC} is missing"));
        }
        Ok(Opened {
            ports: vec![0, 0],
            enforced_through: "macOS sandbox-exec",
            keeps: KEEPS,
        })
    }

    pub async fn ready(&self, _label: &str, _policy: &RunPolicy) -> Result<(), String> {
        Ok(())
    }

    /// One command under a policy, with the run's own folder as its home
    /// and its temp.
    pub async fn wrap(
        &self,
        command: &str,
        policy: &RunPolicy,
        pass: &ProxyPass,
        _label: &str,
        _on_wait: Option<&(dyn Fn(&str) + Send + Sync)>,
        env: &[(String, String)],
    ) -> Result<Wrapped, String> {
        let own = posix::run_folder(&self.floor.temp_dir)?;
        let reach = posix::reach(&self.floor, policy);
        let people: Vec<PathBuf> = PEOPLE.iter().map(PathBuf::from).collect();
        let ports = pass.ports();
        // A profile names a path that does not exist yet as it names any
        // other, so a new path the process may make is written as one.
        let write: Vec<PathBuf> = reach.write.iter().chain(&reach.create).cloned().collect();
        let written = profile(&Profile {
            people: &people,
            read: &reach.read,
            write: &write,
            hidden: &reach.hidden,
            ports: [ports.http, ports.socks],
        });
        Ok(Wrapped {
            argv: vec![
                SANDBOX_EXEC.into(),
                "-p".into(),
                written,
                find_bash()?.to_string_lossy().into_owned(),
                "-c".into(),
                command.into(),
            ],
            env: posix::environment(&own, pass, env),
            own: Some(own),
            live: None,
        })
    }

    pub async fn forget(&self, _owner: &str) -> Result<(), String> {
        Ok(())
    }

    pub async fn forget_gone(
        &self,
        _gone: &(dyn Fn(&str) -> bool + Send + Sync),
    ) -> Result<(), String> {
        Ok(())
    }
}

/// The keychain try: one lookup of the platform's bootstrap token.
pub fn keychain_try(service: &str) -> String {
    format!(
        "security find-generic-password -s {} -a bootstrap >/dev/null 2>&1",
        shell_quote(service)
    )
}

/// What a keychain run shows: reachable when the lookup found the token,
/// untested when `security` did not run, and blocked otherwise.
pub fn read_keychain(_service: &str, keychain: &RunOutcome) -> FenceTry {
    match keychain.code {
        Some(0) => FenceTry::Reachable,
        None | Some(127) => FenceTry::Untested,
        Some(_) => FenceTry::Blocked,
    }
}
