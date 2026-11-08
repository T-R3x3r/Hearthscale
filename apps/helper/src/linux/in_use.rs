//! Another program using the microphone, read from the sound server with `pactl`,
//! which both PulseAudio and PipeWire serve: `pactl subscribe` tells of each change
//! of a recording stream, and the list of streams says whether one takes a real
//! source. Hearthscale's own streams and a recording of what the computer plays do
//! not count. The state when the helper starts to hear fires nothing.

use std::io::{self, BufRead, BufReader};
use std::os::unix::process::CommandExt;
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use serde_json::{Value, json};

use crate::protocol::{InUseDevice, fire};

struct Running {
    child: Child,
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// How long a listener whose sound server went waits before it asks again, as through
/// an update of the sound server.
const AGAIN: Duration = Duration::from_secs(2);

static WATCHES: Mutex<Vec<String>> = Mutex::new(Vec::new());
static RUNNING: Mutex<Option<Running>> = Mutex::new(None);

/// Hears the devices in place of the last ones; answers the refused.
pub fn set(asked: Vec<(String, Vec<InUseDevice>)>) -> Vec<(String, String)> {
    let mut refused = vec![];
    let mut watches = vec![];
    for (watch, devices) in asked {
        if devices.contains(&InUseDevice::Camera) {
            refused.push((
                watch,
                "A camera in use is not heard on Linux yet.".to_owned(),
            ));
        } else {
            watches.push(watch);
        }
    }
    let mut running = RUNNING.lock().expect("the listener is never poisoned");
    if watches.is_empty() {
        *running = None;
    } else if running.is_none() {
        match start() {
            Ok(child) => *running = Some(Running { child }),
            Err(why) => {
                refused.extend(watches.drain(..).map(|watch| (watch, why.clone())));
            }
        }
    }
    *WATCHES.lock().expect("the watches are never poisoned") = watches;
    refused
}

fn start() -> Result<Child, String> {
    let mut child = spawn()?;
    let stdout = child.stdout.take().expect("stdout was piped");
    let own = child.id();
    thread::spawn(move || listen(stdout, own));
    Ok(child)
}

/// Fires each change to the watches, and starts `pactl` again when the sound server
/// goes, for as long as this listener is the one running. The kernel ends a `pactl`
/// when the thread that started it ends, so this thread starts every one after the
/// first and lives as long as its own.
fn listen(mut stdout: ChildStdout, mut own: u32) {
    loop {
        let mut was = in_use();
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            if !line.contains("source-output") {
                continue;
            }
            let now = in_use();
            if now != was {
                was = now;
                let watches = WATCHES.lock().expect("the watches are never poisoned");
                for watch in watches.iter() {
                    fire(watch, json!({ "device": "microphone", "inUse": now }));
                }
            }
        }
        thread::sleep(AGAIN);
        let mut running = RUNNING.lock().expect("the listener is never poisoned");
        if !running.as_ref().is_some_and(|one| one.child.id() == own) {
            return;
        }
        let Ok(mut child) = spawn() else {
            *running = None;
            return;
        };
        stdout = child.stdout.take().expect("stdout was piped");
        own = child.id();
        *running = Some(Running { child });
    }
}

/// `pactl subscribe`, which ends with the thread that starts it: a helper that a
/// signal ends runs no clean-up of its own.
fn spawn() -> Result<Child, String> {
    let parent = std::process::id();
    let mut command = Command::new("pactl");
    command
        .arg("subscribe")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    // SAFETY: the hook runs between fork and exec and calls only prctl and getppid,
    // which are async-signal-safe.
    unsafe {
        command.pre_exec(move || {
            if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM) == -1 {
                return Err(io::Error::last_os_error());
            }
            if libc::getppid() as u32 != parent {
                return Err(io::Error::other("the helper ended before pactl started"));
            }
            Ok(())
        });
    }
    command
        .spawn()
        .map_err(|_| "Hearing the microphone in use needs the program pactl.".to_owned())
}

fn listed(what: &str) -> Vec<Value> {
    let Ok(output) = Command::new("pactl")
        .args(["-f", "json", "list", what])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
    else {
        return vec![];
    };
    serde_json::from_slice(&output.stdout).unwrap_or_default()
}

fn program_of(stream: &Value) -> Option<String> {
    let process = stream
        .get("properties")?
        .get("application.process.id")?
        .as_str()?;
    std::fs::read_link(format!("/proc/{process}/exe"))
        .ok()
        .map(|path| path.to_string_lossy().into_owned())
}

/// Whether a program other than Hearthscale records from a source that is no
/// recording of what the computer plays.
fn in_use() -> bool {
    let sources = listed("sources");
    listed("source-outputs").iter().any(|stream| {
        let real = sources
            .iter()
            .find(|source| source.get("index") == stream.get("source"))
            .is_none_or(|source| {
                source
                    .get("monitor_source")
                    .and_then(Value::as_str)
                    .is_none_or(str::is_empty)
            });
        real && !program_of(stream).is_some_and(|path| super::is_own(&path))
    })
}
