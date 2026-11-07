//! The hooks of a Linux desktop, the same on X11 and Wayland: hotkeys read from
//! the kernel's input devices, keys sent through a virtual keyboard, and the
//! microphone in use read from the sound server; and on X11 the program in front.
//! What is not served here answers as on a system with no hooks.

mod in_use;
pub mod input;
mod keys;
mod layout;
mod programs;
pub mod selections;

use std::collections::BTreeMap;
use std::sync::RwLock;

pub use crate::elsewhere::{around, controllers, input_devices, media_keys, paste, sound};
use crate::protocol::Watch;

/// Hearthscale's own programs and the folders that hold only them, in place of
/// the last ones.
static OWN: RwLock<Vec<String>> = RwLock::new(Vec::new());

pub fn own(own: &[String]) {
    *OWN.write().expect("the own programs are never poisoned") = own.to_vec();
}

/// Whether a program is Hearthscale's own.
fn is_own(path: &str) -> bool {
    OWN.read()
        .expect("the own programs are never poisoned")
        .iter()
        .any(|own| {
            path == own
                || path
                    .strip_prefix(own.as_str())
                    .is_some_and(|rest| rest.starts_with('/'))
        })
}

/// Ends what would outlive the helper. Nothing here holds anything of the person's.
pub fn finish() {
    in_use::stop();
}

/// Hears the watches in place of the last ones; answers the refused.
pub fn watch(watches: Vec<Watch>) -> BTreeMap<String, String> {
    let mut refused = BTreeMap::new();
    let mut hotkeys = vec![];
    let mut in_use = vec![];
    let mut asked_programs = vec![];
    for watch in watches {
        match watch {
            Watch::Hotkey { watch, keys } => hotkeys.push((watch, keys)),
            Watch::DeviceInUse { watch, devices } => in_use.push((watch, devices)),
            Watch::Program {
                watch,
                events,
                programs,
            } => asked_programs.push((watch, events, programs)),
            Watch::Device { watch, .. } => {
                refused.insert(
                    watch,
                    "Device triggers are not built for Linux yet.".to_owned(),
                );
            }
        }
    }
    refused.extend(keys::set(hotkeys));
    refused.extend(in_use::set(in_use));
    refused.extend(programs::set(asked_programs));
    refused
}
