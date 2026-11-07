//! The fence on Windows, through Microsoft's MXC: every fenced process runs
//! in a container of its own, which reaches the folders it started with and
//! the fence's proxy. A command runs through the shell that ships with
//! Hearthscale, whose runtime and programs are built to start in a container.
//!
//! `hearthscale-fence` beside this program starts the container, so a process
//! is one program to its caller, its streams and its exit code the command's.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use contract::events::FenceTry;
use indexmap::IndexMap;

use crate::contained::Job;
use crate::proxy::{FenceProxy, ProxyPass};
use crate::reach::{make_new, reach};
use crate::runs::{RunOutcome, SHELL_NATIVE, find_bash, shell_root};
use crate::{Floor, RunPolicy, Wrapped, text};

/// The name of the fence's temp folder, inside the user's own temp.
pub fn temp_name() -> String {
    "hearthscale-sandbox".into()
}

/// The filter the fenced keychain try lists credentials with; `cmdkey`
/// names it above what it found.
const KEYCHAIN_FILTER: &str = "bootstrap.*";

/// The keychain try: a listing of the credentials of whoever runs it,
/// among them the platform's, whose target is `<account>.<service>`; MSYS
/// would otherwise rewrite `/list` into a path.
pub fn keychain_try(_service: &str) -> String {
    format!("MSYS_NO_PATHCONV=1 cmdkey '/list:{KEYCHAIN_FILTER}'")
}

/// What a keychain run shows: reachable when the platform's own
/// credential is listed, and blocked when `cmdkey` listed with the try's
/// filter and did not list it; a run that listed nothing with the filter
/// leaves the try untested.
pub fn read_keychain(service: &str, keychain: &RunOutcome) -> FenceTry {
    if keychain.output.contains(&format!("bootstrap.{service}")) {
        FenceTry::Reachable
    } else if keychain.code == Some(0) && keychain.output.contains(KEYCHAIN_FILTER) {
        FenceTry::Blocked
    } else {
        FenceTry::Untested
    }
}

/// One argument of a command line, as Windows programs read it back.
fn quoted(arg: &str) -> String {
    let mut out = String::from("\"");
    let mut slashes = 0;
    for ch in arg.chars() {
        match ch {
            '\\' => slashes += 1,
            '"' => {
                out.extend(std::iter::repeat_n('\\', slashes * 2 + 1));
                out.push('"');
                slashes = 0;
            }
            _ => {
                out.extend(std::iter::repeat_n('\\', slashes));
                out.push(ch);
                slashes = 0;
            }
        }
    }
    out.extend(std::iter::repeat_n('\\', slashes * 2));
    out.push('"');
    out
}

/// The variables of the daemon's environment a fenced command starts with:
/// what Windows programs need to run, and its locale and time zone. Windows
/// points a container's `LOCALAPPDATA`, `APPDATA` and temp folder at a private
/// folder of the container's own, which goes with it, and `/tmp` is that temp
/// folder.
const PASSED: [&str; 14] = [
    "SystemRoot",
    "SystemDrive",
    "windir",
    "ComSpec",
    "PATHEXT",
    "OS",
    "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE",
    "ProgramData",
    "LOCALAPPDATA",
    "APPDATA",
    "LANG",
    "LANGUAGE",
    "TZ",
];

/// The folders on the daemon's path, which a command reads so that it runs the
/// person's programs. Windows' own folders are open to every container, and a
/// folder that holds the person's home would open that home.
fn tool_folders(path: &str) -> Vec<PathBuf> {
    let system = std::env::var_os("SystemRoot").map(PathBuf::from);
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from);
    std::env::split_paths(path)
        .filter(|folder| {
            std::fs::read_dir(folder).is_ok()
                && !system.as_ref().is_some_and(|s| folder.starts_with(s))
                && !home.as_ref().is_some_and(|h| h.starts_with(folder))
        })
        .collect()
}

pub struct Sandbox {
    floor: Floor,
}

impl Sandbox {
    pub fn new(floor: Floor) -> Sandbox {
        Sandbox { floor }
    }

    /// The words the status names this sandbox by. A build of Windows with no
    /// container says so at the probe's first command.
    pub async fn open(&self, _proxy: &Arc<FenceProxy>) -> Result<&'static str, String> {
        Ok("a Windows container")
    }

    /// One command under a policy, with the run's own folder as its home.
    /// The program starts in the folder its own process starts in, so the
    /// working folder reaches it through the spawn.
    pub async fn wrap(
        &self,
        command: &str,
        own: &Path,
        policy: &RunPolicy,
        pass: &ProxyPass,
        env: &[(String, String)],
    ) -> Result<Wrapped, String> {
        // Schannel checks a certificate's revocation over a connection of
        // its own, which ignores the proxy and meets the container: curl,
        // which reads its home's .curlrc, checks it where it can, and git
        // speaks TLS through OpenSSL, which does not check it.
        std::fs::write(own.join(".curlrc"), "ssl-revoke-best-effort\n")
            .map_err(|e| format!("{}: {e}", own.display()))?;

        let mut reach = reach(&self.floor, policy);
        make_new(&mut reach);
        let shell = shell_root()?;
        let path = std::env::var("PATH").unwrap_or_default();
        let mut read = reach.read;
        read.push(shell.clone());
        read.extend(tool_folders(&path));

        let mut all: IndexMap<String, String> = PASSED
            .iter()
            .filter_map(|key| Some(((*key).to_string(), std::env::var(key).ok()?)))
            .collect();
        all.extend(env.iter().cloned());
        for (key, value) in [
            (
                "PATH",
                format!(
                    "{};{};{path}",
                    text(&shell.join(SHELL_NATIVE).join("bin")),
                    text(&shell.join("usr").join("bin"))
                ),
            ),
            ("HOME", text(own)),
            ("USERPROFILE", text(own)),
            (
                "GIT_CONFIG_PARAMETERS",
                "'http.proxyAuthMethod=basic' 'http.sslBackend=openssl' 'safe.directory=*'".into(),
            ),
        ] {
            all.insert(key.into(), value);
        }
        let job = Job {
            command: format!("{} -c {}", quoted(&text(&find_bash()?)), quoted(command)),
            read,
            write: reach.write,
            denied: reach.hidden,
            proxy: Some(pass.http.clone()),
            env: all.into_iter().collect(),
        };
        Ok(Wrapped {
            argv: job.written_to(own)?,
            env: std::env::vars_os().collect(),
        })
    }
}
