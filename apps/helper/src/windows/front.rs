//! The program that comes to the front: the system's event of a new
//! foreground window, read as the file name of the window's process. It
//! fires when the window in front belongs to another process than the
//! last, and never for a window of Hearthscale's own programs. The hook
//! is set only while some watch hears `front`. Everything here runs on
//! the `ui` thread.

use std::cell::RefCell;

use serde_json::json;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent};
use windows::Win32::UI::WindowsAndMessaging::{
    EVENT_SYSTEM_FOREGROUND, GetWindowThreadProcessId, WINEVENT_OUTOFCONTEXT,
    WINEVENT_SKIPOWNPROCESS,
};

use super::{ProgramWatch, file_name, is_own, program_path};
use crate::protocol::{ProgramEvent, fire};

#[derive(Debug, Default)]
struct Front {
    watches: Vec<ProgramWatch>,
    hook: Option<HWINEVENTHOOK>,
    /// The process of the last window in front.
    last: Option<u32>,
}

thread_local! {
    static FRONT: RefCell<Front> = RefCell::new(Front::default());
}

/// Hears the watches in place of the last ones; answers the refused.
pub fn set(watches: Vec<ProgramWatch>) -> Vec<(String, String)> {
    FRONT.with_borrow_mut(|front| {
        front.watches = watches
            .into_iter()
            .filter(|watch| watch.events.contains(&ProgramEvent::Front))
            .collect();
        match (front.watches.is_empty(), front.hook) {
            (false, None) => {
                let hook = unsafe {
                    SetWinEventHook(
                        EVENT_SYSTEM_FOREGROUND,
                        EVENT_SYSTEM_FOREGROUND,
                        None,
                        Some(moved),
                        0,
                        0,
                        WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
                    )
                };
                if hook.is_invalid() {
                    let why = "The hook of the window in front could not be set.";
                    return front
                        .watches
                        .drain(..)
                        .map(|watch| (watch.watch, why.to_owned()))
                        .collect();
                }
                front.hook = Some(hook);
                front.last = None;
            }
            (true, Some(hook)) => {
                unsafe {
                    let _ = UnhookWinEvent(hook);
                }
                front.hook = None;
            }
            _ => {}
        }
        vec![]
    })
}

unsafe extern "system" fn moved(
    _hook: HWINEVENTHOOK,
    _event: u32,
    window: HWND,
    _object: i32,
    _child: i32,
    _thread: u32,
    _time: u32,
) {
    let mut pid = 0;
    if window.is_invalid() || unsafe { GetWindowThreadProcessId(window, Some(&mut pid)) } == 0 {
        return;
    }
    FRONT.with(|front| {
        if let Ok(mut front) = front.try_borrow_mut() {
            front.came(pid);
        }
    });
}

impl Front {
    fn came(&mut self, pid: u32) {
        if self.last.replace(pid) == Some(pid) {
            return;
        }
        let Some(path) = program_path(pid) else {
            return;
        };
        if is_own(&path) {
            return;
        }
        let program = file_name(&path);
        for watch in &self.watches {
            if watch.hears(ProgramEvent::Front, program) {
                fire(
                    &watch.watch,
                    json!({ "event": "front", "program": program }),
                );
            }
        }
    }
}
