//! The sensors and actions of the person's computer, which an app reaches
//! only through the platform: the window that serves them reports what its
//! computer can do, runs each request the platform sends it, and sends
//! back what it captures. The platform keeps what runs now, a log of every
//! use, and one switch that stops them all.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use crate::app::Uses;
use crate::schema::JsNumber;

/// A sensor or an action an app may use, each one consent line and one
/// `uses` word.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
pub enum Sensor {
    #[serde(rename = "capture.microphone")]
    Microphone,
    #[serde(rename = "capture.system-sound")]
    SystemSound,
    /// The sound one program plays, by its process.
    #[serde(rename = "capture.program-sound")]
    ProgramSound,
    #[serde(rename = "capture.screen")]
    Screen,
    /// One window of another program.
    #[serde(rename = "capture.window")]
    Window,
    #[serde(rename = "capture.camera")]
    Camera,
    #[serde(rename = "desktop.context")]
    Context,
    #[serde(rename = "desktop.actions")]
    Actions,
    #[serde(rename = "desktop.overlay")]
    Overlay,
}

impl Sensor {
    /// The word the sensor is written as: its `uses` word.
    pub fn as_str(self) -> &'static str {
        Uses::of_sensor(self).as_str()
    }

    /// Whether a capture of the sensor is sound, which comes as audio
    /// parts; the other captures come as pictures.
    pub fn is_sound(self) -> bool {
        matches!(
            self,
            Sensor::Microphone | Sensor::SystemSound | Sensor::ProgramSound
        )
    }

    /// Whether the sensor is captured.
    pub fn is_captured(self) -> bool {
        self.is_sound() || matches!(self, Sensor::Screen | Sensor::Window | Sensor::Camera)
    }
}

/// A device a capture can take, as `ctx.capture.devices` lists it: a
/// microphone or a camera by the window page's id, a screen by its
/// display, a window by its capture source, and a program by its process.
/// The ids hold while the computer's window runs.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CaptureDevice {
    pub id: String,
    /// The device's name, a window's title, or a program's file name.
    pub name: String,
    /// The file name of the program a window belongs to, where it is
    /// known.
    pub program: Option<String>,
}

/// Whether a computer can serve a sensor, and why not.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Ability {
    pub sensor: Sensor,
    pub available: bool,
    /// Why the sensor is not available; for one the computer serves in
    /// part, which part it cannot serve and why.
    pub reason: Option<String>,
}

/// What a window reports of its computer with `PUT /sensors/computer`,
/// which makes it the computer the sensors run on.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ComputerReport {
    pub name: String,
    pub abilities: Vec<Ability>,
    pub region: Region,
}

/// How the person reads dates and numbers on the computer they use: a
/// BCP 47 locale, with the hour cycle (`-u-hc-`) and the first day of the
/// week (`-u-fw-`) where the system's settings state them, and the IANA
/// time zone.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Region {
    pub locale: String,
    pub time_zone: String,
}

/// A computer a window reported, by the window's attachment.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Computer {
    pub attachment: String,
    pub name: String,
    pub abilities: Vec<Ability>,
}

/// A sensor an app uses now: a capture, a watch of the desktop, or an
/// action of the last few seconds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SensorUse {
    pub id: String,
    pub app: String,
    pub sensor: Sensor,
    /// When the use began, as ISO 8601.
    pub since: String,
}

/// `GET /sensors`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SensorsState {
    /// The one switch: while it is on, nothing captures or acts.
    pub stopped: bool,
    pub active: Vec<SensorUse>,
    pub computers: Vec<Computer>,
}

/// What an entry of the log of use records.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SensorAct {
    Started,
    Stopped,
    Read,
    Acted,
    Refused,
}

/// One entry of the log of use, `GET /sensors/log`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SensorLogEntry {
    /// As ISO 8601.
    pub at: String,
    pub app: String,
    pub sensor: Sensor,
    pub act: SensorAct,
    pub detail: Option<String>,
}

/// What a request asks of the computer that serves the sensors.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum SensorOp {
    #[serde(rename = "capture.start")]
    CaptureStart,
    #[serde(rename = "capture.stop")]
    CaptureStop,
    /// Lists the devices of the source `source`, answered as
    /// [`CaptureDevice`]s.
    #[serde(rename = "capture.devices")]
    CaptureDevices,
    #[serde(rename = "context.read")]
    ContextRead,
    #[serde(rename = "context.watch")]
    ContextWatch,
    #[serde(rename = "context.unwatch")]
    ContextUnwatch,
    #[serde(rename = "type")]
    Type,
    #[serde(rename = "paste")]
    Paste,
    #[serde(rename = "keys")]
    Keys,
    /// Puts text on the clipboard.
    #[serde(rename = "copy")]
    Copy,
    /// Shows a note over other programs.
    #[serde(rename = "overlay.show")]
    OverlayShow,
    #[serde(rename = "overlay.hide")]
    OverlayHide,
    /// Names the window in front, which typing or pasting that names it
    /// back as `front` reaches alone.
    #[serde(rename = "front")]
    Front,
    /// Stops what the window still runs for the request `request`, which
    /// the platform no longer waits for. It needs no answer.
    #[serde(rename = "cancel")]
    Cancel,
}

/// A request for the window that serves the sensors, answered with
/// `POST /sensors/requests/<id>`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SensorRequest {
    pub id: String,
    pub app: String,
    pub op: SensorOp,
    pub args: Map<String, Value>,
}

/// The answer to a request: its value, or the error in words.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SensorAnswer {
    pub value: Option<Value>,
    pub error: Option<String>,
}

/// A part of a capture, `POST /sensors/captures/<id>`, which the app's
/// backend hears as `capture.chunk`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum CaptureChunk {
    /// Sound as 16-bit little-endian mono PCM in base64, with its loudness
    /// in dBFS and whether it holds a voice.
    Audio {
        seq: u64,
        pcm: String,
        rate: u32,
        level: JsNumber,
        voice: bool,
    },
    /// One picture of the screen, a window or the camera, in base64.
    Frame {
        seq: u64,
        image: String,
        media_type: String,
        width: u32,
        height: u32,
    },
    /// The capture ended on the computer, in words.
    Ended { reason: String },
}

/// A point on the screen, in the screen's own pixels.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ScreenPoint {
    pub x: i32,
    pub y: i32,
}

/// What other programs show, as far as the computer can read it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct DesktopContext {
    /// The program in front.
    pub program: Option<String>,
    /// The title of the window in front.
    pub window: Option<String>,
    /// The selected text.
    pub selection: Option<String>,
    pub clipboard: Option<String>,
    pub pointer: Option<ScreenPoint>,
}
