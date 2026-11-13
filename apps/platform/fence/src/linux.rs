// Derived from the Linux sandbox of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! The fence on Linux. Every fenced process starts in a container of
//! Microsoft's MXC, which is bubblewrap with namespaces of its own and no
//! network, over a read-only view of the system in which the data root and
//! the floor's folders are empty and the folders it writes are bound
//! writable. This program starts first inside: it opens the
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
use rustix::net::{
    RecvAncillaryBuffer, RecvAncillaryMessage, RecvFlags, SendAncillaryBuffer,
    SendAncillaryMessage, SendFlags, recvmsg, sendmsg,
};
use seccompiler::{
    BpfProgram, SeccompAction, SeccompCmpArgLen, SeccompCmpOp, SeccompCondition, SeccompFilter,
    SeccompRule, TargetArch,
};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncWriteExt, Interest};
use toolkit::ids::random_hex;

use crate::contained::Job;
use crate::posix;
pub(crate) use crate::posix::refusal_words;
pub use crate::posix::temp_name;
use crate::proxy::{FenceProxy, ProxyPass};
use crate::reach::reach;
use crate::runs::{RunOutcome, find_bash, shell_quote};
use crate::{Floor, RunPolicy, Wrapped, dirname, text};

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

pub struct Sandbox {
    floor: Floor,
    handover: OnceLock<PathBuf>,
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

/// What the container makes real folders of, where the system may hold links.
const CONTAINER_FOLDERS: [&str; 6] = ["/bin", "/sbin", "/lib", "/lib32", "/lib64", "/libx32"];

/// The folders of the system to bind. The folders of people are among them,
/// closed by Landlock: a command that reaches into one is refused rather than
/// told it does not exist, and the refusal is what raises a card. `/run` stays
/// out, so a command reaches no socket of the system's services, and a container
/// binds only what this user reads.
fn bound_folders() -> Vec<PathBuf> {
    system_folders()
        .into_iter()
        .chain(PEOPLE.iter().map(PathBuf::from))
        .filter(|path| {
            !["/proc", "/dev", "/run"]
                .iter()
                .any(|own| path.starts_with(own))
                && rustix::fs::access(path, rustix::fs::Access::READ_OK).is_ok()
        })
        .collect()
}

impl Sandbox {
    pub fn new(floor: Floor) -> Sandbox {
        Sandbox {
            floor,
            handover: OnceLock::new(),
        }
    }

    /// Opens the socket the processes hand their listeners over on, in a folder
    /// of this daemon's own outside every folder a process writes.
    pub async fn open(&self, proxy: &Arc<FenceProxy>) -> Result<&'static str, String> {
        let folder = std::env::temp_dir().join(format!("hearthscale-fence-{}", random_hex(8)));
        std::fs::DirBuilder::new()
            .mode(0o700)
            .create(&folder)
            .map_err(|e| format!("{}: {e}", folder.display()))?;
        let handover = folder.join("handover");
        let listener = tokio::net::UnixListener::bind(&handover)
            .map_err(|e| format!("{}: {e}", handover.display()))?;
        tokio::spawn(take_handovers(listener, proxy.clone(), folder));
        let _ = self.handover.set(handover);
        Ok("a bubblewrap container, Landlock and seccomp")
    }

    /// One command under a policy, with the run's own folder as its home
    /// and its temp, and `first` first on its path.
    pub async fn wrap(
        &self,
        command: &str,
        own: &Path,
        policy: &RunPolicy,
        pass: &ProxyPass,
        env: &[(String, String)],
        first: &[PathBuf],
    ) -> Result<Wrapped, String> {
        let handover = self.handover.get().ok_or("the sandbox is not open")?;
        let reach = reach(&self.floor, policy);
        let program = std::env::current_exe().map_err(|e| e.to_string())?;
        let ports = pass.ports();
        let call = Call {
            handover: handover.clone(),
            user: pass.user().into(),
            ports: [ports.http, ports.socks],
            read: system_folders()
                .into_iter()
                .chain(CONTAINER_FOLDERS.map(PathBuf::from))
                .chain(reach.read.iter().cloned())
                .collect(),
            write: reach
                .write
                .iter()
                .cloned()
                .chain([PathBuf::from("/dev")])
                .collect(),
            command: vec![text(&find_bash()?), "-c".into(), command.into()],
        };
        let call = serde_json::to_string(&call).map_err(|e| e.to_string())?;
        let environment = posix::environment(own, pass, env, first);
        let mut read = bound_folders();
        read.extend(reach.read);
        read.push(dirname(&program));
        read.push(dirname(handover));
        let job = Job {
            command: [text(&program).as_str(), INSIDE, call.as_str()]
                .map(shell_quote)
                .join(" "),
            read,
            write: reach.write,
            denied: reach.hidden,
            proxy: None,
            env: environment
                .iter()
                .map(|(key, value)| {
                    (
                        key.to_string_lossy().into_owned(),
                        value.to_string_lossy().into_owned(),
                    )
                })
                .collect(),
        };
        Ok(Wrapped {
            argv: job.written_to(own)?,
            env: environment,
        })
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
#[derive(Serialize, Deserialize)]
struct Call {
    handover: PathBuf,
    user: String,
    ports: [u16; 2],
    read: Vec<PathBuf>,
    write: Vec<PathBuf>,
    command: Vec<String>,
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

fn enter(mut args: impl Iterator<Item = OsString>) -> Result<Infallible, String> {
    let call = args.next().ok_or("no call of the fence")?;
    let call: Call = serde_json::from_str(&call.to_string_lossy()).map_err(|e| e.to_string())?;
    hand_over(&call).map_err(|e| format!("the fence's proxy did not take the network: {e}"))?;
    keep_to_folders(&call.read, &call.write)?;
    block_unix_sockets()?;
    // SAFETY: setsid takes nothing. It leaves the person's terminal behind, so a
    // command cannot type into it; a failure leaves the session as it was.
    unsafe { libc::setsid() };
    let (program, rest) = call.command.split_first().ok_or("no command to start")?;
    Err(Command::new(program).args(rest).exec().to_string())
}

/// Runs inside the sandbox ahead of the command, which it becomes; answers
/// only when it could not start it.
pub fn inside(args: impl Iterator<Item = OsString>) -> ExitCode {
    let Err(why) = enter(args);
    eprintln!("the fence did not start the command: {why}");
    ExitCode::from(crate::NOT_STARTED as u8)
}
