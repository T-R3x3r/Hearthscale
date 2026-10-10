//! The job shape: one engine process per request, run to its end on the
//! calling thread. The process leads its own group and is recorded for
//! the sweep, both its streams go to the Server log and each of their
//! lines to the caller, its memory is read as it runs, a cancel, a passed
//! deadline or more system memory than its ceiling ends it with its
//! process tree, and a non-zero exit fails with the line that says why.
//! What a family puts on the command line and reads from the output is
//! that family's own.

use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};

use crate::fail::fail;
use crate::memory::probe::{Peak, Watch};

/// What the process wrote, as the tails of its two streams, and the most
/// memory it held.
pub struct Output {
    pub stdout: String,
    pub stderr: String,
    pub peak: Peak,
}

/// How often the process's memory is read while it runs.
const SAMPLE_EVERY: Duration = Duration::from_millis(100);

/// The failure of a process that held more system memory than its ceiling,
/// with the most it held by then.
#[derive(Debug)]
pub struct Outgrew {
    pub peak: Peak,
}

impl std::fmt::Display for Outgrew {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "the process held more system memory than its job may have"
        )
    }
}

impl std::error::Error for Outgrew {}

/// Runs the process and waits for it. `cancelled` is read before the spawn
/// and while the process runs; `on_line` receives each line the process
/// writes, on either stream, as it arrives. A process whose system memory
/// passes `ceiling_mib` ends at once with `Outgrew`.
pub fn run(
    engine: &str,
    mut command: Command,
    deadline: Option<Duration>,
    ceiling_mib: u64,
    cancelled: impl Fn() -> bool,
    on_line: impl FnMut(&str) + Send,
) -> Result<Output> {
    if cancelled() {
        return Err(fail("cancelled", format!("{engine} request was cancelled")));
    }
    crate::supervise::group(&mut command);
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .with_context(|| format!("starting {engine}"))?;
    crate::supervise::adopt(&child);
    let pid = child.id();
    let mut watch = Watch::new(pid);
    let stdout = child
        .stdout
        .take()
        .with_context(|| format!("{engine} stdout"))?;
    let stderr = child
        .stderr
        .take()
        .with_context(|| format!("{engine} stderr"))?;
    let on_line = std::sync::Mutex::new(on_line);
    let each = |line: &str| {
        let mut on_line = on_line.lock().unwrap();
        (*on_line)(line)
    };
    let (waited, out, err) = std::thread::scope(|scope| {
        let out = scope.spawn(|| crate::diagnostics::relay(engine, stdout, each));
        let err = scope.spawn(|| crate::diagnostics::relay(engine, stderr, each));
        let started = Instant::now();
        let mut sampled = started;
        watch.sample(&child);
        let waited = loop {
            let timed_out = deadline.is_some_and(|limit| started.elapsed() > limit);
            if cancelled() || timed_out {
                crate::supervise::kill(pid);
                let _ = child.wait();
                break Err(if timed_out {
                    fail(
                        "engine_failed",
                        format!("{engine} did not finish within its deadline"),
                    )
                } else {
                    fail("cancelled", format!("{engine} request was cancelled"))
                });
            }
            if sampled.elapsed() >= SAMPLE_EVERY {
                watch.sample(&child);
                sampled = Instant::now();
                if watch.system_mib().is_some_and(|held| held > ceiling_mib) {
                    crate::supervise::kill(pid);
                    let _ = child.wait();
                    break Ok(None);
                }
            }
            match child.try_wait() {
                Ok(Some(status)) => break Ok(Some(status)),
                Ok(None) => std::thread::sleep(Duration::from_millis(25)),
                Err(error) => {
                    crate::supervise::kill(pid);
                    let _ = child.wait();
                    break Err(error.into());
                }
            }
        };
        (waited, out.join(), err.join())
    });
    crate::supervise::release(pid);
    let peak = watch.peak(&child);
    let stdout = out.map_err(|_| anyhow::anyhow!("{engine} output reader failed"))?;
    let stderr = err.map_err(|_| anyhow::anyhow!("{engine} error reader failed"))?;
    let Some(status) = waited? else {
        return Err(Outgrew { peak }.into());
    };
    if !status.success() {
        return Err(fail(
            "engine_failed",
            format!(
                "{engine} exited with {status}: {}",
                crate::diagnostics::reason(&format!("{stderr}\n{stdout}"))
            ),
        ));
    }
    Ok(Output {
        stdout,
        stderr,
        peak,
    })
}
