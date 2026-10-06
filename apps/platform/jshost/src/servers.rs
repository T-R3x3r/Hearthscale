//! The bundled MCP servers: each one an isolate of the worker, never a
//! process of its own, running a package's entry as Node would, with the
//! platform's confined versions of the Node built-ins a server on the
//! standard streams uses. Its standard input is what the daemon sends, its
//! standard output the MCP messages it answers, and its other lines the
//! log. Its files are its package, seen as `/app` and read only, with the
//! folders a link in it leads to, and its data folder, seen as `/home`;
//! its `fetch` reaches only the hosts its spec names, through the relay.

mod files;
mod folders;
mod modules;

use std::future::Future;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};

use contract::relay::FetchParams;
use fence::relay::Relay;
use ports::{Log, LogLevel};
use serde_json::{Map, Value, json};
use tokio::sync::mpsc;

use crate::wire::{Kind, Open};
use crate::worker::{Answer, Isolate, Worker};
use files::Files;
use folders::Folders;
use modules::Modules;

/// The most bytes a server's heap holds, and the most its array buffers
/// hold: a server answers a resource whole from memory, a WebAssembly file
/// as base64 text among them.
const HEAP_BYTES: usize = 1024 * 1024 * 1024;

/// The words a server closed by the daemon ends with.
const CLOSED: &str = "the server was closed";

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

pub struct ServerSpec {
    /// The log source: `connector:<id>` or `app:<id>`.
    pub label: String,
    /// Whose relay owner the server's fetch runs as.
    pub app: String,
    /// The hosts its fetch may reach.
    pub network: Vec<String>,
    /// Seen as `/app`, read only.
    pub package: PathBuf,
    /// A path inside the package, `/` separators.
    pub entry: String,
    /// Real folders a link inside the package may lead to, read only.
    pub readable: Vec<PathBuf>,
    /// Seen as `/home`; created when missing.
    pub data: PathBuf,
    pub env: Vec<(String, String)>,
}

pub struct Servers {
    worker: Arc<Worker>,
    relay: Arc<Relay>,
    log: Arc<dyn Log>,
}

/// What one server's requests reach.
struct Reach {
    app: String,
    network: Vec<String>,
    relay: Arc<Relay>,
    folders: Folders,
    modules: Modules,
    files: Files,
}

impl Reach {
    async fn answer(self: Arc<Self>, method: String, params: Value) -> Answer {
        if method == "net.fetch" {
            let fetch: FetchParams = serde_json::from_value(params).map_err(|e| e.to_string())?;
            let answer = self
                .relay
                .fetch(&self.app, &self.network, &fetch, false)
                .await?;
            return serde_json::to_value(answer).map_err(|e| e.to_string());
        }
        tokio::task::spawn_blocking(move || self.blocking(&method, &params))
            .await
            .map_err(|e| e.to_string())?
    }

    fn blocking(&self, method: &str, params: &Value) -> Answer {
        if method == "module" {
            return self.modules.resolve(&self.folders, params);
        }
        if let Some(operation) = method.strip_prefix("fs.") {
            return self.files.operate(&self.folders, operation, params);
        }
        Err(format!("capability.denied: no method {method}"))
    }
}

/// The name Node gives this machine's platform.
fn platform() -> &'static str {
    match std::env::consts::OS {
        "windows" => "win32",
        "macos" => "darwin",
        other => other,
    }
}

impl Servers {
    pub fn new(worker: Arc<Worker>, relay: Arc<Relay>, log: Arc<dyn Log>) -> Arc<Servers> {
        Arc::new(Servers { worker, relay, log })
    }

    /// Resolves once the entry evaluated, or fails with the words it threw.
    pub async fn start(&self, spec: ServerSpec) -> Result<Server, String> {
        let entry = folders::entry(&spec.entry)?;
        let folders = Folders::new(&spec.package, &spec.readable, &spec.data)?;
        let reach = Arc::new(Reach {
            app: spec.app,
            network: spec.network,
            relay: self.relay.clone(),
            folders,
            modules: Modules::default(),
            files: Files::default(),
        });
        let (sender, output) = mpsc::unbounded_channel::<String>();
        let sender = Arc::new(Mutex::new(Some(sender)));
        let hook = {
            let sender = sender.clone();
            let log = self.log.clone();
            let label = spec.label.clone();
            Arc::new(move |name: String, data: Value| {
                let Some(line) = data.get("line").and_then(Value::as_str) else {
                    return;
                };
                match name.as_str() {
                    "mcp.out" => {
                        if let Some(sender) = locked(&sender).as_ref() {
                            let _ = sender.send(line.to_string());
                        }
                    }
                    "mcp.log" => log.write(&label, LogLevel::Info, line),
                    _ => {}
                }
            })
        };
        let handler = {
            let reach = reach.clone();
            Arc::new(
                move |method: String, params: Value, _call: Option<String>| {
                    let answering = reach.clone().answer(method, params);
                    Box::pin(answering) as crate::worker::Pending
                },
            )
        };
        let isolate = self
            .worker
            .open(
                &spec.label,
                Open {
                    kind: Kind::Server,
                    source: String::new(),
                    heap: HEAP_BYTES,
                    tools: Vec::new(),
                },
                handler,
                Some(hook),
            )
            .await?;
        let ended = isolate.ended();
        tokio::spawn(async move {
            ended.await;
            locked(&sender).take();
            reach.files.close_all();
        });
        let env: Map<String, Value> = spec
            .env
            .into_iter()
            .map(|(name, value)| (name, Value::String(value)))
            .collect();
        let params = json!({ "entry": entry, "env": env, "platform": platform() });
        if let Err(words) = isolate.request("start", params).await {
            isolate.close(&words);
            return Err(words);
        }
        Ok(Server {
            isolate,
            output: Mutex::new(Some(output)),
        })
    }
}

/// A running server; dropping it closes it.
pub struct Server {
    isolate: Isolate,
    output: Mutex<Option<mpsc::UnboundedReceiver<String>>>,
}

impl Server {
    /// One JSON-RPC message (no line end) onto the server's standard input.
    pub fn send(&self, message: String) {
        self.isolate.event("mcp.in", json!({ "line": message }));
    }

    /// The MCP messages the server writes, one per item; `None` once it
    /// ended. Taken once.
    pub fn take_output(&self) -> Option<mpsc::UnboundedReceiver<String>> {
        locked(&self.output).take()
    }

    /// The words the server ended with, once it ended.
    pub fn ended(&self) -> impl Future<Output = String> + Send + 'static {
        self.isolate.ended()
    }

    /// Ends the server; one that already ended keeps the words it ended
    /// with, and the worker lets go of it.
    pub fn close(&self) {
        self.isolate.close(CLOSED);
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        self.close();
    }
}
