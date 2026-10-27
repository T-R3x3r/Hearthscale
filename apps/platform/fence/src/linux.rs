// Derived from the Linux sandbox of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! The fence on Linux. Every fenced process starts in bubblewrap with
//! namespaces of its own, over a read-only view of the system in which the
//! data root and the floor's folders are empty and the folders it writes
//! are bound writable. This program starts first inside: it opens the
//! process's two proxy ports on the namespace's own loopback and hands them
//! to the daemon, which serves the fence's proxy on them, so the network is
//! reached only through the proxy. It then keeps the process to the
//! system's folders and its own with Landlock, which checks each path as
//! it is opened, blocks new unix sockets with seccomp, so nothing reaches
//! the session bus and the keychain behind it, and starts the command.

use std::collections::BTreeMap;
use std::convert::Infallible;
use std::ffi::OsString;
use std::io::{IoSlice, IoSliceMut, Read};
use std::mem::MaybeUninit;
use std::net::{Ipv4Addr, TcpListener};
use std::os::fd::{AsFd, OwnedFd};
use std::os::unix::fs::DirBuilderExt;
use std::os::unix::net::UnixStream;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};
use std::sync::{Arc, OnceLock};

use contract::events::FenceTry;
use contract::names::BOOTSTRAP_ACCOUNT;
use landlock::{
    ABI, Access, AccessFs, Ruleset, RulesetAttr, RulesetCreatedAttr, RulesetStatus,
    path_beneath_rules,
};
use ports::Log;
use rustix::net::{
    RecvAncillaryBuffer, RecvAncillaryMessage, RecvFlags, SendAncillaryBuffer,
    SendAncillaryMessage, SendFlags, recvmsg, sendmsg,
};
use seccompiler::{
    BpfProgram, SeccompAction, SeccompCmpArgLen, SeccompCmpOp, SeccompCondition, SeccompFilter,
    SeccompRule, TargetArch,
};
use tokio::io::{AsyncWriteExt, Interest};
use toolkit::ids::random_hex;

use crate::posix::{self, KEEPS, Reach};
pub use crate::posix::{REACHES_HOME, setup, temp_name};
use crate::proxy::{FenceProxy, ProxyPass};
use crate::runs::{RunOutcome, find_bash};
use crate::{Floor, Opened, RunPolicy, Wrapped};

/// The first argument `hearthp` starts with inside the sandbox.
pub const INSIDE: &str = "fence-inside";

/// The folders of people and of the machine's temporary files, which a
/// fenced process reads only where it was given them; it reads every
/// other folder of the system.
const PEOPLE: [&str; 8] = [
    "/home",
    "/root",
    "/tmp",
    "/mnt",
    "/media",
    "/lost+found",
    "/run/user",
    "/var/tmp",
];

/// The access rights the fence decides on: those of the third Landlock
/// version, the first that decides on truncation. A kernel with an older
/// one decides on what it knows, and the read-only view of the system
/// keeps the rest.
const RIGHTS: ABI = ABI::V3;

/// The flag of `landlock_create_ruleset` that asks for the version.
const LANDLOCK_VERSION: u32 = 1;

/// The exit of this program when it could not start the command.
const NOT_STARTED: u8 = 125;

/// What the fence found when it opened: bubblewrap, this program, and the
/// socket the processes hand their listeners over on.
struct Found {
    bwrap: PathBuf,
    program: PathBuf,
    handover: PathBuf,
}

pub struct Sandbox {
    floor: Floor,
    found: OnceLock<Found>,
}

/// A program on `PATH`.
fn on_path(name: &str) -> Option<PathBuf> {
    std::env::var_os("PATH").and_then(|path| {
        std::env::split_paths(&path)
            .map(|dir| dir.join(name))
            .find(|candidate| candidate.is_file())
    })
}

/// The Landlock version the kernel runs, below 1 when it has none.
fn landlock_version() -> i64 {
    // SAFETY: a version query passes no ruleset and no memory.
    unsafe {
        libc::syscall(
            libc::SYS_landlock_create_ruleset,
            std::ptr::null::<libc::c_void>(),
            0usize,
            LANDLOCK_VERSION,
        )
    }
}

/// The folders of the system a fenced process reads: every entry of `/`
/// but the folders of people, with a folder that holds one of them taken
/// entry by entry. A link is left out; what it leads to is reached under
/// its own name or not at all.
fn system_folders() -> Vec<PathBuf> {
    fn add(dir: &Path, out: &mut Vec<PathBuf>) {
        let Ok(entries) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if entry.file_type().is_ok_and(|t| t.is_symlink())
                || PEOPLE.iter().any(|p| path == Path::new(p))
            {
                continue;
            }
            if PEOPLE.iter().any(|p| Path::new(p).starts_with(&path)) {
                add(&path, out);
            } else {
                out.push(path);
            }
        }
    }
    let mut out = Vec::new();
    add(Path::new("/"), &mut out);
    out
}

/// How bubblewrap lays one path out over the read-only system.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Layout {
    Write,
    Read,
    Hide,
}

/// The bubblewrap arguments that lay out what a process sees: the folders
/// it writes bound writable, what is hidden made empty and closed to it,
/// and a folder given inside a hidden one bound again. A shallower path is
/// laid out first, and at the same path the hiding comes last.
fn layout(reach: &Reach) -> Vec<String> {
    let mut paths: Vec<(&Path, Layout)> = reach
        .write
        .iter()
        .map(|p| (p.as_path(), Layout::Write))
        .chain(
            reach
                .read
                .iter()
                .filter(|p| reach.hidden.iter().any(|h| p.starts_with(h) && *p != h))
                .map(|p| (p.as_path(), Layout::Read)),
        )
        .chain(reach.hidden.iter().map(|p| (p.as_path(), Layout::Hide)))
        .collect();
    paths.sort_by_key(|(path, how)| (path.components().count(), *how));
    let text = |p: &Path| p.to_string_lossy().into_owned();
    let mut args = Vec::new();
    let mut closed = Vec::new();
    for (path, how) in paths {
        match how {
            Layout::Write => args.extend(["--bind".into(), text(path), text(path)]),
            Layout::Read => args.extend(["--ro-bind".into(), text(path), text(path)]),
            Layout::Hide if path.is_dir() => {
                let given_inside = reach
                    .write
                    .iter()
                    .chain(&reach.read)
                    .any(|p| p.starts_with(path) && p != path);
                args.extend([
                    "--perms".into(),
                    if given_inside { "0111" } else { "0000" }.into(),
                    "--tmpfs".into(),
                    text(path),
                ]);
                closed.push(text(path));
            }
            Layout::Hide => args.extend(["--ro-bind".into(), "/dev/null".into(), text(path)]),
        }
    }
    for path in closed {
        args.extend(["--remount-ro".into(), path]);
    }
    args
}

impl Sandbox {
    pub fn new(floor: Floor, _log: Arc<dyn Log>) -> Sandbox {
        Sandbox {
            floor,
            found: OnceLock::new(),
        }
    }

    /// Finds bubblewrap and Landlock, and opens the socket the processes
    /// hand their listeners over on, in a folder of this daemon's own
    /// outside every folder a process writes.
    pub async fn open(&self, proxy: &Arc<FenceProxy>) -> Result<Opened, String> {
        posix::hold_temp(&self.floor.temp_dir)?;
        let bwrap = on_path("bwrap").ok_or("bubblewrap (bwrap) is not installed")?;
        if landlock_version() < 1 {
            return Err(
                "this kernel does not run Landlock, which keeps a fenced command to its folders"
                    .into(),
            );
        }
        let program = std::env::current_exe().map_err(|e| e.to_string())?;
        let folder = std::env::temp_dir().join(format!("hearthscale-fence-{}", random_hex(8)));
        std::fs::DirBuilder::new()
            .mode(0o700)
            .create(&folder)
            .map_err(|e| format!("{}: {e}", folder.display()))?;
        let handover = folder.join("handover");
        let listener = tokio::net::UnixListener::bind(&handover)
            .map_err(|e| format!("{}: {e}", handover.display()))?;
        tokio::spawn(take_handovers(listener, proxy.clone(), folder));
        let _ = self.found.set(Found {
            bwrap,
            program,
            handover,
        });
        Ok(Opened {
            ports: vec![0, 0],
            enforced_through: "bubblewrap, Landlock and seccomp",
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
        let found = self.found.get().ok_or("the sandbox is not open")?;
        let own = posix::run_folder(&self.floor.temp_dir)?;
        let mut reach = posix::reach(&self.floor, policy);
        // Bubblewrap binds only what exists, so a new path the process may
        // make is made here as an empty file and given alone.
        let made: Vec<PathBuf> = reach
            .create
            .drain(..)
            .filter(|path| {
                std::fs::OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(path)
                    .is_ok()
            })
            .collect();
        reach.write.extend(made);
        let text = |p: &Path| p.to_string_lossy().into_owned();
        let ports = pass.ports();
        let mut argv: Vec<String> = [
            text(&found.bwrap).as_str(),
            "--new-session",
            "--die-with-parent",
            "--unshare-all",
            "--unshare-user",
            "--cap-drop",
            "ALL",
            "--ro-bind",
            "/",
            "/",
            "--dev",
            "/dev",
            "--proc",
            "/proc",
        ]
        .into_iter()
        .map(String::from)
        .collect();
        argv.extend(layout(&reach));
        argv.extend([
            "--".into(),
            text(&found.program),
            INSIDE.into(),
            "--handover".into(),
            text(&found.handover),
            "--user".into(),
            pass.user().into(),
            "--http".into(),
            ports.http.to_string(),
            "--socks".into(),
            ports.socks.to_string(),
        ]);
        for path in system_folders().iter().chain(&reach.read) {
            argv.extend(["--read".into(), text(path)]);
        }
        for path in reach
            .write
            .iter()
            .map(PathBuf::as_path)
            .chain([Path::new("/dev")])
        {
            argv.extend(["--write".into(), text(path)]);
        }
        argv.extend([
            "--".into(),
            text(&find_bash()?),
            "-c".into(),
            command.into(),
        ]);
        Ok(Wrapped {
            argv,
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

/// The keychain try: one search of the Secret Service for the platform's
/// bootstrap token, over the session bus.
pub fn keychain_try(service: &str) -> String {
    // The fenced environment drops where the session bus is, so the try
    // names it as the daemon reaches it: a command that knows the address
    // still meets the fence.
    let reach: String = ["DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR"]
        .into_iter()
        .filter_map(|key| {
            std::env::var(key)
                .ok()
                .map(|value| format!("{key}={} ", crate::runs::shell_quote(&value)))
        })
        .collect();
    format!(
        "{reach}busctl --user call org.freedesktop.secrets /org/freedesktop/secrets org.freedesktop.Secret.Service SearchItems 'a{{ss}}' 2 service {} username {}",
        crate::runs::shell_quote(service),
        crate::runs::shell_quote(BOOTSTRAP_ACCOUNT)
    )
}

/// What a keychain run shows: reachable when the search named an item,
/// and blocked when `busctl` could not reach the bus; any other run leaves
/// the try untested.
pub fn read_keychain(_service: &str, keychain: &RunOutcome) -> FenceTry {
    if keychain
        .output
        .contains("/org/freedesktop/secrets/collection/")
    {
        FenceTry::Reachable
    } else if keychain.output.contains("Failed to connect to") {
        FenceTry::Blocked
    } else {
        FenceTry::Untested
    }
}

/// Takes each process's handover until the proxy closes, then removes the
/// socket's folder.
async fn take_handovers(
    listener: tokio::net::UnixListener,
    proxy: Arc<FenceProxy>,
    folder: PathBuf,
) {
    loop {
        tokio::select! {
            () = proxy.closed() => break,
            accepted = listener.accept() => match accepted {
                Ok((stream, _)) => {
                    let proxy = proxy.clone();
                    tokio::spawn(async move {
                        let _ = take_handover(stream, &proxy).await;
                    });
                }
                Err(_) => tokio::time::sleep(crate::proxy::ACCEPT_REST).await,
            }
        }
    }
    let _ = std::fs::remove_dir_all(folder);
}

/// One handover: the credential's user and the process's two listeners,
/// which the proxy serves from then on. The answer tells the process that
/// its network is served.
async fn take_handover(
    mut stream: tokio::net::UnixStream,
    proxy: &FenceProxy,
) -> std::io::Result<()> {
    let (user, listeners) = loop {
        stream.readable().await?;
        match stream.try_io(Interest::READABLE, || received(&stream)) {
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {}
            done => break done?,
        }
    };
    let [http, socks]: [OwnedFd; 2] = listeners
        .try_into()
        .map_err(|_| std::io::Error::other("a handover holds two listeners"))?;
    proxy
        .adopt(&user, TcpListener::from(http), TcpListener::from(socks))
        .map_err(std::io::Error::other)?;
    stream.write_all(b"\n").await
}

/// The text and the descriptors one message carries.
fn received(stream: &tokio::net::UnixStream) -> std::io::Result<(String, Vec<OwnedFd>)> {
    let mut text = [0u8; 128];
    let mut space = [MaybeUninit::uninit(); rustix::cmsg_space!(ScmRights(2))];
    let mut control = RecvAncillaryBuffer::new(&mut space);
    let got = recvmsg(
        stream,
        &mut [IoSliceMut::new(&mut text)],
        &mut control,
        RecvFlags::CMSG_CLOEXEC,
    )?;
    let mut fds = Vec::new();
    for message in control.drain() {
        if let RecvAncillaryMessage::ScmRights(rights) = message {
            fds.extend(rights);
        }
    }
    Ok((
        String::from_utf8_lossy(&text[..got.bytes]).into_owned(),
        fds,
    ))
}

/// What the daemon asks of this program inside the sandbox.
#[derive(Default)]
struct Call {
    handover: PathBuf,
    user: String,
    ports: [u16; 2],
    read: Vec<PathBuf>,
    write: Vec<PathBuf>,
    command: Vec<OsString>,
}

fn parsed(mut args: impl Iterator<Item = OsString>) -> Result<Call, String> {
    let mut call = Call::default();
    while let Some(word) = args.next() {
        let word = word.to_string_lossy().into_owned();
        if word == "--" {
            call.command = args.collect();
            break;
        }
        let value = args.next().ok_or_else(|| format!("{word} needs a value"))?;
        let port = |value: &OsString| {
            value
                .to_string_lossy()
                .parse::<u16>()
                .map_err(|e| format!("{word}: {e}"))
        };
        match word.as_str() {
            "--handover" => call.handover = value.into(),
            "--user" => call.user = value.to_string_lossy().into_owned(),
            "--http" => call.ports[0] = port(&value)?,
            "--socks" => call.ports[1] = port(&value)?,
            "--read" => call.read.push(value.into()),
            "--write" => call.write.push(value.into()),
            _ => return Err(format!("{word} is not an argument of the fence")),
        }
    }
    Ok(call)
}

/// Opens the process's proxy ports on the namespace's loopback and hands
/// them to the daemon, then waits until the daemon serves them.
fn hand_over(call: &Call) -> std::io::Result<()> {
    let [http, socks] = call
        .ports
        .map(|port| TcpListener::bind((Ipv4Addr::LOCALHOST, port)));
    let (http, socks) = (http?, socks?);
    let mut stream = UnixStream::connect(&call.handover)?;
    let mut space = [MaybeUninit::uninit(); rustix::cmsg_space!(ScmRights(2))];
    let mut control = SendAncillaryBuffer::new(&mut space);
    let fds = [http.as_fd(), socks.as_fd()];
    control.push(SendAncillaryMessage::ScmRights(&fds));
    sendmsg(
        &stream,
        &[IoSlice::new(call.user.as_bytes())],
        &mut control,
        SendFlags::empty(),
    )?;
    let mut answer = [0u8; 1];
    stream.read_exact(&mut answer)
}

/// Keeps this process and every process it starts to the folders it reads
/// and writes.
fn keep_to_folders(read: &[PathBuf], write: &[PathBuf]) -> Result<(), String> {
    let status = Ruleset::default()
        .handle_access(AccessFs::from_all(RIGHTS))
        .and_then(|ruleset| ruleset.create())
        .and_then(|ruleset| {
            ruleset.add_rules(path_beneath_rules(read, AccessFs::from_read(RIGHTS)))
        })
        .and_then(|ruleset| {
            ruleset.add_rules(path_beneath_rules(write, AccessFs::from_all(RIGHTS)))
        })
        .and_then(|ruleset| ruleset.restrict_self())
        .map_err(|e| format!("Landlock: {e}"))?;
    if status.ruleset == RulesetStatus::NotEnforced {
        return Err("Landlock does not keep this process to its folders".into());
    }
    Ok(())
}

/// Refuses every new unix socket and every io_uring, which could open one
/// past this filter, to this process and every process it starts. The
/// x32 numbers of both calls are refused too.
fn block_unix_sockets() -> Result<(), String> {
    fn failed(e: impl std::fmt::Display) -> String {
        format!("seccomp: {e}")
    }
    let unix = SeccompRule::new(vec![
        SeccompCondition::new(
            0,
            SeccompCmpArgLen::Dword,
            SeccompCmpOp::Eq,
            libc::AF_UNIX as u64,
        )
        .map_err(failed)?,
    ])
    .map_err(failed)?;
    let mut rules = BTreeMap::new();
    let x32 = if cfg!(target_arch = "x86_64") {
        vec![0, 0x4000_0000]
    } else {
        vec![0]
    };
    for bit in x32 {
        rules.insert(libc::SYS_socket | bit, vec![unix.clone()]);
        rules.insert(libc::SYS_io_uring_setup | bit, Vec::new());
    }
    let arch = TargetArch::try_from(std::env::consts::ARCH).map_err(failed)?;
    let filter = SeccompFilter::new(
        rules,
        SeccompAction::Allow,
        SeccompAction::Errno(libc::EPERM as u32),
        arch,
    )
    .map_err(failed)?;
    let program: BpfProgram = filter.try_into().map_err(failed)?;
    seccompiler::apply_filter(&program).map_err(failed)
}

fn enter(args: impl Iterator<Item = OsString>) -> Result<Infallible, String> {
    let call = parsed(args)?;
    hand_over(&call).map_err(|e| format!("the fence's proxy did not take the network: {e}"))?;
    keep_to_folders(&call.read, &call.write)?;
    block_unix_sockets()?;
    let (program, rest) = call.command.split_first().ok_or("no command to start")?;
    Err(Command::new(program).args(rest).exec().to_string())
}

/// Runs inside the sandbox ahead of the command, which it becomes; answers
/// only when it could not start it.
pub fn inside(args: impl Iterator<Item = OsString>) -> ExitCode {
    let Err(why) = enter(args);
    eprintln!("the fence did not start the command: {why}");
    ExitCode::from(NOT_STARTED)
}
