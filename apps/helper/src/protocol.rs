//! The lines the client and the helper exchange: requests on stdin, and on
//! stdout the hello, the answers and the events. The client's
//! `apps/desktop/src/main/helper.ts` mirrors these shapes by hand, so a
//! change to them raises `PROTOCOL` on both sides.

use std::io::{self, Write};
use std::process;
use std::sync::OnceLock;
use std::sync::mpsc::{self, Sender};
use std::thread;

use serde::Deserialize;
use serde_json::{Value, json};

/// The protocol the helper speaks, which its first line names; a client
/// that speaks another refuses the helper.
pub const PROTOCOL: u32 = 1;

#[derive(Debug, Deserialize)]
#[serde(tag = "request", rename_all = "kebab-case", deny_unknown_fields)]
pub enum Request {
    /// The watches in place of the last request's. `own` names
    /// Hearthscale's own programs by their paths, and the folders that
    /// hold only them; no watch reports their windows and processes.
    Watch {
        id: u64,
        own: Vec<String>,
        watches: Vec<Watch>,
    },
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
    /// Keys held down and let go, in Electron's accelerator words.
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
                    process::exit(0);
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

/// A trigger's event, with the data its kind fires with.
pub fn fire(watch: &str, data: Value) {
    send(json!({ "event": "fired", "watch": watch, "data": data }));
}
