//! Processes: the commands `bash` starts. A command that runs past its
//! call's yield gets a number and runs on in the background; it belongs to
//! its session and lives past its call and its turn, in the fence it was
//! started in, until it ends, the timeout the agent gave ends it, or it is
//! stopped: by `bash_wait`, by its row, when its session is deleted, or the
//! daemon stops. After a crash the next boot ends every process the log
//! shows running, matched by its operating-system id and start time, and
//! records it lost; nothing starts again. Eight commands run in a session
//! at once.
//!
//! What a command leaves running when it exits ends with it: its process
//! tree, its process group, and on Windows the Git Bash group it names in a
//! file beside its capture.
//!
//! A command keeps the first and the last 512 KB of its output; the whole
//! capture goes to a file, which becomes an asset of the session when an
//! answer could not show all of it. Text written to its input shows in its
//! output where it was written.
//!
//! A host the fence holds a command from while it runs is decided by the
//! call that waits for the command; with no call waiting it is refused at
//! once. The time a decision takes counts toward neither the call's yield
//! nor the command's timeout.

use std::collections::{HashMap, VecDeque};
use std::ffi::OsString;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use ports::contract::events::PlatformEvent;
use ports::contract::principal::{Origin, PrincipalRef};
use ports::contract::session::{EntryBody, ProcessOutcome};
use ports::sandbox::{AskHost, FencedRun, Violations};
use ports::sessions::AppendOptions;
use ports::{CancellationToken, LogLevel};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{Notify, mpsc, oneshot, watch};
use toolkit::files::clip_tail;

use crate::Harness;
use crate::dispatch::ToolRun;
use crate::tools::output_cap;

const PER_SESSION: usize = 8;
const KEEP_BYTES: usize = 512 * 1024;
const STDERR_BYTES: usize = 64 * 1024;
/// How much of the output a row shows while the command runs.
const ROW_BYTES: usize = 16 * 1024;
/// How much of the output an end record keeps.
const TAIL_CHARS: usize = 2_000;
const SNAPSHOT: Duration = Duration::from_millis(250);
/// How often a waiting answer looks at the command.
const TICK: Duration = Duration::from_millis(250);
/// How long output may still arrive after the command exited.
const EXIT_GRACE: Duration = Duration::from_secs(2);

/// How a command ended: its exit code, or why it was stopped, in words.
#[derive(Debug, Clone)]
pub enum Exit {
    Code(i32),
    Stopped(String),
}

/// How a command ended.
#[derive(Debug, Clone)]
pub struct ProcessEnd {
    pub exit: Exit,
    /// Whether it exited while a process it started still held its output.
    pub left_behind: bool,
}

/// How a command runs.
pub struct Spec {
    pub argv: Vec<String>,
    /// The whole environment of the command.
    pub env: Vec<(OsString, OsString)>,
    pub command: String,
    /// What the call that starts it was given: the command of `bash`, the
    /// code of `python`.
    pub given: String,
    /// Ends the command after this long.
    pub timeout: Option<Duration>,
    /// The fence's hold on the run: what it was kept from, and its release.
    pub fenced: Option<Box<dyn FencedRun>>,
    /// The hosts the fence holds the run from while it runs.
    pub asks: Option<HostAsks>,
}

/// A host the fence holds a command from, and where its decision goes.
pub(crate) struct HostAsk {
    host: String,
    answer: oneshot::Sender<bool>,
}

struct Asking {
    /// Whether a call waits for the command and decides.
    waiting: bool,
    send: mpsc::UnboundedSender<HostAsk>,
    receive: Option<mpsc::UnboundedReceiver<HostAsk>>,
}

/// The hosts one command's run is held from, on their way to the call
/// that waits for it.
#[derive(Clone)]
pub struct HostAsks(Arc<Mutex<Asking>>);

impl HostAsks {
    pub fn new() -> HostAsks {
        let (send, receive) = mpsc::unbounded_channel();
        HostAsks(Arc::new(Mutex::new(Asking {
            waiting: false,
            send,
            receive: Some(receive),
        })))
    }

    fn held(&self) -> std::sync::MutexGuard<'_, Asking> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The fence's ask: the host goes to the call that waits, and none is
    /// answered when no call waits.
    pub fn ask_host(&self) -> AskHost {
        let asks = self.clone();
        Arc::new(move |host| {
            let (answer, answered) = oneshot::channel();
            let sent = {
                let asking = asks.held();
                asking.waiting && asking.send.send(HostAsk { host, answer }).is_ok()
            };
            Box::pin(async move { if sent { answered.await.ok() } else { None } })
        })
    }

    /// The asks for one waiting call; none while another call waits.
    fn take(&self) -> Option<mpsc::UnboundedReceiver<HostAsk>> {
        let mut asking = self.held();
        let receive = asking.receive.take()?;
        asking.waiting = true;
        Some(receive)
    }

    /// Ends a call's wait: an ask that came too late goes unanswered.
    fn give_back(&self, mut receive: mpsc::UnboundedReceiver<HostAsk>) {
        let mut asking = self.held();
        asking.waiting = false;
        while receive.try_recv().is_ok() {}
        asking.receive = Some(receive);
    }
}

/// What an answer found: the output since the last one, and the end once
/// the command has ended.
pub struct Got {
    pub text: String,
    pub end: Option<ProcessEnd>,
}

#[derive(Default)]
struct Output {
    /// The number the session knows it by, once it runs in the background.
    id: Option<u64>,
    head: Vec<u8>,
    tail: VecDeque<u8>,
    total: usize,
    /// How many bytes of the output an answer has carried.
    read: usize,
    stderr: VecDeque<Vec<u8>>,
    stderr_bytes: usize,
    /// Whether an answer left some of the output out.
    cut: bool,
    /// Whether the whole capture was kept as an asset.
    kept: bool,
    /// Whether an answer reported the end.
    reported: bool,
    end: Option<ProcessEnd>,
    /// Of a command that ended, what the next answer carries, in place of
    /// the kept output.
    rest: Option<String>,
    /// What the fence kept the command from, read from its error output
    /// when it ended.
    violations: Option<Violations>,
    stop_why: Option<String>,
    snapshot: bool,
}

pub struct Proc {
    pub session: String,
    pub app: String,
    /// The `bash` or `python` call that started it.
    pub call_id: String,
    /// The tool of that call.
    pub tool: String,
    /// What that call was given, as `Spec` holds it.
    pub given: String,
    pub turn: String,
    pub command: String,
    pub since: Instant,
    /// The bytes an answer of the call that started it carries.
    cap: usize,
    pid: Option<u32>,
    output: Mutex<Output>,
    stdin: tokio::sync::Mutex<Option<ChildStdin>>,
    wake: Notify,
    ended: watch::Sender<bool>,
    file: Mutex<Option<std::fs::File>>,
    path: PathBuf,
    fenced: Mutex<Option<Box<dyn FencedRun>>>,
    asks: Option<HostAsks>,
    /// Whether a decision about a held host is open.
    deciding: watch::Sender<bool>,
}

impl Proc {
    fn held(&self) -> std::sync::MutexGuard<'_, Output> {
        self.output.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn id(&self) -> Option<u64> {
        self.held().id
    }

    pub fn end(&self) -> Option<ProcessEnd> {
        self.held().end.clone()
    }

    pub fn cut(&self) -> bool {
        self.held().cut
    }

    /// Marks the whole capture kept; answers whether it was not yet.
    pub fn keep(&self) -> bool {
        let mut output = self.held();
        !std::mem::replace(&mut output.kept, true)
    }

    /// Marks the end reported; answers whether it was not yet.
    pub fn report(&self) -> bool {
        let mut output = self.held();
        !std::mem::replace(&mut output.reported, true)
    }

    /// What the fence kept the command from, once it ended under one.
    pub fn violations(&self) -> Option<Violations> {
        self.held().violations.clone()
    }

    async fn wait_ended(&self) {
        let mut ended = self.ended.subscribe();
        let _ = ended.wait_for(|e| *e).await;
    }
}

#[derive(Default)]
struct Registry {
    /// Every command that runs, by session.
    live: HashMap<String, Vec<Arc<Proc>>>,
    /// The commands of each session whose spec is being built.
    reserved: HashMap<String, usize>,
    /// The commands that run in the background or did, by session and
    /// number, while the daemon holds them.
    numbered: HashMap<String, HashMap<u64, Arc<Proc>>>,
    counters: HashMap<String, u64>,
}

pub struct Processes {
    /// Where the captures are written while their commands run.
    dir: PathBuf,
    registry: Mutex<Registry>,
}

impl Processes {
    pub fn new(dir: PathBuf) -> Processes {
        Processes {
            dir,
            registry: Mutex::new(Registry::default()),
        }
    }

    fn held(&self) -> std::sync::MutexGuard<'_, Registry> {
        self.registry.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn size_words(bytes: usize) -> String {
    if bytes >= 1024 * 1024 {
        format!("{:.1} MB", bytes as f64 / 1024.0 / 1024.0)
    } else {
        format!("{} KB", ((bytes as f64 / 1024.0).round() as usize).max(1))
    }
}

impl Output {
    /// The output since the last answer: the part of the first 512 KB not
    /// read yet, a line for what was not kept, and the kept end; clipped to
    /// `max_bytes` by its middle. Of a command that ended, what its end
    /// kept.
    fn since(&mut self, max_bytes: usize) -> String {
        if let Some(rest) = self.rest.take() {
            return rest;
        }
        let tail_start = self.total - self.tail.len();
        let from = self.read.max(self.head.len());
        let mut parts: Vec<String> = Vec::new();
        if self.read < self.head.len() {
            parts.push(String::from_utf8_lossy(&self.head[self.read..]).into_owned());
        }
        if from < tail_start {
            parts.push(format!(
                "[{} of output left out here]",
                size_words(tail_start - from)
            ));
            self.cut = true;
        }
        let tail: Vec<u8> = self.tail.iter().copied().collect();
        parts.push(
            String::from_utf8_lossy(&tail[from.saturating_sub(tail_start).min(tail.len())..])
                .into_owned(),
        );
        self.read = self.total;
        let joined = parts
            .into_iter()
            .filter(|p| !p.is_empty())
            .collect::<Vec<_>>()
            .join("\n")
            .replace("\r\n", "\n");
        let text = joined.strip_suffix('\n').unwrap_or(&joined).to_string();
        if text.len() <= max_bytes {
            return text;
        }
        self.cut = true;
        let half = max_bytes / 2;
        let bytes = text.as_bytes();
        format!(
            "{}\n[{} of output left out here]\n{}",
            String::from_utf8_lossy(&bytes[..half]),
            size_words(bytes.len() - max_bytes),
            String::from_utf8_lossy(&bytes[bytes.len() - half..])
        )
    }

    /// Keeps of an ended command only what the next answer carries, cut to
    /// `cap`.
    fn settle(&mut self, cap: usize) {
        let rest = self.since(cap);
        self.rest = Some(rest);
        self.head = Vec::new();
        self.tail = VecDeque::new();
    }
}

/// The last `bytes` bytes of a capture's kept output, as a row shows it.
fn last_output(output: &Output, bytes: usize) -> String {
    let kept: Vec<u8> = if output.tail.is_empty() {
        output.head.clone()
    } else {
        output.tail.iter().copied().collect()
    };
    let from = kept.len().saturating_sub(bytes);
    clip_tail(&String::from_utf8_lossy(&kept[from..]), bytes).0
}

impl Harness {
    fn append_process(&self, session: &str, body: EntryBody) -> Result<(), String> {
        let entry = self.ports.sessions.append(
            session,
            body,
            AppendOptions {
                by: PrincipalRef::Core,
                origin: Origin::Agent,
                fsync: true,
            },
        )?;
        self.emit_entry(entry);
        self.ports.outlet.emit(PlatformEvent::SessionChanged {
            session: session.to_string(),
        });
        Ok(())
    }

    fn next_process_id(&self, session: &str) -> u64 {
        let held = self.processes.held().counters.get(session).copied();
        let last = held.unwrap_or_else(|| {
            self.ports
                .sessions
                .open(session)
                .ok()
                .flatten()
                .map(|s| {
                    s.entries
                        .iter()
                        .filter_map(|e| match e.body {
                            EntryBody::ProcessStarted { process, .. } => Some(process),
                            _ => None,
                        })
                        .max()
                        .unwrap_or(0)
                })
                .unwrap_or(0)
        });
        self.processes
            .held()
            .counters
            .insert(session.to_string(), last + 1);
        last + 1
    }

    /// The file a command on Windows names its Git Bash process group in.
    pub(crate) fn group_file(&self, session: &str, call: &str) -> PathBuf {
        self.processes
            .dir
            .join(session)
            .join(format!("{call}.group"))
    }

    /// Starts a command for one `bash` call; refuses in words when the
    /// session runs as many as it may. The command's slot is taken before
    /// `build` makes its spec, which may wait while the sandbox is given its
    /// folders.
    pub(crate) async fn start_command(
        &self,
        run: &ToolRun,
        build: impl Future<Output = Result<Spec, String>>,
    ) -> Result<Arc<Proc>, String> {
        let session = &run.session;
        let dir = self.processes.dir.join(session);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        {
            let mut registry = self.processes.held();
            let live = registry.live.get(session).map_or(0, Vec::len);
            let reserved = registry.reserved.get(session).copied().unwrap_or(0);
            if live + reserved >= PER_SESSION {
                return Err(format!(
                    "refused: {PER_SESSION} commands already run in this conversation; stop one with bash_wait"
                ));
            }
            registry.reserved.insert(session.clone(), reserved + 1);
        }
        let spec = build.await;
        {
            let mut registry = self.processes.held();
            let reserved = registry.reserved.entry(session.clone()).or_insert(1);
            *reserved = reserved.saturating_sub(1);
        }
        let spec = spec?;
        let path = dir.join(format!("{}.log", run.call));
        let (program, args) = spec
            .argv
            .split_first()
            .ok_or_else(|| "a command needs a program".to_string())?;
        let mut command = Command::new(program);
        command
            .args(args)
            .current_dir(&run.cwd)
            .env_clear()
            .envs(spec.env.iter().map(|(k, v)| (k, v)))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        #[cfg(unix)]
        command.process_group(0);
        let spawned = command.spawn();
        let (child, why) = match spawned {
            Ok(child) => (Some(child), None),
            Err(e) => (None, Some(format!("it could not start: {e}"))),
        };
        let proc = Arc::new(Proc {
            session: session.clone(),
            app: run.app.clone(),
            call_id: run.call.clone(),
            tool: run.tool_name().to_string(),
            given: spec.given.clone(),
            turn: run.turn.clone(),
            command: spec.command.clone(),
            since: Instant::now(),
            cap: output_cap(run.room),
            pid: child.as_ref().and_then(Child::id),
            output: Mutex::new(Output {
                stop_why: why,
                ..Output::default()
            }),
            stdin: tokio::sync::Mutex::new(None),
            wake: Notify::new(),
            ended: watch::channel(false).0,
            file: Mutex::new(std::fs::File::create(&path).ok()),
            path,
            fenced: Mutex::new(spec.fenced),
            asks: spec.asks,
            deciding: watch::channel(false).0,
        });
        self.processes
            .held()
            .live
            .entry(session.clone())
            .or_default()
            .push(proc.clone());
        let Some(mut child) = child else {
            let harness = self.this();
            let started = proc.clone();
            tokio::spawn(async move { harness.finish_command(&started, None, false).await });
            return Ok(proc);
        };
        *proc.stdin.lock().await = child.stdin.take();
        let harness = self.this();
        let watched = proc.clone();
        tokio::spawn(async move { harness.watch_command(watched, child).await });
        if let Some(timeout) = spec.timeout {
            let harness = self.this();
            let timed = proc.clone();
            tokio::spawn(async move {
                let mut deciding = timed.deciding.subscribe();
                let mut left = timeout;
                let run_out = async {
                    loop {
                        let from = Instant::now();
                        let held = tokio::select! {
                            () = tokio::time::sleep(left) => false,
                            held = deciding.wait_for(|d| *d) => held.is_ok(),
                        };
                        if !held {
                            break;
                        }
                        left = left.saturating_sub(from.elapsed());
                        if deciding.wait_for(|d| !*d).await.is_err() {
                            break;
                        }
                    }
                };
                // The timer ends with the command, and lets go of it.
                tokio::select! {
                    () = run_out => {}
                    () = timed.wait_ended() => return,
                }
                let seconds = timeout.as_secs_f64().round();
                harness
                    .stop_command(&timed, &format!("its timeout of {seconds} s ended it"))
                    .await;
            });
        }
        Ok(proc)
    }

    /// Reads a command's output until it ends; its end counts once what it
    /// wrote has arrived, or after a grace when a process it left behind
    /// holds the output open.
    async fn watch_command(self: Arc<Self>, proc: Arc<Proc>, mut child: Child) {
        let (out, err) = (child.stdout.take(), child.stderr.take());
        let reader = |mut stream: Option<Box<dyn tokio::io::AsyncRead + Unpin + Send>>,
                      errors: bool| {
            let harness = self.clone();
            let proc = proc.clone();
            tokio::spawn(async move {
                let Some(stream) = stream.as_mut() else {
                    return;
                };
                let mut buf = vec![0u8; 8192];
                loop {
                    match stream.read(&mut buf).await {
                        Ok(0) | Err(_) => return,
                        Ok(n) => harness.collect(&proc, &buf[..n], errors),
                    }
                }
            })
        };
        let readers = [
            reader(
                out.map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>),
                false,
            ),
            reader(
                err.map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>),
                true,
            ),
        ];
        let code = child.wait().await.ok().and_then(|s| s.code());
        let all = futures_util::future::join_all(readers);
        let left_behind = tokio::time::timeout(EXIT_GRACE, all).await.is_err();
        self.finish_command(&proc, code, left_behind).await;
    }

    fn collect(&self, proc: &Arc<Proc>, chunk: &[u8], errors: bool) {
        if let Some(file) = proc.file.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
            let _ = file.write_all(chunk);
        }
        let snapshot = {
            let mut output = proc.held();
            if errors {
                output.stderr.push_back(chunk.to_vec());
                output.stderr_bytes += chunk.len();
                while output.stderr_bytes > STDERR_BYTES && output.stderr.len() > 1 {
                    let first = output.stderr.pop_front().unwrap_or_default();
                    output.stderr_bytes -= first.len();
                }
            }
            output.total += chunk.len();
            let room = KEEP_BYTES
                .saturating_sub(output.head.len())
                .min(chunk.len());
            output.head.extend_from_slice(&chunk[..room]);
            output.tail.extend(&chunk[room..]);
            let over = output.tail.len().saturating_sub(KEEP_BYTES);
            output.tail.drain(..over);
            !std::mem::replace(&mut output.snapshot, true)
        };
        if snapshot {
            let harness = self.this();
            let proc = proc.clone();
            tokio::spawn(async move {
                tokio::time::sleep(SNAPSHOT).await;
                let ended = {
                    let mut output = proc.held();
                    output.snapshot = false;
                    output.end.is_some()
                };
                // The end shows the last output itself.
                if !ended {
                    harness.show(&proc);
                }
            });
        }
    }

    fn show(&self, proc: &Proc) {
        let output = last_output(&proc.held(), ROW_BYTES);
        self.ports.outlet.emit(PlatformEvent::RunOutput {
            session: proc.session.clone(),
            call_id: proc.call_id.clone(),
            output,
        });
    }

    /// Ends a command's record once: its end, its fence released, its end
    /// recorded when it ran in the background, and of its output only what
    /// no answer carried kept, cut as an answer of the call that started it
    /// cuts it. A record that cannot be written, such as on a full disk, is
    /// logged; the command ends all the same.
    async fn finish_command(&self, proc: &Arc<Proc>, code: Option<i32>, left_behind: bool) {
        let end = {
            let mut output = proc.held();
            if output.end.is_some() {
                return;
            }
            let exit = match (output.stop_why.clone(), code) {
                (Some(why), _) => Exit::Stopped(why),
                (None, Some(code)) => Exit::Code(code),
                (None, None) => Exit::Stopped("it was ended from outside".into()),
            };
            let end = ProcessEnd { exit, left_behind };
            let stderr = String::from_utf8_lossy(
                &std::mem::take(&mut output.stderr)
                    .into_iter()
                    .flatten()
                    .collect::<Vec<u8>>(),
            )
            .into_owned();
            output.stderr_bytes = 0;
            output.violations = proc
                .fenced
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .as_ref()
                .map(|f| f.violations(&stderr, code.is_some_and(|c| c != 0)));
            output.end = Some(end.clone());
            end
        };
        *proc.stdin.lock().await = None;
        self.end_tree(proc).await;
        self.show(proc);
        *proc.file.lock().unwrap_or_else(|e| e.into_inner()) = None;
        let fenced = proc.fenced.lock().unwrap_or_else(|e| e.into_inner()).take();
        if let Some(fenced) = fenced {
            fenced.release().await;
        }
        if let Some(live) = self.processes.held().live.get_mut(&proc.session) {
            live.retain(|p| !Arc::ptr_eq(p, proc));
        }
        let numbered = {
            let mut output = proc.held();
            let numbered = output.id.map(|id| (id, last_output(&output, TAIL_CHARS)));
            output.settle(proc.cap);
            numbered
        };
        if let Some((id, tail)) = numbered {
            let output = toolkit::js::slice_last(&tail, TAIL_CHARS);
            let (outcome, code, reason) = match end.exit {
                Exit::Code(code) => (ProcessOutcome::Exited, Some(i64::from(code)), None),
                Exit::Stopped(why) => (ProcessOutcome::Stopped, None, Some(why)),
            };
            let recorded = self.append_process(
                &proc.session,
                EntryBody::ProcessEnded {
                    process: id,
                    call_id: proc.call_id.clone(),
                    outcome,
                    code,
                    reason,
                    output,
                },
            );
            if let Err(e) = recorded {
                self.log(
                    "command",
                    LogLevel::Error,
                    &format!(
                        "{}: the end of a background command was not recorded: {e}",
                        proc.session
                    ),
                );
            }
        }
        let _ = proc.ended.send(true);
        proc.wake.notify_waiters();
    }

    /// Numbers a command that runs past its yield and records its start.
    fn adopt(&self, proc: &Arc<Proc>) {
        let mut output = proc.held();
        if output.id.is_some() || output.end.is_some() {
            return;
        }
        let id = self.next_process_id(&proc.session);
        output.id = Some(id);
        self.processes
            .held()
            .numbered
            .entry(proc.session.clone())
            .or_default()
            .insert(id, proc.clone());
        let pid = proc.pid.unwrap_or(0);
        let started_at = proc
            .pid
            .and_then(|pid| self.ports.sandbox.started_at(pid))
            .unwrap_or_default();
        let recorded = self.append_process(
            &proc.session,
            EntryBody::ProcessStarted {
                process: id,
                call_id: proc.call_id.clone(),
                turn: proc.turn.clone(),
                command: proc.command.clone(),
                pid,
                started_at,
            },
        );
        if let Err(e) = recorded {
            self.log(
                "command",
                LogLevel::Error,
                &format!(
                    "{}: the start of a background command was not recorded: {e}",
                    proc.session
                ),
            );
        }
    }

    /// The output since the last answer, clipped to `max_bytes`.
    fn since(&self, proc: &Proc, max_bytes: usize) -> String {
        proc.held().since(max_bytes)
    }

    /// Waits for a command's end, at most `yield_for`, and answers its
    /// output since the last answer. A command still running then runs on
    /// in the background under its number; one whose call was stopped
    /// before that is stopped with it.
    pub(crate) async fn answer(
        &self,
        proc: &Arc<Proc>,
        yield_for: Duration,
        signal: &CancellationToken,
        max_bytes: usize,
    ) -> Got {
        let until = Instant::now() + yield_for;
        while proc.end().is_none() && Instant::now() < until && !signal.is_cancelled() {
            let tick = TICK.min(until.saturating_duration_since(Instant::now()));
            tokio::select! {
                _ = proc.wake.notified() => {}
                _ = tokio::time::sleep(tick) => {}
                _ = signal.cancelled() => {}
            }
        }
        if proc.end().is_none() && proc.id().is_none() {
            if signal.is_cancelled() {
                self.stop_command(proc, "the command was stopped").await;
            } else {
                self.adopt(proc);
            }
        }
        Got {
            text: self.since(proc, max_bytes),
            end: proc.end(),
        }
    }

    /// Waits for a command as `answer` does, and meanwhile decides each
    /// host the fence holds it from with `decide`, which answers whether
    /// it may be reached; after a decision the yield starts again.
    pub(crate) async fn answer_deciding<F, Fut>(
        &self,
        proc: &Arc<Proc>,
        yield_for: Duration,
        signal: &CancellationToken,
        max_bytes: usize,
        decide: F,
    ) -> Got
    where
        F: Fn(String) -> Fut,
        Fut: Future<Output = bool>,
    {
        let Some((asks, mut receive)) = proc
            .asks
            .as_ref()
            .and_then(|asks| asks.take().map(|receive| (asks, receive)))
        else {
            return self.answer(proc, yield_for, signal, max_bytes).await;
        };
        let got = loop {
            tokio::select! {
                got = self.answer(proc, yield_for, signal, max_bytes) => break got,
                Some(ask) = receive.recv() => {
                    proc.deciding.send_replace(true);
                    let allowed = decide(ask.host).await;
                    proc.deciding.send_replace(false);
                    let _ = ask.answer.send(allowed);
                }
            }
        };
        asks.give_back(receive);
        got
    }

    /// The whole output of a command that has ended.
    pub(crate) fn capture(&self, proc: &Proc) -> Vec<u8> {
        std::fs::read(&proc.path).unwrap_or_default()
    }

    /// Lets go of a command whose end an answer reported: its kept output
    /// and its files go, and a later question reads its end from the log.
    pub(crate) fn close_command(&self, proc: &Proc) {
        if let Some(id) = proc.id()
            && let Some(numbered) = self.processes.held().numbered.get_mut(&proc.session)
        {
            numbered.remove(&id);
        }
        {
            let mut output = proc.held();
            output.head = Vec::new();
            output.tail = VecDeque::new();
            output.rest = None;
        }
        let _ = std::fs::remove_file(&proc.path);
        let _ = std::fs::remove_file(self.group_file(&proc.session, &proc.call_id));
    }

    /// Writes text to a running command's input; it shows in its output.
    pub(crate) async fn write_command(&self, proc: &Arc<Proc>, text: &str) -> Result<(), String> {
        if proc.end().is_some() {
            return Err("the command has ended".into());
        }
        if let Some(stdin) = proc.stdin.lock().await.as_mut() {
            let _ = stdin.write_all(text.as_bytes()).await;
            let _ = stdin.flush().await;
        }
        self.collect(proc, text.as_bytes(), false);
        Ok(())
    }

    /// Stops a command and every process under it, with the words its
    /// answer gives.
    pub(crate) async fn stop_command(&self, proc: &Arc<Proc>, why: &str) {
        {
            let mut output = proc.held();
            if output.end.is_some() {
                return;
            }
            output.stop_why.get_or_insert_with(|| why.to_string());
        }
        self.end_tree(proc).await;
        proc.wait_ended().await;
    }

    /// Ends a command's processes, those it left running included.
    async fn end_tree(&self, proc: &Proc) {
        if let Some(pid) = proc.pid {
            self.ports.sandbox.kill_tree(pid);
        }
        if cfg!(windows) {
            self.kill_bash_group(&self.group_file(&proc.session, &proc.call_id))
                .await;
        }
    }

    /// Ends a Git Bash process group named in a file, which holds every
    /// process a command started there, also those it left running after
    /// it exited, which the Windows tree no longer links to it.
    async fn kill_bash_group(&self, file: &Path) {
        let group = std::fs::read_to_string(file).unwrap_or_default();
        let group = group.trim();
        if group.is_empty() || !group.chars().all(|c| c.is_ascii_digit()) {
            return;
        }
        let Ok(shell) = self.ports.sandbox.unfenced(None).await else {
            return;
        };
        let mut kill = Command::new(shell.bash);
        kill.args(["-c", &format!("kill -9 -- -{group}")])
            .env_clear()
            .envs(shell.env)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(windows)]
        kill.creation_flags(0x0800_0000);
        if let Ok(mut child) = kill.spawn() {
            let _ = child.wait().await;
        }
    }

    /// A command of a session by its number, while the daemon holds it.
    pub fn command_of(&self, session: &str, id: u64) -> Option<Arc<Proc>> {
        self.processes
            .held()
            .numbered
            .get(session)
            .and_then(|n| n.get(&id))
            .cloned()
    }

    /// Stops one command that runs in the background, from its row;
    /// answers whether one ran under the number.
    pub async fn stop_command_row(&self, session: &str, id: u64) -> bool {
        match self.command_of(session, id).filter(|p| p.end().is_none()) {
            Some(proc) => {
                self.stop_command(&proc, "stopped by the person").await;
                true
            }
            None => false,
        }
    }

    /// How a command the daemon no longer holds ended, from the log.
    pub(crate) fn command_ended(&self, session: &str, id: u64) -> Option<String> {
        let state = self.ports.sessions.open(session).ok().flatten()?;
        state.entries.iter().rev().find_map(|e| match &e.body {
            EntryBody::ProcessEnded {
                process,
                outcome,
                code,
                reason,
                output,
                ..
            } if *process == id => {
                let how = match outcome {
                    ProcessOutcome::Exited => {
                        code.map_or_else(|| "exited".into(), |c| format!("exited with code {c}"))
                    }
                    ProcessOutcome::Lost => "was lost when Hearthscale stopped".into(),
                    ProcessOutcome::Stopped => match reason {
                        Some(reason) => format!("was stopped: {reason}"),
                        None => "was stopped".into(),
                    },
                };
                Some(format!("Process {id} {how}. Its last output:\n{output}"))
            }
            _ => None,
        })
    }

    fn all_commands(&self) -> Vec<Arc<Proc>> {
        self.processes
            .held()
            .live
            .values()
            .flatten()
            .cloned()
            .collect()
    }

    /// A deleted session's commands stop and their captures go.
    pub(crate) async fn forget_commands(&self, session: &str) {
        let live: Vec<Arc<Proc>> = self
            .processes
            .held()
            .live
            .get(session)
            .cloned()
            .unwrap_or_default();
        futures_util::future::join_all(
            live.iter()
                .map(|p| self.stop_command(p, "the conversation was deleted")),
        )
        .await;
        {
            let mut registry = self.processes.held();
            registry.live.remove(session);
            registry.numbered.remove(session);
            registry.counters.remove(session);
        }
        let _ = std::fs::remove_dir_all(self.processes.dir.join(session));
    }

    /// Stops every command of an app's conversations.
    pub async fn stop_app_commands(&self, app: &str, why: &str) {
        let all = self.all_commands();
        futures_util::future::join_all(
            all.iter()
                .filter(|p| p.app == app)
                .map(|p| self.stop_command(p, why)),
        )
        .await;
    }

    /// Stops every command, at the daemon's stop.
    pub async fn stop_all_commands(&self) {
        let all = self.all_commands();
        futures_util::future::join_all(
            all.iter()
                .map(|p| self.stop_command(p, "Hearthscale stopped")),
        )
        .await;
    }

    /// Ends every command the log shows running, when the process under its
    /// id is still the one that started, and records it lost; the captures
    /// of the daemon before go.
    pub(crate) async fn recover_commands(&self) -> Result<(), String> {
        for (session, processes) in self.ports.sessions.running_processes()? {
            let entries = self
                .ports
                .sessions
                .open(&session)?
                .map(|s| s.entries)
                .unwrap_or_default();
            for running in processes {
                let started = entries.iter().find_map(|e| match &e.body {
                    EntryBody::ProcessStarted {
                        process,
                        pid,
                        started_at,
                        ..
                    } if *process == running.process => Some((*pid, started_at.clone())),
                    _ => None,
                });
                if let Some((pid, started_at)) = started
                    && pid != 0
                    && !started_at.is_empty()
                    && self.ports.sandbox.started_at(pid).as_deref() == Some(started_at.as_str())
                {
                    self.ports.sandbox.kill_tree(pid);
                }
                if cfg!(windows) {
                    self.kill_bash_group(&self.group_file(&session, &running.call_id))
                        .await;
                }
                self.append_process(
                    &session,
                    EntryBody::ProcessEnded {
                        process: running.process,
                        call_id: running.call_id.clone(),
                        outcome: ProcessOutcome::Lost,
                        code: None,
                        reason: None,
                        output: String::new(),
                    },
                )?;
            }
        }
        let _ = std::fs::remove_dir_all(&self.processes.dir);
        Ok(())
    }
}
