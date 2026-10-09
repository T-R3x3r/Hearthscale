//! The worker process as the daemon holds it: started when the first
//! isolate is needed, inside the fence where the fence can hold it, and
//! started again for the next isolate after it ends. Every isolate in it
//! is reached through an `Isolate`, a channel of its own: requests each
//! way with their answers, and events.

use std::collections::HashMap;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use fence::runs::{kill_tree, shell_quote};
use fence::{Fence, Folders, RunPolicy, WrapOptions};
use ports::{Log, LogLevel};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::sync::{mpsc, oneshot, watch};

use crate::wire::{self, Line, What};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// The owner the worker's folders are kept under in the fence.
const OWNER: &str = "jshost";

pub type Answer = Result<Value, String>;
pub type Pending = Pin<Box<dyn Future<Output = Answer> + Send>>;
/// What answers an isolate's requests: the method, its parameters and the
/// call it names.
pub type Handler = Arc<dyn Fn(String, Value, Option<String>) -> Pending + Send + Sync>;
/// What hears an isolate's events.
pub type Hook = Arc<dyn Fn(String, Value) + Send + Sync>;

fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The daemon's half of one isolate's channel.
struct Channel {
    label: String,
    next: AtomicU64,
    pending: Mutex<HashMap<u64, oneshot::Sender<Answer>>>,
    handler: Handler,
    hook: Option<Hook>,
    /// Why the isolate ended, once it did.
    ended: watch::Sender<Option<String>>,
}

impl Channel {
    /// Marks the channel ended, then fails every request that waits: a
    /// request made after the mark sees it and waits for nothing.
    fn end(&self, why: &str) {
        self.ended.send_if_modified(|ended| {
            if ended.is_some() {
                return false;
            }
            *ended = Some(why.to_string());
            true
        });
        for (_, waiter) in locked(&self.pending).drain() {
            let _ = waiter.send(Err(why.to_string()));
        }
    }
}

/// One running worker process.
struct Process {
    /// The worker's input; taken to end the worker, which ends with it.
    input: Mutex<Option<mpsc::UnboundedSender<String>>>,
    alive: AtomicBool,
    channels: Mutex<HashMap<String, Arc<Channel>>>,
    pid: u32,
    log: Arc<dyn Log>,
}

impl Process {
    fn send(&self, line: String) {
        if let Some(input) = locked(&self.input).as_ref() {
            let _ = input.send(line);
        }
    }

    /// A line of the worker, routed to its isolate.
    fn heard(self: &Arc<Self>, text: &str) {
        let Ok(Line { isolate, what }) = serde_json::from_str::<Line>(text) else {
            self.log.write(
                "jshost",
                LogLevel::Warn,
                "the worker wrote a line that does not read",
            );
            return;
        };
        let Some(channel) = locked(&self.channels).get(&isolate).cloned() else {
            return;
        };
        match what {
            What::Message(message) => self.message(&isolate, &channel, message.get()),
            What::Print { text, error } => {
                let level = if error {
                    LogLevel::Error
                } else {
                    LogLevel::Info
                };
                for line in text.lines().filter(|l| !l.trim().is_empty()) {
                    self.log.write(&channel.label, level, line);
                }
            }
            What::Ended { why } => {
                locked(&self.channels).remove(&isolate);
                channel.end(&why);
            }
            What::Open(_) | What::Interrupt {} | What::Close {} => {}
        }
    }

    fn message(self: &Arc<Self>, isolate: &str, channel: &Arc<Channel>, text: &str) {
        let Ok(message) = serde_json::from_str::<Value>(text) else {
            return;
        };
        match message.get("hs").and_then(Value::as_str) {
            Some("res") => {
                let Some(id) = message.get("id").and_then(Value::as_u64) else {
                    return;
                };
                let Some(waiter) = locked(&channel.pending).remove(&id) else {
                    return;
                };
                let answer = if message.get("ok").and_then(Value::as_bool) == Some(true) {
                    Ok(message.get("value").cloned().unwrap_or(Value::Null))
                } else {
                    Err(message
                        .get("error")
                        .and_then(Value::as_str)
                        .unwrap_or("the isolate refused the request")
                        .to_string())
                };
                let _ = waiter.send(answer);
            }
            Some("req") => {
                let id = message.get("id").cloned().unwrap_or(Value::Null);
                let method = message
                    .get("method")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string();
                let params = message.get("params").cloned().unwrap_or(Value::Null);
                let call = message
                    .get("call")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                let answering = (channel.handler)(method, params, call);
                let process = self.clone();
                let isolate = isolate.to_string();
                tokio::spawn(async move {
                    let answer = answering.await;
                    let reply = match answer {
                        Ok(value) => json!({ "hs": "res", "id": id, "ok": true, "value": value }),
                        Err(error) => json!({ "hs": "res", "id": id, "ok": false, "error": error }),
                    };
                    process.send(wire::message(&isolate, &reply.to_string()));
                });
            }
            Some("event") => {
                if let Some(hook) = &channel.hook {
                    let name = message
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_string();
                    hook(name, message.get("data").cloned().unwrap_or(Value::Null));
                }
            }
            _ => {}
        }
    }

    /// Every isolate of a worker that ended ends with it.
    fn ended(&self, why: &str) {
        let channels: Vec<Arc<Channel>> = locked(&self.channels).drain().map(|(_, c)| c).collect();
        for channel in channels {
            channel.end(why);
        }
    }
}

/// One isolate as the daemon drives it.
#[derive(Clone)]
pub struct Isolate {
    id: String,
    process: Arc<Process>,
    channel: Arc<Channel>,
}

impl Isolate {
    /// The owner the relay holds the isolate's connections under: unique
    /// for the daemon's life, so no later isolate reaches them.
    pub fn relay_owner(&self) -> String {
        format!("{}:{}", self.process.pid, self.id)
    }

    pub fn pid(&self) -> u32 {
        self.process.pid
    }

    /// One request to the isolate's code; it fails in words when the
    /// isolate ends first. The end is read under the lock of the waiting
    /// requests, so an end either comes first and is seen, or comes after
    /// and fails this request too.
    pub fn request(&self, method: &str, params: Value) -> impl Future<Output = Answer> + use<> {
        let id = self.channel.next.fetch_add(1, Ordering::Relaxed);
        let (sender, answer) = oneshot::channel();
        let ended = {
            let mut pending = locked(&self.channel.pending);
            let ended = self.channel.ended.borrow().clone();
            if ended.is_none() {
                pending.insert(id, sender);
            }
            ended
        };
        if ended.is_none() {
            let message = json!({ "hs": "req", "id": id, "method": method, "params": params });
            self.process
                .send(wire::message(&self.id, &message.to_string()));
        }
        async move {
            if let Some(why) = ended {
                return Err(why);
            }
            answer
                .await
                .unwrap_or_else(|_| Err("the isolate ended".into()))
        }
    }

    pub fn event(&self, name: &str, data: Value) {
        let message = json!({ "hs": "event", "name": name, "data": data });
        self.process
            .send(wire::message(&self.id, &message.to_string()));
    }

    /// Ends the code the isolate runs at this moment.
    pub fn interrupt(&self) {
        self.process.send(wire::line(&self.id, What::Interrupt {}));
    }

    /// Ends the isolate; its requests in flight fail with `why`.
    pub fn close(&self, why: &str) {
        self.process.send(wire::line(&self.id, What::Close {}));
        locked(&self.process.channels).remove(&self.id);
        self.channel.end(why);
    }

    pub fn is_ended(&self) -> bool {
        self.channel.ended.borrow().is_some()
    }

    /// Resolves with the words the isolate ended with.
    pub fn ended(&self) -> impl Future<Output = String> + use<> {
        let mut ended = self.channel.ended.subscribe();
        async move {
            match ended.wait_for(Option::is_some).await {
                Ok(why) => why.clone().unwrap_or_default(),
                Err(_) => "the isolate ended".into(),
            }
        }
    }
}

pub struct WorkerOptions {
    /// The worker's program, built beside the daemon.
    pub program: PathBuf,
    pub fence: Arc<Fence>,
    pub log: Arc<dyn Log>,
}

pub struct Worker {
    options: WorkerOptions,
    running: tokio::sync::Mutex<Option<Arc<Process>>>,
    next: AtomicU64,
}

impl Worker {
    pub fn new(options: WorkerOptions) -> Worker {
        Worker {
            options,
            running: tokio::sync::Mutex::new(None),
            next: AtomicU64::new(1),
        }
    }

    /// The command line that proves the worker runs where the fence puts
    /// it: it starts one isolate and exits.
    pub fn probe(program: &Path) -> Vec<String> {
        vec![program.to_string_lossy().into_owned(), "probe".into()]
    }

    /// Opens an isolate, starting the worker first when none runs: its
    /// requests go to `handler` and its events to `hook` from its first
    /// line on. `label` names its lines in the log.
    pub async fn open(
        &self,
        label: &str,
        open: wire::Open,
        handler: Handler,
        hook: Option<Hook>,
    ) -> Result<Isolate, String> {
        let process = self.process().await?;
        let id = format!("i{}", self.next.fetch_add(1, Ordering::Relaxed));
        let channel = Arc::new(Channel {
            label: label.to_string(),
            next: AtomicU64::new(1),
            pending: Mutex::new(HashMap::new()),
            handler,
            hook,
            ended: watch::channel(None).0,
        });
        locked(&process.channels).insert(id.clone(), channel.clone());
        process.send(wire::open(&id, open));
        Ok(Isolate {
            id,
            process,
            channel,
        })
    }

    async fn process(&self) -> Result<Arc<Process>, String> {
        let mut running = self.running.lock().await;
        if let Some(process) = running.as_ref().filter(|p| p.alive.load(Ordering::SeqCst)) {
            return Ok(process.clone());
        }
        let process = self.start().await?;
        *running = Some(process.clone());
        Ok(process)
    }

    /// Starts the worker, fenced where the fence holds an app backend's
    /// program: it reads its own folder and writes nothing beyond the
    /// fence's temp folder, and reaches no host.
    async fn start(&self) -> Result<Arc<Process>, String> {
        let WorkerOptions {
            program,
            fence,
            log,
        } = &self.options;
        let cwd = fence.temp_dir().to_path_buf();
        std::fs::create_dir_all(&cwd).map_err(|e| format!("{}: {e}", cwd.display()))?;
        let fenced = if fence.hostable() {
            let folder = program
                .parent()
                .map_or_else(|| program.clone(), Path::to_path_buf);
            Some(
                fence
                    .wrap(
                        &shell_quote(&program.to_string_lossy()),
                        WrapOptions {
                            cwd: &cwd,
                            policy: RunPolicy {
                                folders: vec![Folders {
                                    owner: OWNER.into(),
                                    read: vec![folder],
                                    ..Folders::default()
                                }],
                                hosts: Vec::new(),
                                every_host: None,
                            },
                            label: "worker",
                            on_wait: None,
                            ask_host: None,
                            env: Vec::new(),
                        },
                    )
                    .await?,
            )
        } else {
            None
        };
        let (argv, env) = match &fenced {
            Some(fenced) => (fenced.argv.clone(), fenced.env.clone()),
            None => (
                vec![program.to_string_lossy().into_owned()],
                ["PATH", "SYSTEMROOT", "SystemRoot", "TEMP", "TMP"]
                    .iter()
                    .filter_map(|k| std::env::var_os(k).map(|v| ((*k).into(), v)))
                    .collect(),
            ),
        };
        let mut command = Command::new(&argv[0]);
        command
            .args(&argv[1..])
            .current_dir(&cwd)
            .env_clear()
            .envs(env)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(CREATE_NO_WINDOW);
        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(e) => {
                if let Some(fenced) = fenced {
                    fenced.release().await;
                }
                return Err(format!("the JS host did not start: {e}"));
            }
        };
        let pid = child.id().unwrap_or_default();
        let (Some(mut stdin), Some(stdout), Some(stderr)) =
            (child.stdin.take(), child.stdout.take(), child.stderr.take())
        else {
            return Err("the JS host's streams are not piped".into());
        };
        let (input, mut lines) = mpsc::unbounded_channel::<String>();
        let process = Arc::new(Process {
            input: Mutex::new(Some(input)),
            alive: AtomicBool::new(true),
            channels: Mutex::new(HashMap::new()),
            pid,
            log: log.clone(),
        });
        tokio::spawn(async move {
            while let Some(line) = lines.recv().await {
                if stdin.write_all(line.as_bytes()).await.is_err()
                    || stdin.write_all(b"\n").await.is_err()
                {
                    break;
                }
            }
        });
        let errors = log.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if !line.trim().is_empty() {
                    errors.write("jshost", LogLevel::Error, &line);
                }
            }
        });
        let reader = process.clone();
        let log = log.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                reader.heard(&line);
            }
            reader.alive.store(false, Ordering::SeqCst);
            let status = child.wait().await;
            if let Some(fenced) = fenced {
                fenced.release().await;
            }
            let code = status
                .ok()
                .and_then(|s| s.code())
                .map_or("null".into(), |c| c.to_string());
            log.write(
                "jshost",
                LogLevel::Info,
                &format!("the worker ended (exit code {code})"),
            );
            reader.ended("the JS host ended");
        });
        self.options.log.write(
            "jshost",
            LogLevel::Info,
            &format!(
                "the worker started (pid {pid}){}",
                if self.options.fence.hostable() {
                    " inside the fence"
                } else {
                    ""
                }
            ),
        );
        Ok(process)
    }

    /// Ends the worker and every isolate in it.
    pub async fn close(&self) {
        if let Some(process) = self.running.lock().await.take() {
            process.ended("Hearthscale stopped");
            locked(&process.input).take();
            if process.alive.load(Ordering::SeqCst) {
                tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                if process.alive.load(Ordering::SeqCst) {
                    kill_tree(process.pid);
                }
            }
        }
    }
}
