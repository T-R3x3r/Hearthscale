//! What the helper does not serve on a system: each watch is answered with
//! the reason, and so is each start of a program's sound and each request
//! of the game controllers. macOS takes all of this, and Linux the parts it does
//! not build.

#[cfg(not(target_os = "linux"))]
use std::collections::BTreeMap;
use std::env::consts::OS;

#[cfg(not(target_os = "linux"))]
use crate::protocol::Watch;

/// Hearthscale's own programs, which nothing here hears.
#[cfg(not(target_os = "linux"))]
pub fn own(_own: &[String]) {}

/// Nothing here holds anything of the person's.
#[cfg(not(target_os = "linux"))]
pub fn finish() {}

/// Refuses every watch.
#[cfg(not(target_os = "linux"))]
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

    pub fn start(_capture: String, _process: u32) -> Result<f64, String> {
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

/// The media keys, which are not heard here.
pub fn media_keys(_on: bool) -> Result<(), String> {
    Err(format!(
        "Hearing the media keys is not built for {} yet.",
        system()
    ))
}

/// The keyboards and mice present, which are not read here.
pub fn input_devices() -> Result<Vec<(String, String)>, String> {
    Err(format!(
        "Reading the keyboards and mice is not built for {} yet.",
        system()
    ))
}

/// Keys sent to the program in front, which the client sends itself where
/// the system lets it.
#[cfg(not(target_os = "linux"))]
pub mod input {
    use crate::protocol::answered;

    pub fn type_text(id: u64, _text: String, _front: i64) {
        answered(id, Err(super::no_keys()));
    }

    pub fn type_stop() {}

    pub fn press(id: u64, _modifiers: Vec<String>, _key: String, _front: i64) {
        answered(id, Err(super::no_keys()));
    }
}

/// The selections, which only a Wayland desktop keeps from a program.
#[cfg(not(target_os = "linux"))]
pub mod selections {
    pub fn read(id: u64) {
        crate::protocol::send(serde_json::json!({ "id": id, "selections": null }));
    }
}

/// The text around the cursor, which is not read here.
pub mod around {
    pub fn around(id: u64) {
        crate::protocol::send(serde_json::json!({ "id": id, "around": null }));
    }
}

/// Pasting, which the client does itself where the system lets it.
pub mod paste {
    use crate::protocol::answered;

    pub fn paste(id: u64, _text: String, _front: i64) {
        answered(id, Err(super::no_keys()));
    }
}

fn no_keys() -> String {
    format!("The helper sends no keys on {}.", system())
}

/// The game controllers, which are not built here.
pub mod controllers {
    use serde_json::Value;

    pub fn list() -> Result<Vec<Value>, String> {
        Err(not_built())
    }

    pub fn watch(_on: bool) -> Result<(), String> {
        Err(not_built())
    }

    pub fn rumble(_controller: String, _strong: f64, _weak: f64, _ms: u32) -> Result<(), String> {
        Err(not_built())
    }

    /// No rumble runs, so none stops.
    pub fn stop_rumbles() {}

    fn not_built() -> String {
        format!(
            "Game controllers are not built for {} yet.",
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
