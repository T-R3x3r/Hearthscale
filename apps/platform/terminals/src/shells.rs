//! The terminals the windows opened: one pseudo-terminal per client-chosen
//! id, the scrollback ring a re-attach is given, and the streams its
//! output is coalesced to. A terminal is the person's own shell (this
//! process's account, permissions and environment, outside every sandbox)
//! and nothing in the tool plane can reach one.
//!
//! One terminal belongs to one attachment: ids are the client's, so a
//! second attachment naming the same id is refused rather than sharing a
//! writer, and an attachment that ends takes its terminals with it, as an
//! app that is removed takes the terminals opened for it.

use std::collections::{HashMap, VecDeque};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use contract::files::{TerminalFrame, TerminalSnapshot, TerminalStatus};
use contract::schema::JsNumber;
use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use tokio::sync::{Notify, mpsc, oneshot, watch};
use tokio::time::Instant;
use toolkit::locked;

/// The scrollback a re-attach is given, in lines, and at most in bytes: a
/// program that redraws in place writes few line ends.
const HISTORY_LINES: usize = 5000;
const HISTORY_BYTES: usize = 2 * 1024 * 1024;
const HISTORY_SEEK: usize = 4096;

/// Output accrues for this long, then one frame carries all of it. A
/// pseudo-terminal writes in far smaller pieces than a screen can show.
const FLUSH: Duration = Duration::from_millis(16);

/// How long the output a shell wrote before it exited may take to arrive
/// once it has exited; its exit frame follows the output.
const DRAIN: Duration = Duration::from_secs(1);

/// Frames a stream may queue before the oldest output is dropped.
const QUEUE_MAX: usize = 2000;

/// The question ConPTY asks before it draws anything, because portable-pty
/// creates it to inherit the cursor's position, and the answer that puts
/// the shell at the top left, where a fresh terminal starts.
#[cfg(windows)]
const CURSOR_QUERY: &[u8] = b"\x1b[6n";
#[cfg(windows)]
const CURSOR_AT_START: &[u8] = b"\x1b[1;1R";

/// The shell a terminal starts, as an absolute path. Windows resolves
/// PowerShell from `SystemRoot`; everywhere else it is the person's own
/// `$SHELL`, and an unset one is an error rather than a guess.
pub fn shell_path() -> Result<PathBuf, String> {
    if cfg!(windows) {
        let root = std::env::var_os("SystemRoot")
            .ok_or("SystemRoot is not set, so PowerShell cannot be resolved")?;
        return Ok(PathBuf::from(root)
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe"));
    }
    std::env::var_os("SHELL")
        .map(PathBuf::from)
        .ok_or_else(|| "SHELL is not set, so this account names no shell to start".into())
}

/// How the terminal names the shell it runs: PowerShell, zsh, bash.
fn shell_name(path: &Path) -> String {
    if cfg!(windows) {
        return "PowerShell".into();
    }
    path.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// One stream of a terminal: its frames, under a bound that drops the
/// oldest output first, and its end when the terminal is closed under it.
#[derive(Default)]
pub struct Stream {
    queue: Mutex<StreamQueue>,
    wake: Notify,
}

#[derive(Default)]
struct StreamQueue {
    frames: VecDeque<TerminalFrame>,
    closed: bool,
}

impl Stream {
    fn push(&self, frame: TerminalFrame) {
        let mut queue = locked(&self.queue);
        if queue.closed {
            return;
        }
        if queue.frames.len() >= QUEUE_MAX {
            // The bound: the oldest output goes, the snapshot and an exit
            // never do.
            if let Some(at) = queue
                .frames
                .iter()
                .position(|f| matches!(f, TerminalFrame::Output { .. }))
            {
                queue.frames.remove(at);
            }
        }
        queue.frames.push_back(frame);
        drop(queue);
        self.wake.notify_one();
    }

    fn close(&self) {
        locked(&self.queue).closed = true;
        self.wake.notify_one();
    }

    /// The next frame, or none once the terminal was closed.
    pub async fn next(&self) -> Option<TerminalFrame> {
        loop {
            {
                let mut queue = locked(&self.queue);
                if let Some(frame) = queue.frames.pop_front() {
                    return Some(frame);
                }
                if queue.closed {
                    return None;
                }
            }
            self.wake.notified().await;
        }
    }
}

struct State {
    status: TerminalStatus,
    exit_code: Option<u32>,
    history: String,
    history_lines: usize,
    pending: String,
    streams: Vec<Arc<Stream>>,
}

struct Shell {
    id: String,
    app: Option<String>,
    cwd: String,
    shell: String,
    /// The attachment that opened it.
    surface: String,
    state: Mutex<State>,
    master: Mutex<Option<Box<dyn MasterPty + Send>>>,
    input: Mutex<Option<Box<dyn Write + Send>>>,
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
    /// Set once the shell's process has exited.
    ended: watch::Sender<bool>,
    /// A view's input past its last line end, held while each line it
    /// ends is decided, so the lines reach the shell in order.
    typing: Arc<tokio::sync::Mutex<String>>,
}

impl Shell {
    fn snapshot(&self) -> TerminalSnapshot {
        self.snapshot_of(&locked(&self.state))
    }

    fn snapshot_of(&self, state: &State) -> TerminalSnapshot {
        TerminalSnapshot {
            id: self.id.clone(),
            app: self.app.clone(),
            cwd: self.cwd.clone(),
            shell: self.shell.clone(),
            status: state.status,
            history: format!("{}{}", state.history, state.pending),
            exit_code: state.exit_code.map(|code| JsNumber(code as f64)),
        }
    }

    fn running(&self) -> bool {
        locked(&self.state).status == TerminalStatus::Running
    }

    fn emit(&self, state: &State, frame: TerminalFrame) {
        for stream in &state.streams {
            stream.push(frame.clone());
        }
    }

    /// The accrued output as one frame, kept in the ring first.
    fn flush(&self) {
        let mut state = locked(&self.state);
        if state.pending.is_empty() {
            return;
        }
        let data = std::mem::take(&mut state.pending);
        remember(&mut state, &data);
        self.emit(&state, TerminalFrame::Output { data });
    }

    fn exited(&self, code: u32) {
        self.flush();
        let mut state = locked(&self.state);
        state.status = TerminalStatus::Exited;
        state.exit_code = Some(code);
        self.emit(
            &state,
            TerminalFrame::Exited {
                exit_code: JsNumber(code as f64),
            },
        );
        drop(state);
        self.ended.send_replace(true);
    }

    /// Closes the pseudo-console, so the output still in it drains and its
    /// reader ends.
    fn release(&self) {
        locked(&self.input).take();
        locked(&self.master).take();
    }

    fn write(&self, bytes: &[u8]) -> std::io::Result<()> {
        match locked(&self.input).as_mut() {
            Some(input) => {
                input.write_all(bytes)?;
                input.flush()
            }
            None => Ok(()),
        }
    }
}

/// The ring: the last `HISTORY_LINES` lines of everything written, and no
/// more than `HISTORY_BYTES`, kept whole so a re-attach replays the escape
/// sequences as they came. A cut by bytes starts the ring at a line or an
/// escape sequence when one begins within `HISTORY_SEEK` bytes of it.
fn remember(state: &mut State, data: &str) {
    state.history.push_str(data);
    state.history_lines += data.matches('\n').count();
    while state.history_lines > HISTORY_LINES {
        let Some(cut) = state.history.find('\n') else {
            break;
        };
        state.history.drain(..=cut);
        state.history_lines -= 1;
    }
    let over = state.history.len().saturating_sub(HISTORY_BYTES);
    if over == 0 {
        return;
    }
    let boundary = |at: usize| {
        (at.min(state.history.len())..=state.history.len())
            .find(|i| state.history.is_char_boundary(*i))
            .unwrap_or(state.history.len())
    };
    let from = boundary(over);
    let seek = &state.history[from..boundary(from + HISTORY_SEEK)];
    let cut = match seek.find(['\n', '\x1b']) {
        Some(at) if seek.as_bytes()[at] == b'\n' => from + at + 1,
        Some(at) => from + at,
        None => from,
    };
    let dropped = state.history.drain(..cut);
    state.history_lines -= dropped.as_str().matches('\n').count();
}

/// The text of the bytes read so far, keeping the bytes of a character a
/// read cut in two for the next read.
fn decode(carry: &mut Vec<u8>) -> String {
    let mut text = String::new();
    let mut at = 0;
    loop {
        match std::str::from_utf8(&carry[at..]) {
            Ok(rest) => {
                text.push_str(rest);
                at = carry.len();
                break;
            }
            Err(e) => {
                let valid = at + e.valid_up_to();
                text.push_str(
                    std::str::from_utf8(&carry[at..valid]).expect("checked as valid UTF-8"),
                );
                match e.error_len() {
                    Some(bad) => {
                        text.push('\u{FFFD}');
                        at = valid + bad;
                    }
                    None => {
                        at = valid;
                        break;
                    }
                }
            }
        }
    }
    carry.drain(..at);
    text
}

/// What an open answered.
pub enum Opened {
    Snapshot(TerminalSnapshot),
    /// Another attachment holds the id.
    Bound,
}

/// Whether a keystroke or a resize reached a shell: the terminal is
/// unknown, or it is one whose shell has ended.
pub enum Reach {
    Ok,
    Missing,
    Exited,
}

/// What a window asks to open: a shell for an app, or for the person
/// itself where it names none.
pub struct OpenSpec<'a> {
    pub id: &'a str,
    pub app: Option<&'a str>,
    pub cwd: &'a str,
    pub cols: u16,
    pub rows: u16,
    pub surface: &'a str,
}

/// A view's hold on one open shell: the lines it ends reach this shell,
/// never one opened later under the same id.
pub struct ViewInput(Arc<Shell>);

impl ViewInput {
    /// The view's input past its last line end; it goes with the shell.
    pub fn typing(&self) -> Arc<tokio::sync::Mutex<String>> {
        self.0.typing.clone()
    }
}

#[derive(Default)]
pub struct Terminals {
    held: Mutex<HashMap<String, Arc<Shell>>>,
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    }
}

impl Terminals {
    fn get(&self, id: &str) -> Option<Arc<Shell>> {
        locked(&self.held).get(id).cloned()
    }

    /// Opens a terminal under the client's id, or re-attaches the
    /// attachment that holds it: the same id from another attachment is
    /// refused, because keystrokes and resizes have exactly one writer.
    pub fn open(&self, spec: OpenSpec<'_>) -> Result<Opened, String> {
        if let Some(held) = self.get(spec.id) {
            if held.surface != spec.surface {
                return Ok(Opened::Bound);
            }
            if held.running()
                && let Some(master) = locked(&held.master).as_ref()
            {
                master
                    .resize(size(spec.cols, spec.rows))
                    .map_err(|e| e.to_string())?;
            }
            return Ok(Opened::Snapshot(held.snapshot()));
        }
        let path = shell_path()?;
        let pair = native_pty_system()
            .openpty(size(spec.cols, spec.rows))
            .map_err(|e| e.to_string())?;
        let mut command = CommandBuilder::new(&path);
        command.cwd(spec.cwd);
        command.env_clear();
        command.env("TERM", "xterm-256color");
        command.env("COLORTERM", "truecolor");
        for (key, value) in std::env::vars_os() {
            if key != "TERM" && key != "COLORTERM" {
                command.env(key, value);
            }
        }
        let mut child = pair
            .slave
            .spawn_command(command)
            .map_err(|e| e.to_string())?;
        drop(pair.slave);
        let reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let input = pair.master.take_writer().map_err(|e| e.to_string())?;
        let shell = Arc::new(Shell {
            id: spec.id.into(),
            app: spec.app.map(String::from),
            cwd: spec.cwd.into(),
            shell: shell_name(&path),
            surface: spec.surface.into(),
            state: Mutex::new(State {
                status: TerminalStatus::Running,
                exit_code: None,
                history: String::new(),
                history_lines: 0,
                pending: String::new(),
                streams: Vec::new(),
            }),
            master: Mutex::new(Some(pair.master)),
            input: Mutex::new(Some(input)),
            killer: Mutex::new(child.clone_killer()),
            ended: watch::channel(false).0,
            typing: Arc::default(),
        });
        let (chunks, read) = mpsc::unbounded_channel();
        std::thread::spawn(move || read_all(reader, chunks));
        let (exit, exited) = oneshot::channel();
        std::thread::spawn(move || {
            // A shell whose end cannot be read counts as one that failed.
            let code = child.wait().map_or(1, |status| status.exit_code());
            let _ = exit.send(code);
        });
        let snapshot = shell.snapshot();
        tokio::spawn(pump(shell.clone(), read, exited));
        locked(&self.held).insert(spec.id.into(), shell);
        Ok(Opened::Snapshot(snapshot))
    }

    pub fn snapshot(&self, id: &str) -> Option<TerminalSnapshot> {
        self.get(id).map(|shell| shell.snapshot())
    }

    /// The attachment that holds a terminal, or none.
    pub fn holder_of(&self, id: &str) -> Option<String> {
        self.get(id).map(|shell| shell.surface.clone())
    }

    /// The shell open under an id now, as a view's writes reach it.
    pub fn view_input(&self, id: &str) -> Option<ViewInput> {
        self.get(id).map(ViewInput)
    }

    /// Writes a line a view typed into the shell it typed it into; a
    /// shell closed since then has ended.
    pub fn write_typed(&self, input: &ViewInput, data: &str) -> Result<Reach, String> {
        let current = self
            .get(&input.0.id)
            .is_some_and(|shell| Arc::ptr_eq(&shell, &input.0));
        if !current || !input.0.running() {
            return Ok(Reach::Exited);
        }
        input.0.write(data.as_bytes()).map_err(|e| e.to_string())?;
        Ok(Reach::Ok)
    }

    /// Streams one terminal: its snapshot, then every frame the stream is
    /// handed until the terminal is closed, with no output between the two
    /// lost or sent twice.
    pub fn attach(&self, id: &str) -> Option<(TerminalSnapshot, Arc<Stream>)> {
        let shell = self.get(id)?;
        let stream = Arc::new(Stream::default());
        let mut state = locked(&shell.state);
        let snapshot = shell.snapshot_of(&state);
        state.streams.push(stream.clone());
        Some((snapshot, stream))
    }

    /// A stream that ended lets go of its terminal.
    pub fn detach(&self, id: &str, stream: &Arc<Stream>) {
        if let Some(shell) = self.get(id) {
            locked(&shell.state)
                .streams
                .retain(|held| !Arc::ptr_eq(held, stream));
        }
    }

    pub fn write(&self, id: &str, data: &str) -> Result<Reach, String> {
        let Some(shell) = self.get(id) else {
            return Ok(Reach::Missing);
        };
        if !shell.running() {
            return Ok(Reach::Exited);
        }
        shell.write(data.as_bytes()).map_err(|e| e.to_string())?;
        Ok(Reach::Ok)
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<Reach, String> {
        let Some(shell) = self.get(id) else {
            return Ok(Reach::Missing);
        };
        if !shell.running() {
            return Ok(Reach::Exited);
        }
        if let Some(master) = locked(&shell.master).as_ref() {
            master.resize(size(cols, rows)).map_err(|e| e.to_string())?;
        }
        Ok(Reach::Ok)
    }

    /// Kills the shell and its children and forgets the scrollback; its
    /// streams end. False when there is no such terminal.
    pub fn close(&self, id: &str) -> bool {
        let Some(shell) = locked(&self.held).remove(id) else {
            return false;
        };
        let streams = std::mem::take(&mut locked(&shell.state).streams);
        for stream in streams {
            stream.close();
        }
        if shell.running() {
            let _ = locked(&shell.killer).kill();
        }
        shell.release();
        true
    }

    /// Ends every terminal an attachment held.
    pub fn close_for(&self, surface: &str) {
        for id in self.ids_where(|shell| shell.surface == surface) {
            self.close(&id);
        }
    }

    /// Ends every terminal opened for an app.
    pub fn close_app(&self, app: &str) {
        for id in self.ids_where(|shell| shell.app.as_deref() == Some(app)) {
            self.close(&id);
        }
    }

    fn ids_where(&self, keep: impl Fn(&Shell) -> bool) -> Vec<String> {
        locked(&self.held)
            .values()
            .filter(|shell| keep(shell))
            .map(|shell| shell.id.clone())
            .collect()
    }

    /// Ends every terminal and returns once each running shell has exited,
    /// so the process that holds the terminals outlives none of them.
    pub async fn close_all(&self) {
        let shells: Vec<Arc<Shell>> = locked(&self.held).values().cloned().collect();
        for shell in &shells {
            self.close(&shell.id);
        }
        for shell in shells {
            let mut ended = shell.ended.subscribe();
            let _ = ended.wait_for(|ended| *ended).await;
        }
    }
}

/// Reads a pseudo-terminal's output until it closes.
fn read_all(mut reader: Box<dyn Read + Send>, chunks: mpsc::UnboundedSender<Vec<u8>>) {
    let mut buffer = [0u8; 16 * 1024];
    loop {
        match reader.read(&mut buffer) {
            Ok(0) | Err(_) => return,
            Ok(read) => {
                if chunks.send(buffer[..read].to_vec()).is_err() {
                    return;
                }
            }
        }
    }
}

/// Whether the first output of a shell may pass: on Windows, ConPTY asks
/// for the cursor's position first and draws nothing until it has the
/// answer, so the question is answered here and leaves the output; false
/// while the bytes read so far may still be that question.
#[cfg(windows)]
fn start(shell: &Shell, carry: &mut Vec<u8>) -> bool {
    if carry.len() < CURSOR_QUERY.len() && CURSOR_QUERY.starts_with(carry) {
        return false;
    }
    if carry.starts_with(CURSOR_QUERY) {
        carry.drain(..CURSOR_QUERY.len());
        let _ = shell.write(CURSOR_AT_START);
    }
    true
}

#[cfg(not(windows))]
fn start(_: &Shell, _: &mut Vec<u8>) -> bool {
    true
}

/// One shell's output and exit: what it writes accrues and is flushed as
/// one frame per `FLUSH`; once it exits, the output still on its way
/// drains, under `DRAIN`, before the exit frame.
async fn pump(
    shell: Arc<Shell>,
    mut read: mpsc::UnboundedReceiver<Vec<u8>>,
    mut exited: oneshot::Receiver<u32>,
) {
    let mut carry = Vec::new();
    let mut flush_at: Option<Instant> = None;
    let mut exit: Option<(u32, Instant)> = None;
    let mut reading = true;
    let mut started = false;
    loop {
        if !reading && let Some((code, _)) = exit {
            shell.exited(code);
            return;
        }
        let drained = exit.map(|(_, by)| by);
        tokio::select! {
            chunk = read.recv(), if reading => match chunk {
                Some(bytes) => {
                    carry.extend_from_slice(&bytes);
                    if !started && !start(&shell, &mut carry) {
                        continue;
                    }
                    started = true;
                    let text = decode(&mut carry);
                    if !text.is_empty() {
                        locked(&shell.state).pending.push_str(&text);
                        flush_at.get_or_insert_with(|| Instant::now() + FLUSH);
                    }
                }
                None => reading = false,
            },
            () = tokio::time::sleep_until(flush_at.unwrap_or_else(Instant::now)), if flush_at.is_some() => {
                flush_at = None;
                shell.flush();
            }
            code = &mut exited, if exit.is_none() => {
                exit = Some((code.unwrap_or(1), Instant::now() + DRAIN));
                shell.release();
            }
            () = tokio::time::sleep_until(drained.unwrap_or_else(Instant::now)), if drained.is_some() => {
                reading = false;
            }
        }
    }
}
