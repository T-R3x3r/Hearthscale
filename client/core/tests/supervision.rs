//! Engine supervision and orphan recovery, against a real `llama-server`.
//!
//! These need the sidecar and a small model, and skip with a printed note
//! otherwise — same convention as `tests/llama_server.rs`:
//!
//! ```sh
//! ./scripts/fetch-llama-server.sh
//! HEARTH_TEST_MODEL=/tmp/tiny.gguf cargo test --test supervision
//! ```
//!
//! The behaviours here are the two that a real user hits and no unit test can
//! reach: an engine that dies underneath the daemon, and an engine that
//! outlives it.

use std::path::PathBuf;
use std::time::Duration;

use hearth_core::engine::{
    clear_sidecar_record, engine_binary_name, record_sidecar, sweep_stale_sidecar, EngineConfig,
    LlamaServer,
};

fn binary() -> Option<PathBuf> {
    let candidate = std::env::var("HEARTH_ENGINE_BINARY").map(PathBuf::from).unwrap_or_else(|_| {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("sidecar-bin").join(engine_binary_name())
    });
    candidate.exists().then_some(candidate)
}

fn model() -> Option<PathBuf> {
    let path = PathBuf::from(std::env::var("HEARTH_TEST_MODEL").ok()?);
    path.exists().then_some(path)
}

fn config() -> Option<EngineConfig> {
    let mut config = EngineConfig::new(binary()?, model()?);
    config.context_length = 512;
    config.startup_timeout = Duration::from_secs(60);
    Some(config)
}

fn skip(test: &str) {
    eprintln!("skipping {test}: needs ./scripts/fetch-llama-server.sh and HEARTH_TEST_MODEL");
}

/// Alive *and not a zombie*.
///
/// The distinction matters only in this test. The sidecar is a child of the
/// test process, so killing it leaves a zombie until someone waits on it — and
/// the test deliberately never does, since it is simulating a daemon that died
/// without unwinding. `kill(pid, 0)` succeeds for a zombie, so it cannot tell
/// "killed" from "still serving". In production the daemon really is gone, the
/// orphan is reparented to launchd, and launchd reaps it at once.
#[cfg(unix)]
fn alive(pid: u32) -> bool {
    let Ok(output) =
        std::process::Command::new("ps").args(["-p", &pid.to_string(), "-o", "state="]).output()
    else {
        return false;
    };
    let state = String::from_utf8_lossy(&output.stdout);
    let state = state.trim();
    !state.is_empty() && !state.starts_with('Z')
}

/// The Windows twin of the zombie distinction: a terminated child whose handle
/// the test still holds keeps its pid queryable, so "can open the process" is
/// not "still serving". `GetExitCodeProcess` reporting `STILL_ACTIVE` is.
#[cfg(windows)]
fn alive(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    // SAFETY: plain Win32 calls; the handle is closed on every path.
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return false;
        }
        let mut code: u32 = 0;
        let ok = GetExitCodeProcess(handle, &mut code);
        CloseHandle(handle);
        ok != 0 && code == STILL_ACTIVE as u32
    }
}

/// `SIGKILL` / `TerminateProcess`: the crash case, not the polite one.
#[cfg(unix)]
fn kill_without_ceremony(pid: u32) {
    unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) };
}

#[cfg(windows)]
fn kill_without_ceremony(pid: u32) {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};

    // SAFETY: plain Win32 calls; the handle is closed on every path.
    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, 0, pid);
        if !handle.is_null() {
            TerminateProcess(handle, 1);
            CloseHandle(handle);
        }
    }
}

/// The core of §8.1: a crash must be *noticed*. Before this, the daemon held a
/// dead engine and kept telling the broker it was online.
#[tokio::test]
async fn a_killed_engine_is_detected() {
    let Some(config) = config() else { return skip("a_killed_engine_is_detected") };

    let mut server = LlamaServer::start(&config).await.expect("engine starts");
    assert!(server.is_running());

    let pid = server.pid().expect("a spawned child has a pid");
    kill_without_ceremony(pid);

    // `is_running` reaps the child, so it may take a moment to reflect.
    let mut detected = false;
    for _ in 0..50 {
        if !server.is_running() {
            detected = true;
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }

    assert!(detected, "a killed engine must be noticed, not held as if healthy");
}

/// §8.19's backstop. A daemon that died without unwinding leaves a live
/// sidecar and a pid file; the next start must reap it.
#[tokio::test]
async fn a_stale_sidecar_is_reaped_on_the_next_start() {
    let Some(config) = config() else {
        return skip("a_stale_sidecar_is_reaped_on_the_next_start");
    };

    let dir = tempfile::tempdir().unwrap();
    let record = dir.path().join("engine.pid");

    // Stand in for the previous run: start an engine, record it, then forget
    // about it exactly as a SIGKILLed daemon would.
    let server = LlamaServer::start(&config).await.expect("engine starts");
    let pid = server.pid().expect("a spawned child has a pid");
    record_sidecar(&record, pid).await.expect("pid is recorded");
    std::mem::forget(server); // no Drop, so no kill_on_drop — the orphan case

    assert!(alive(pid), "the orphan should be running before the sweep");

    let reaped = sweep_stale_sidecar(&record).await;
    assert_eq!(reaped, Some(pid), "the sweep should report what it killed");

    let mut gone = false;
    for _ in 0..50 {
        if !alive(pid) {
            gone = true;
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert!(gone, "the orphaned engine must actually be dead");
    assert!(!record.exists(), "the record is cleared once acted on");
}

/// A clean stop must leave nothing for the next start to find, or the sweep
/// would be firing at a pid that has since been recycled.
#[tokio::test]
async fn a_clean_stop_leaves_no_record() {
    let Some(config) = config() else { return skip("a_clean_stop_leaves_no_record") };

    let dir = tempfile::tempdir().unwrap();
    let record = dir.path().join("engine.pid");

    let mut server = LlamaServer::start(&config).await.expect("engine starts");
    let pid = server.pid().expect("a spawned child has a pid");
    record_sidecar(&record, pid).await.unwrap();

    server.stop().await;
    clear_sidecar_record(&record).await;

    assert!(!alive(pid), "stop() reaps the child");
    assert!(!record.exists());
    assert_eq!(sweep_stale_sidecar(&record).await, None);
}
