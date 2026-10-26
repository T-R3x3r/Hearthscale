//! The fence on Windows, through Hearthscale's own sandbox helper
//! (`apps/srt-win`), linked as a library. Every fenced process runs as
//! the helper's one sandbox account. The folders a process is given are
//! granted to that account and kept for their owner, so the next process
//! of the same owner starts at once: Windows writes a folder's grant into
//! every file below it, which takes seconds for a project and is paid once
//! per folder. For the same reason commands are not given the home folder.
//! Forgetting an owner takes its folders back wherever no other owner
//! keeps them. The account is one for the whole computer, so every daemon
//! of every Windows user keeps its grants there: a holder's name starts
//! with its daemon's data root, and a daemon converges and forgets only the
//! holders of its own. No fenced process can open another's, so each keeps its own proxy
//! credential; the firewall lets the account reach nothing but the fence's
//! proxy on loopback.
//!
//! The grants are kept in this process. A command starts through the
//! helper's `exec`, which logs on as the account: the account must read
//! the program it starts, and it cannot read the user's profile, so the
//! helper built beside this program is placed in ProgramData first.

use std::fs::{File, OpenOptions};
use std::io::{Read, Write as _};
use std::os::windows::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use contract::events::FenceTry;
use indexmap::{IndexMap, IndexSet};
use ports::{Log, LogLevel};
use sha2::{Digest, Sha256};
use toolkit::ids::{hex, random_hex};
use toolkit::paths::is_inside_any;
use windows_sys::Win32::Storage::FileSystem::{
    DELETE, FILE_FLAG_DELETE_ON_CLOSE, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE,
};

use crate::proxy::{FenceProxy, ProxyPass};
use crate::runs::{RunOutcome, find_bash};
use crate::{FENCE_OWNER, Floor, Opened, RunPolicy, Wrapped, dirname};

/// How long giving the folders may take before the process says so.
const SLOW_KEEP: Duration = Duration::from_secs(2);

/// Commands get only their working folders: the home folder holds more
/// files than a grant can walk, and the file tools read it.
pub const REACHES_HOME: bool = false;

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

/// Why the sandbox helper did not start a run's command: its words when
/// the account cannot start in the run's working folder.
pub fn not_started(outcome: &RunOutcome) -> Option<String> {
    (outcome.code == Some(srt_win::EXIT_WORKING_FOLDER))
        .then(|| srt_win::working_folder_words(&outcome.stderr))
        .flatten()
}

/// A folder the probe makes in the root of the drive that holds the
/// fence's temp folder. It inherits the root's DACL, whose stock form
/// gives every account Modify, and no owner gives it, so a fenced
/// command's write there must be refused. It goes when dropped.
pub struct Ungiven(PathBuf);

impl Ungiven {
    pub fn make(temp_dir: &Path) -> Result<Ungiven, String> {
        let root = temp_dir.ancestors().last().unwrap_or(temp_dir);
        let folder = root.join(format!("hearthscale-probe-{}", random_hex(8)));
        std::fs::create_dir(&folder).map_err(|e| format!("{}: {e}", folder.display()))?;
        Ok(Ungiven(folder))
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for Ungiven {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Where the sandbox account reads the helpers from.
fn helper_dir() -> PathBuf {
    std::env::var_os("ProgramData")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("C:\\ProgramData"))
        .join("hearthscale")
}

/// The start of a placed helper's file name; the rest is its digest.
const PLACED: &str = "srt-win-";

/// What ends the data root a holder's name starts with: no path holds it.
const ROOT_END: char = '|';

/// The error of an open that another handle's sharing refuses.
const SHARING_VIOLATION: i32 = 32;

/// How often, and how far apart, a hold is tried again while a placement
/// of the same build writes the file.
const HOLD_TRIES: u32 = 50;
const HOLD_PAUSE: Duration = Duration::from_millis(20);

/// This build's helper where the sandbox account reads it, held open for
/// as long as the fence lives. The hold shares the file with readers
/// only, so while it is open nothing writes, renames or removes the file,
/// and a fence of another build leaves it in place.
struct Placed {
    path: PathBuf,
    _held: File,
}

/// Opens a file for reading, shared with readers alone, when its bytes
/// have the digest. A fence of the same build that places the file at the
/// same moment holds it open for writing until its own hold opens, so the
/// open is tried again while the file is shared that way.
fn hold(path: &Path, digest: &[u8]) -> Option<File> {
    let mut tries = 0;
    let mut file = loop {
        match OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(path)
        {
            Ok(file) => break file,
            Err(e) if e.raw_os_error() == Some(SHARING_VIOLATION) && tries < HOLD_TRIES => {
                tries += 1;
                std::thread::sleep(HOLD_PAUSE);
            }
            Err(_) => return None,
        }
    };
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes).ok()?;
    (Sha256::digest(&bytes).as_slice() == digest).then_some(file)
}

/// Writes the helper's bytes beside its place and renames them into it.
/// From its creation to its hold the new file always has a handle open,
/// so no other fence's clearing removes it in between; a fence of the
/// same build that places it at the same moment leaves the same bytes.
fn write_into(dir: &Path, path: &Path, bytes: &[u8], digest: &[u8]) -> Result<File, String> {
    let at = |p: &Path, e: std::io::Error| format!("{}: {e}", p.display());
    std::fs::create_dir_all(dir).map_err(|e| at(dir, e))?;
    let part = path.with_extension(format!("{}.part", random_hex(4)));
    let mut written = OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_DELETE)
        .open(&part)
        .map_err(|e| at(&part, e))?;
    if let Err(e) = written.write_all(bytes).and_then(|()| written.sync_all()) {
        let _ = std::fs::remove_file(&part);
        return Err(at(&part, e));
    }
    if let Err(e) = std::fs::rename(&part, path) {
        let _ = std::fs::remove_file(&part);
        drop(written);
        return hold(path, digest).ok_or_else(|| at(path, e));
    }
    let bridge = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
        .open(path);
    drop(written);
    let held = hold(path, digest);
    drop(bridge);
    held.ok_or_else(|| {
        format!(
            "{}: the placed helper differs from this build's",
            path.display()
        )
    })
}

/// Removes the placed helpers of other builds, and the copies a stopped
/// placement left, that nothing holds: a file a fence, a placement or a
/// running helper holds does not open alone, and stays.
fn clear_others(dir: &Path, own: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if path != own
            && name.starts_with(PLACED)
            && (name.ends_with(".exe") || name.ends_with(".part"))
        {
            drop(
                OpenOptions::new()
                    .access_mode(DELETE)
                    .share_mode(0)
                    .custom_flags(FILE_FLAG_DELETE_ON_CLOSE)
                    .open(&path),
            );
        }
    }
}

/// Places the helper built beside this program in ProgramData, under a
/// name that carries its digest, and holds it: a copy with the same bytes
/// already there is kept, so a helper that still runs a command is never
/// written over; the placed helpers of other builds that nothing holds
/// are removed. Answers the placed helper, or the reason there is none.
fn place_helper() -> Result<Placed, String> {
    let source = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .with_file_name("srt-win.exe");
    let bytes = std::fs::read(&source)
        .map_err(|_| "the sandbox helper is not in this build of Hearthscale".to_string())?;
    let digest = Sha256::digest(&bytes);
    let name = format!("{PLACED}{}", hex(&digest[..8]));
    let dir = helper_dir();
    let path = dir.join(format!("{name}.exe"));
    let held = match hold(&path, &digest) {
        Some(held) => held,
        None => write_into(&dir, &path, &bytes, &digest)?,
    };
    clear_others(&dir, &path);
    Ok(Placed { path, _held: held })
}

/// The one elevated step: the helper provisions the sandbox account and
/// its network fence behind one administrator prompt. Answers whether the
/// person dismissed the prompt, and the outcome in words.
pub async fn setup() -> Result<(bool, String), String> {
    let placed = tokio::task::spawn_blocking(place_helper)
        .await
        .map_err(|e| e.to_string())??;
    let installed = tokio::process::Command::new(&placed.path)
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

/// How long an entry of the shared temp folder may sit untouched before a
/// sweep removes it, while no run lives.
const STALE_AFTER: Duration = Duration::from_secs(24 * 60 * 60);

/// The file a live run holds open in its own folder, shared with no other
/// opener, so no other process removes it while the run lives.
const LIVE: &str = ".live";

/// Marks a run's own folder as a live run's until the file is closed.
fn live_mark(own: &Path) -> Result<File, String> {
    let file = own.join(LIVE);
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .share_mode(0)
        .open(&file)
        .map_err(|e| format!("{}: {e}", file.display()))
}

/// Removes the run folders whose live mark no run holds, the folders of
/// runs that ended without a release (a killed daemon); and, while no run
/// of any daemon of this user lives, the stale files Windows programs
/// leave in the shared temp folder, so a run that lasts longer than
/// [`STALE_AFTER`] keeps them. Missing or unreadable folders are nothing to
/// sweep.
fn sweep(temp_dir: &Path) {
    let mut live = false;
    if let Ok(entries) = std::fs::read_dir(temp_dir.join("runs")) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                match std::fs::remove_file(path.join(LIVE)) {
                    // A run makes its folder before its mark, so a young
                    // folder with no mark is a run that starts.
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound && younger(&path) => {
                        live = true
                    }
                    Err(e) if e.kind() != std::io::ErrorKind::NotFound => live = true,
                    _ => {
                        let _ = std::fs::remove_dir_all(&path);
                    }
                }
            } else {
                let _ = std::fs::remove_file(&path);
            }
        }
    }
    if !live {
        sweep_stale(&temp_dir.join("tmp"));
    }
}

/// How long a run folder with no live mark is taken for a run that starts.
const MARK_GRACE: Duration = Duration::from_secs(60);

/// Whether the folder changed within [`MARK_GRACE`]; a folder whose time
/// does not read is not young.
fn younger(path: &Path) -> bool {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| std::time::SystemTime::now().duration_since(t).ok())
        .is_some_and(|age| age < MARK_GRACE)
}

/// Removes the entries of `dir` whose last change is older than
/// [`STALE_AFTER`]; an entry a process still holds open does not remove,
/// and the error is ignored.
fn sweep_stale(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let now = std::time::SystemTime::now();
    for entry in entries.flatten() {
        let stale = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| now.duration_since(t).ok())
            .is_some_and(|age| age > STALE_AFTER);
        if !stale {
            continue;
        }
        let path = entry.path();
        if path.is_dir() {
            let _ = std::fs::remove_dir_all(&path);
        } else {
            let _ = std::fs::remove_file(&path);
        }
    }
}

/// The folder a new path is made in: the nearest folder above it that
/// exists. A volume root is never given as a folder to make a path in.
fn made_in(path: &Path) -> Option<PathBuf> {
    let mut above = dirname(path);
    while !above.exists() && dirname(&above) != above {
        above = dirname(&above);
    }
    (dirname(&above) != above).then_some(above)
}

pub struct Sandbox {
    floor: Floor,
    helper: std::sync::OnceLock<Placed>,
    /// Where the helper library's warnings go.
    log: Arc<dyn Log>,
    /// What the name of every holder of this data root starts with.
    held: String,
}

impl Sandbox {
    pub fn new(floor: Floor, log: Arc<dyn Log>) -> Sandbox {
        Sandbox {
            held: format!("{}{ROOT_END}", text(&floor.data_root)),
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
    pub async fn open(&self, _proxy: &Arc<FenceProxy>) -> Result<Opened, String> {
        let placed = tokio::task::spawn_blocking(place_helper)
            .await
            .map_err(|e| e.to_string())??;
        let _ = self.helper.set(placed);
        let status = tokio::task::spawn_blocking(srt_win::status)
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| format!("{e:#}"))?;
        if !status.provisioned {
            return Err(
                "the Windows sandbox is not set up; run the administrator step in Settings".into(),
            );
        }
        let temp_dir = self.floor.temp_dir.clone();
        tokio::task::spawn_blocking(move || sweep(&temp_dir));
        let (low, high) = status.proxy_port_range;
        Ok(Opened {
            ports: (low..=high).collect(),
            enforced_through: "a sandbox account, file permissions and a network fence",
            keeps: "each one reaches the hosts it started with and those allowed while it runs, and the folders given to any of them until their app or conversation is removed",
        })
    }

    /// The holders one process's folders are kept under: one per owner,
    /// named by the owner and the process's label, except the fence's own
    /// folders, whose holder has one name of this data root's lifetime so
    /// that it is shared by every command and is not left behind, per app,
    /// when an app is removed. Each holder carries the floor's denies
    /// inside what it reaches. The data root is denied as a whole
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
            held.2
                .extend(folders.create.iter().filter_map(|p| made_in(p)));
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
                let name = if owner == FENCE_OWNER {
                    format!("{}{owner}", self.held)
                } else {
                    format!("{}{owner} {label}", self.held)
                };
                srt_win::Request {
                    name,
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
        pass: &ProxyPass,
        label: &str,
        on_wait: Option<&(dyn Fn(&str) + Send + Sync)>,
        env: &[(String, String)],
    ) -> Result<Wrapped, String> {
        let helper = self
            .helper
            .get()
            .ok_or("the sandbox helper is not placed")?
            .path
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
        // home, so nothing one run leaves in the account's profile reaches
        // the next; it and the run's own temp inside it go at release.
        let own = self.floor.temp_dir.join("runs").join(random_hex(8));
        std::fs::create_dir_all(&own).map_err(|e| format!("{}: {e}", own.display()))?;
        let live = live_mark(&own)?;
        let run_temp = own.join("tmp");
        std::fs::create_dir_all(&run_temp).map_err(|e| format!("{}: {e}", run_temp.display()))?;
        // Git Bash's MSYS runtime fixes /tmp from TEMP once per account and
        // holds it while any process of the account lives, so TEMP must name
        // a folder that outlives one run; a run's own folder, which release
        // deletes, would leave a later run's /tmp on a folder that is gone.
        // So TEMP and TMP name one folder of the account's lifetime, under
        // the kept temp folder, and TMPDIR, which bash and mktemp read first,
        // gives each run its own temp that goes with it.
        let temp = self.floor.temp_dir.join("tmp");
        std::fs::create_dir_all(&temp).map_err(|e| format!("{}: {e}", temp.display()))?;
        // Schannel checks a certificate's revocation over a connection of its
        // own, which ignores the proxy and meets the firewall: curl, which
        // reads its home's .curlrc, checks it where it can, and git speaks TLS
        // through OpenSSL, which does not check it.
        std::fs::write(own.join(".curlrc"), "ssl-revoke-best-effort\n")
            .map_err(|e| format!("{}: {e}", own.display()))?;
        let (http, socks) = (pass.http.as_str(), pass.socks.as_str());
        let mut overlay: IndexMap<String, String> = env.iter().cloned().collect();
        for (key, value) in [
            ("PATH", std::env::var("PATH").unwrap_or_default()),
            ("PATHEXT", std::env::var("PATHEXT").unwrap_or_default()),
            ("HOME", text(&own)),
            ("USERPROFILE", text(&own)),
            ("TEMP", text(&temp)),
            ("TMP", text(&temp)),
            ("TMPDIR", text(&run_temp)),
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
            "--".into(),
            text(&find_bash()?),
            "-c".into(),
            command.into(),
        ]);
        Ok(Wrapped {
            argv,
            env: std::env::vars_os().collect(),
            own: Some(own),
            live: Some(live),
        })
    }

    /// The name prefixes of an owner of this data root and of every owner
    /// inside it.
    fn prefixes(&self, owner: &str) -> [String; 2] {
        [
            format!("{}{owner} ", self.held),
            format!("{}{owner}/", self.held),
        ]
    }

    /// Releases the holders whose names start with the prefixes.
    async fn release(&self, prefixes: Vec<String>) -> Result<(), String> {
        let (released, warnings) = tokio::task::spawn_blocking(move || {
            let mut warnings = Vec::new();
            (srt_win::forget(&prefixes, &mut warnings), warnings)
        })
        .await
        .map_err(|e| e.to_string())?;
        self.report(&warnings);
        released.map(|_| ()).map_err(|e| format!("{e:#}"))
    }

    /// Takes back what the sandbox keeps for an owner that ended and for
    /// every owner inside it.
    pub async fn forget(&self, owner: &str) -> Result<(), String> {
        self.release(self.prefixes(owner).into()).await
    }

    /// Takes back what the sandbox keeps for the owners of this data root
    /// that `gone` names, and for every data root that no longer exists,
    /// which no daemon can run on.
    pub async fn forget_gone(
        &self,
        gone: &(dyn Fn(&str) -> bool + Send + Sync),
    ) -> Result<(), String> {
        let (names, warnings) = tokio::task::spawn_blocking(|| {
            let mut warnings = Vec::new();
            (srt_win::holders(&mut warnings), warnings)
        })
        .await
        .map_err(|e| e.to_string())?;
        self.report(&warnings);
        let names = names.map_err(|e| format!("{e:#}"))?;
        let mut prefixes: IndexSet<String> = IndexSet::new();
        for name in &names {
            if let Some(rest) = name.strip_prefix(&self.held) {
                let owner = rest.split(' ').next().unwrap_or(rest);
                if gone(owner) {
                    prefixes.extend(self.prefixes(owner));
                }
            } else if let Some((root, _)) = name.split_once(ROOT_END)
                && !Path::new(root).is_dir()
            {
                prefixes.insert(format!("{root}{ROOT_END}"));
            }
        }
        if prefixes.is_empty() {
            return Ok(());
        }
        self.release(prefixes.into_iter().collect()).await
    }
}
