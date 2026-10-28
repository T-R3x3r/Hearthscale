//! The Hearthscale client's native helper: the hooks of the system that the
//! apps' triggers need and that the client's Node event loop cannot hold,
//! and the sound of one program. The client starts it and talks to it
//! over its standard streams, one JSON object per line; it ends, and every
//! capture with it, when its stdin closes.

// Other systems read only the name of each watch, which they refuse, and
// send no sound.
#[cfg_attr(not(windows), allow(dead_code))]
mod protocol;

#[cfg(not(windows))]
mod elsewhere;
#[cfg(windows)]
mod windows;

#[cfg(not(windows))]
use elsewhere as system;
#[cfg(windows)]
use windows as system;

use std::io::{self, BufRead};

use serde_json::{Value, json};

use protocol::{PROTOCOL, Request};

fn main() {
    protocol::send(json!({ "event": "hello", "protocol": PROTOCOL }));
    for line in io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        if !line.trim().is_empty() {
            protocol::send(answer(&line));
        }
    }
}

/// The answer to one request line.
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
            Ok(()) => json!({ "id": id, "ok": true }),
            Err(why) => json!({ "id": id, "error": why }),
        },
        Ok(Request::SoundStop { id, capture }) => {
            system::sound::stop(&capture);
            json!({ "id": id, "ok": true })
        }
        Err(e) => json!({ "id": id, "error": format!("the request does not fit: {e}") }),
    }
}
