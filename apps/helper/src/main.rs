//! The Hearthscale client's native helper: the hooks of the system that the
//! apps' triggers need and that the client's Node event loop cannot hold,
//! the sound of one program, the game controllers, read also while
//! another program has the focus, and the media keys. The client starts it and talks to it
//! over its standard streams, one JSON object per line; it ends, and every
//! capture with it, when its stdin closes, once what it holds of the person's has
//! gone back.

// A system with no hooks reads only the name of each watch, which it refuses, and
// sends no sound.
#[cfg_attr(not(windows), allow(dead_code))]
mod protocol;

#[cfg(not(windows))]
mod elsewhere;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(windows)]
mod windows;

#[cfg(not(any(windows, target_os = "linux")))]
use elsewhere as system;
#[cfg(target_os = "linux")]
use linux as system;
#[cfg(windows)]
use windows as system;

use std::io::{self, BufRead};

use serde_json::{Value, json};

use protocol::{PROTOCOL, Request};

fn main() {
    protocol::send(json!({ "event": "hello", "protocol": PROTOCOL }));
    for line in io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let answer = answer(&line);
        if !answer.is_null() {
            protocol::send(answer);
        }
    }
    protocol::end();
}

/// The answer to one request line; null for a request that answers from a
/// thread of its own when it ends.
fn answer(line: &str) -> Value {
    let value: Value = match serde_json::from_str(line) {
        Ok(value) => value,
        Err(e) => return json!({ "id": null, "error": format!("the line is not JSON: {e}") }),
    };
    let id = value.get("id").cloned().unwrap_or(Value::Null);
    match serde_json::from_value(value) {
        Ok(Request::Own { id, own }) => {
            system::own(&own);
            json!({ "id": id, "ok": true })
        }
        Ok(Request::Watch { id, watches }) => {
            json!({ "id": id, "refused": system::watch(watches) })
        }
        Ok(Request::SoundPrograms { id }) => match system::sound::programs() {
            Ok(programs) => json!({ "id": id, "programs": programs }),
            Err(why) => json!({ "id": id, "error": why }),
        },
        Ok(Request::SoundStart {
            id,
            capture,
            process,
        }) => match system::sound::start(capture, process) {
            Ok(started_at) => json!({ "id": id, "ok": true, "startedAt": started_at }),
            Err(why) => json!({ "id": id, "error": why }),
        },
        Ok(Request::SoundStop { id, capture }) => {
            system::sound::stop(&capture);
            json!({ "id": id, "ok": true })
        }
        Ok(Request::InputDevices { id }) => match system::input_devices() {
            Ok(devices) => {
                let devices: Vec<Value> = devices
                    .into_iter()
                    .map(|(vendor, product)| json!({ "vendorId": vendor, "productId": product }))
                    .collect();
                json!({ "id": id, "devices": devices })
            }
            Err(why) => json!({ "id": id, "error": why }),
        },
        Ok(Request::Controllers { id }) => match system::controllers::list() {
            Ok(controllers) => json!({ "id": id, "controllers": controllers }),
            Err(why) => json!({ "id": id, "error": why }),
        },
        Ok(Request::ControllersWatch { id, on }) => match system::controllers::watch(on) {
            Ok(()) => json!({ "id": id, "ok": true }),
            Err(why) => json!({ "id": id, "error": why }),
        },
        Ok(Request::Rumble {
            id,
            controller,
            strong,
            weak,
            ms,
        }) => match system::controllers::rumble(controller, strong, weak, ms) {
            Ok(()) => json!({ "id": id, "ok": true }),
            Err(why) => json!({ "id": id, "error": why }),
        },
        Ok(Request::RumbleStop { id }) => {
            system::controllers::stop_rumbles();
            json!({ "id": id, "ok": true })
        }
        Ok(Request::MediaKeys { id, on }) => match system::media_keys(on) {
            Ok(()) => json!({ "id": id, "ok": true }),
            Err(why) => json!({ "id": id, "error": why }),
        },
        Ok(Request::Type { id, text, front }) => {
            system::input::type_text(id, text, front);
            Value::Null
        }
        Ok(Request::TypeStop { id }) => {
            system::input::type_stop();
            json!({ "id": id, "ok": true })
        }
        Ok(Request::Press {
            id,
            modifiers,
            key,
            front,
        }) => {
            system::input::press(id, modifiers, key, front);
            Value::Null
        }
        #[cfg(target_os = "linux")]
        Ok(Request::Selections { id }) => {
            system::selections::read(id);
            Value::Null
        }
        #[cfg(target_os = "linux")]
        Ok(Request::Texts { id }) => {
            system::selections::read_texts(id);
            Value::Null
        }
        Ok(Request::Around { id }) => {
            system::around::around(id);
            Value::Null
        }
        Ok(Request::Paste { id, text, front }) => {
            system::paste::paste(id, text, front);
            Value::Null
        }
        Err(e) => json!({ "id": id, "error": format!("the request does not fit: {e}") }),
    }
}
