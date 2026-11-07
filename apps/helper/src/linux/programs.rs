//! The program in front on an X11 desktop: the window manager names the active
//! window on the root window, and the window names its process. Wayland names
//! neither, and only the program in front is heard.

use std::env;
use std::path::Path;
use std::sync::Mutex;
use std::thread;

use serde_json::json;
use x11rb::connection::Connection;
use x11rb::protocol::Event;
use x11rb::protocol::xproto::{
    AtomEnum, ChangeWindowAttributesAux, ConnectionExt, EventMask, Window,
};
use x11rb::rust_connection::RustConnection;

use crate::protocol::{ProgramEvent, fire};

struct ProgramWatch {
    watch: String,
    programs: Option<Vec<String>>,
}

static WATCHES: Mutex<Vec<ProgramWatch>> = Mutex::new(Vec::new());
static STARTED: Mutex<bool> = Mutex::new(false);

type Asked = (String, Vec<ProgramEvent>, Option<Vec<String>>);

/// Hears the programs in place of the last ones; answers the refused.
pub fn set(asked: Vec<Asked>) -> Vec<(String, String)> {
    let mut refused = vec![];
    let mut watches = vec![];
    let wayland = env::var("XDG_SESSION_TYPE").is_ok_and(|kind| kind == "wayland");
    for (watch, events, programs) in asked {
        if wayland {
            refused.push((
                watch,
                "Wayland does not name the program in front.".to_owned(),
            ));
        } else if events.iter().any(|event| *event != ProgramEvent::Front) {
            refused.push((
                watch,
                "On Linux, only a program coming to the front is heard.".to_owned(),
            ));
        } else {
            watches.push(ProgramWatch { watch, programs });
        }
    }
    if !watches.is_empty() {
        let mut started = STARTED.lock().expect("the start is never poisoned");
        if !*started {
            match start() {
                Ok(()) => *started = true,
                Err(why) => {
                    refused.extend(watches.drain(..).map(|one| (one.watch, why.clone())));
                }
            }
        }
    }
    *WATCHES.lock().expect("the watches are never poisoned") = watches;
    refused
}

fn start() -> Result<(), String> {
    let no_display = |_| "No X display is open to read the program in front.".to_owned();
    let (x, screen) = RustConnection::connect(None).map_err(no_display)?;
    let root = x.setup().roots[screen].root;
    let atom = |name: &[u8]| -> Result<u32, String> {
        x.intern_atom(false, name)
            .ok()
            .and_then(|cookie| cookie.reply().ok())
            .map(|reply| reply.atom)
            .ok_or_else(|| "The X display did not answer.".to_owned())
    };
    let active = atom(b"_NET_ACTIVE_WINDOW")?;
    let pid = atom(b"_NET_WM_PID")?;
    x.change_window_attributes(
        root,
        &ChangeWindowAttributesAux::new().event_mask(EventMask::PROPERTY_CHANGE),
    )
    .map_err(|_| "The X display did not answer.".to_owned())?;
    x.flush()
        .map_err(|_| "The X display did not answer.".to_owned())?;
    thread::spawn(move || {
        let mut last: Option<String> = None;
        while let Ok(event) = x.wait_for_event() {
            let Event::PropertyNotify(event) = event else {
                continue;
            };
            if event.atom != active {
                continue;
            }
            let Some(program) = front_program(&x, root, active, pid) else {
                last = None;
                continue;
            };
            if last.as_deref() != Some(program.as_str()) {
                heard(&program);
                last = Some(program);
            }
        }
    });
    Ok(())
}

fn number(x: &RustConnection, window: Window, name: u32, kind: AtomEnum) -> Option<u32> {
    let reply = x
        .get_property(false, window, name, kind, 0, 1)
        .ok()?
        .reply()
        .ok()?;
    reply.value32()?.next()
}

/// The file name of the program of the window in front; none for Hearthscale's
/// own, or a window that names no process this user can read.
fn front_program(x: &RustConnection, root: Window, active: u32, pid: u32) -> Option<String> {
    let window = number(x, root, active, AtomEnum::WINDOW)?;
    let process = number(x, window, pid, AtomEnum::CARDINAL)?;
    let path = std::fs::read_link(format!("/proc/{process}/exe")).ok()?;
    if super::is_own(&path.to_string_lossy()) {
        return None;
    }
    Path::new(&path)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
}

fn heard(program: &str) {
    let watches = WATCHES.lock().expect("the watches are never poisoned");
    for watch in watches.iter() {
        let named = watch
            .programs
            .as_ref()
            .is_none_or(|programs| programs.iter().any(|one| one.eq_ignore_ascii_case(program)));
        if named {
            fire(
                &watch.watch,
                json!({ "event": ProgramEvent::Front.as_str(), "program": program }),
            );
        }
    }
}
