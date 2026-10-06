//! The fence on Windows, through Hearthscale's own sandbox helper
//! (`apps/srt-win`), linked as a library. Every fenced process runs as
//! the helper's one sandbox account. The folders a process is given are
//! granted to that account and kept for their owner, so the next process
//! of the same owner starts at once: Windows writes a folder's grant into
//! every file below it, which takes seconds for a project and is paid once
//! per folder. For the same reason commands are not given the home folder.
//! Forgetting an owner takes its folders back wherever no other owner
//! keeps them. No fenced process can open another's, so each keeps its
//! own proxy credential; the firewall lets the account reach nothing but
//! the fence's proxy on loopback.
//!
//! The grants are kept in this process. A command starts through the
//! helper's `exec`, which logs on as the account: the account must read
//! the program it starts, and it cannot read the user's profile, so the
//! helper built beside this program is copied into ProgramData first.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use indexmap::{IndexMap, IndexSet};
use ports::{Log, LogLevel};
use sha2::{Digest, Sha256};
use toolkit::ids::random_hex;
use toolkit::paths::is_inside_any;

use crate::runs::find_bash;
use crate::{Floor, Opened, RunPolicy, Wrapped};

/// How long giving the folders may take before the process says so.
const SLOW_KEEP: Duration = Duration::from_secs(2);

/// Commands get only their working folders: the home folder holds more
/// files than a grant can walk, and the file tools read it.
pub const REACHES_HOME: bool = false;

/// Where the sandbox account reads the helper from.
fn helper_home() -> PathBuf {
    std::env::var_os("ProgramData")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("C:\\ProgramData"))
        .join("hearthscale")
        .join("srt-win.exe")
}

fn digest(path: &Path) -> Option<Vec<u8>> {
    std::fs::read(path)
        .ok()
        .map(|bytes| Sha256::digest(bytes).to_vec())
}

/// Copies the helper built beside this program into ProgramData when the
/// copy there differs; the path of the copy, or the reason there is none.
fn place_helper() -> Result<PathBuf, String> {
    let source = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .with_file_name("srt-win.exe");
    let target = helper_home();
    let built = digest(&source).ok_or("the sandbox helper is not in this build of Hearthscale")?;
    if digest(&target).as_ref() != Some(&built) {
        if let Some(dir) = target.parent() {
            std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        std::fs::copy(&source, &target).map_err(|e| format!("{}: {e}", target.display()))?;
    }
    Ok(target)
}

/// The one elevated step: the helper provisions the sandbox account and
/// its network fence behind one administrator prompt. Answers whether the
/// person dismissed the prompt, and the outcome in words.
pub async fn setup() -> Result<(bool, String), String> {
    let helper = tokio::task::spawn_blocking(place_helper)
        .await
        .map_err(|e| e.to_string())??;
    let installed = tokio::process::Command::new(&helper)
        .arg("install")
        .stdin(std::process::Stdio::null())
        .creation_flags(crate::runs::CREATE_NO_WINDOW)
        .output()
        .await
        .map_err(|e| format!("the sandbox set-up failed: {e}"))?;
    match installed.status.code() {
        Some(0) => {}
        Some(10) => return Ok((true, "The administrator prompt was dismissed.".into())),
        code => {
            return Err(format!(
                "the sandbox set-up failed (exit {}): {}",
                code.map_or_else(|| "undefined".to_string(), |c| c.to_string()),
                String::from_utf8_lossy(&installed.stderr).trim()
            ));
        }
    }
    let status = tokio::task::spawn_blocking(srt_win::status)
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("{e:#}"))?;
    Ok((
        false,
        if status.provisioned {
            "The sandbox account and the network fence are installed."
        } else {
            "The set-up ran but the sandbox account is still missing."
        }
        .into(),
    ))
}

fn text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

pub struct Sandbox {
    floor: Floor,
    helper: std::sync::OnceLock<PathBuf>,
    /// Where the helper library's warnings go.
    log: Arc<dyn Log>,
}

impl Sandbox {
    pub fn new(floor: Floor, log: Arc<dyn Log>) -> Sandbox {
        Sandbox {
            floor,
            helper: std::sync::OnceLock::new(),
            log,
        }
    }

    /// Writes what the helper library left for a later run to the log.
    fn report(&self, warnings: &[String]) {
        for line in warnings {
            self.log.write("fence", LogLevel::Warn, line);
        }
    }

    /// The loopback ports the fence's proxy may listen on, or the reason
    /// the sandbox cannot run on this machine.
    pub async fn open(&self) -> Result<Opened, String> {
        let helper = tokio::task::spawn_blocking(place_helper)
            .await
            .map_err(|e| e.to_string())??;
        let _ = self.helper.set(helper);
        let status = tokio::task::spawn_blocking(srt_win::status)
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| format!("{e:#}"))?;
        if !status.provisioned {
            return Err(
                "the Windows sandbox is not set up; run the administrator step in Settings".into(),
            );
        }
        let (low, high) = status.proxy_port_range;
        Ok(Opened {
            ports: (low..=high).collect(),
            enforced_through: "a sandbox account, file permissions and a network fence",
            keeps: "each one keeps the hosts it started with, and reaches the folders given to any of them until their app or conversation is removed",
        })
    }

    /// The holders one process's folders are kept under: one per owner,
    /// named by the owner and the process's label, each with the floor's
    /// denies inside what it reaches. The data root is denied as a whole
    /// rather than by its entries: a file the platform saves by a rename is
    /// a new file that inherits its folder's deny and would lose one of its
    /// own, and the folders a process is given inside the root carry grants
    /// of their own, which come first.
    fn holders(&self, policy: &RunPolicy, label: &str) -> Vec<srt_win::Request> {
        let data_root = std::slice::from_ref(&self.floor.data_root);
        let denied: Vec<PathBuf> = self
            .floor
            .deny_read
            .iter()
            .filter(|p| !is_inside_any(p, data_root))
            .cloned()
            .chain([self.floor.data_root.clone()])
            .collect();
        type Held = (IndexSet<PathBuf>, IndexSet<PathBuf>, IndexSet<PathBuf>);
        let mut by_owner: IndexMap<&str, Held> = IndexMap::new();
        for folders in &policy.folders {
            let held = by_owner.entry(folders.owner.as_str()).or_default();
            held.0.extend(folders.write.iter().cloned());
            held.1.extend(folders.read.iter().cloned());
            held.2.extend(folders.create.iter().cloned());
        }
        by_owner
            .into_iter()
            .map(|(owner, (write, read, create))| {
                let write: Vec<PathBuf> = write.into_iter().collect();
                let read: Vec<PathBuf> = read
                    .into_iter()
                    .filter(|p| !is_inside_any(p, &write))
                    .collect();
                let create: Vec<PathBuf> = create
                    .into_iter()
                    .filter(|p| !is_inside_any(p, &write))
                    .collect();
                let reach: Vec<PathBuf> = write.iter().chain(&read).cloned().collect();
                srt_win::Request {
                    name: format!("{owner} {label}"),
                    read: read.iter().map(|p| text(p)).collect(),
                    write: write.iter().map(|p| text(p)).collect(),
                    create: create.iter().map(|p| text(p)).collect(),
                    deny_read: denied
                        .iter()
                        .filter(|p| is_inside_any(p, &reach))
                        .map(|p| text(p))
                        .collect(),
                    deny_write: if is_inside_any(&self.floor.data_root, &write) {
                        vec![text(&self.floor.data_root)]
                    } else {
                        Vec::new()
                    },
                }
            })
            .collect()
    }

    /// Gives the sandbox account the folders of a process under a label
    /// and a policy, kept for their owners.
    pub async fn ready(&self, label: &str, policy: &RunPolicy) -> Result<(), String> {
        let holders = self.holders(policy, label);
        let (kept, warnings) = tokio::task::spawn_blocking(move || {
            let mut warnings = Vec::new();
            (srt_win::keep(&holders, &mut warnings), warnings)
        })
        .await
        .map_err(|e| e.to_string())?;
        self.report(&warnings);
        kept.map(|_| ())
            .map_err(|e| format!("the sandbox helper could not keep: {e:#}"))
    }

    /// One command under a policy. The helper starts in the folder its
    /// own process starts in, so the working folder reaches it through the
    /// spawn.
    pub async fn wrap(
        &self,
        command: &str,
        policy: &RunPolicy,
        proxy: (&str, &str),
        label: &str,
        on_wait: Option<&(dyn Fn(&str) + Send + Sync)>,
        env: &[(String, String)],
    ) -> Result<Wrapped, String> {
        let helper = self
            .helper
            .get()
            .ok_or("the sandbox helper is not placed")?
            .clone();
        let keeping = self.ready(label, policy);
        tokio::pin!(keeping);
        tokio::select! {
            kept = &mut keeping => kept?,
            _ = tokio::time::sleep(SLOW_KEEP) => {
                if let Some(on_wait) = on_wait {
                    on_wait("Preparing a folder for the sandbox; each folder is prepared once");
                }
                keeping.await?;
            }
        }
        // A folder of the run's own, inside the kept temp folder, holds its
        // home and its temp, so nothing one run leaves in the account's
        // profile reaches the next.
        let own = self.floor.temp_dir.join("runs").join(random_hex(8));
        let temp = own.join("tmp");
        std::fs::create_dir_all(&temp).map_err(|e| format!("{}: {e}", temp.display()))?;
        // Schannel checks a certificate's revocation over a connection of its
        // own, which ignores the proxy and meets the firewall: curl, which
        // reads its home's .curlrc, checks it where it can, and git speaks TLS
        // through OpenSSL, which does not check it.
        std::fs::write(own.join(".curlrc"), "ssl-revoke-best-effort\n")
            .map_err(|e| format!("{}: {e}", own.display()))?;
        let (http, socks) = proxy;
        let mut overlay: IndexMap<String, String> = env.iter().cloned().collect();
        for (key, value) in [
            ("PATH", std::env::var("PATH").unwrap_or_default()),
            ("PATHEXT", std::env::var("PATHEXT").unwrap_or_default()),
            ("HOME", text(&own)),
            ("USERPROFILE", text(&own)),
            ("TEMP", text(&temp)),
            ("TMP", text(&temp)),
            ("HTTP_PROXY", http.into()),
            ("HTTPS_PROXY", http.into()),
            ("http_proxy", http.into()),
            ("https_proxy", http.into()),
            ("ALL_PROXY", socks.into()),
            ("all_proxy", socks.into()),
            (
                "GIT_CONFIG_PARAMETERS",
                "'http.proxyAuthMethod=basic' 'http.sslBackend=openssl' 'safe.directory=*'".into(),
            ),
        ] {
            overlay.insert(key.into(), value);
        }
        let mut argv = vec![text(&helper), "exec".into()];
        for (key, value) in overlay {
            argv.extend(["--env".into(), format!("{key}={value}")]);
        }
        argv.extend([
            "--quiet".into(),
            "--".into(),
            text(&find_bash()?),
            "-c".into(),
            command.into(),
        ]);
        Ok(Wrapped {
            argv,
            env: std::env::vars_os().collect(),
            own: Some(own),
        })
    }

    /// Takes back what the sandbox keeps for an owner that ended and for
    /// every owner inside it.
    pub async fn forget(&self, owner: &str) -> Result<(), String> {
        let prefixes = vec![format!("{owner} "), format!("{owner}/")];
        let (released, warnings) = tokio::task::spawn_blocking(move || {
            let mut warnings = Vec::new();
            (srt_win::forget(&prefixes, &mut warnings), warnings)
        })
        .await
        .map_err(|e| e.to_string())?;
        self.report(&warnings);
        released.map(|_| ()).map_err(|e| format!("{e:#}"))
    }
}
