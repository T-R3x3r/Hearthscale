//! The sensors and actions of the person's computer, which an app reaches
//! only through the platform: the window that serves them reports what its
//! computer can do, runs each request the platform sends it, and sends
//! back what it captures. The platform keeps what runs now, a log of every
//! use, and one switch that stops them all.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use serde_with::skip_serializing_none;

use indexmap::IndexMap;

use crate::app::{PowerSource, Uses};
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
    /// The text around the cursor of the focused field in the program in
    /// front.
    #[serde(rename = "desktop.around")]
    Around,
    #[serde(rename = "desktop.actions")]
    Actions,
    #[serde(rename = "desktop.overlay")]
    Overlay,
    /// Game controllers, read also while the person uses other programs.
    #[serde(rename = "input.controller")]
    Controller,
    /// The state of the computer.
    #[serde(rename = "system.state")]
    System,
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

    /// Whether the sensor is read once and watched for its changes.
    pub fn is_watched(self) -> bool {
        matches!(self, Sensor::Context | Sensor::Controller | Sensor::System)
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
    /// Starts a capture, answered as [`CaptureStarted`].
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
    /// Lists the game controllers, answered as [`Controller`]s.
    #[serde(rename = "controllers.list")]
    ControllersList,
    /// Reads the state of the computer, answered as [`SystemState`].
    #[serde(rename = "system.read")]
    SystemRead,
    /// Reports each change of the sensor `sensor` from now on, until no
    /// app watches it.
    #[serde(rename = "watch")]
    Watch,
    #[serde(rename = "unwatch")]
    Unwatch,
    /// Reads the text around the cursor of the focused field.
    #[serde(rename = "around")]
    Around,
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
    /// Shows a view of the app over other programs, as [`OverlayView`]
    /// names it.
    #[serde(rename = "overlay.view")]
    OverlayView,
    /// Closes the view over other programs `overlay`.
    #[serde(rename = "overlay.close")]
    OverlayClose,
    /// Rumbles the controller `controller`: its strong and its weak motor,
    /// each from 0 to 1, for `ms` milliseconds.
    #[serde(rename = "rumble")]
    Rumble,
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

/// When a capture began: the moment its first sample or picture was
/// taken, in milliseconds since the Unix epoch on the clock of the
/// computer that captures, which every capture there shares. Each part
/// states its own time from this moment, so the parts of two captures line
/// up on one clock.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct CaptureStarted {
    pub started_at: JsNumber,
}

/// A part of a capture, `POST /sensors/captures/<id>`, which the app's
/// backend hears as `capture.chunk`. Sound comes as 16 kHz mono 16-bit
/// PCM whatever its source, and as parts of half a second, one after
/// another with no gap, silence included.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum CaptureChunk {
    /// Sound as 16 kHz 16-bit little-endian mono PCM in base64, with its
    /// loudness in dBFS and whether it holds a voice; `at` is the
    /// milliseconds from the capture's start to the part's first sample,
    /// counted in the samples before it.
    Audio {
        seq: u64,
        at: JsNumber,
        pcm: String,
        level: JsNumber,
        voice: bool,
    },
    /// One picture of the screen, a window or the camera, in base64; `at`
    /// is the milliseconds from the capture's start to when it was taken.
    Frame {
        seq: u64,
        at: JsNumber,
        image: String,
        media_type: String,
        width: u32,
        height: u32,
    },
    /// The capture ended on the computer, in words.
    Ended { reason: String },
}

/// An edge or a corner of a screen.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum ScreenPlace {
    Top,
    Bottom,
    Left,
    Right,
    TopLeft,
    TopRight,
    BottomLeft,
    BottomRight,
}

/// Where a view over other programs shows, in screen points: beside the
/// pointer where it is when the view shows; at an edge or a corner of the
/// work area of the screen the pointer is on then, `margin` points in from
/// it; or filling a rectangle of the screen.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "at", rename_all = "lowercase", deny_unknown_fields)]
pub enum OverlayAnchor {
    Pointer,
    Screen {
        place: ScreenPlace,
        margin: Option<u32>,
    },
    Rect {
        x: i32,
        y: i32,
        width: u32,
        height: u32,
    },
}

/// A view of an app over other programs, `overlay.view`: the surface its
/// manifest places in `overlay`, where it shows, whether the pointer's
/// presses pass through it to the programs below, and the tool input it
/// opens with.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OverlayView {
    pub overlay: String,
    pub surface: String,
    pub anchor: OverlayAnchor,
    pub click_through: bool,
    pub input: Map<String, Value>,
}

/// A view over other programs that closed on the window that showed it,
/// `POST /sensors/overlays/<id>/closed`, in words: the view asked to
/// close, or the window loaded again. Its app's backend hears it as
/// `overlay.closed`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct OverlayClosed {
    pub reason: String,
}

/// A view over other programs that came to show or went empty on the window
/// that holds it, `POST /sensors/overlays/<id>/shown`: it is a use only while
/// it shows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct OverlayShown {
    pub shown: bool,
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

/// A game controller, as `ctx.controllers.list` answers it and each of its
/// changes carries it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Controller {
    /// The controller's id while the computer's window runs.
    pub id: String,
    pub name: String,
    /// Whether it rumbles.
    pub rumble: bool,
    /// Each button it has, by its name, from 0, up, to 1, fully down; a
    /// trigger that is pressed in part is between.
    pub buttons: IndexMap<String, JsNumber>,
    /// Each axis of its sticks, by its name, from -1 to 1; up is 1.
    pub axes: IndexMap<String, JsNumber>,
}

/// What changed about a controller.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ControllerEvent {
    Connected,
    Disconnected,
    /// A button, a stick or a trigger moved.
    Input,
}

/// One change of a controller, `POST /sensors/controllers`, which the apps
/// that watch the controllers hear as `controllers.change`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ControllerChange {
    pub event: ControllerEvent,
    /// The controller after the change.
    pub controller: Controller,
}

/// A media key: play/pause, next track, previous track or stop.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum MediaKey {
    PlayPause,
    Next,
    Previous,
    Stop,
}

/// A media key that went down on the computer, `POST /sensors/media-keys`,
/// which the apps that watch the state of the computer hear as
/// `system.media-key`. The key still reaches the program it is meant for.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MediaKeyPress {
    pub key: MediaKey,
}

/// The scheme of colours Hearthscale shows, which follows the system's
/// unless the person chose one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ColourScheme {
    Dark,
    Light,
}

/// One display of the computer: its size in points, and how many pixels
/// one point takes.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct DisplayState {
    pub width: u32,
    pub height: u32,
    pub scale: JsNumber,
}

/// The state of the computer, `ctx.system.state()`, and each change of it,
/// `POST /sensors/system`, which the apps that watch it hear as
/// `system.change`. `locked` and `power` are absent where the system does
/// not tell the client, and `battery` where the computer has none or does
/// not say its level.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SystemState {
    /// How long the person has given no input, in whole seconds.
    pub idle_seconds: u64,
    pub locked: Option<bool>,
    pub power: Option<PowerSource>,
    /// The battery's charge, from 0 to 1.
    pub battery: Option<JsNumber>,
    pub online: bool,
    pub displays: Vec<DisplayState>,
    pub theme: ColourScheme,
}
