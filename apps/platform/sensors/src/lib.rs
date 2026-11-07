//! The broker of the person's sensors and actions. A window reports its
//! computer and what it can do; the computer that reported last serves
//! every request, which goes to that window alone. An app's capture, its
//! watch of a sensor and each read and action it takes is a use: the
//! uses that run show in every window, where an app cannot hide them,
//! every use is in the log the person reads, and the one switch ends them
//! all and refuses new ones until it is off again. A sound capture with
//! `keep` is recorded whole here and becomes one of the app's assets when
//! it ends. A view an app shows over other programs is a use while it
//! shows.

mod log;
mod recording;
mod routes;

use std::collections::HashMap;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, Weak};
use std::time::Duration;

use authority::tokens::Attachments;
use contract::events::PlatformEvent;
use contract::sensors::{
    CaptureChunk, CaptureDevice, CaptureStarted, Computer, ComputerReport, OverlayAnchor,
    OverlayView, Region, Sensor, SensorAct, SensorOp, SensorRequest, SensorUse, SensorsState,
};
use ports::{Log, LogLevel};
use recording::{Recorded, Recording};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use store::assets::AssetStore;
use store::clock::now_iso;
use tokio::sync::oneshot;
use toolkit::files::atomic_write;

pub use routes::routes;

/// How long the window that serves may take over one request.
const ANSWER: Duration = Duration::from_secs(60);
/// How long a read or an action stays among the uses after it ran.
const ACT_SHOWN: Duration = Duration::from_secs(3);
/// The most characters one request types. The window pauses 8 ms after
/// each key, and twice for a character no key carries, so these are typed
/// well within [`ANSWER`].
const TYPED_MOST: usize = 2_000;
/// The most combinations one request presses. Each stays down at most 100 ms,
/// so these are pressed well within [`ANSWER`].
const PRESSED_MOST: usize = 200;
/// The most views one app shows over other programs at once.
const OVERLAYS_MOST: usize = 8;

pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

/// The apps' backends, as the broker reaches them.
pub trait Backends: Send + Sync {
    /// Tells an app's running backend an event.
    fn event(&self, app: &str, name: &str, data: Value);
    /// The app holds no capture or watch any more.
    fn released(&self, app: &str);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Capture,
    Watch,
    /// A one-shot read or an action, shown for [`ACT_SHOWN`] after it ran.
    Act,
    /// A view over other programs, until it closes.
    Shown,
}

#[derive(Debug, Clone)]
struct Use {
    id: String,
    app: String,
    sensor: Sensor,
    since: String,
    kind: Kind,
    /// The window that serves it.
    attachment: String,
    /// A view over other programs with nothing on screen: it holds its place
    /// among its app's views and keeps the backend up, and neither shows among
    /// the uses nor counts in the log.
    empty: bool,
}

type Answer = Result<Value, String>;

#[derive(Default)]
struct Held {
    stopped: bool,
    /// The computers by the window that reported each, the current last.
    computers: Vec<(String, ComputerReport)>,
    /// The region the last report stated, as `region.json` keeps it.
    region: Option<Region>,
    uses: Vec<Use>,
    pending: HashMap<String, (String, oneshot::Sender<Answer>)>,
    /// Each app's note by the window that shows it.
    notes: Vec<(String, String)>,
    /// The recordings of the captures with `keep`, by capture.
    recordings: HashMap<String, Recording>,
}

/// `sensors.json`: the one switch.
#[derive(Serialize, Deserialize)]
struct Switch {
    stopped: bool,
}

pub struct Sensors {
    file: PathBuf,
    region_file: PathBuf,
    recordings: PathBuf,
    assets: Arc<AssetStore>,
    log: log::UseLog,
    attachments: Arc<Attachments>,
    emit: Emit,
    held: Mutex<Held>,
    backends: OnceLock<Arc<dyn Backends>>,
    me: Weak<Sensors>,
}

/// The words of a refusal while the switch is on.
const STOPPED: &str = "the person stopped all sensors and actions";

/// The sensor an action shows and is logged under, and whether it needs
/// that sensor's ability of the computer: putting text on the clipboard
/// needs none.
fn acted_on(op: SensorOp) -> (Sensor, bool) {
    match op {
        SensorOp::OverlayShow | SensorOp::OverlayHide => (Sensor::Overlay, true),
        SensorOp::Copy => (Sensor::Actions, false),
        SensorOp::Rumble => (Sensor::Controller, true),
        _ => (Sensor::Actions, true),
    }
}

/// The first word of the events a watched sensor tells an app:
/// `<word>.change` for each change, `<word>.ended` when the watch ends.
fn events_of(sensor: Sensor) -> &'static str {
    match sensor {
        Sensor::Controller => "controllers",
        Sensor::System => "system",
        _ => "desktop",
    }
}

impl Sensors {
    /// The broker, with the switch as `sensors.json` keeps it, the last
    /// reported region as `region.json` keeps it and the log in
    /// `sensors.jsonl`, all in the data root. A switch file that cannot be
    /// read keeps every sensor and action stopped, a region file that
    /// cannot be read waits for the next report, and the daemon's log says
    /// why.
    pub fn open(
        data_root: &Path,
        attachments: Arc<Attachments>,
        assets: Arc<AssetStore>,
        emit: Emit,
        daemon_log: &dyn Log,
    ) -> Arc<Sensors> {
        let file = data_root.join("sensors.json");
        let read = match std::fs::read(&file) {
            Ok(bytes) => serde_json::from_slice::<Switch>(&bytes)
                .map_err(|e| format!("{} does not parse: {e}", file.display())),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(Switch { stopped: false }),
            Err(e) => Err(format!("{} cannot be read: {e}", file.display())),
        };
        let switch = read.unwrap_or_else(|words| {
            daemon_log.write(
                "sensors",
                LogLevel::Error,
                &format!("{words}; all sensors and actions stay stopped"),
            );
            Switch { stopped: true }
        });
        let region_file = data_root.join("region.json");
        let region = match std::fs::read(&region_file) {
            Ok(bytes) => serde_json::from_slice::<Region>(&bytes)
                .map(Some)
                .map_err(|e| format!("{} does not parse: {e}", region_file.display())),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
            Err(e) => Err(format!("{} cannot be read: {e}", region_file.display())),
        };
        let region = region.unwrap_or_else(|words| {
            daemon_log.write(
                "sensors",
                LogLevel::Error,
                &format!("{words}; the region waits for a window's report"),
            );
            None
        });
        let recordings = data_root.join("recordings");
        recording::clear(&recordings);
        Arc::new_cyclic(|me| Sensors {
            file,
            region_file,
            recordings,
            assets,
            log: log::UseLog::open(data_root.join("sensors.jsonl")),
            attachments,
            emit,
            held: Mutex::new(Held {
                stopped: switch.stopped,
                region,
                ..Held::default()
            }),
            backends: OnceLock::new(),
            me: me.clone(),
        })
    }

    pub fn set_backends(&self, backends: Arc<dyn Backends>) {
        let _ = self.backends.set(backends);
    }

    fn held(&self) -> MutexGuard<'_, Held> {
        self.held.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn changed(&self) {
        (self.emit)(PlatformEvent::SensorsChanged);
    }

    fn tell(&self, app: &str, name: &str, data: Value) {
        if let Some(backends) = self.backends.get() {
            backends.event(app, name, data);
        }
    }

    fn state(&self) -> SensorsState {
        let held = self.held();
        SensorsState {
            stopped: held.stopped,
            active: held
                .uses
                .iter()
                .filter(|u| !u.empty)
                .map(|u| SensorUse {
                    id: u.id.clone(),
                    app: u.app.clone(),
                    sensor: u.sensor,
                    since: u.since.clone(),
                })
                .collect(),
            computers: held
                .computers
                .iter()
                .map(|(attachment, report)| Computer {
                    attachment: attachment.clone(),
                    name: report.name.clone(),
                    abilities: report.abilities.clone(),
                })
                .collect(),
        }
    }

    /// Whether an app holds a capture or a watch, which keeps its backend
    /// up.
    pub fn holds(&self, app: &str) -> bool {
        self.held()
            .uses
            .iter()
            .any(|u| u.app == app && u.kind != Kind::Act)
    }

    /// Whether a use still runs.
    fn runs(&self, id: &str) -> bool {
        self.held().uses.iter().any(|u| u.id == id)
    }

    /// The region of the computer the person uses now, as its window last
    /// reported it; while no window is open, the region the last report
    /// stated; none before any window reported one.
    pub fn region(&self) -> Option<Region> {
        let held = self.held();
        held.computers
            .last()
            .map(|(_, report)| report.region.clone())
            .or_else(|| held.region.clone())
    }

    /// The window that serves a sensor now, or why none does; `ability`
    /// asks that the computer can serve the sensor too.
    fn serving(&self, sensor: Sensor, ability: bool) -> Result<String, String> {
        let held = self.held();
        if held.stopped {
            return Err(STOPPED.into());
        }
        let Some((attachment, report)) = held.computers.last() else {
            return Err("no Hearthscale window is open on a computer to serve it".into());
        };
        if !ability {
            return Ok(attachment.clone());
        }
        match report.abilities.iter().find(|a| a.sensor == sensor) {
            Some(ability) if ability.available => Ok(attachment.clone()),
            Some(ability) => Err(ability
                .reason
                .clone()
                .unwrap_or_else(|| format!("{} cannot serve {}", report.name, sensor.as_str()))),
            None => Err(format!(
                "{} does not offer {}",
                report.name,
                sensor.as_str()
            )),
        }
    }

    /// The window that serves a sensor, or the refusal, logged.
    fn served(&self, app: &str, sensor: Sensor, ability: bool) -> Result<String, String> {
        self.serving(sensor, ability).inspect_err(|words| {
            self.log
                .record(app, sensor, SensorAct::Refused, Some(words.clone()));
        })
    }

    /// Adds a use unless the switch went on meanwhile, or, for a view over
    /// other programs, unless its app shows [`OVERLAYS_MOST`] already.
    fn begin(
        &self,
        app: &str,
        sensor: Sensor,
        kind: Kind,
        attachment: &str,
    ) -> Result<String, String> {
        let id = format!(
            "{}-{}",
            match kind {
                Kind::Capture => "capture",
                Kind::Watch => "watch",
                Kind::Act => "act",
                Kind::Shown => "overlay",
            },
            uuid::Uuid::new_v4()
        );
        {
            let mut held = self.held();
            if held.stopped {
                return Err(STOPPED.into());
            }
            let shown = held
                .uses
                .iter()
                .filter(|u| u.app == app && u.kind == Kind::Shown)
                .count();
            if kind == Kind::Shown && shown >= OVERLAYS_MOST {
                return Err(format!(
                    "an app shows at most {OVERLAYS_MOST} views over other programs at once"
                ));
            }
            held.uses.push(Use {
                id: id.clone(),
                app: app.into(),
                sensor,
                since: now_iso(),
                kind,
                attachment: attachment.into(),
                empty: kind == Kind::Shown,
            });
        }
        self.changed();
        Ok(id)
    }

    /// Removes the uses that match and answers them.
    fn take(&self, matches: impl Fn(&Use) -> bool) -> Vec<Use> {
        let taken: Vec<Use> = {
            let mut held = self.held();
            let (taken, kept) = held.uses.drain(..).partition(|u| matches(u));
            held.uses = kept;
            taken
        };
        if !taken.is_empty() {
            self.changed();
        }
        taken
    }

    /// Takes a read's or an action's use away once it showed for
    /// [`ACT_SHOWN`].
    fn fade(&self, id: String) {
        let me = self.me.clone();
        tokio::spawn(async move {
            tokio::time::sleep(ACT_SHOWN).await;
            if let Some(sensors) = me.upgrade() {
                sensors.take(|u| u.id == id);
            }
        });
    }

    /// Tells the backends of apps that hold nothing any more.
    fn release(&self, apps: impl IntoIterator<Item = String>) {
        let Some(backends) = self.backends.get() else {
            return;
        };
        for app in apps {
            if !self.holds(&app) {
                backends.released(&app);
            }
        }
    }

    /// One request to a window, answered or failed in words. A request
    /// that runs out of time is cancelled on the window.
    async fn ask(
        &self,
        attachment: &str,
        app: &str,
        op: SensorOp,
        args: Map<String, Value>,
    ) -> Answer {
        let id = uuid::Uuid::new_v4().to_string();
        let (answer, answered) = oneshot::channel();
        self.held()
            .pending
            .insert(id.clone(), (attachment.to_string(), answer));
        (self.emit)(PlatformEvent::SensorRequest {
            request: SensorRequest {
                id: id.clone(),
                app: app.into(),
                op,
                args,
            },
            to: attachment.into(),
        });
        let answer = tokio::time::timeout(ANSWER, answered).await;
        self.held().pending.remove(&id);
        match answer {
            Ok(Ok(answer)) => answer,
            Ok(Err(_)) => Err("the window that serves the sensors closed".into()),
            Err(_) => {
                (self.emit)(PlatformEvent::SensorRequest {
                    request: SensorRequest {
                        id: uuid::Uuid::new_v4().to_string(),
                        app: app.into(),
                        op: SensorOp::Cancel,
                        args: Map::from_iter([("request".to_string(), json!(id))]),
                    },
                    to: attachment.into(),
                });
                Err("the window that serves the sensors did not answer in time".into())
            }
        }
    }

    /// Starts a capture of a sensor for an app; answers its id and when
    /// its first sample or picture was taken, as the window that captures
    /// states it. With `keep`, a sound capture is recorded whole.
    pub async fn capture(
        &self,
        app: &str,
        sensor: Sensor,
        mut args: Map<String, Value>,
    ) -> Result<(String, CaptureStarted), String> {
        if !sensor.is_captured() {
            return Err(format!("{} is not captured", sensor.as_str()));
        }
        let keep = match args.remove("keep") {
            None => false,
            Some(Value::Bool(keep)) => keep,
            Some(_) => return Err("\"keep\" is true or false".into()),
        };
        if keep && !sensor.is_sound() {
            return Err(format!(
                "{} keeps no recording: only sound is kept",
                sensor.as_str()
            ));
        }
        let attachment = self.served(app, sensor, true)?;
        let id = self.begin(app, sensor, Kind::Capture, &attachment)?;
        if keep {
            match Recording::start(&self.recordings, &id, app) {
                Ok(recording) => {
                    self.held().recordings.insert(id.clone(), recording);
                }
                Err(e) => {
                    self.take(|u| u.id == id);
                    let words = format!("the recording could not be started: {e}");
                    self.log
                        .record(app, sensor, SensorAct::Refused, Some(words.clone()));
                    self.release([app.to_string()]);
                    return Err(words);
                }
            }
        }
        args.insert("capture".into(), json!(id));
        args.insert("source".into(), json!(sensor.as_str()));
        let started = self
            .ask(&attachment, app, SensorOp::CaptureStart, args)
            .await;
        let words = match started.map(serde_json::from_value::<CaptureStarted>) {
            Ok(Ok(started)) if self.runs(&id) => {
                self.log.record(app, sensor, SensorAct::Started, None);
                return Ok((id, started));
            }
            Ok(Err(e)) => {
                let args = Map::from_iter([("capture".to_string(), json!(id))]);
                let _ = self
                    .ask(&attachment, app, SensorOp::CaptureStop, args)
                    .await;
                self.take(|u| u.id == id);
                format!("the window stated no start of the capture: {e}")
            }
            // The stop that took the capture while it started may have
            // reached the window before the device was open, so it is sent
            // again.
            Ok(_) => {
                let args = Map::from_iter([("capture".to_string(), json!(id))]);
                let _ = self
                    .ask(&attachment, app, SensorOp::CaptureStop, args)
                    .await;
                if self.held().stopped {
                    STOPPED.to_string()
                } else {
                    "the capture ended as it started".to_string()
                }
            }
            Err(words) => {
                self.take(|u| u.id == id);
                words
            }
        };
        self.discard(&id);
        self.log
            .record(app, sensor, SensorAct::Refused, Some(words.clone()));
        self.release([app.to_string()]);
        Err(words)
    }

    /// Stops an app's capture; answers whether it ran, or for a capture
    /// with `keep` the id of the recording's asset.
    pub async fn stop_capture(&self, app: &str, capture: &str) -> Result<Value, String> {
        let running = self
            .held()
            .uses
            .iter()
            .find(|u| u.id == capture && u.app == app && u.kind == Kind::Capture)
            .cloned();
        let Some(stopped) = running else {
            return Ok(Value::Bool(false));
        };
        // The window sends the last part of the sound before it answers, so
        // the capture still runs while the window is asked.
        let args = Map::from_iter([("capture".to_string(), json!(capture))]);
        let _ = self
            .ask(&stopped.attachment, app, SensorOp::CaptureStop, args)
            .await;
        self.take(|u| u.id == capture);
        self.log
            .record(app, stopped.sensor, SensorAct::Stopped, None);
        let kept = self.kept(capture).await;
        self.release([app.to_string()]);
        match kept {
            None => Ok(Value::Bool(true)),
            Some(Ok(asset)) => Ok(Value::String(asset)),
            Some(Err(words)) => Err(format!("the capture stopped; {words}")),
        }
    }

    /// The devices a source can capture from, on the computer that serves
    /// it.
    pub async fn devices(&self, app: &str, sensor: Sensor) -> Result<Vec<CaptureDevice>, String> {
        if !sensor.is_captured() {
            return Err(format!("{} is not captured", sensor.as_str()));
        }
        let attachment = self.served(app, sensor, true)?;
        let id = self.begin(app, sensor, Kind::Act, &attachment)?;
        let args = Map::from_iter([("source".to_string(), json!(sensor.as_str()))]);
        let listed = self
            .ask(&attachment, app, SensorOp::CaptureDevices, args)
            .await
            .and_then(|devices| {
                serde_json::from_value::<Vec<CaptureDevice>>(devices)
                    .map_err(|_| "the window's list of devices does not read".to_string())
            });
        match &listed {
            Ok(devices) => self.log.record(
                app,
                sensor,
                SensorAct::Read,
                Some(format!("listed {} devices", devices.len())),
            ),
            Err(words) => self
                .log
                .record(app, sensor, SensorAct::Refused, Some(words.clone())),
        }
        self.fade(id);
        listed
    }

    /// The asset a capture's recording becomes as the capture ends: none
    /// for a capture without `keep`, else its id or why it was not kept.
    async fn kept(&self, capture: &str) -> Option<Result<String, String>> {
        let recording = self.held().recordings.remove(capture)?;
        let assets = self.assets.clone();
        let capture = capture.to_string();
        let kept = tokio::task::spawn_blocking(move || recording.keep(&assets, &capture))
            .await
            .unwrap_or_else(|e| Err(e.to_string()));
        Some(kept.map_err(|words| format!("the recording was not kept: {words}")))
    }

    /// Drops a capture's recording, if it has one.
    fn discard(&self, capture: &str) {
        if let Some(recording) = self.held().recordings.remove(capture) {
            recording.discard();
        }
    }

    /// Tells an app its capture ended, with the asset its recording
    /// became where it has one.
    async fn tell_ended(&self, app: &str, capture: &str, reason: &str) {
        let data = match self.kept(capture).await {
            None => json!({ "capture": capture, "reason": reason }),
            Some(Ok(asset)) => json!({ "capture": capture, "reason": reason, "asset": asset }),
            Some(Err(words)) => {
                json!({ "capture": capture, "reason": format!("{reason}; {words}") })
            }
        };
        self.tell(app, "capture.ended", data);
    }

    /// Tells an app, on a task of its own, that its capture ended.
    fn ended_later(&self, app: &str, capture: &str, reason: &str) {
        let Some(sensors) = self.me.upgrade() else {
            return;
        };
        let (app, capture, reason) = (app.to_string(), capture.to_string(), reason.to_string());
        tokio::spawn(async move {
            sensors.tell_ended(&app, &capture, &reason).await;
        });
    }

    /// One reading of a sensor that is watched: what other programs show,
    /// the game controllers, or the state of the computer.
    pub async fn read(&self, app: &str, sensor: Sensor) -> Result<Value, String> {
        let op = match sensor {
            Sensor::Context => SensorOp::ContextRead,
            Sensor::Controller => SensorOp::ControllersList,
            Sensor::System => SensorOp::SystemRead,
            _ => return Err(format!("{} is not read", sensor.as_str())),
        };
        self.read_by(app, sensor, op).await
    }

    /// The text around the cursor of the focused field, where the program
    /// tells it.
    pub async fn around(&self, app: &str) -> Result<Value, String> {
        self.read_by(app, Sensor::Around, SensorOp::Around).await
    }

    /// One reading of a sensor through a request of the window, shown among
    /// the uses and kept in the log.
    async fn read_by(&self, app: &str, sensor: Sensor, op: SensorOp) -> Result<Value, String> {
        let attachment = self.served(app, sensor, true)?;
        let id = self.begin(app, sensor, Kind::Act, &attachment)?;
        let read = self.ask(&attachment, app, op, Map::new()).await;
        match &read {
            Ok(_) => self.log.record(app, sensor, SensorAct::Read, None),
            Err(words) => self
                .log
                .record(app, sensor, SensorAct::Refused, Some(words.clone())),
        }
        self.fade(id);
        read
    }

    /// Tells the app each change of a sensor, from now on.
    pub async fn watch(&self, app: &str, sensor: Sensor) -> Result<(), String> {
        if !sensor.is_watched() {
            return Err(format!("{} is not watched", sensor.as_str()));
        }
        if self
            .held()
            .uses
            .iter()
            .any(|u| u.app == app && u.sensor == sensor && u.kind == Kind::Watch)
        {
            return Ok(());
        }
        let attachment = self.served(app, sensor, true)?;
        let id = self.begin(app, sensor, Kind::Watch, &attachment)?;
        let args = Map::from_iter([("sensor".to_string(), json!(sensor.as_str()))]);
        let started = self.ask(&attachment, app, SensorOp::Watch, args).await;
        let words = match started {
            Ok(_) if self.runs(&id) => {
                self.log.record(app, sensor, SensorAct::Started, None);
                return Ok(());
            }
            // The end that took the watch while it started may have
            // reached the window before the watch, so it is sent again.
            Ok(_) => {
                self.unwatch_unless_watched(&attachment, app, sensor).await;
                if self.held().stopped {
                    STOPPED.to_string()
                } else {
                    "the watch ended as it started".to_string()
                }
            }
            Err(words) => {
                self.take(|u| u.id == id);
                words
            }
        };
        self.log
            .record(app, sensor, SensorAct::Refused, Some(words.clone()));
        self.release([app.to_string()]);
        Err(words)
    }

    /// Ends an app's watch of a sensor; answers whether it watched.
    pub async fn unwatch(&self, app: &str, sensor: Sensor) -> bool {
        let taken = self.take(|u| u.app == app && u.sensor == sensor && u.kind == Kind::Watch);
        let Some(ended) = taken.into_iter().next() else {
            return false;
        };
        self.unwatch_unless_watched(&ended.attachment, app, sensor)
            .await;
        self.log.record(app, sensor, SensorAct::Stopped, None);
        self.release([app.to_string()]);
        true
    }

    /// Tells a window to stop reporting the changes of a sensor once no
    /// app watches it there.
    async fn unwatch_unless_watched(&self, attachment: &str, app: &str, sensor: Sensor) {
        let watched = self
            .held()
            .uses
            .iter()
            .any(|u| u.attachment == attachment && u.sensor == sensor && u.kind == Kind::Watch);
        if !watched {
            let args = Map::from_iter([("sensor".to_string(), json!(sensor.as_str()))]);
            let _ = self.ask(attachment, app, SensorOp::Unwatch, args).await;
        }
    }

    /// Checks, before the work that leads to an action, that the computer
    /// can take it for an app. For typing and pasting it also answers the
    /// window in front as `front`, which the action names back to reach
    /// that window or none.
    pub async fn ready(&self, app: &str, op: SensorOp) -> Result<Map<String, Value>, String> {
        let (sensor, ability) = acted_on(op);
        let attachment = self.served(app, sensor, ability)?;
        if !matches!(op, SensorOp::Type | SensorOp::Paste) {
            return Ok(Map::new());
        }
        let front = self
            .ask(&attachment, app, SensorOp::Front, Map::new())
            .await
            .inspect_err(|words| {
                self.log
                    .record(app, sensor, SensorAct::Refused, Some(words.clone()));
            })?;
        Ok(Map::from_iter([("front".to_string(), front)]))
    }

    /// Types, pastes, copies or presses keys in the program in front, or
    /// shows or hides a note over other programs, for an app.
    pub async fn act(
        &self,
        app: &str,
        op: SensorOp,
        args: Map<String, Value>,
    ) -> Result<(), String> {
        let (sensor, ability) = acted_on(op);
        let count = args
            .get("text")
            .and_then(Value::as_str)
            .map_or(0, |text| text.chars().count());
        let detail = match op {
            SensorOp::Type => format!("typed {count} characters"),
            SensorOp::Paste => format!("pasted {count} characters"),
            SensorOp::Copy => format!("copied {count} characters"),
            SensorOp::Keys => format!(
                "pressed {}",
                args.get("keys")
                    .and_then(Value::as_array)
                    .map(|keys| {
                        keys.iter()
                            .filter_map(Value::as_str)
                            .collect::<Vec<_>>()
                            .join(", ")
                    })
                    .unwrap_or_default()
            ),
            SensorOp::OverlayShow => format!("showed {count} characters"),
            SensorOp::OverlayHide => "hid its note".to_string(),
            SensorOp::Rumble => format!(
                "rumbled controller {} for {} ms",
                args.get("controller")
                    .and_then(Value::as_str)
                    .unwrap_or_default(),
                args.get("ms").and_then(Value::as_u64).unwrap_or_default()
            ),
            _ => {
                return Err(
                    "an action types, pastes, copies, presses keys, shows a note or rumbles a controller"
                        .into(),
                );
            }
        };
        if op == SensorOp::Type && count > TYPED_MOST {
            let words = format!(
                "{count} characters take too long to type; type at most {TYPED_MOST} at once, or paste them"
            );
            self.log
                .record(app, sensor, SensorAct::Refused, Some(words.clone()));
            return Err(words);
        }
        let pressed = args
            .get("keys")
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        if pressed > PRESSED_MOST {
            let words = format!(
                "{pressed} combinations take too long to press; press at most {PRESSED_MOST} at once"
            );
            self.log
                .record(app, sensor, SensorAct::Refused, Some(words.clone()));
            return Err(words);
        }
        let attachment = self.served(app, sensor, ability)?;
        let id = self.begin(app, sensor, Kind::Act, &attachment)?;
        let acted = self.ask(&attachment, app, op, args).await;
        match &acted {
            Ok(_) => {
                self.log.record(app, sensor, SensorAct::Acted, Some(detail));
                if matches!(op, SensorOp::OverlayShow | SensorOp::OverlayHide) {
                    self.noted(app, &attachment, op == SensorOp::OverlayShow);
                }
            }
            Err(words) => self.log.record(
                app,
                sensor,
                SensorAct::Refused,
                Some(format!("{detail}: {words}")),
            ),
        }
        self.fade(id);
        acted.map(|_| ())
    }

    /// Keeps whether a window shows an app's note, so the note hides when
    /// the app's backend stops.
    fn noted(&self, app: &str, attachment: &str, shown: bool) {
        let mut held = self.held();
        held.notes.retain(|(a, w)| a != app || w != attachment);
        if shown {
            held.notes.push((app.into(), attachment.into()));
        }
    }

    /// Shows a view of an app over other programs, on the window that
    /// serves; answers its id once the window opened it.
    pub async fn show_overlay(
        &self,
        app: &str,
        surface: &str,
        anchor: OverlayAnchor,
        click_through: bool,
        input: Map<String, Value>,
    ) -> Result<String, String> {
        let attachment = self.served(app, Sensor::Overlay, true)?;
        let id = self
            .begin(app, Sensor::Overlay, Kind::Shown, &attachment)
            .inspect_err(|words| {
                self.log.record(
                    app,
                    Sensor::Overlay,
                    SensorAct::Refused,
                    Some(words.clone()),
                );
            })?;
        let view = OverlayView {
            overlay: id.clone(),
            surface: surface.into(),
            anchor,
            click_through,
            input,
        };
        let args = match serde_json::to_value(view) {
            Ok(Value::Object(args)) => args,
            _ => Map::new(),
        };
        let detail = format!("showed its view \"{surface}\"");
        match self
            .ask(&attachment, app, SensorOp::OverlayView, args)
            .await
        {
            Ok(_) if self.runs(&id) => Ok(id),
            // The close that took the view while it showed may have reached
            // the window before the view, so it is sent again.
            Ok(_) => {
                let args = Map::from_iter([("overlay".to_string(), json!(id))]);
                let _ = self
                    .ask(&attachment, app, SensorOp::OverlayClose, args)
                    .await;
                Err("the view closed as it showed".into())
            }
            // A window that answered late or failed may show the view all
            // the same, so it is closed there.
            Err(words) => {
                self.take(|u| u.id == id);
                let args = Map::from_iter([("overlay".to_string(), json!(id))]);
                let _ = self
                    .ask(&attachment, app, SensorOp::OverlayClose, args)
                    .await;
                self.log.record(
                    app,
                    Sensor::Overlay,
                    SensorAct::Refused,
                    Some(format!("{detail}: {words}")),
                );
                self.release([app.to_string()]);
                Err(words)
            }
        }
    }

    /// Closes an app's view over other programs; answers whether it
    /// showed.
    pub async fn close_overlay(&self, app: &str, overlay: &str) -> bool {
        let taken = self.take(|u| u.id == overlay && u.app == app && u.kind == Kind::Shown);
        let Some(closed) = taken.into_iter().next() else {
            return false;
        };
        let args = Map::from_iter([("overlay".to_string(), json!(overlay))]);
        let _ = self
            .ask(&closed.attachment, app, SensorOp::OverlayClose, args)
            .await;
        if !closed.empty {
            self.log.record(
                app,
                Sensor::Overlay,
                SensorAct::Stopped,
                Some("closed by its app".into()),
            );
        }
        self.release([app.to_string()]);
        true
    }

    /// A view over other programs came to show, or went empty, on the window
    /// that holds it: the use starts or ends with that. Answers whether the
    /// window holds the view.
    fn overlay_shown(&self, attachment: &str, overlay: &str, shown: bool) -> bool {
        let moved =
            {
                let mut held = self.held();
                let Some(view) = held.uses.iter_mut().find(|u| {
                    u.id == overlay && u.attachment == attachment && u.kind == Kind::Shown
                }) else {
                    return false;
                };
                let moved = view.empty == shown;
                view.empty = !shown;
                if moved && shown {
                    view.since = now_iso();
                }
                moved.then(|| view.app.clone())
            };
        if let Some(app) = moved {
            let (act, detail) = if shown {
                (SensorAct::Started, "showed its view")
            } else {
                (SensorAct::Stopped, "its view has nothing to show")
            };
            self.log
                .record(&app, Sensor::Overlay, act, Some(detail.into()));
            self.changed();
        }
        true
    }

    /// A view over other programs closed on the window that showed it: its
    /// app's backend hears why. Answers whether it still showed.
    fn overlay_closed(&self, attachment: &str, overlay: &str, reason: &str) -> bool {
        let taken =
            self.take(|u| u.id == overlay && u.attachment == attachment && u.kind == Kind::Shown);
        let Some(closed) = taken.into_iter().next() else {
            return false;
        };
        if !closed.empty {
            self.log.record(
                &closed.app,
                Sensor::Overlay,
                SensorAct::Stopped,
                Some(reason.into()),
            );
        }
        self.tell(
            &closed.app,
            "overlay.closed",
            json!({ "overlay": overlay, "reason": reason }),
        );
        self.release([closed.app]);
        true
    }

    /// Ends what an app's backend holds as it stops, and hides its notes.
    pub fn end_app(&self, app: &str) {
        let ended = self.take(|u| u.app == app && u.kind != Kind::Act);
        self.wind_down(ended, "its app stopped", false, true);
        let windows: Vec<String> = {
            let mut held = self.held();
            let (noted, kept) = held.notes.drain(..).partition(|(a, _)| a == app);
            held.notes = kept;
            noted.into_iter().map(|(_, window)| window).collect()
        };
        let Some(sensors) = self.me.upgrade() else {
            return;
        };
        for window in windows {
            let sensors = sensors.clone();
            let app = app.to_string();
            tokio::spawn(async move {
                let _ = sensors
                    .ask(&window, &app, SensorOp::OverlayHide, Map::new())
                    .await;
            });
        }
    }

    /// Ends uses: with `tell` each backend hears the reason, and with
    /// `windows` each capture stops on its window and each window that no
    /// app watches any more stops reporting. Without `tell`, a capture's
    /// recording is dropped.
    fn wind_down(&self, ended: Vec<Use>, reason: &str, tell: bool, windows: bool) {
        for one in &ended {
            if !one.empty {
                self.log.record(
                    &one.app,
                    one.sensor,
                    SensorAct::Stopped,
                    Some(reason.into()),
                );
            }
            match (tell, one.kind) {
                (false, _) => self.discard(&one.id),
                (true, Kind::Capture) => self.ended_later(&one.app, &one.id, reason),
                (true, Kind::Watch) => self.tell(
                    &one.app,
                    &format!("{}.ended", events_of(one.sensor)),
                    json!({ "reason": reason }),
                ),
                (true, Kind::Shown) => self.tell(
                    &one.app,
                    "overlay.closed",
                    json!({ "overlay": one.id, "reason": reason }),
                ),
                (true, Kind::Act) => {}
            }
            let Some(sensors) = self.me.upgrade().filter(|_| windows) else {
                continue;
            };
            let one = one.clone();
            tokio::spawn(async move {
                match one.kind {
                    Kind::Capture => {
                        let args = Map::from_iter([("capture".to_string(), json!(one.id))]);
                        let _ = sensors
                            .ask(&one.attachment, &one.app, SensorOp::CaptureStop, args)
                            .await;
                    }
                    Kind::Watch => {
                        sensors
                            .unwatch_unless_watched(&one.attachment, &one.app, one.sensor)
                            .await;
                    }
                    Kind::Shown => {
                        let args = Map::from_iter([("overlay".to_string(), json!(one.id))]);
                        let _ = sensors
                            .ask(&one.attachment, &one.app, SensorOp::OverlayClose, args)
                            .await;
                    }
                    Kind::Act => {}
                }
            });
        }
        self.release(ended.into_iter().map(|u| u.app));
    }

    /// The one switch: on, every capture and watch ends and nothing new
    /// starts. It holds at once; a failed write of `sensors.json` is
    /// reported after.
    fn set_stopped(&self, stopped: bool) -> Result<(), String> {
        {
            let mut held = self.held();
            held.stopped = stopped;
            if stopped {
                held.notes.clear();
            }
        }
        self.changed();
        if stopped {
            let ended: Vec<Use> = self
                .take(|_| true)
                .into_iter()
                .filter(|u| u.kind != Kind::Act)
                .collect();
            self.wind_down(ended, STOPPED, true, true);
        }
        let text = serde_json::to_string_pretty(&Switch { stopped }).map_err(|e| e.to_string())?;
        atomic_write(&self.file, format!("{text}\n").as_bytes())
            .map_err(|e| format!("{}: {e}", self.file.display()))
    }

    /// A window reported its computer, which serves from now on, and a
    /// changed region is written to `region.json`.
    fn report(&self, attachment: &str, report: ComputerReport) -> Result<(), String> {
        let written = {
            let mut held = self.held();
            let written = if held.region.as_ref() == Some(&report.region) {
                Ok(())
            } else {
                held.region = Some(report.region.clone());
                serde_json::to_string_pretty(&report.region)
                    .map_err(|e| e.to_string())
                    .and_then(|text| {
                        atomic_write(&self.region_file, format!("{text}\n").as_bytes())
                            .map_err(|e| format!("{}: {e}", self.region_file.display()))
                    })
            };
            held.computers.retain(|(id, _)| id != attachment);
            held.computers.push((attachment.into(), report));
            written
        };
        self.changed();
        written
    }

    /// A window ended: its computer goes, the uses it served end, and the
    /// requests it held fail.
    pub fn ended(&self, attachment: &str) {
        let had = {
            let mut held = self.held();
            let before = held.computers.len();
            held.computers.retain(|(id, _)| id != attachment);
            held.pending.retain(|_, (to, _)| to != attachment);
            held.notes.retain(|(_, window)| window != attachment);
            before != held.computers.len()
        };
        let ended = self.take(|u| u.attachment == attachment);
        if had {
            self.changed();
        }
        let ended: Vec<Use> = ended.into_iter().filter(|u| u.kind != Kind::Act).collect();
        self.wind_down(ended, "the window that served it closed", true, false);
    }

    /// A window's answer to a request it was sent.
    fn answer(&self, id: &str, attachment: &str, answer: Answer) -> Result<bool, String> {
        let mut held = self.held();
        match held.pending.get(id) {
            Some((to, _)) if to != attachment => {
                return Err("the request went to another window".into());
            }
            Some(_) => {}
            None => return Ok(false),
        }
        if let Some((_, sender)) = held.pending.remove(id) {
            let _ = sender.send(answer);
        }
        Ok(true)
    }

    /// A part of a capture from the window that runs it.
    fn chunk(&self, attachment: &str, capture: &str, chunk: CaptureChunk) -> Result<(), String> {
        let held = self
            .held()
            .uses
            .iter()
            .find(|u| u.id == capture && u.kind == Kind::Capture)
            .cloned();
        let Some(running) = held else {
            return Err(format!("no capture {capture} runs"));
        };
        if running.attachment != attachment {
            return Err("the capture runs on another window".into());
        }
        let full = match &chunk {
            CaptureChunk::Audio { pcm, .. } => self.record(capture, pcm)?,
            _ => false,
        };
        let chunk = if full {
            CaptureChunk::Ended {
                reason: "the recording holds the most sound a WAV file can hold".into(),
            }
        } else {
            chunk
        };
        match chunk {
            CaptureChunk::Ended { reason } => {
                self.take(|u| u.id == capture);
                self.log.record(
                    &running.app,
                    running.sensor,
                    SensorAct::Stopped,
                    Some(reason.clone()),
                );
                if full {
                    let args = Map::from_iter([("capture".to_string(), json!(capture))]);
                    if let Some(sensors) = self.me.upgrade() {
                        let (attachment, app) = (running.attachment.clone(), running.app.clone());
                        tokio::spawn(async move {
                            let _ = sensors
                                .ask(&attachment, &app, SensorOp::CaptureStop, args)
                                .await;
                        });
                    }
                }
                self.ended_later(&running.app, capture, &reason);
                self.release([running.app]);
            }
            part => {
                let mut data = serde_json::to_value(part).map_err(|e| e.to_string())?;
                if let Some(fields) = data.as_object_mut() {
                    fields.insert("capture".into(), json!(capture));
                }
                self.tell(&running.app, "capture.chunk", data);
            }
        }
        Ok(())
    }

    /// Adds a sound part to the capture's recording, where it has one;
    /// answers whether the recording is full and the part not in it.
    fn record(&self, capture: &str, pcm: &str) -> Result<bool, String> {
        let mut held = self.held();
        let Some(recording) = held.recordings.get_mut(capture) else {
            return Ok(false);
        };
        Ok(matches!(recording.add(pcm)?, Recorded::Full))
    }

    /// A change of a watched sensor, or another event of it, for the apps
    /// that watch it on that window, as `<word>.<event>`; answers whether
    /// any does.
    fn changed_on(
        &self,
        attachment: &str,
        sensor: Sensor,
        event: &str,
        change: &impl Serialize,
    ) -> bool {
        let watchers: Vec<String> = self
            .held()
            .uses
            .iter()
            .filter(|u| u.attachment == attachment && u.sensor == sensor && u.kind == Kind::Watch)
            .map(|u| u.app.clone())
            .collect();
        let Ok(data) = serde_json::to_value(change) else {
            return false;
        };
        let watched = !watchers.is_empty();
        let event = format!("{}.{event}", events_of(sensor));
        for app in watchers {
            self.tell(&app, &event, data.clone());
        }
        watched
    }

    /// Whether a window may serve: one that draws cards and holds the
    /// event stream its requests arrive on.
    fn can_serve(&self, attachment: &str) -> bool {
        self.attachments
            .get(attachment)
            .is_some_and(|a| a.commands && self.attachments.has_stream(attachment))
    }
}
