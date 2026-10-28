//! The systems the helper serves nothing on: each watch is answered with
//! the reason, and so is each start of a program's sound.

use std::collections::BTreeMap;
use std::env::consts::OS;

use crate::protocol::Watch;

/// Hearthscale's own programs, which nothing here hears.
pub fn own(_own: &[String]) {}

/// Refuses every watch.
pub fn watch(watches: Vec<Watch>) -> BTreeMap<String, String> {
    watches
        .into_iter()
        .map(|watch| {
            let (watch, what) = match watch {
                Watch::Hotkey { watch, .. } => (watch, "Hotkeys held down"),
                Watch::Program { watch, .. } => (watch, "Program triggers"),
                Watch::DeviceInUse { watch, .. } => (watch, "Triggers of a device in use"),
                Watch::Device { watch, .. } => (watch, "Device triggers"),
            };
            (watch, format!("{what} are not built for {} yet.", system()))
        })
        .collect()
}

/// The sound of one program, which is not built here.
pub mod sound {
    use crate::protocol::SoundProgram;

    pub fn programs() -> Result<Vec<SoundProgram>, String> {
        Err(not_built())
    }

    pub fn start(_capture: String, _process: u32) -> Result<(), String> {
        Err(not_built())
    }

    /// No capture runs, so none stops.
    pub fn stop(_capture: &str) {}

    fn not_built() -> String {
        format!(
            "The sound of one program is not built for {} yet.",
            super::system()
        )
    }
}

fn system() -> &'static str {
    match OS {
        "macos" => "macOS",
        "linux" => "Linux",
        other => other,
    }
}
