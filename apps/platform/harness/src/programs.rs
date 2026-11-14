//! Programs: the JavaScript an agent runs through `exec`, one cell per
//! program, each in an isolate of its own. A cell reaches nothing but what
//! it is given: the tools its agent may call, each call made through the
//! dispatcher under the `exec` call that started the cell, `args`, and
//! `text`, `picture`, `store` and `load`. Calls that neither change
//! anything nor reach out run together; the others run in the order the
//! code made them.
//!
//! A cell outlives its turn. A call it makes while no turn of its session
//! runs waits for the next turn and runs under it. It stops at its end, at
//! a stop, at its limits, and when its session is deleted or the daemon
//! stops; after a crash the next boot records it lost. A cell has the
//! memory the JS host gives every isolate, ten minutes, 200 calls and 1 MB
//! of output, and four run in a session at once. Its clock stands still
//! while a card of its calls waits for the person.

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::{Duration, Instant};

use futures_util::FutureExt;
use futures_util::future::{BoxFuture, Shared, join_all};
use ports::cells::{CellAnswer, CellEvent, CellHandler, CellRequest};
use ports::contract::asset::{AssetOwner, AssetOwnerKind};
use ports::contract::events::PlatformEvent;
use ports::contract::principal::{Origin, PrincipalRef};
use ports::contract::session::{CellOutcome, Content, EntryBody};
use ports::sessions::AppendOptions;
use ports::{CancellationToken, LogLevel};
use serde_json::{Map, Value};
use tokio::sync::watch;
use tokio::task::JoinHandle;
use toolkit::files::atomic_write;
use toolkit::js;

use crate::Harness;
use crate::dispatch::{CallSession, Invocation, Settled, ToolRun};
use crate::tools::{Tool, number_text};

const WALL: Duration = Duration::from_secs(10 * 60);
const MAX_CALLS: u32 = 200;
const MAX_OUTPUT: usize = 1024 * 1024;
const PER_SESSION: usize = 4;
const STORE_BYTES: usize = 1024 * 1024;
/// How much of a program's output its end record keeps.
const TAIL_CHARS: usize = 2_000;
/// How often a waiting answer looks at the cell's clock.
const TICK: Duration = Duration::from_millis(250);
/// What a program that does not parse is told beside the error, by the first
/// tool the agent holds that runs Python, so that a model that wrote Python
/// learns where Python runs.
const NOT_PYTHON: [(&str, &str); 2] = [
    (
        "python",
        "\nexec runs JavaScript. To run Python, use python.",
    ),
    ("bash", "\nexec runs JavaScript. To run Python, use bash."),
];

/// The tools a program never calls: itself, its collection, the question
/// to the person, the typed end and the bridge, whose tools a program
/// calls by name.
pub const NOT_FROM_PROGRAMS: [&str; 6] = [
    "exec",
    "exec_wait",
    "ask",
    "finish",
    "tool_search",
    "tool_call",
];

enum Piece {
    Text(String),
    Asset {
        asset: String,
        media_type: String,
        name: Option<String>,
    },
}

type Settling = Shared<BoxFuture<'static, ()>>;

#[derive(Default)]
struct CellState {
    pieces: Vec<Piece>,
    /// The end of the text pieces joined by lines, `TAIL_CHARS` at most;
    /// none before the first.
    tail: Option<String>,
    size: usize,
    /// How many pieces an answer has carried.
    read: usize,
    outcome: Option<CellOutcome>,
    error: Option<String>,
    calls: u32,
    /// How many of its calls wait on their consent now.
    cards: u32,
    /// Whether the cell ran past an answer and its start is recorded.
    yielded: bool,
    /// The calls in flight, and the latest call that changes something or
    /// reaches out, which later calls wait for.
    running: Vec<Settling>,
    last_writer: Option<Settling>,
}

/// One program.
pub struct Cell {
    pub id: u64,
    session: String,
    authority_session: String,
    app: String,
    /// The `exec` call that started the cell.
    call_id: String,
    turn: String,
    /// Ends every call the cell has in flight.
    controller: CancellationToken,
    stopped: AtomicBool,
    tools: HashMap<String, Arc<Tool>>,
    since: Instant,
    state: Mutex<CellState>,
    changed: watch::Sender<u64>,
    handle: Mutex<Option<Box<dyn ports::cells::Cell>>>,
    wall: Mutex<Option<JoinHandle<()>>>,
}

impl Cell {
    fn state(&self) -> MutexGuard<'_, CellState> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn wake(&self) {
        self.changed.send_modify(|v| *v += 1);
    }

    pub fn running(&self) -> bool {
        self.state().outcome.is_none()
    }
}

/// The cells the daemon holds, by session, and the highest cell number
/// each session used.
#[derive(Default)]
pub struct Programs {
    by_session: Mutex<HashMap<String, BTreeMap<u64, Arc<Cell>>>>,
    counters: Mutex<HashMap<String, u64>>,
}

impl Programs {
    fn sessions(&self) -> MutexGuard<'_, HashMap<String, BTreeMap<u64, Arc<Cell>>>> {
        self.by_session.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn cells(&self) -> Vec<Arc<Cell>> {
        self.sessions()
            .values()
            .flat_map(|cells| cells.values().cloned())
            .collect()
    }
}

/// The text of a result: its text parts, a line each.
fn text_of(content: &[Content]) -> String {
    content
        .iter()
        .filter_map(|c| match c {
            Content::Text { text } => Some(text.as_str()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// What a program reads of a call: its text, the structured object of a
/// typed result with its fields beside it, and the assets and the links it
/// carries; a failed call rejects with its words.
fn value_of(name: &str, settled: Settled) -> Result<Value, String> {
    let text = text_of(&settled.content);
    if settled.is_error {
        return Err(if text.is_empty() {
            format!("{name} failed")
        } else {
            text
        });
    }
    let mut value = settled.structured.clone().unwrap_or_default().0;
    let shown = match (&settled.structured, text.is_empty()) {
        (Some(structured), true) => js::stringify(&Value::Object(structured.0.clone())),
        _ => text,
    };
    value.insert("text".into(), Value::String(shown));
    if let Some(structured) = settled.structured {
        value.insert("structured".into(), Value::Object(structured.0));
    }
    let assets: Vec<Value> = settled
        .content
        .iter()
        .filter_map(|c| match c {
            Content::Asset {
                asset,
                media_type,
                name,
            } => {
                let mut part = Map::new();
                part.insert("id".into(), Value::String(asset.clone()));
                part.insert("mediaType".into(), Value::String(media_type.clone()));
                if let Some(name) = name {
                    part.insert("name".into(), Value::String(name.clone()));
                }
                Some(Value::Object(part))
            }
            _ => None,
        })
        .collect();
    value.insert("assets".into(), Value::Array(assets));
    let links: Vec<Value> = settled
        .content
        .iter()
        .filter_map(|c| match c {
            Content::ResourceLink { uri, name } => {
                let mut part = Map::new();
                part.insert("uri".into(), Value::String(uri.clone()));
                if let Some(name) = name {
                    part.insert("name".into(), Value::String(name.clone()));
                }
                Some(Value::Object(part))
            }
            _ => None,
        })
        .collect();
    value.insert("links".into(), Value::Array(links));
    Ok(Value::Object(value))
}

/// Seconds, as an answer writes them.
fn seconds(elapsed: Duration) -> String {
    format!("{:.1} s", elapsed.as_secs_f64())
}

/// A text cut to `max` characters: its head and its tail, with a line
/// that says how much was left out.
fn clip(text: &str, max: usize) -> String {
    let length = js::length(text);
    if length <= max {
        return text.to_string();
    }
    let half = max / 2;
    format!(
        "{}\n[{} characters left out]\n{}",
        js::slice(text, 0, half),
        length - max,
        js::slice_last(text, half)
    )
}

/// The link between a running program and the harness.
struct Link {
    harness: Weak<Harness>,
    cell: Weak<Cell>,
}

impl CellHandler for Link {
    fn request(&self, request: CellRequest) -> CellAnswer {
        let (Some(harness), Some(cell)) = (self.harness.upgrade(), self.cell.upgrade()) else {
            return Box::pin(async { Err("the program ended".to_string()) });
        };
        match request {
            CellRequest::Call { name, input } => harness.program_call(&cell, name, input),
            CellRequest::Store { key, value } => Box::pin(async move {
                harness.keep(&cell.session, &key, value)?;
                Ok(Value::Null)
            }),
            CellRequest::Load { key } => Box::pin(async move {
                Ok(harness
                    .stored(&cell.session)
                    .remove(&key)
                    .unwrap_or(Value::Null))
            }),
        }
    }

    fn told(&self, event: CellEvent) {
        let (Some(harness), Some(cell)) = (self.harness.upgrade(), self.cell.upgrade()) else {
            return;
        };
        match event {
            CellEvent::Text(text) => harness.add_piece(&cell, Piece::Text(text)),
            CellEvent::Picture(asset) => {
                let owner = AssetOwner {
                    kind: AssetOwnerKind::Session,
                    id: cell.session.clone(),
                };
                let outlet = &harness.ports.outlet;
                let held = outlet.asset(&asset).filter(|_| outlet.held(&asset, &owner));
                let piece = match held {
                    Some(held) => Piece::Asset {
                        name: held
                            .references
                            .iter()
                            .find(|r| r.owner == owner)
                            .and_then(|r| r.name.clone()),
                        asset: held.id,
                        media_type: held.media_type,
                    },
                    None => Piece::Text(format!("[{asset} is not a picture of this conversation]")),
                };
                harness.add_piece(&cell, piece);
            }
            CellEvent::Ended { failed } => {
                let outcome = if failed.is_some() {
                    CellOutcome::Failed
                } else {
                    CellOutcome::Finished
                };
                harness.end_program(&cell, outcome, failed);
            }
        }
    }
}

impl Harness {
    fn program_store(&self, session: &str) -> PathBuf {
        self.config
            .data_root
            .join("programs")
            .join(format!("{session}.json"))
    }

    fn stored(&self, session: &str) -> Map<String, Value> {
        std::fs::read_to_string(self.program_store(session))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    fn keep(&self, session: &str, key: &str, value: Value) -> Result<(), String> {
        let mut values = self.stored(session);
        values.insert(key.to_string(), value);
        let text = js::stringify(&Value::Object(values));
        if text.len() > STORE_BYTES {
            return Err("refused: a conversation's stored values hold 1 MB at most".into());
        }
        let file = self.program_store(session);
        if let Some(dir) = file.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        atomic_write(&file, text.as_bytes()).map_err(|e| e.to_string())
    }

    fn append_cell(&self, session: &str, body: EntryBody) -> Result<(), String> {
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

    /// The cells of a session that run now.
    fn programs_running(&self, session: &str) -> usize {
        self.programs
            .sessions()
            .get(session)
            .map_or(0, |cells| cells.values().filter(|c| c.running()).count())
    }

    /// The next cell number of a session: one past the highest its log
    /// holds, read once.
    fn next_cell(&self, session: &str) -> u64 {
        let held = self
            .programs
            .counters
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(session)
            .copied();
        let last = held.unwrap_or_else(|| {
            self.ports
                .sessions
                .open(session)
                .ok()
                .flatten()
                .map(|state| {
                    state
                        .entries
                        .iter()
                        .filter_map(|e| match &e.body {
                            EntryBody::CellStarted { cell, .. }
                            | EntryBody::CellEnded { cell, .. } => Some(*cell),
                            _ => None,
                        })
                        .max()
                        .unwrap_or(0)
                })
                .unwrap_or(0)
        });
        let next = last + 1;
        self.programs
            .counters
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(session.to_string(), next);
        next
    }

    /// Starts a program for one `exec` call with the value it reads as
    /// `args`; refuses in words when the session runs as many as it may.
    pub(crate) async fn start_program(
        &self,
        run: &ToolRun,
        code: &str,
        args: Value,
        own: &[Arc<Tool>],
        names: Vec<String>,
    ) -> Result<Arc<Cell>, String> {
        let session = run.session.clone();
        // From the count to the cell's registration nothing waits, so
        // programs started together cannot pass the limit.
        if self.programs_running(&session) >= PER_SESSION {
            return Err(format!(
                "refused: {PER_SESSION} programs already run in this conversation; collect one with exec_wait, or stop one"
            ));
        }
        let id = self.next_cell(&session);
        let cell = Arc::new(Cell {
            id,
            session: session.clone(),
            authority_session: run.authority_session.clone(),
            app: run.app.clone(),
            call_id: run.call.clone(),
            turn: run.turn.clone(),
            controller: CancellationToken::new(),
            stopped: AtomicBool::new(false),
            tools: own
                .iter()
                .map(|t| (t.name().to_string(), t.clone()))
                .collect(),
            since: Instant::now(),
            state: Mutex::new(CellState::default()),
            changed: watch::channel(0).0,
            handle: Mutex::new(None),
            wall: Mutex::new(None),
        });
        self.programs
            .sessions()
            .entry(session)
            .or_default()
            .insert(id, cell.clone());
        let harness = self.me.clone();
        let timed = Arc::downgrade(&cell);
        *cell.wall.lock().unwrap_or_else(|e| e.into_inner()) = Some(tokio::spawn(async move {
            tokio::time::sleep(WALL).await;
            if let (Some(harness), Some(cell)) = (harness.upgrade(), timed.upgrade()) {
                harness.end_program(
                    &cell,
                    CellOutcome::Failed,
                    Some("the program ran for ten minutes, the most one program runs".into()),
                );
            }
        }));
        let link = Arc::new(Link {
            harness: self.me.clone(),
            cell: Arc::downgrade(&cell),
        });
        match self.ports.cells.start(code, args, names, link).await {
            Ok(handle) => {
                if cell.running() {
                    *cell.handle.lock().unwrap_or_else(|e| e.into_inner()) = Some(handle);
                } else {
                    handle.stop();
                }
            }
            Err(e) => self.end_program(&cell, CellOutcome::Failed, Some(e)),
        }
        Ok(cell)
    }

    fn add_piece(&self, cell: &Arc<Cell>, piece: Piece) {
        let tail = {
            let mut state = cell.state();
            if state.outcome.is_some() {
                return;
            }
            let size = match &piece {
                Piece::Text(text) => js::length(text) + 1,
                Piece::Asset { .. } => 64,
            };
            if state.size + size > MAX_OUTPUT {
                drop(state);
                self.end_program(
                    cell,
                    CellOutcome::Failed,
                    Some("the program wrote more than 1 MB of output".into()),
                );
                return;
            }
            state.size += size;
            if let Piece::Text(text) = &piece {
                let joined = match state.tail.take() {
                    Some(tail) => format!("{tail}\n{text}"),
                    None => text.clone(),
                };
                state.tail = Some(if js::length(&joined) > TAIL_CHARS {
                    js::slice_last(&joined, TAIL_CHARS)
                } else {
                    joined
                });
            }
            state.pieces.push(piece);
            state.tail.clone().unwrap_or_default()
        };
        self.ports.outlet.emit(PlatformEvent::RunOutput {
            session: cell.session.clone(),
            call_id: cell.call_id.clone(),
            output: tail,
        });
    }

    /// One tool call of a cell, through the dispatcher under its `exec`
    /// call, in the turn of its session that runs now or runs next. It is
    /// ordered when it is taken, so calls that change something run in
    /// the order the program made them.
    fn program_call(self: Arc<Self>, cell: &Arc<Cell>, name: String, input: Value) -> CellAnswer {
        let refused = |words: String| -> CellAnswer { Box::pin(async move { Err(words) }) };
        {
            let mut state = cell.state();
            if state.calls >= MAX_CALLS {
                return refused(format!(
                    "refused: a program makes {MAX_CALLS} calls at most"
                ));
            }
            state.calls += 1;
        }
        if NOT_FROM_PROGRAMS.contains(&name.as_str()) {
            return refused(format!(
                "refused: a program cannot call {name}; it calls a tool by its own name, as tools[\"<name>\"]"
            ));
        }
        let args = match input {
            Value::Object(map) => map,
            _ => Map::new(),
        };
        let held_cell = cell.clone();
        let harness = self.clone();
        let invocation_in = move |turn: String| -> Result<Invocation, String> {
            Ok(Invocation {
                id: harness.call_id(&held_cell.session)?,
                under: Some(held_cell.call_id.clone()),
                app: held_cell.app.clone(),
                caller: held_cell.app.clone(),
                chain: vec![PrincipalRef::App {
                    id: held_cell.app.clone(),
                }],
                depth: 1,
                origin: Origin::Agent,
                session: Some(CallSession {
                    id: held_cell.session.clone(),
                    turn,
                    authority_session: held_cell.authority_session.clone(),
                }),
                signal: held_cell.controller.clone(),
                activation: None,
                pressed: false,
                given: None,
                opened_path: None,
                on_hold: {
                    let held = Arc::downgrade(&held_cell);
                    Some(Arc::new(move |on: bool| {
                        if let Some(cell) = held.upgrade() {
                            let mut state = cell.state();
                            if on {
                                state.cards += 1;
                            } else {
                                state.cards = state.cards.saturating_sub(1);
                            }
                        }
                    }))
                },
            })
        };
        let found = match cell.tools.get(&name) {
            Some(own) => Ok(own.clone()),
            None => match invocation_in(cell.turn.clone()) {
                Ok(invocation) => self.resolve(&invocation, &name),
                Err(words) => return refused(words),
            },
        };
        let writer = found.as_ref().map_or(true, |t| t.mutating || t.outbound);
        let before: BoxFuture<'static, ()> = {
            let state = cell.state();
            if writer {
                join_all(state.running.clone()).map(|_| ()).boxed()
            } else {
                match state.last_writer.clone() {
                    Some(last) => last.boxed(),
                    None => async {}.boxed(),
                }
            }
        };
        let harness = self.clone();
        let session = cell.session.clone();
        let signal = cell.controller.clone();
        let work = async move {
            before.await;
            let Some(scope) = harness.turn_of(&session, &signal).await else {
                return Err("stopped".to_string());
            };
            let invocation = invocation_in(scope.turn.clone())?;
            let text = js::stringify(&Value::Object(args.clone()));
            let settled = match found {
                Ok(tool) => harness.call(&invocation, tool, args, &text, None).await,
                Err(refusal) => harness.refuse_call(&invocation, &name, &text, refusal),
            };
            value_of(&name, settled)
        }
        .boxed()
        .shared();
        let settled: Settling = work.clone().map(|_| ()).boxed().shared();
        {
            let mut state = cell.state();
            state.running.retain(|r| r.peek().is_none());
            state.running.push(settled.clone());
            if writer {
                state.last_writer = Some(settled);
            }
        }
        Box::pin(work)
    }

    /// Ends a cell once: its calls are cancelled, its isolate stops, and
    /// its end is recorded with the tail of its output. A record that
    /// cannot be written, such as on a full disk, is logged; the cell ends
    /// all the same.
    fn end_program(&self, cell: &Arc<Cell>, outcome: CellOutcome, error: Option<String>) {
        let (outcome, error, tail) = {
            let mut state = cell.state();
            if state.outcome.is_some() {
                return;
            }
            let stopped = cell.stopped.load(Ordering::SeqCst);
            let outcome = if stopped && outcome == CellOutcome::Failed {
                CellOutcome::Stopped
            } else {
                outcome
            };
            state.outcome = Some(outcome);
            if let Some(error) = error
                && !(stopped && state.error.is_some())
            {
                state.error = Some(error);
            }
            (
                outcome,
                state.error.clone(),
                state.tail.clone().unwrap_or_default(),
            )
        };
        if let Some(wall) = cell.wall.lock().unwrap_or_else(|e| e.into_inner()).take() {
            wall.abort();
        }
        cell.controller.cancel();
        if let Some(handle) = cell.handle.lock().unwrap_or_else(|e| e.into_inner()).take() {
            handle.stop();
        }
        if let Err(e) = self.append_cell(
            &cell.session,
            EntryBody::CellEnded {
                cell: cell.id,
                call_id: cell.call_id.clone(),
                outcome,
                error,
                output: tail,
            },
        ) {
            self.log(
                "program",
                LogLevel::Error,
                &format!(
                    "{}: the end of program {} was not recorded: {e}",
                    cell.session, cell.id
                ),
            );
        }
        cell.wake();
    }

    /// Stops a cell with the words its answer gives.
    pub(crate) fn stop_program(&self, cell: &Arc<Cell>, why: &str) {
        if !cell.running() {
            return;
        }
        cell.stopped.store(true, Ordering::SeqCst);
        cell.state().error = Some(why.to_string());
        self.end_program(cell, CellOutcome::Stopped, Some(why.to_string()));
    }

    /// A cell of a session, while the daemon holds it.
    pub(crate) fn program_of(&self, session: &str, id: u64) -> Option<Arc<Cell>> {
        self.programs
            .sessions()
            .get(session)
            .and_then(|cells| cells.get(&id))
            .cloned()
    }

    /// Waits for a cell's end, at most `yield_for` of time during which no
    /// card of its calls is open, and answers what it wrote since the last
    /// answer. A cell that runs on past its first answer is recorded as
    /// started.
    pub(crate) async fn answer_program(
        &self,
        cell: &Arc<Cell>,
        yield_for: Duration,
        max_output: usize,
        signal: &CancellationToken,
    ) -> Vec<Content> {
        let mut changed = cell.changed.subscribe();
        let mut waited = Duration::ZERO;
        let mut last = Instant::now();
        while cell.running() && waited < yield_for && !signal.is_cancelled() {
            tokio::select! {
                () = tokio::time::sleep(TICK) => {}
                _ = changed.changed() => {}
                () = signal.cancelled() => {}
            }
            let now = Instant::now();
            if cell.state().cards == 0 {
                waited += now - last;
            }
            last = now;
        }
        let record = {
            let mut state = cell.state();
            let first = state.outcome.is_none() && !state.yielded;
            if first {
                state.yielded = true;
            }
            first
        };
        if record
            && let Err(e) = self.append_cell(
                &cell.session,
                EntryBody::CellStarted {
                    cell: cell.id,
                    call_id: cell.call_id.clone(),
                    turn: cell.turn.clone(),
                },
            )
        {
            self.log(
                "program",
                LogLevel::Error,
                &format!(
                    "{}: the start of program {} was not recorded: {e}",
                    cell.session, cell.id
                ),
            );
        }
        let state = cell.state();
        let took = seconds(cell.since.elapsed());
        let fresh = &state.pieces[state.read..];
        let head = match state.outcome {
            None => format!(
                "Program running as cell {}, {took} so far; collect it with exec_wait.",
                cell.id
            ),
            Some(CellOutcome::Finished) => format!(
                "Program finished in {took}.{}",
                if state.pieces.is_empty() {
                    " It wrote nothing."
                } else {
                    ""
                }
            ),
            Some(CellOutcome::Stopped) => format!(
                "Program stopped after {took}: {}.",
                state.error.as_deref().unwrap_or("stopped")
            ),
            Some(_) => {
                let error = state.error.as_deref().unwrap_or("it failed");
                let hint = NOT_PYTHON
                    .iter()
                    .find(|(tool, _)| {
                        error.starts_with("SyntaxError") && cell.tools.contains_key(*tool)
                    })
                    .map_or("", |(_, words)| words);
                format!("Program failed after {took}: {error}.{hint}")
            }
        };
        let text = clip(
            &fresh
                .iter()
                .filter_map(|p| match p {
                    Piece::Text(text) => Some(text.as_str()),
                    Piece::Asset { .. } => None,
                })
                .collect::<Vec<_>>()
                .join("\n"),
            max_output,
        );
        let mut content = vec![Content::Text {
            text: if text.is_empty() {
                head
            } else {
                format!("{head}\n{text}")
            },
        }];
        content.extend(fresh.iter().filter_map(|p| match p {
            Piece::Asset {
                asset,
                media_type,
                name,
            } => Some(Content::Asset {
                asset: asset.clone(),
                media_type: media_type.clone(),
                name: name.clone(),
            }),
            Piece::Text(_) => None,
        }));
        let read = state.pieces.len();
        let ended = state.outcome.is_some();
        drop(state);
        cell.state().read = read;
        // An answer that reports the end lets go of the cell; a later
        // question reads its end from the log.
        if ended {
            let mut sessions = self.programs.sessions();
            if let Some(cells) = sessions.get_mut(&cell.session) {
                cells.remove(&cell.id);
                if cells.is_empty() {
                    sessions.remove(&cell.session);
                }
            }
        }
        content
    }

    /// How a cell the daemon no longer holds ended, from its session's log.
    pub(crate) fn program_ended(&self, session: &str, id: u64) -> Option<String> {
        let entries = self.ports.sessions.open(session).ok().flatten()?.entries;
        entries.iter().rev().find_map(|e| match &e.body {
            EntryBody::CellEnded {
                cell,
                outcome,
                error,
                output,
                ..
            } if *cell == id => {
                let how = match outcome {
                    CellOutcome::Finished => "finished".to_string(),
                    CellOutcome::Lost => "was lost when Hearthscale stopped".to_string(),
                    other => {
                        let word = match other {
                            CellOutcome::Stopped => "stopped",
                            _ => "failed",
                        };
                        match error {
                            Some(error) => format!("{word}: {error}"),
                            None => word.to_string(),
                        }
                    }
                };
                Some(format!(
                    "Program {} {how}. Its last output:\n{output}",
                    number_text(id as f64)
                ))
            }
            _ => None,
        })
    }

    /// Stops every cell of a session; answers how many ran.
    pub fn stop_programs(&self, session: &str, why: &str) -> usize {
        let running: Vec<Arc<Cell>> = self
            .programs
            .sessions()
            .get(session)
            .map(|cells| cells.values().filter(|c| c.running()).cloned().collect())
            .unwrap_or_default();
        for cell in &running {
            self.stop_program(cell, why);
        }
        running.len()
    }

    /// Stops one program from its row; false when no such program runs.
    pub fn stop_program_row(&self, session: &str, id: u64) -> bool {
        match self.program_of(session, id).filter(|c| c.running()) {
            Some(cell) => {
                self.stop_program(&cell, "stopped by the person");
                true
            }
            None => false,
        }
    }

    /// A deleted session's cells stop and its stored values go.
    pub(crate) fn forget_programs(&self, session: &str) {
        self.stop_programs(session, "the conversation was deleted");
        self.programs.sessions().remove(session);
        self.programs
            .counters
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(session);
        let _ = std::fs::remove_file(self.program_store(session));
    }

    /// Stops every running cell of an app's conversations.
    pub fn stop_app_programs(&self, app: &str, why: &str) {
        for cell in self.programs.cells() {
            if cell.app == app && cell.running() {
                self.stop_program(&cell, why);
            }
        }
    }

    pub fn stop_all_programs(&self) {
        for cell in self.programs.cells() {
            if cell.running() {
                self.stop_program(&cell, "Hearthscale stopped");
            }
        }
    }

    /// Records every cell the log shows running as lost: the daemon that
    /// ran it ended without stopping it. Nothing runs it again.
    pub(crate) fn recover_programs(&self) -> Result<(), String> {
        for (session, cells) in self.ports.sessions.running_cells()? {
            for running in cells {
                self.append_cell(
                    &session,
                    EntryBody::CellEnded {
                        cell: running.cell,
                        call_id: running.call_id,
                        outcome: CellOutcome::Lost,
                        error: None,
                        output: String::new(),
                    },
                )?;
            }
        }
        Ok(())
    }
}
