// Derived from the macOS sandbox profile of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! The sandbox-exec profile of one fenced process on macOS. It is plain
//! text written on every system, so every build of the fence compiles and
//! checks the code that writes it. Seatbelt applies the last rule that
//! matches, so each layer narrows or opens again what the one before it
//! decided: the system is read, the folders of people are closed, the
//! folders the process was given are opened, the data root and the floor
//! are closed, and a folder given inside them is opened again. Writes
//! follow the same order from nothing. The network reaches the fence's
//! proxy alone, and no mach service of the keychain is reached.

use std::fmt::Write as _;
use std::path::{Path, PathBuf};

use toolkit::paths::{is_inside, same_path};

/// What one profile holds.
pub struct Profile<'a> {
    /// The folders of people and of the machine's temporary files, which
    /// the process reads only where it was given them.
    pub people: &'a [PathBuf],
    /// Folders it reads beyond the ones it writes.
    pub read: &'a [PathBuf],
    /// Folders and files it writes.
    pub write: &'a [PathBuf],
    /// What nothing it was given opens, unless given again inside.
    pub hidden: &'a [PathBuf],
    /// The fence proxy's ports on loopback, its only way out.
    pub ports: [u16; 2],
}

/// The base of every profile: what a program needs of the system to run.
const BASE: &str = r#"(version 1)
(deny default)

(allow process-exec)
(allow process-fork)
(allow process-info* (target same-sandbox))
(allow signal (target same-sandbox))
(allow mach-priv-task-port (target same-sandbox))

(allow user-preference-read)

(allow mach-lookup
  (global-name "com.apple.audio.systemsoundserver")
  (global-name "com.apple.distributed_notifications@Uv3")
  (global-name "com.apple.FontObjectsServer")
  (global-name "com.apple.fonts")
  (global-name "com.apple.logd")
  (global-name "com.apple.lsd.mapdb")
  (global-name "com.apple.PowerManagement.control")
  (global-name "com.apple.system.logger")
  (global-name "com.apple.system.notification_center")
  (global-name "com.apple.system.opendirectoryd.libinfo")
  (global-name "com.apple.system.opendirectoryd.membership")
  (global-name "com.apple.bsd.dirhelper")
  (global-name "com.apple.coreservices.launchservicesd"))

(allow ipc-posix-shm)
(allow ipc-posix-sem)

(allow iokit-open
  (iokit-registry-entry-class "IOSurfaceRootUserClient")
  (iokit-registry-entry-class "RootDomainUserClient")
  (iokit-user-client-class "IOSurfaceSendRight"))
(allow iokit-get-properties)

(allow system-socket (require-all (socket-domain AF_SYSTEM) (socket-protocol 2)))

(allow sysctl-read
  (sysctl-name "hw.activecpu")
  (sysctl-name "hw.busfrequency_compat")
  (sysctl-name "hw.byteorder")
  (sysctl-name "hw.cacheconfig")
  (sysctl-name "hw.cachelinesize_compat")
  (sysctl-name "hw.cpufamily")
  (sysctl-name "hw.cpufrequency")
  (sysctl-name "hw.cpufrequency_compat")
  (sysctl-name "hw.cputype")
  (sysctl-name "hw.l1dcachesize_compat")
  (sysctl-name "hw.l1icachesize_compat")
  (sysctl-name "hw.l2cachesize_compat")
  (sysctl-name "hw.l3cachesize_compat")
  (sysctl-name "hw.logicalcpu")
  (sysctl-name "hw.logicalcpu_max")
  (sysctl-name "hw.machine")
  (sysctl-name "hw.memsize")
  (sysctl-name "hw.ncpu")
  (sysctl-name "hw.nperflevels")
  (sysctl-name "hw.packages")
  (sysctl-name "hw.pagesize_compat")
  (sysctl-name "hw.pagesize")
  (sysctl-name "hw.physicalcpu")
  (sysctl-name "hw.physicalcpu_max")
  (sysctl-name "hw.tbfrequency_compat")
  (sysctl-name "hw.vectorunit")
  (sysctl-name "kern.argmax")
  (sysctl-name "kern.bootargs")
  (sysctl-name "kern.hostname")
  (sysctl-name "kern.maxfiles")
  (sysctl-name "kern.maxfilesperproc")
  (sysctl-name "kern.maxproc")
  (sysctl-name "kern.ngroups")
  (sysctl-name "kern.osproductversion")
  (sysctl-name "kern.osrelease")
  (sysctl-name "kern.ostype")
  (sysctl-name "kern.osvariant_status")
  (sysctl-name "kern.osversion")
  (sysctl-name "kern.secure_kernel")
  (sysctl-name "kern.tcsm_available")
  (sysctl-name "kern.tcsm_enable")
  (sysctl-name "kern.usrstack64")
  (sysctl-name "kern.version")
  (sysctl-name "kern.willshutdown")
  (sysctl-name "machdep.cpu.brand_string")
  (sysctl-name "machdep.ptrauth_enabled")
  (sysctl-name "security.mac.lockdown_mode_state")
  (sysctl-name "sysctl.proc_cputype")
  (sysctl-name "vm.loadavg")
  (sysctl-name-prefix "hw.optional.arm")
  (sysctl-name-prefix "hw.optional.arm.")
  (sysctl-name-prefix "hw.optional.armv8_")
  (sysctl-name-prefix "hw.perflevel")
  (sysctl-name-prefix "kern.proc.all")
  (sysctl-name-prefix "kern.proc.pgrp.")
  (sysctl-name-prefix "kern.proc.pid.")
  (sysctl-name-prefix "machdep.cpu.")
  (sysctl-name-prefix "net.routetable."))
(allow sysctl-write (sysctl-name "kern.tcsm_enable"))

(allow distributed-notification-post)

(allow file-ioctl
  (literal "/dev/null")
  (literal "/dev/zero")
  (literal "/dev/random")
  (literal "/dev/urandom")
  (literal "/dev/dtracehelper")
  (literal "/dev/tty"))
(allow file-ioctl file-read-data file-write-data
  (require-all (literal "/dev/null") (vnode-type CHARACTER-DEVICE)))
"#;

/// A path as a profile string.
fn quoted(path: &Path) -> String {
    let text = path.to_string_lossy();
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        if c == '"' || c == '\\' {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    out
}

/// One rule over a set of paths and everything below them; no rule when
/// the set is empty, since a rule with no path would match every path.
fn rule(out: &mut String, verdict: &str, operations: &str, paths: &[&Path]) {
    if paths.is_empty() {
        return;
    }
    let _ = writeln!(out, "({verdict} {operations}");
    for path in paths {
        let _ = writeln!(out, "  (subpath {})", quoted(path));
    }
    out.push_str(")\n");
}

/// The paths of several sets, in order.
fn paths<'a>(of: &[&'a [PathBuf]]) -> Vec<&'a Path> {
    of.iter()
        .flat_map(|set| set.iter().map(PathBuf::as_path))
        .collect()
}

pub fn profile(p: &Profile<'_>) -> String {
    let below_hidden = |path: &Path| {
        p.hidden
            .iter()
            .any(|h| is_inside(path, h) && !same_path(path, h))
    };
    let given = paths(&[p.read, p.write]);
    let given_again: Vec<&Path> = given.iter().copied().filter(|g| below_hidden(g)).collect();
    let written = paths(&[p.write]);
    let written_again: Vec<&Path> = written
        .iter()
        .copied()
        .filter(|w| below_hidden(w))
        .collect();
    let hidden = paths(&[p.hidden]);

    let mut out = String::from(BASE);
    out.push('\n');
    for port in p.ports {
        let _ = writeln!(
            out,
            "(allow network-outbound (remote ip \"localhost:{port}\"))"
        );
    }
    out.push_str("\n(allow file-read*)\n");
    rule(&mut out, "deny", "file-read*", &paths(&[p.people]));
    rule(&mut out, "allow", "file-read*", &given);
    rule(&mut out, "deny", "file-read*", &hidden);
    rule(&mut out, "allow", "file-read*", &given_again);
    out.push_str("(allow file-read-metadata (vnode-type DIRECTORY))\n");
    rule(&mut out, "allow", "file-write*", &written);
    rule(&mut out, "deny", "file-write*", &hidden);
    rule(&mut out, "allow", "file-write*", &written_again);
    out
}
