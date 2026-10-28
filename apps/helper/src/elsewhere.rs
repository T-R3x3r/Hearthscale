//! The systems the helper serves nothing on: each watch is answered with
//! the reason.

use std::collections::BTreeMap;
use std::env::consts::OS;

use crate::protocol::Watch;

/// Refuses every watch.
pub fn watch(_own: &[String], watches: Vec<Watch>) -> BTreeMap<String, String> {
    let os = match OS {
        "macos" => "macOS",
        "linux" => "Linux",
        other => other,
    };
    watches
        .into_iter()
        .map(|watch| {
            let (watch, what) = match watch {
                Watch::Hotkey { watch, .. } => (watch, "Hotkeys held down"),
                Watch::Program { watch, .. } => (watch, "Program triggers"),
                Watch::DeviceInUse { watch, .. } => (watch, "Triggers of a device in use"),
                Watch::Device { watch, .. } => (watch, "Device triggers"),
            };
            (watch, format!("{what} are not built for {os} yet."))
        })
        .collect()
}
