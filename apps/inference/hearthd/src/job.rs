//! The job shape: one engine process per request, run to its end on the
//! calling thread. The process leads its own group and is recorded for
//! the sweep, both its streams go to the Server log and each of their
//! lines to the caller, its memory is read as it runs, a cancel, a passed
//! deadline or more memory than its ceiling ends it with its process tree,
//! and a non-zero exit fails with the line that says why. What a family
//! puts on the command line and reads from the output is that family's
//! own.

use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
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

/// What a job's process may hold, in MiB, and what it holds now. Within
/// its plan it runs on. Past its plan it runs while the system keeps
/// `floor_mib` of RAM free for what it touches and, on Windows,
/// `commit_floor_mib` of what it can still commit for what it commits;
/// what it touches stays within `share_mib`, the system memory models may
/// take beside the other models and jobs.
#[derive(Clone, Debug)]
pub struct Ceiling {
    /// The system memory its plan has it touch.
    pub resident_mib: u64,
    /// What its plan has it commit, its graphics memory included.
    pub commit_mib: u64,
    pub share_mib: u64,
    /// What the Server keeps free, and what the other models and jobs may
    /// still take beyond what they hold, as the job started.
    pub floor_mib: u64,
    pub commit_floor_mib: u64,
    /// What the process holds now, as its readings see it, which the
    /// broker weighs while the job runs.
    pub shows: Arc<Mutex<Peak>>,
}

impl Ceiling {
    /// The pool a process's memory passes, where it passes one. The
    /// system is read only while the process holds more than its plan.
    fn passed(&self, held: &Peak) -> Option<Pool> {
        let resident = held.resident_mib.unwrap_or(0);
        if resident > self.share_mib.max(self.resident_mib) {
            return Some(Pool::Share);
        }
        let past_resident = resident > self.resident_mib;
        let past_commit = held.commit_mib.is_some_and(|mib| mib > self.commit_mib);
        if !past_resident && !past_commit {
            return None;
        }
        let system = crate::memory::probe::system();
        if past_resident && system.available_mib < self.floor_mib {
            return Some(Pool::System);
        }
        (past_commit
            && system
                .commit_mib
                .is_some_and(|mib| mib < self.commit_floor_mib))
        .then_some(Pool::Commit)
    }
}

/// The memory a stopped job held more of than its ceiling allows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pool {
    /// The system memory models may take.
    Share,
    /// The system memory free.
    System,
    /// What the system can still commit.
    Commit,
}

/// The failure of a process that held more memory than its ceiling, with
/// the most it held by then and the memory it held too much of.
#[derive(Debug)]
pub struct Outgrew {
    pub peak: Peak,
    pub pool: Pool,
}

impl std::fmt::Display for Outgrew {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "the process held more memory than its job may have")
    }
}

impl std::error::Error for Outgrew {}

/// Runs the process and waits for it. `cancelled` is read before the spawn
/// and while the process runs; `on_line` receives each line the process
/// writes, on either stream, as it arrives. A process whose memory passes
/// `ceiling` ends at once with `Outgrew`.
pub fn run(
    engine: &str,
    mut command: Command,
    deadline: Option<Duration>,
    ceiling: Ceiling,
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
                *ceiling.shows.lock().unwrap() = watch.now();
                if let Some(pool) = ceiling.passed(&watch.held()) {
                    crate::supervise::kill(pid);
                    let _ = child.wait();
                    break Ok(Err(pool));
                }
            } else {
                // The kernel's own peaks are read on every pass: Linux drops
                // them once the process exits, before it is reaped.
                watch.count(&child);
            }
            match child.try_wait() {
                Ok(Some(status)) => break Ok(Ok(status)),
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
    let status = match waited? {
        Ok(status) => status,
        Err(pool) => return Err(Outgrew { peak, pool }.into()),
    };
    if !status.success() {
        let output = format!("{stderr}\n{stdout}");
        let reason = crate::diagnostics::reason(&output);
        return Err(anyhow::Error::new(crate::fail::Fail {
            code: "engine_failed",
            message: format!("{engine} exited with {status}: {reason}"),
            ended: Some(crate::fail::Ended::of(status, reason)),
        }));
    }
    Ok(Output {
        stdout,
        stderr,
        peak,
    })
}
