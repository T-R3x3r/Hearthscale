//! One isolate: a `deno_core` runtime on a thread of its own with its own
//! event loop. Its ops post a message of its channel, wait for the answer
//! to a request it posted, block on the answer to a request (which the
//! worker's reader hands straight to the waiting op), print a line, read
//! what it was opened with, end it in words, and compute what touches
//! neither a file nor the network; a server's isolate also loads its
//! modules through the daemon (`modules`). Its heap is capped when it is
//! made, and the array buffers its code makes, which live outside the
//! heap, have a cap of the same size, its `Cap`: an op writes the bytes the
//! code keeps into such a buffer. Past either cap it ends.
//! The daemon ends the code it runs at a moment through `interrupt`, which
//! reaches only code that runs then, never a later run.

use std::alloc::Layout;
use std::cell::RefCell;
use std::collections::HashMap;
use std::ffi::c_void;
use std::rc::Rc;
use std::sync::atomic::{AtomicU32, AtomicUsize, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex};
use std::task::Poll;

use deno_core::{
    JsRuntime, ModuleLoadOptions, ModuleLoadReferrer, ModuleLoadResponse, ModuleLoader,
    ModuleResolveResponse, ModuleSource, ModuleSourceCode, ModuleSpecifier, ModuleType, OpState,
    PollEventLoopOptions, ResolutionKind, RuntimeOptions, extension, op2, v8,
};
use deno_error::JsErrorBox;
use jshost::wire::{self, Kind, Open, What};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use sysinfo::{MemoryRefreshKind, RefreshKind, System};
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};
use tokio::sync::oneshot;
use toolkit::locked;

use crate::{compute, modules};

const COMMON: &str = include_str!("../js/common.js");
const WEB: &str = include_str!("../js/web.js");
const BACKEND: &str = include_str!("../js/backend.js");
const PROGRAM: &str = include_str!("../js/program.js");
const NODE: &str = include_str!("../js/node.js");
const SERVER: &str = include_str!("../js/server.js");

/// The ids of the requests an op blocks on start here, above every id
/// the prelude's own requests reach.
const BLOCKING: u32 = 1 << 31;

/// The requests an op blocks the isolate's thread on: the worker's reader
/// hands each answer straight to its waiter, because the isolate cannot
/// read its own inbox while it waits.
#[derive(Default)]
pub struct Blocked {
    next: AtomicU32,
    waiting: Mutex<HashMap<u32, std::sync::mpsc::Sender<String>>>,
}

impl Blocked {
    fn answer(&self, id: u32, text: String) {
        if let Some(waiter) = locked(&self.waiting).remove(&id) {
            let _ = waiter.send(text);
        }
    }

    /// Fails every request an op waits for.
    fn release(&self) {
        locked(&self.waiting).clear();
    }
}

/// How an isolate's thread reaches the daemon.
#[derive(Clone)]
pub struct Link {
    id: String,
    out: Sender<String>,
    blocked: Arc<Blocked>,
}

/// The daemon's answer to a request.
#[derive(Deserialize)]
struct Settled<T> {
    ok: bool,
    value: Option<T>,
    error: Option<String>,
}

impl Link {
    /// One request to the daemon that blocks this thread until it is
    /// answered; the answer is the channel's `res` message as written.
    fn ask_text(&self, method: &str, params: &str) -> Result<String, String> {
        let id = BLOCKING + self.blocked.next.fetch_add(1, Ordering::Relaxed);
        let (waiter, answer) = std::sync::mpsc::channel();
        locked(&self.blocked.waiting).insert(id, waiter);
        let method = serde_json::Value::String(method.to_string());
        let message = format!(r#"{{"hs":"req","id":{id},"method":{method},"params":{params}}}"#);
        let _ = self.out.send(wire::message(&self.id, &message));
        answer.recv().map_err(|_| "the isolate ended".to_string())
    }

    /// One blocking request whose answer is read as `T`; a refusal fails
    /// in its words.
    pub fn ask<T: DeserializeOwned>(&self, method: &str, params: &str) -> Result<T, String> {
        let text = self.ask_text(method, params)?;
        match serde_json::from_str::<Settled<T>>(&text).map_err(|e| e.to_string())? {
            Settled {
                ok: true,
                value: Some(value),
                ..
            } => Ok(value),
            Settled { error, .. } => {
                Err(error.unwrap_or_else(|| "the core refused the call".into()))
            }
        }
    }
}

/// What an isolate's ops reach.
struct Opened {
    link: Link,
    guard: Arc<Guard>,
    /// A backend's source, which its prelude takes once to run it as a
    /// script; empty for every other kind.
    source: String,
    tools: String,
    args: String,
    /// The requests waiting for their answers, by id.
    answers: HashMap<u32, oneshot::Sender<String>>,
}

#[op2(fast)]
fn op_hs_post(state: &mut OpState, #[string] text: &str) {
    let link = &state.borrow::<Opened>().link;
    let _ = link.out.send(wire::message(&link.id, text));
}

#[op2]
#[string]
async fn op_hs_answer(state: Rc<RefCell<OpState>>, #[smi] id: u32) -> String {
    let (sender, answer) = oneshot::channel();
    state
        .borrow_mut()
        .borrow_mut::<Opened>()
        .answers
        .insert(id, sender);
    answer
        .await
        .unwrap_or_else(|_| r#"{"hs":"res","ok":false,"error":"the isolate ended"}"#.to_string())
}

/// A request to the daemon that blocks until it is answered, for the
/// sync forms of a server's `fs`; the answer as `op_hs_answer` gives it.
#[op2]
#[string]
fn op_hs_sync(
    state: &mut OpState,
    #[string] method: &str,
    #[string] params: &str,
) -> Result<String, JsErrorBox> {
    let link = state.borrow::<Opened>().link.clone();
    link.ask_text(method, params).map_err(JsErrorBox::generic)
}

/// Ends the isolate in these words.
#[op2(fast)]
fn op_hs_exit(state: &mut OpState, #[string] words: String) {
    state.borrow::<Opened>().guard.exit(words);
}

#[op2(fast)]
fn op_hs_print(state: &mut OpState, #[string] text: String, error: bool) {
    let link = &state.borrow::<Opened>().link;
    let _ = link
        .out
        .send(wire::line(&link.id, What::Print { text, error }));
}

#[op2]
#[string]
fn op_hs_source(state: &mut OpState) -> String {
    std::mem::take(&mut state.borrow_mut::<Opened>().source)
}

#[op2]
#[string]
fn op_hs_tools(state: &mut OpState) -> String {
    state.borrow::<Opened>().tools.clone()
}

#[op2]
#[string]
fn op_hs_args(state: &mut OpState) -> String {
    state.borrow::<Opened>().args.clone()
}

extension!(
    hs,
    ops = [
        op_hs_post,
        op_hs_answer,
        op_hs_sync,
        op_hs_exit,
        op_hs_print,
        op_hs_source,
        op_hs_tools,
        op_hs_args,
        compute::op_hs_utf8_length,
        compute::op_hs_utf8_write,
        compute::op_hs_base64_encode,
        compute::op_hs_base64_decode,
        compute::op_hs_atob,
        compute::op_hs_btoa,
        compute::op_hs_hash,
        compute::op_hs_random_fill,
        compute::op_hs_url_parse,
        compute::op_hs_url_set,
        compute::op_hs_form_parse,
        compute::op_hs_form_serialize,
        compute::op_hs_encoding_name,
        compute::op_hs_decoder_new,
        compute::op_hs_decoder_decode,
        compute::op_hs_decoder_drop,
        modules::op_hs_resolve,
        modules::op_hs_module,
    ],
    options = { opened: Opened, modules: Option<Rc<modules::Modules>> },
    state = |state, options| {
        state.put(options.opened);
        state.put(compute::Decoders::default());
        if let Some(modules) = options.modules {
            state.put(modules);
        }
    },
);

/// The one module a backend's or a program's isolate loads, and the empty
/// types-only package a backend's code may name; every other import is
/// refused in words.
struct Package {
    main: ModuleSpecifier,
    backend: bool,
    source: RefCell<Option<String>>,
}

const TYPES: &str = "hearthscale:app";

impl ModuleLoader for Package {
    fn resolve(
        &self,
        specifier: &str,
        _referrer: &str,
        _kind: ResolutionKind,
    ) -> ModuleResolveResponse {
        if specifier == self.main.as_str() {
            return Ok(self.main.clone());
        }
        if specifier == "@hearthscale/app" && self.backend {
            return ModuleSpecifier::parse(TYPES).map_err(JsErrorBox::from_err);
        }
        Err(JsErrorBox::generic(if self.backend {
            format!(
                "backend.js imports \"{specifier}\", which a backend cannot load: hearthscale pack bundles what it imports"
            )
        } else {
            format!(
                "a program imports nothing, and \"{specifier}\" is no exception: it reaches everything through tools"
            )
        }))
    }

    fn load(
        &self,
        specifier: &ModuleSpecifier,
        _referrer: Option<&ModuleLoadReferrer>,
        _options: ModuleLoadOptions,
    ) -> ModuleLoadResponse {
        let code = if *specifier == self.main {
            self.source.borrow_mut().take()
        } else if specifier.as_str() == TYPES {
            Some("export {};".to_string())
        } else {
            None
        };
        ModuleLoadResponse::Sync(
            code.map(|code| {
                ModuleSource::new(
                    ModuleType::JavaScript,
                    ModuleSourceCode::String(code.into()),
                    specifier,
                    None,
                )
            })
            .ok_or_else(|| JsErrorBox::generic(format!("{specifier} is loaded once"))),
        )
    }
}

/// The bytes an isolate's array buffers may hold, and hold now.
struct Budget {
    cap: usize,
    used: AtomicUsize,
}

impl Budget {
    fn take(&self, len: usize) -> bool {
        self.used
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |used| {
                used.checked_add(len).filter(|total| *total <= self.cap)
            })
            .is_ok()
    }
}

fn layout(len: usize) -> Option<Layout> {
    Layout::from_size_align(len, 16).ok()
}

/// One allocation of an array buffer's bytes; null past the budget.
fn allocate_with(budget: &Budget, len: usize, zeroed: bool) -> *mut c_void {
    if len == 0 {
        return std::ptr::NonNull::<u128>::dangling().as_ptr().cast();
    }
    let Some(layout) = layout(len).filter(|_| budget.take(len)) else {
        return std::ptr::null_mut();
    };
    // SAFETY: the layout has a size above zero.
    let data = unsafe {
        if zeroed {
            std::alloc::alloc_zeroed(layout)
        } else {
            std::alloc::alloc(layout)
        }
    };
    if data.is_null() {
        budget.used.fetch_sub(len, Ordering::SeqCst);
    }
    data.cast()
}

unsafe extern "C" fn allocate(budget: &Budget, len: usize) -> *mut c_void {
    allocate_with(budget, len, true)
}

unsafe extern "C" fn allocate_uninitialized(budget: &Budget, len: usize) -> *mut c_void {
    allocate_with(budget, len, false)
}

unsafe extern "C" fn free(budget: &Budget, data: *mut c_void, len: usize) {
    if len == 0 || data.is_null() {
        return;
    }
    if let Some(layout) = layout(len) {
        // SAFETY: V8 frees what `allocate_with` gave it, with its length.
        unsafe { std::alloc::dealloc(data.cast(), layout) };
        budget.used.fetch_sub(len, Ordering::SeqCst);
    }
}

unsafe extern "C" fn drop_budget(budget: *const Budget) {
    // SAFETY: the handle is the `Arc` the allocator was made with.
    drop(unsafe { Arc::from_raw(budget) });
}

static BUDGETED: v8::RustAllocatorVtable<Budget> = v8::RustAllocatorVtable {
    allocate,
    allocate_uninitialized,
    free,
    drop: drop_budget,
};

/// How many equal parts the memory the machine has available when an
/// isolate starts is cut into: its heap grows to one part at most, and
/// its array buffers hold one more.
const SHARE: u64 = 8;

/// The unit a cap is counted in. V8 reserves an isolate's code range at
/// the size of its heap limit, between 64 and 512 MiB, and a reservation
/// that does not fill whole allocation pages ends the process; a whole
/// number of mebibytes fills them.
const MIB: u64 = 1 << 20;

/// The most bytes an isolate's heap holds, and the most its array buffers
/// hold, by the same rule whatever it runs: an eighth each of the memory
/// the machine had available when the isolate started, in whole
/// mebibytes, so one isolate holds at most a quarter of it.
#[derive(Clone, Copy)]
pub struct Cap(usize);

impl Cap {
    /// The cap from the memory this machine has available now.
    pub fn of_machine() -> Result<Cap, String> {
        let system = System::new_with_specifics(
            RefreshKind::nothing().with_memory(MemoryRefreshKind::nothing().with_ram()),
        );
        let available = system.available_memory();
        if available == 0 {
            return Err("the memory this machine has available could not be read".into());
        }
        match available / SHARE / MIB * MIB {
            0 => Err(format!(
                "this machine has {} MB of memory available, too little to start a script",
                available / MIB
            )),
            bytes => Ok(Cap(usize::try_from(bytes).unwrap_or(usize::MAX))),
        }
    }

    fn megabytes(self) -> usize {
        self.0 >> 20
    }

    fn params(self) -> v8::CreateParams {
        v8::CreateParams::default()
            .heap_limits(0, self.0)
            .array_buffer_allocator(capped(self.0))
    }
}

/// An array buffer allocator that holds at most `cap` bytes.
fn capped(cap: usize) -> v8::UniqueRef<v8::Allocator> {
    let budget = Arc::new(Budget {
        cap,
        used: AtomicUsize::new(0),
    });
    // SAFETY: the handle is an `Arc` of the type the vtable reads, and
    // `drop_budget` takes it back.
    unsafe { v8::new_rust_allocator(Arc::into_raw(budget), &BUDGETED) }
}

/// Whether the isolate's code runs now, and whether the daemon, the heap
/// cap or the isolate's own exit ended that run, so an end requested
/// between two runs never reaches the next one.
#[derive(Default)]
pub struct Guard {
    state: Mutex<GuardState>,
}

#[derive(Default)]
struct GuardState {
    running: bool,
    ended: bool,
    over_heap: bool,
    /// The words the isolate's code ended it with.
    exit: Option<String>,
    handle: Option<v8::IsolateHandle>,
}

impl Guard {
    fn held(&self) -> std::sync::MutexGuard<'_, GuardState> {
        locked(&self.state)
    }

    fn attach(&self, handle: v8::IsolateHandle) {
        self.held().handle = Some(handle);
    }

    fn enter(&self) {
        self.held().running = true;
    }

    /// Leaves a run; answers whether it was ended from outside.
    fn leave(&self, isolate: &mut v8::Isolate) -> bool {
        let mut state = self.held();
        state.running = false;
        if state.ended {
            isolate.cancel_terminate_execution();
            state.ended = false;
            return true;
        }
        false
    }

    /// Ends the run in progress, when one is.
    fn end_run(&self) {
        let mut state = self.held();
        if state.running
            && let Some(handle) = &state.handle
        {
            handle.terminate_execution();
            state.ended = true;
        }
    }

    fn heap_reached(&self) {
        let mut state = self.held();
        state.over_heap = true;
        state.ended = true;
        if let Some(handle) = &state.handle {
            handle.terminate_execution();
        }
    }

    fn over_heap(&self) -> bool {
        self.held().over_heap
    }

    /// Ends the isolate in the words of its own code, which runs no
    /// further.
    fn exit(&self, words: String) {
        self.held().exit.get_or_insert(words);
        self.end_run();
    }

    fn exited(&self) -> Option<String> {
        self.held().exit.clone()
    }
}

enum Inbound {
    Message(String),
    /// The answer to a request the prelude made, by its id.
    Answer(u32, String),
    /// The computer's time zone changed, so dates read it again.
    Zone,
    Close,
}

/// What a message of the daemon is, read before it is handed on.
#[derive(Deserialize)]
struct Head {
    hs: String,
    id: Option<u32>,
}

/// An isolate as the worker's reader drives it.
pub struct Isolate {
    inbox: UnboundedSender<Inbound>,
    guard: Arc<Guard>,
    blocked: Arc<Blocked>,
}

impl Isolate {
    /// One message of the daemon: an answer goes to what waits for it,
    /// straight to the op when one blocks on it.
    pub fn deliver(&self, message: String) {
        let inbound = match serde_json::from_str::<Head>(&message) {
            Ok(Head { hs, id: Some(id) }) if hs == "res" => {
                if id >= BLOCKING {
                    self.blocked.answer(id, message);
                    return;
                }
                Inbound::Answer(id, message)
            }
            _ => Inbound::Message(message),
        };
        let _ = self.inbox.send(inbound);
    }

    pub fn interrupt(&self) {
        self.guard.end_run();
    }

    pub fn zone_changed(&self) {
        let _ = self.inbox.send(Inbound::Zone);
    }

    pub fn close(&self) {
        let _ = self.inbox.send(Inbound::Close);
        self.blocked.release();
        self.guard.end_run();
    }
}

pub fn open(id: String, open: Open, out: Sender<String>) -> Isolate {
    let (inbox, inbound) = unbounded_channel();
    let guard = Arc::new(Guard::default());
    let blocked = Arc::new(Blocked::default());
    let link = Link {
        id: id.clone(),
        out: out.clone(),
        blocked: blocked.clone(),
    };
    let held = guard.clone();
    let name = format!("isolate {id}");
    let spawned = std::thread::Builder::new().name(name).spawn({
        let id = id.clone();
        let out = out.clone();
        move || {
            let why = match tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            {
                Ok(runtime) => runtime.block_on(run(link, open, inbound, &held)),
                Err(e) => e.to_string(),
            };
            let _ = out.send(wire::line(&id, What::Ended { why }));
        }
    });
    if let Err(e) = spawned {
        let _ = out.send(wire::line(
            &id,
            What::Ended {
                why: format!("the isolate's thread did not start: {e}"),
            },
        ));
    }
    Isolate {
        inbox,
        guard,
        blocked,
    }
}

fn runtime_for(link: Link, open: Open, cap: Cap, guard: &Arc<Guard>) -> JsRuntime {
    let script = if open.kind == Kind::Backend {
        open.source.clone()
    } else {
        String::new()
    };
    let modules = (open.kind == Kind::Server).then(|| modules::Modules::new(link.clone()));
    let loader: Rc<dyn ModuleLoader> = match (&modules, open.kind) {
        (Some(modules), _) => Rc::new(modules::Loader(modules.clone())),
        (None, kind) => Rc::new(Package {
            main: ModuleSpecifier::parse(if kind == Kind::Backend {
                "hearthscale:backend"
            } else {
                "hearthscale:program"
            })
            .expect("a fixed specifier parses"),
            backend: kind == Kind::Backend,
            source: RefCell::new(Some(open.source)),
        }),
    };
    JsRuntime::new(RuntimeOptions {
        extensions: vec![hs::init(
            Opened {
                link,
                guard: guard.clone(),
                source: script,
                tools: serde_json::to_string(&open.tools).unwrap_or_else(|_| "[]".into()),
                args: open.args.to_string(),
                answers: HashMap::new(),
            },
            modules,
        )],
        module_loader: Some(loader),
        create_params: Some(cap.params()),
        ..Default::default()
    })
}

/// A function of the prelude's entry object.
fn entry(
    js: &mut JsRuntime,
    object: &v8::Global<v8::Value>,
    name: &str,
) -> Option<v8::Global<v8::Function>> {
    deno_core::scope!(scope, js);
    let object = v8::Local::new(scope, object).to_object(scope)?;
    let key = v8::String::new(scope, name)?;
    let value = object.get(scope, key.into())?;
    let function = v8::Local::<v8::Function>::try_from(value).ok()?;
    Some(v8::Global::new(scope, function))
}

fn text_value(js: &mut JsRuntime, text: &str) -> Option<v8::Global<v8::Value>> {
    deno_core::scope!(scope, js);
    let value: v8::Local<v8::Value> = v8::String::new(scope, text)?.into();
    Some(v8::Global::new(scope, value))
}

/// Calls one entry function with one string; answers whether the run was
/// ended from outside.
fn deliver(
    js: &mut JsRuntime,
    guard: &Guard,
    function: &v8::Global<v8::Function>,
    text: &str,
) -> bool {
    let Some(arg) = text_value(js, text) else {
        return false;
    };
    guard.enter();
    drop(js.call_with_args(function, &[arg]));
    guard.leave(js.v8_isolate())
}

/// Hands an answer to the request it answers.
fn answered(js: &mut JsRuntime, id: u32, text: String) {
    let state = js.op_state();
    let waiter = state
        .borrow_mut()
        .borrow_mut::<Opened>()
        .answers
        .remove(&id);
    if let Some(waiter) = waiter {
        let _ = waiter.send(text);
    }
}

/// How one stretch of the event loop ended.
enum Stretch {
    /// Nothing is left to run until a message comes.
    Idle,
    /// The daemon ended a run; the loop has more to do.
    Ended,
    Failed(String),
}

async fn stretch(js: &mut JsRuntime, guard: &Guard) -> Stretch {
    std::future::poll_fn(|cx| {
        guard.enter();
        let polled = js.poll_event_loop(cx, PollEventLoopOptions::default());
        let ended = guard.leave(js.v8_isolate());
        match polled {
            Poll::Pending if ended => Poll::Ready(Stretch::Ended),
            Poll::Pending => Poll::Pending,
            Poll::Ready(_) if ended => Poll::Ready(Stretch::Ended),
            Poll::Ready(Ok(())) => Poll::Ready(Stretch::Idle),
            Poll::Ready(Err(e)) => Poll::Ready(Stretch::Failed(e.to_string())),
        }
    })
    .await
}

const HEAP_WORDS: &str = "the heap cap was reached";

/// The prelude of an isolate of a kind: the parts it is made of, in order.
fn prelude(kind: Kind) -> String {
    let parts: &[&str] = match kind {
        Kind::Backend => &[COMMON, WEB, BACKEND],
        Kind::Program => &[COMMON, PROGRAM],
        Kind::Server => &[COMMON, WEB, NODE, SERVER],
    };
    format!("((core) => {{\n{}\n}})(Deno.core);", parts.join("\n"))
}

async fn run(
    link: Link,
    open: Open,
    mut inbound: UnboundedReceiver<Inbound>,
    guard: &Arc<Guard>,
) -> String {
    let cap = match Cap::of_machine() {
        Ok(cap) => cap,
        Err(why) => return why,
    };
    let kind = open.kind;
    let mut js = runtime_for(link, open, cap, guard);
    guard.attach(js.v8_isolate().thread_safe_handle());
    let near = guard.clone();
    js.add_near_heap_limit_callback(move |current, _initial| {
        near.heap_reached();
        current * 2
    });

    guard.enter();
    let entered = js.execute_script("hearthscale:prelude", prelude(kind));
    guard.leave(js.v8_isolate());
    let object = match entered {
        Ok(object) => object,
        Err(e) => return format!("the prelude failed: {e}"),
    };
    let (Some(receive), Some(failed)) = (
        entry(&mut js, &object, "receive"),
        entry(&mut js, &object, "failed"),
    ) else {
        return "the prelude answered no entry points".into();
    };
    // Called each time the event loop has nothing left to run, so the
    // prelude can end an isolate that a Node process would leave.
    let at_rest = entry(&mut js, &object, "idle");

    let mut idle = false;
    loop {
        if guard.over_heap() {
            return HEAP_WORDS.into();
        }
        if let Some(words) = guard.exited() {
            return words;
        }
        let next = if idle {
            inbound.recv().await
        } else {
            tokio::select! {
                next = inbound.recv() => next,
                ended = stretch(&mut js, guard) => {
                    match ended {
                        Stretch::Idle => {
                            idle = true;
                            if let Some(at_rest) = &at_rest {
                                deliver(&mut js, guard, at_rest, "");
                            }
                        }
                        Stretch::Ended => {}
                        Stretch::Failed(words) => {
                            idle = true;
                            deliver(&mut js, guard, &failed, &words);
                        }
                    }
                    continue;
                }
            }
        };
        match next {
            Some(Inbound::Answer(id, text)) => answered(&mut js, id, text),
            Some(Inbound::Zone) => js
                .v8_isolate()
                .date_time_configuration_change_notification(v8::TimeZoneDetection::Redetect),
            Some(Inbound::Message(text)) => {
                deliver(&mut js, guard, &receive, &text);
            }
            Some(Inbound::Close) | None => return "closed".into(),
        }
        idle = false;
    }
}

/// Runs one isolate under the cap an isolate that starts now gets to a
/// known answer; the exit code says whether it ran.
pub fn probe() -> i32 {
    let cap = match Cap::of_machine() {
        Ok(cap) => cap,
        Err(why) => {
            println!("{why}");
            return 1;
        }
    };
    let mut js = JsRuntime::new(RuntimeOptions {
        create_params: Some(cap.params()),
        ..Default::default()
    });
    let answered = js.execute_script("hearthscale:probe", "6 * 7").ok();
    let right = answered.is_some_and(|value| {
        deno_core::scope!(scope, js);
        v8::Local::new(scope, value).int32_value(scope) == Some(42)
    });
    if right {
        println!(
            "ran; an isolate that starts now holds at most {} MB in its heap and as much in its array buffers",
            cap.megabytes()
        );
        0
    } else {
        println!("the isolate did not answer");
        1
    }
}
