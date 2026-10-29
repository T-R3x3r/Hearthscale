//! Programs that start and end, read from the system's process list once
//! each `POLL`. The system tells a process's start and end without polling
//! only to an administrator (its kernel trace) or through WMI, which polls
//! the same list itself; a process that lives shorter than one poll can go
//! unseen. Hearthscale's own programs fire nothing.

use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, Once};
use std::thread;
use std::time::Duration;

use serde_json::json;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};

use super::{ProgramWatch, is_own, program_path};
use crate::protocol::{ProgramEvent, fire};

const POLL: Duration = Duration::from_secs(1);

static WATCHES: Mutex<Vec<ProgramWatch>> = Mutex::new(Vec::new());

/// A process of the list: its program's file name and its parent, which
/// tell it from a later process that takes the same id.
#[derive(Debug, PartialEq, Eq)]
struct Process {
    program: String,
    parent: u32,
}

/// Hears the watches in place of the last ones.
pub fn set(watches: Vec<ProgramWatch>) {
    *WATCHES
        .lock()
        .expect("the program watches are never poisoned") = watches
        .into_iter()
        .filter(|watch| {
            watch.events.contains(&ProgramEvent::Start) || watch.events.contains(&ProgramEvent::End)
        })
        .collect();
    static POLLS: Once = Once::new();
    POLLS.call_once(|| {
        thread::spawn(poll);
    });
}

fn poll() {
    let mut last: Option<HashMap<u32, Process>> = None;
    let mut own = HashSet::new();
    loop {
        thread::sleep(POLL);
        let watches = WATCHES
            .lock()
            .expect("the program watches are never poisoned")
            .clone();
        if watches.is_empty() {
            last = None;
            own.clear();
            continue;
        }
        let Some(now) = processes() else { continue };
        if let Some(last) = &last {
            for (pid, process) in last {
                if now.get(pid) != Some(process) && !own.remove(pid) {
                    heard(&watches, ProgramEvent::End, &process.program);
                }
            }
        }
        for (pid, process) in &now {
            if last
                .as_ref()
                .is_some_and(|last| last.get(pid) == Some(process))
            {
                continue;
            }
            if program_path(*pid).is_some_and(|path| is_own(&path)) {
                own.insert(*pid);
            } else if last.is_some() {
                heard(&watches, ProgramEvent::Start, &process.program);
            }
        }
        last = Some(now);
    }
}

fn heard(watches: &[ProgramWatch], event: ProgramEvent, program: &str) {
    for watch in watches {
        if watch.hears(event, program) {
            fire(
                &watch.watch,
                json!({ "event": event.as_str(), "program": program }),
            );
        }
    }
}

/// Whether a process or one it started, or one they started in turn, is
/// one of Hearthscale's own programs, as the process list tells it now;
/// none when the list cannot be read.
pub fn tree_holds_own(root: u32) -> Option<bool> {
    let processes = processes()?;
    let mut tree = vec![root];
    let mut at = 0;
    while let Some(&parent) = tree.get(at) {
        at += 1;
        for (&pid, process) in &processes {
            if process.parent == parent && pid != parent && !tree.contains(&pid) {
                tree.push(pid);
            }
        }
    }
    Some(
        tree.into_iter()
            .any(|pid| program_path(pid).is_some_and(|path| is_own(&path))),
    )
}

/// The processes running now, by id.
fn processes() -> Option<HashMap<u32, Process>> {
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }.ok()?;
    let mut entry = PROCESSENTRY32W {
        dwSize: size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut processes = HashMap::new();
    let mut more = unsafe { Process32FirstW(snapshot, &mut entry) }.is_ok();
    while more {
        let len = entry
            .szExeFile
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(entry.szExeFile.len());
        processes.insert(
            entry.th32ProcessID,
            Process {
                program: String::from_utf16_lossy(&entry.szExeFile[..len]),
                parent: entry.th32ParentProcessID,
            },
        );
        more = unsafe { Process32NextW(snapshot, &mut entry) }.is_ok();
    }
    unsafe {
        let _ = CloseHandle(snapshot);
    }
    Some(processes)
}
