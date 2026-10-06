//! The JS host's worker process: every V8 isolate of the platform's app
//! backends, `exec` programs and bundled MCP servers, each on a thread of
//! its own, in this one process, which the daemon starts inside the
//! fence. It reads the daemon's lines on its standard input and writes its
//! own on its standard output, opens no file and no socket, and ends when
//! its input ends. Every isolate gets the same caps, sized once from the
//! memory the machine has available when the worker starts. `probe` runs
//! one isolate and exits, so the fence can prove the worker runs inside
//! it.

mod compute;
mod isolate;
mod modules;

use std::collections::HashMap;
use std::io::{BufRead, Write};

use jshost::wire::{Line, What};

fn main() {
    deno_core::JsRuntime::init_platform(None);
    let cap = match isolate::Cap::of_machine() {
        Ok(cap) => cap,
        Err(why) => {
            eprintln!("{why}");
            std::process::exit(1);
        }
    };
    if std::env::args().nth(1).as_deref() == Some("probe") {
        std::process::exit(isolate::probe(cap));
    }
    serve(cap);
}

fn serve(cap: isolate::Cap) {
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
    let mut isolates: HashMap<String, isolate::Isolate> = HashMap::new();
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let Ok(Line { isolate: id, what }) = serde_json::from_str::<Line>(&line) else {
            continue;
        };
        match what {
            What::Open(open) => {
                let opened = isolate::open(id.clone(), open, cap, out.clone());
                isolates.insert(id, opened);
            }
            What::Message(message) => {
                if let Some(isolate) = isolates.get(&id) {
                    isolate.deliver(message.get().to_string());
                }
            }
            What::Interrupt {} => {
                if let Some(isolate) = isolates.get(&id) {
                    isolate.interrupt();
                }
            }
            What::Close {} => {
                if let Some(isolate) = isolates.remove(&id) {
                    isolate.close();
                }
            }
            What::Print { .. } | What::Ended { .. } => {}
        }
    }
    std::process::exit(0);
}
