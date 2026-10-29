//! The game controllers, through gilrs on XInput, which reads them also
//! while no window of the helper has the focus. One thread owns them,
//! started at the first request: it takes the requests from a channel,
//! keeps each controller's state from gilrs's events, and while a watch is
//! on sends its changes in their order: a connection or a disconnection at
//! once, after the movement that waited before it, and a movement at most
//! once a tick for each controller, so a stick that moves sends one line
//! per tick and a press shorter than a tick still shows as `input`. A
//! rumble runs until its time is up, the next rumble of that controller
//! takes its place, or every rumble stops.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::sync::mpsc::{self, Receiver, Sender, TryRecvError};
use std::thread;
use std::time::{Duration, Instant};

use gilrs::ff::{BaseEffect, BaseEffectType, Effect, EffectBuilder, Repeat, Replay, Ticks};
use gilrs::{Axis, Button, EventType, Gamepad, GamepadId, Gilrs};
use serde_json::{Map, Value, json};

use crate::protocol;

/// The most often one controller's changes are sent.
const TICK: Duration = Duration::from_millis(16);

/// The buttons a controller may have, by the names the client reads.
const BUTTONS: [(Button, &str); 19] = [
    (Button::South, "south"),
    (Button::East, "east"),
    (Button::North, "north"),
    (Button::West, "west"),
    (Button::C, "c"),
    (Button::Z, "z"),
    (Button::LeftTrigger, "leftShoulder"),
    (Button::LeftTrigger2, "leftTrigger"),
    (Button::RightTrigger, "rightShoulder"),
    (Button::RightTrigger2, "rightTrigger"),
    (Button::Select, "select"),
    (Button::Start, "start"),
    (Button::Mode, "mode"),
    (Button::LeftThumb, "leftStick"),
    (Button::RightThumb, "rightStick"),
    (Button::DPadUp, "dpadUp"),
    (Button::DPadDown, "dpadDown"),
    (Button::DPadLeft, "dpadLeft"),
    (Button::DPadRight, "dpadRight"),
];

/// The axes a controller may have, by the names the client reads.
const AXES: [(Axis, &str); 6] = [
    (Axis::LeftStickX, "leftStickX"),
    (Axis::LeftStickY, "leftStickY"),
    (Axis::RightStickX, "rightStickX"),
    (Axis::RightStickY, "rightStickY"),
    (Axis::LeftZ, "leftZ"),
    (Axis::RightZ, "rightZ"),
];

enum Command {
    List(Sender<Result<Vec<Value>, String>>),
    Watch(bool),
    Rumble {
        controller: String,
        strong: f64,
        weak: f64,
        ms: u32,
        done: Sender<Result<(), String>>,
    },
    StopRumbles,
}

/// The thread's channel, started at the first request.
fn commands() -> &'static Sender<Command> {
    static COMMANDS: OnceLock<Sender<Command>> = OnceLock::new();
    COMMANDS.get_or_init(|| {
        let (send, heard) = mpsc::channel();
        thread::spawn(move || run(heard));
        send
    })
}

/// The controllers connected now, each with its state.
pub fn list() -> Result<Vec<Value>, String> {
    let (answer, answered) = mpsc::channel();
    commands()
        .send(Command::List(answer))
        .map_err(|_| ENDED.to_string())?;
    answered.recv().map_err(|_| ENDED.to_string())?
}

/// Sends each change of a controller from now on, or no more.
pub fn watch(on: bool) -> Result<(), String> {
    commands()
        .send(Command::Watch(on))
        .map_err(|_| ENDED.to_string())
}

/// Runs a controller's motors for `ms` milliseconds.
pub fn rumble(controller: String, strong: f64, weak: f64, ms: u32) -> Result<(), String> {
    let (done, answered) = mpsc::channel();
    commands()
        .send(Command::Rumble {
            controller,
            strong,
            weak,
            ms,
            done,
        })
        .map_err(|_| ENDED.to_string())?;
    answered.recv().map_err(|_| ENDED.to_string())?
}

/// Stops every rumble that runs.
pub fn stop_rumbles() {
    let _ = commands().send(Command::StopRumbles);
}

const ENDED: &str = "The game controllers stopped being read.";

/// A value as the client reads it: three decimals, which no person's hand
/// tells apart.
fn rounded(value: f32) -> f64 {
    (f64::from(value) * 1000.0).round() / 1000.0
}

/// A controller and its state as the client reads it.
fn state(gamepad: Gamepad<'_>) -> Value {
    let buttons: Map<String, Value> = BUTTONS
        .iter()
        .filter(|(button, _)| gamepad.button_code(*button).is_some())
        .map(|(button, name)| {
            let value = gamepad.button_data(*button).map_or(0.0, |d| d.value());
            ((*name).to_string(), json!(rounded(value)))
        })
        .collect();
    let axes: Map<String, Value> = AXES
        .iter()
        .filter(|(axis, _)| gamepad.axis_code(*axis).is_some())
        .map(|(axis, name)| ((*name).to_string(), json!(rounded(gamepad.value(*axis)))))
        .collect();
    json!({
        "id": gamepad.id().to_string(),
        "name": gamepad.name(),
        "rumble": gamepad.is_ff_supported(),
        "buttons": buttons,
        "axes": axes,
    })
}

/// The connected controller an id names.
fn named(gilrs: &Gilrs, controller: &str) -> Option<GamepadId> {
    gilrs
        .gamepads()
        .map(|(id, _)| id)
        .find(|id| id.to_string() == controller)
}

/// Starts a rumble of a controller in place of its last one.
fn start_rumble(
    gilrs: &mut Gilrs,
    rumbles: &mut HashMap<GamepadId, Effect>,
    controller: &str,
    strong: f64,
    weak: f64,
    ms: u32,
) -> Result<(), String> {
    let id = named(gilrs, controller)
        .ok_or_else(|| format!("No controller {controller} is connected."))?;
    if !gilrs.gamepad(id).is_ff_supported() {
        return Err(format!("Controller {controller} does not rumble."));
    }
    let time = Ticks::from_ms(ms);
    let replay = Replay {
        play_for: time,
        ..Replay::default()
    };
    let magnitude = |share: f64| (share.clamp(0.0, 1.0) * f64::from(u16::MAX)).round() as u16;
    let effect = EffectBuilder::new()
        .add_effect(BaseEffect {
            kind: BaseEffectType::Strong {
                magnitude: magnitude(strong),
            },
            scheduling: replay,
            ..BaseEffect::default()
        })
        .add_effect(BaseEffect {
            kind: BaseEffectType::Weak {
                magnitude: magnitude(weak),
            },
            scheduling: replay,
            ..BaseEffect::default()
        })
        .gamepads(&[id])
        .repeat(Repeat::For(time))
        .finish(gilrs)
        .map_err(|e| format!("The rumble could not start: {e}"))?;
    effect
        .play()
        .map_err(|e| format!("The rumble could not start: {e}"))?;
    // The rumble it takes the place of stops as its handle drops.
    rumbles.insert(id, effect);
    Ok(())
}

/// The thread that owns the controllers.
fn run(commands: Receiver<Command>) {
    let mut gilrs = match Gilrs::new() {
        Ok(gilrs) => gilrs,
        Err(e) => {
            let why = format!("The game controllers cannot be read: {e}");
            for command in commands {
                match command {
                    Command::List(answer) => {
                        let _ = answer.send(Err(why.clone()));
                    }
                    Command::Rumble { done, .. } => {
                        let _ = done.send(Err(why.clone()));
                    }
                    Command::Watch(_) | Command::StopRumbles => {}
                }
            }
            return;
        }
    };
    let mut watching = false;
    let mut rumbles: HashMap<GamepadId, Effect> = HashMap::new();
    // The controllers whose movement waits for its line, and when the last
    // movement of each went.
    let mut moved: HashSet<GamepadId> = HashSet::new();
    let mut sent: HashMap<GamepadId, Instant> = HashMap::new();
    loop {
        loop {
            match commands.try_recv() {
                Ok(Command::List(answer)) => {
                    let list = gilrs
                        .gamepads()
                        .map(|(_, gamepad)| state(gamepad))
                        .collect();
                    let _ = answer.send(Ok(list));
                }
                Ok(Command::Watch(on)) => {
                    watching = on;
                    moved.clear();
                }
                Ok(Command::Rumble {
                    controller,
                    strong,
                    weak,
                    ms,
                    done,
                }) => {
                    let started =
                        start_rumble(&mut gilrs, &mut rumbles, &controller, strong, weak, ms);
                    let _ = done.send(started);
                }
                // Each rumble stops as its handle drops.
                Ok(Command::StopRumbles) => rumbles.clear(),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return,
            }
        }
        let mut next = gilrs.next_event_blocking(Some(TICK));
        while let Some(event) = next {
            let what = match event.event {
                EventType::Connected => Some("connected"),
                EventType::Disconnected => {
                    rumbles.remove(&event.id);
                    Some("disconnected")
                }
                EventType::ButtonPressed(..)
                | EventType::ButtonReleased(..)
                | EventType::ButtonChanged(..)
                | EventType::AxisChanged(..) => Some("input"),
                EventType::ForceFeedbackEffectCompleted => {
                    rumbles.remove(&event.id);
                    None
                }
                _ => None,
            };
            match what.filter(|_| watching) {
                Some("input") => {
                    moved.insert(event.id);
                }
                Some(what) => {
                    if moved.remove(&event.id) {
                        protocol::controller("input", state(gilrs.gamepad(event.id)));
                    }
                    protocol::controller(what, state(gilrs.gamepad(event.id)));
                }
                None => {}
            }
            next = gilrs.next_event();
        }
        let now = Instant::now();
        let due: Vec<GamepadId> = moved
            .iter()
            .copied()
            .filter(|id| sent.get(id).is_none_or(|at| now - *at >= TICK))
            .collect();
        for id in due {
            moved.remove(&id);
            sent.insert(id, now);
            protocol::controller("input", state(gilrs.gamepad(id)));
        }
    }
}
