//! The lines the client and the helper exchange: requests on stdin, and on
//! stdout the hello, the answers and the events. The client's
//! `apps/desktop/src/main/helper.ts` mirrors these shapes by hand, so a
//! change to them raises `PROTOCOL` on both sides.

use std::io::{self, Write};
use std::process;
use std::sync::OnceLock;
use std::sync::mpsc::{self, Sender};
use std::thread;

use base64::prelude::{BASE64_STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

/// The protocol the helper speaks, which its first line names; a client
/// that speaks another refuses the helper.
pub const PROTOCOL: u32 = 9;

#[derive(Debug, Deserialize)]
#[serde(tag = "request", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Request {
    /// Hearthscale's own programs by their paths, and the folders that
    /// hold only them, in place of the last request's: no watch reports
    /// their windows and processes, and their sound is not captured.
    Own {
        id: u64,
        own: Vec<String>,
    },
    /// The watches in place of the last request's.
    Watch {
        id: u64,
        watches: Vec<Watch>,
    },
    /// The programs that hold an audio session.
    SoundPrograms {
        id: u64,
    },
    /// Captures the sound of a process and of the processes it started,
    /// as `capture`.
    SoundStart {
        id: u64,
        capture: String,
        process: u32,
    },
    SoundStop {
        id: u64,
        capture: String,
    },
    /// The vendor's and the product's ids of every keyboard and mouse
    /// present.
    InputDevices {
        id: u64,
    },
    /// The game controllers connected now, each with its state.
    Controllers {
        id: u64,
    },
    /// Sends each change of a controller from now on, or no more.
    ControllersWatch {
        id: u64,
        on: bool,
    },
    /// Runs a controller's strong and weak motors, each from 0 to 1, for
    /// `ms` milliseconds, in place of its last rumble.
    Rumble {
        id: u64,
        controller: String,
        strong: f64,
        weak: f64,
        ms: u32,
    },
    /// Stops every rumble that runs.
    RumbleStop {
        id: u64,
    },
    /// Reports play/pause, next track, previous track and stop from now
    /// on, or no more, and passes them on unchanged.
    MediaKeys {
        id: u64,
        on: bool,
    },
    /// Types text into the window `front`, answered when it ends: it stops
    /// once another window is in front.
    Type {
        id: u64,
        text: String,
        front: i64,
    },
    /// Ends the typing that runs or waits.
    TypeStop {
        id: u64,
    },
    /// Reads what the selections of a Wayland desktop hold, where the compositor lets
    /// a program with no focus read them.
    #[cfg(target_os = "linux")]
    Selections {
        id: u64,
    },
    /// Reads the text alone of each selection of a Wayland desktop, as `Selections`
    /// does.
    #[cfg(target_os = "linux")]
    Texts {
        id: u64,
    },
    /// Reads the text around the cursor of the focused field.
    Around {
        id: u64,
    },
    /// Presses one combination in the window `front`, answered when it
    /// ends.
    Press {
        id: u64,
        modifiers: Vec<String>,
        key: String,
        front: i64,
    },
    /// Pastes text into the window `front`, and puts back what the
    /// clipboard held.
    Paste {
        id: u64,
        text: String,
        front: i64,
    },
}

/// A program whose sound can be captured.
#[derive(Debug, Serialize)]
pub struct SoundProgram {
    pub process: u32,
    /// The file name of the process's image.
    pub program: String,
}

/// What one trigger asks the helper to hear; `watch` names it in the
/// events it fires.
#[derive(Debug, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Watch {
    /// Keys held down and let go, in Electron's accelerator words, or one
    /// key alone.
    Hotkey { watch: String, keys: String },
    /// Programs that start, end or come to the front: the file names
    /// `programs` names, or every program.
    Program {
        watch: String,
        events: Vec<ProgramEvent>,
        programs: Option<Vec<String>>,
    },
    /// Another program starting or stopping to use a device.
    DeviceInUse {
        watch: String,
        devices: Vec<InUseDevice>,
    },
    /// USB and HID devices that a filter names, connected or removed.
    Device {
        watch: String,
        filters: Vec<DeviceFilter>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProgramEvent {
    Start,
    End,
    Front,
}

impl ProgramEvent {
    pub fn as_str(self) -> &'static str {
        match self {
            ProgramEvent::Start => "start",
            ProgramEvent::End => "end",
            ProgramEvent::Front => "front",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InUseDevice {
    Microphone,
    Camera,
}

impl InUseDevice {
    pub fn as_str(self) -> &'static str {
        match self {
            InUseDevice::Microphone => "microphone",
            InUseDevice::Camera => "camera",
        }
    }
}

/// A vendor's devices, or one product of it, as four lowercase hex digits
/// each.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeviceFilter {
    pub vendor_id: String,
    pub product_id: Option<String>,
}

impl DeviceFilter {
    pub fn names(&self, vendor: &str, product: &str) -> bool {
        self.vendor_id == vendor && self.product_id.as_ref().is_none_or(|p| p == product)
    }
}

pub fn end() -> ! {
    crate::system::finish();
    process::exit(0)
}

/// The writer of stdout, on a thread of its own, so that a hook never
/// waits on the client reading. It ends the helper when the client stops
/// reading.
fn out() -> &'static Sender<Value> {
    static OUT: OnceLock<Sender<Value>> = OnceLock::new();
    OUT.get_or_init(|| {
        let (lines, heard) = mpsc::channel::<Value>();
        thread::spawn(move || {
            let mut stdout = io::stdout().lock();
            for line in heard {
                if writeln!(stdout, "{line}")
                    .and_then(|()| stdout.flush())
                    .is_err()
                {
                    end();
                }
            }
        });
        lines
    })
}

/// Writes one line to the client.
pub fn send(line: Value) {
    // The writer thread ends only with the process.
    let _ = out().send(line);
}

/// The answer to a request that ended on a thread of its own.
pub fn answered(id: u64, result: Result<(), String>) {
    send(match result {
        Ok(()) => json!({ "id": id, "ok": true }),
        Err(why) => json!({ "id": id, "error": why }),
    });
}

/// A trigger's event, with the data its kind fires with.
pub fn fire(watch: &str, data: Value) {
    send(json!({ "event": "fired", "watch": watch, "data": data }));
}

/// A part of a capture's sound: 16 kHz mono 16-bit little-endian PCM.
pub fn sound(capture: &str, pcm: &[u8]) {
    send(json!({ "event": "sound", "capture": capture, "pcm": BASE64_STANDARD.encode(pcm) }));
}

/// A capture that ended without a stop, and why.
pub fn sound_ended(capture: &str, reason: &str) {
    send(json!({ "event": "sound-ended", "capture": capture, "reason": reason }));
}

/// A media key that went down: `play-pause`, `next`, `previous` or
/// `stop`.
pub fn media_key(key: &str) {
    send(json!({ "event": "media-key", "key": key }));
}

/// One change of a controller: `connected`, `disconnected` or `input`,
/// and the controller after it.
pub fn controller(event: &str, controller: Value) {
    send(json!({ "event": "controller", "change": { "event": event, "controller": controller } }));
}
