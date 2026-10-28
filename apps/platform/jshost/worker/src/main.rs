//! The JS host's worker process: every V8 isolate of the platform's app
//! backends, `exec` programs and bundled MCP servers, each on a thread of
//! its own, in this one process, which the daemon starts inside the
//! fence. It reads the daemon's lines on its standard input and writes its
//! own on its standard output, reads no file but the system's time zone
//! setting, opens no socket, and ends when its input ends. Each isolate's caps are sized from the memory the
//! machine has available when that isolate starts. `probe` runs one
//! isolate and exits, so the fence can prove the worker runs inside it.

mod compute;
mod isolate;
mod modules;

use std::collections::HashMap;
use std::io::{BufRead, Write};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::time::Duration;

use jshost::wire::{Line, What};

fn main() {
    deno_core::JsRuntime::init_platform(None);
    if std::env::args().nth(1).as_deref() == Some("probe") {
        std::process::exit(isolate::probe());
    }
    serve();
}

fn serve() {
    let (out, lines) = std::sync::mpsc::channel::<String>();
    std::thread::spawn(move || {
        let mut stdout = std::io::stdout().lock();
        for line in lines {
            if writeln!(stdout, "{line}")
                .and_then(|()| stdout.flush())
                .is_err()
            {
                std::process::exit(0);
            }
        }
    });
    let isolates: Arc<Mutex<HashMap<String, isolate::Isolate>>> = Arc::default();
    watch_zone(Arc::downgrade(&isolates));
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let Ok(Line { isolate: id, what }) = serde_json::from_str::<Line>(&line) else {
            continue;
        };
        match what {
            What::Open(open) => {
                let opened = isolate::open(id.clone(), open, out.clone());
                held(&isolates).insert(id, opened);
            }
            What::Message(message) => {
                if let Some(isolate) = held(&isolates).get(&id) {
                    isolate.deliver(message.get().to_string());
                }
            }
            What::Interrupt {} => {
                if let Some(isolate) = held(&isolates).get(&id) {
                    isolate.interrupt();
                }
            }
            What::Close {} => {
                if let Some(isolate) = held(&isolates).remove(&id) {
                    isolate.close();
                }
            }
            What::Print { .. } | What::Ended { .. } => {}
        }
    }
    std::process::exit(0);
}

type Isolates = Mutex<HashMap<String, isolate::Isolate>>;

fn held(isolates: &Isolates) -> MutexGuard<'_, HashMap<String, isolate::Isolate>> {
    isolates.lock().unwrap_or_else(PoisonError::into_inner)
}

/// How often the worker reads the computer's time zone.
const ZONE_EVERY: Duration = Duration::from_secs(60);

/// Tells every isolate when the computer's time zone changes, as a laptop
/// that travels changes it, so a date reads the new zone without a restart.
fn watch_zone(isolates: Weak<Isolates>) {
    std::thread::spawn(move || {
        let mut zone = iana_time_zone::get_timezone().ok();
        loop {
            std::thread::sleep(ZONE_EVERY);
            let Some(isolates) = isolates.upgrade() else {
                return;
            };
            let now = iana_time_zone::get_timezone().ok();
            if now != zone {
                zone = now;
                for isolate in held(&isolates).values() {
                    isolate.zone_changed();
                }
            }
        }
    });
}
