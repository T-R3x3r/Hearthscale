// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! Broker-side `CreateProcessWithLogonW` wrapper for the
//! broker→runner two-hop launch.
//!
//! Spawns `srt-win.exe runner` under the sandbox account (via the
//! Secondary Logon service — no `SeAssignPrimaryTokenPrivilege`
//! needed on the broker), wires three anonymous pipes to its stdio,
//! writes the [`crate::runner::RunnerSpec`] over stdin, pumps
//! stdout/stderr back to the broker's own stdio, waits, and returns
//! the runner's exit code.
//!
//! `lpEnvironment = NULL` + `LOGON_WITH_PROFILE` means the runner
//! starts with the **account's** profile environment
//! (`USERPROFILE`/`TEMP`/`LOCALAPPDATA` isolated; `PATH` = machine
//! `PATH`). The broker's `PATH` and the proxy var set ride to the
//! child via the spec's `env_overlay` instead, applied by the
//! runner's `build_env_block` — so profile-scoped vars stay the
//! account's while tool-resolution `PATH` is the broker's.
//!
//! Key FS and WFP ACEs on the **account (user) SID** — a process any
//! surrogate spawns under the account still carries it. seclogon
//! mints a FRESH per-exec logon SID for the runner (not the broker's
//! interactive one), which is why the child token's default DACL keys
//! on the logon SID (see [`crate::token`]): objects one exec creates
//! are reachable only by that exec's processes.

use anyhow::{Context, Result, anyhow};
use std::ffi::c_void;
use std::mem::{size_of, zeroed};
use std::os::windows::io::AsRawHandle;
use windows::Win32::Foundation::{
    CloseHandle, ERROR_DIRECTORY, ERROR_LOGON_FAILURE, ERROR_NOT_SUPPORTED, HANDLE,
    HANDLE_FLAG_INHERIT, HANDLE_FLAGS, SetHandleInformation, WAIT_OBJECT_0,
};
use windows::Win32::Security::SECURITY_ATTRIBUTES;
use windows::Win32::Storage::FileSystem::{GetDriveTypeW, ReadFile, WriteFile};
use windows::Win32::System::Pipes::CreatePipe;
use windows::Win32::System::Threading::{
    CREATE_NO_WINDOW, CREATE_SUSPENDED, CREATE_UNICODE_ENVIRONMENT, CreateProcessWithLogonW,
    GetExitCodeProcess, INFINITE, LOGON_WITH_PROFILE, PROCESS_INFORMATION, ResumeThread,
    STARTF_USESTDHANDLES, STARTUPINFOW, WaitForSingleObject,
};
use windows::core::{PCWSTR, PWSTR};

use crate::job::Job;
use crate::launch::{SpawnedChild, quote_arg};
use crate::util::{OwnedHandle, scrub_wstr, wstr};
use crate::winsta::{IsolatedDesk, grant_sandbox_on_session_bno, grant_sandbox_on_winsta};

/// Typed error for [`spawn_runner`] when the account's logon cannot
/// start in the working directory: seclogon fails
/// `CreateProcessWithLogonW` with `ERROR_DIRECTORY` (`0x8007010B`) when
/// the account cannot open `lpCurrentDirectory`. Per-user drive mappings
/// and SMB share authentication belong to the **real** user's logon
/// session, so a mapped or network drive is never open to it; a local
/// folder is open to it only through the account's ACEs. A mechanism
/// failure, not a security block — typed so callers can present an
/// actionable message instead of a bare HRESULT.
#[derive(Debug)]
pub struct WorkingFolder {
    /// The working directory, when the broker could read its own.
    pub cwd: Option<String>,
    /// The drive root that resolved as `DRIVE_REMOTE` (`Z:\` for a
    /// mapped drive letter, `\\server\share\` for a raw UNC cwd).
    pub remote: Option<String>,
}

impl WorkingFolder {
    /// The `code` of the JSON line `exec` prints for it.
    pub fn code(&self) -> &'static str {
        if self.remote.is_some() {
            "mapped_drive_cwd"
        } else {
            "cwd_unreachable"
        }
    }
}

impl std::fmt::Display for WorkingFolder {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match &self.remote {
            Some(drive) => write!(
                f,
                "the sandbox cannot start with a mapped/network-drive \
                 working directory ({drive} is DRIVE_REMOTE — per-user drive \
                 mappings do not exist under the sandbox logon). Use a \
                 local-drive workspace.",
            ),
            None => write!(
                f,
                "the sandbox account cannot open the working folder {}: \
                 the folder's permissions do not give the account the right \
                 to read it",
                self.cwd.as_deref().unwrap_or("of the helper"),
            ),
        }
    }
}

impl std::error::Error for WorkingFolder {}

/// `GetDriveTypeW` return value for a network drive. The `windows`
/// crate parks this constant under `Win32_System_WindowsProgramming`
/// (a grab-bag feature we don't otherwise need); the value is a
/// stable Win32 ABI constant.
const DRIVE_REMOTE: u32 = 4;

/// Extract the drive root of `cwd` in the form `GetDriveTypeW`
/// wants: `X:\` for a drive-letter path, `\\server\share\` for a
/// UNC path. `None` for anything else (relative, device path
/// `\\.\…` / `\\?\…`, or malformed) — the caller falls through to
/// the `CreateProcessWithLogonW` attempt and the post-check catches
/// the `ERROR_DIRECTORY` case.
fn cwd_drive_root(cwd: &str) -> Option<String> {
    let b = cwd.as_bytes();
    if b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/')
    {
        return Some(format!("{}:\\", (b[0] as char).to_ascii_uppercase()));
    }
    if let Some(rest) = cwd.strip_prefix(r"\\") {
        // `\\?\…` / `\\.\…` are extended/device prefixes, not a
        // server name — leave to the post-check.
        if rest.starts_with(['?', '.']) {
            return None;
        }
        let mut it = rest.splitn(3, ['\\', '/']);
        if let (Some(srv), Some(share)) = (it.next(), it.next())
            && !srv.is_empty()
            && !share.is_empty()
        {
            return Some(format!(r"\\{srv}\{share}\"));
        }
    }
    None
}

/// One anonymous pipe pair. The end the runner gets is created
/// inheritable; the broker's end is flipped non-inheritable so the
/// runner doesn't get a copy of it (which would keep the pipe open
/// past the runner's exit and hang the pump).
struct PipePair {
    broker: OwnedHandle,
    runner: OwnedHandle,
}

fn make_pipe(runner_writes: bool) -> Result<PipePair> {
    let sa = SECURITY_ATTRIBUTES {
        nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
        bInheritHandle: true.into(),
        ..Default::default()
    };
    let mut read = HANDLE::default();
    let mut write = HANDLE::default();
    unsafe {
        CreatePipe(&mut read, &mut write, Some(&sa), 0).context("CreatePipe")?;
    }
    // Wrap immediately so the `?` below can't leak either end.
    let (broker, runner) = if runner_writes {
        (OwnedHandle(read), OwnedHandle(write))
    } else {
        (OwnedHandle(write), OwnedHandle(read))
    };
    // Broker end must NOT be inherited by the runner.
    unsafe {
        SetHandleInformation(broker.raw(), HANDLE_FLAG_INHERIT.0, HANDLE_FLAGS(0))
            .context("SetHandleInformation(broker end)")?;
    }
    Ok(PipePair { broker, runner })
}

/// Pump `src` to `dst` until `src` reaches EOF (broken pipe). Runs
/// on a dedicated thread per stream so a slow consumer on one
/// doesn't block the other.
fn pump(src: HANDLE, dst: HANDLE) {
    let mut buf = [0u8; 8192];
    loop {
        let mut read = 0u32;
        let r = unsafe { ReadFile(src, Some(&mut buf), Some(&mut read), None) };
        if r.is_err() || read == 0 {
            break;
        }
        let mut off = 0u32;
        while off < read {
            let mut wrote = 0u32;
            let chunk = &buf[off as usize..read as usize];
            if unsafe { WriteFile(dst, Some(chunk), Some(&mut wrote), None) }.is_err() || wrote == 0
            {
                return;
            }
            off += wrote;
        }
    }
}

/// Spawn `srt-win runner` as `username`, send `spec` over stdin, and
/// return its exit code. `cwd` is set as the runner's working
/// directory; `None` inherits the broker's. `sb_sid` is the
/// account's user-SID string (for the desktop DACL and the
/// `WinSta0` station grant).
pub fn spawn_runner(
    username: &str,
    password: &str,
    sb_sid: &str,
    cwd: Option<&str>,
    spec: &crate::runner::RunnerSpec,
) -> Result<u32> {
    // Mapped/network-drive cwd pre-check: `DRIVE_REMOTE` on the
    // cwd's root means CPWLW would fail inside seclogon with
    // `ERROR_DIRECTORY` — fail fast with the typed error. The
    // post-CPWLW arm below names every other `ERROR_DIRECTORY` a
    // folder the account cannot open.
    if let Some(root) = cwd.and_then(cwd_drive_root)
        && unsafe { GetDriveTypeW(PCWSTR(wstr(&root).as_ptr())) } == DRIVE_REMOTE
    {
        return Err(WorkingFolder {
            cwd: cwd.map(str::to_owned),
            remote: Some(root),
        }
        .into());
    }

    let spec_bytes = crate::runner::encode_spec(spec)?;
    let stdin = make_pipe(false)?;
    let stdout = make_pipe(true)?;
    let stderr = make_pipe(true)?;

    // Broker-side per-exec desktop on `WinSta0` with an explicit
    // `[broker, the account, SY]:GA` DACL. The broker (interactive
    // user) has `WINSTA_CREATEDESKTOP` non-elevated; the runner does
    // not — so this MUST happen here, not inside the runner. Held
    // open until the runner exits so the kernel object survives the
    // whole two-hop chain. See `winsta.rs` module doc.
    let mut desk = IsolatedDesk::new(sb_sid).context("broker IsolatedDesk")?;

    let exe = std::env::current_exe().context("current_exe")?;
    let exe_s = exe
        .to_str()
        .ok_or_else(|| anyhow!("current_exe is not UTF-8"))?;
    let exe_w = wstr(exe_s);
    // `lpCommandLine` is parsed via `CommandLineToArgvW`; quote
    // argv[0] so a path with spaces survives. `runner` is the only
    // argument.
    let mut cmdline_w = wstr(&format!("{} runner", quote_arg(exe_s)));
    let user_w = wstr(username);
    let domain_w = wstr(".");
    let mut pw_w = wstr(password);
    let cwd_w = cwd.map(wstr);

    // Broker→runner kill-on-close Job: broker dies → runner dies →
    // runner's Job → child dies. When the seclogon job refuses
    // nesting (ERROR_NOT_SUPPORTED), the assign below logs and goes
    // on, and the always-armed `SpawnedChild` guard still terminates
    // the runner on every in-process exit.
    // `breakaway_ok = true`: the runner's child must break away
    // past the inherited [seclogon, broker] job stack onto the
    // runner's own Job, which requires every containing job to
    // allow it.
    let job = Job::new(true).context("broker→runner job")?;

    let mut si: STARTUPINFOW = unsafe { zeroed() };
    si.cb = size_of::<STARTUPINFOW>() as u32;
    si.dwFlags = STARTF_USESTDHANDLES;
    si.hStdInput = stdin.runner.raw();
    si.hStdOutput = stdout.runner.raw();
    si.hStdError = stderr.runner.raw();
    // `lpDesktop = "WinSta0\srt-sb-…"`. The runner never touches
    // `Default`; `run_lockdown` fail-closes if it somehow lands there.
    si.lpDesktop = PWSTR(desk.desktop_name_ptr());
    let mut pi: PROCESS_INFORMATION = unsafe { zeroed() };
    // `CreateProcessWithLogonW` has no `bInheritHandles` parameter:
    // seclogon duplicates the `STARTF_USESTDHANDLES` handles into
    // the new logon, and nothing else. So no
    // `PROC_THREAD_ATTRIBUTE_HANDLE_LIST` is needed (or possible —
    // there's no `STARTUPINFOEX` overload).
    let r = unsafe {
        CreateProcessWithLogonW(
            PCWSTR(user_w.as_ptr()),
            PCWSTR(domain_w.as_ptr()),
            PCWSTR(pw_w.as_ptr()),
            LOGON_WITH_PROFILE,
            PCWSTR(exe_w.as_ptr()),
            Some(PWSTR(cmdline_w.as_mut_ptr())),
            CREATE_UNICODE_ENVIRONMENT | CREATE_NO_WINDOW | CREATE_SUSPENDED,
            // `NULL` → seclogon builds the account's profile
            // env (with `LOGON_WITH_PROFILE`). The broker's PATH
            // and proxy vars travel via the spec's env_overlay.
            None,
            match &cwd_w {
                Some(w) => PCWSTR(w.as_ptr()),
                None => PCWSTR::null(),
            },
            &si,
            &mut pi,
        )
    };
    // Scrub the UTF-16 password buffer now that seclogon has it.
    // (The UTF-8 source is zeroed by `SandboxCred::Drop`; this is a
    // separate heap allocation.) Before any `?` so the scrub runs
    // regardless of `r`. Volatile so DSE can't remove it in release.
    scrub_wstr(&mut pw_w);
    if let Err(e) = r {
        if e.code() == ERROR_LOGON_FAILURE.to_hresult() {
            return Err(anyhow!(
                "CreateProcessWithLogonW({username}): logon failure \
                 — the account's password is wrong or the \
                 account is disabled. Re-run `srt-win install` (one \
                 UAC prompt) to rotate the credential."
            ));
        }
        // `ERROR_DIRECTORY` = seclogon couldn't set the requested
        // cwd under the sandbox logon. The pre-check above found no
        // remote drive, so the account cannot open the folder.
        if e.code() == ERROR_DIRECTORY.to_hresult() {
            return Err(WorkingFolder {
                cwd: cwd.map(str::to_owned),
                remote: None,
            }
            .into());
        }
        return Err(anyhow!(
            "CreateProcessWithLogonW({username}): {e} — ensure the \
             Secondary Logon service (seclogon) is running."
        ));
    }
    // Runner exists, suspended. The guard is never defused: its
    // `Drop` `TerminateProcess`es the runner on every in-process
    // exit — `?`/panic reap directly; on normal return the runner
    // has already exited and the terminate is a no-op on the held
    // handle. It cannot cover an external kill of the broker —
    // that is the Job's role; if a build ever regresses the assign
    // above, elevated `taskkill /F /FI "USERNAME eq <the sandbox account>"`
    // is the operator fallback (admins hold SeDebugPrivilege and
    // BA is in every sandbox process's DACL — the by-user-filter
    // denial is non-elevated-only). Declared after `job` so it
    // drops first: terminate before job-close.
    let child = SpawnedChild::new(pi);

    // Grant the account on the broker's `WinSta0` (with a non-NULL
    // `lpDesktop`, seclogon skips its station auto-grant for the new
    // logon, so the runner can't attach without this) and on the
    // session `BaseNamedObjects` directory (so the lockdown child —
    // whose logon SIDs are deny-only — can still create the
    // named-object subdirectory msys2/cygwin needs). Both persist for
    // the broker's logon session: revoking on drop would race against
    // a concurrent `srt-win exec`. See `winsta.rs`.
    grant_sandbox_on_winsta(sb_sid)?;
    grant_sandbox_on_session_bno(sb_sid)?;

    // Assign before resuming so there is no window where broker
    // death orphans it. ERROR_NOT_SUPPORTED (seclogon's job won't
    // nest) → continue on the runner→child Job for the kill-chain;
    // any OTHER error → propagate (the guard terminates the suspended
    // runner).
    if let Err(e) = job.assign(child.process())
        && !e
            .root_cause()
            .downcast_ref::<windows::core::Error>()
            .is_some_and(|we| we.code() == ERROR_NOT_SUPPORTED.to_hresult())
    {
        return Err(e.context("assign runner to job"));
    }
    if unsafe { ResumeThread(child.thread()) } == u32::MAX {
        return Err(anyhow!(
            "ResumeThread(runner): {}",
            std::io::Error::last_os_error()
        ));
    }
    // No `child.defuse()` — the guard stays armed (see its decl).

    // Close the runner-side pipe ends in the broker so the pumps
    // see EOF when the runner exits.
    drop(stdin.runner);
    drop(stdout.runner);
    drop(stderr.runner);

    // Write the spec; what follows on the pipe is the broker's own
    // stdin, which the child inherits through the runner.
    {
        let mut wrote = 0u32;
        unsafe {
            WriteFile(
                stdin.broker.raw(),
                Some(&spec_bytes),
                Some(&mut wrote),
                None,
            )
            .context("write the spec to runner stdin")?;
        }
        if wrote as usize != spec_bytes.len() {
            return Err(anyhow!(
                "short write of the spec ({}/{} bytes)",
                wrote,
                spec_bytes.len()
            ));
        }
    }
    // The broker's stdin goes on to the child; its end closes the
    // child's input.
    let bin = std::io::stdin().as_raw_handle() as isize;
    let si = stdin.broker.into_raw().0 as isize;
    std::thread::spawn(move || {
        let h = |v: isize| HANDLE(v as *mut c_void);
        pump(h(bin), h(si));
        unsafe {
            let _ = CloseHandle(h(si));
        }
    });

    // Pump stdout/stderr on dedicated threads. `HANDLE` wraps a
    // `*mut c_void` which is `!Send`; the value is just an opaque
    // index into the process's handle table, so cast to `isize` for
    // the move and reconstruct inside the thread. Broker stdio
    // handles are not OwnedHandle — they're owned by the process,
    // not us.
    let bout = std::io::stdout().as_raw_handle() as isize;
    let berr = std::io::stderr().as_raw_handle() as isize;
    let so = stdout.broker.into_raw().0 as isize;
    let se = stderr.broker.into_raw().0 as isize;
    let h = |v: isize| HANDLE(v as *mut c_void);
    let t_out = std::thread::spawn(move || {
        pump(h(so), h(bout));
        unsafe {
            let _ = CloseHandle(h(so));
        }
    });
    let t_err = std::thread::spawn(move || {
        pump(h(se), h(berr));
        unsafe {
            let _ = CloseHandle(h(se));
        }
    });

    let rc = unsafe { WaitForSingleObject(child.process(), INFINITE) };
    if rc != WAIT_OBJECT_0 {
        eprintln!("srt-win: WaitForSingleObject(runner) returned 0x{:x}", rc.0);
    }
    let _ = t_out.join();
    let _ = t_err.join();
    let mut code: u32 = 1;
    unsafe {
        GetExitCodeProcess(child.process(), &mut code).context("GetExitCodeProcess(runner)")?;
    }
    // Implicit drop order: `child` (armed, no-op on the exited
    // runner) then `job`. An explicit `drop(job)` here would close
    // the Job before the fallback terminate.
    Ok(code)
}
