//! One isolate: a `deno_core` runtime on a thread of its own with its own
//! event loop. It gets five ops and nothing else: one to post a message of
//! its channel, one that waits for the answer to a request it posted, one
//! to print a line, and two that read what it was opened with. Its heap is
//! capped when it is made, and its array buffers, which live outside the
//! heap, have a cap of the same size; past either cap it ends. The daemon
//! ends the code it runs at a moment through `interrupt`, which reaches
//! only code that runs then, never a later run.

use std::alloc::Layout;
use std::cell::RefCell;
use std::collections::HashMap;
use std::ffi::c_void;
use std::rc::Rc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex, PoisonError};
use std::task::Poll;

use deno_core::{
    JsRuntime, ModuleLoadOptions, ModuleLoadReferrer, ModuleLoadResponse, ModuleLoader,
    ModuleResolveResponse, ModuleSource, ModuleSourceCode, ModuleSpecifier, ModuleType, OpState,
    PollEventLoopOptions, ResolutionKind, RuntimeOptions, extension, op2, v8,
};
use deno_error::JsErrorBox;
use jshost::wire::{self, Kind, Open, What};
use serde::Deserialize;
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};
use tokio::sync::oneshot;

const COMMON: &str = include_str!("../js/common.js");
const BACKEND: &str = include_str!("../js/backend.js");
const PROGRAM: &str = include_str!("../js/program.js");

/// What an isolate's ops reach.
struct Opened {
    id: String,
    out: Sender<String>,
    source: String,
    tools: String,
    /// The requests waiting for their answers, by id.
    answers: HashMap<u32, oneshot::Sender<String>>,
}

#[op2(fast)]
fn op_hs_post(state: &mut OpState, #[string] text: &str) {
    let opened = state.borrow::<Opened>();
    let _ = opened.out.send(wire::message(&opened.id, text));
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

#[op2(fast)]
fn op_hs_print(state: &mut OpState, #[string] text: String, error: bool) {
    let opened = state.borrow::<Opened>();
    let _ = opened
        .out
        .send(wire::line(&opened.id, What::Print { text, error }));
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

extension!(
    hs,
    ops = [op_hs_post, op_hs_answer, op_hs_print, op_hs_source, op_hs_tools],
    options = { opened: Opened },
    state = |state, options| {
        state.put(options.opened);
    },
);

/// The one module an isolate loads, and the empty types-only package an
/// app's code may name; every other import is refused in words.
struct Package {
    main: ModuleSpecifier,
    kind: Kind,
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
        if specifier == "@hearthscale/app" && self.kind == Kind::Backend {
            return ModuleSpecifier::parse(TYPES).map_err(JsErrorBox::from_err);
        }
        Err(JsErrorBox::generic(match self.kind {
            Kind::Backend => format!(
                "backend.js imports \"{specifier}\", which a backend cannot load: hearthscale pack bundles what it imports"
            ),
            Kind::Program => format!(
                "a program imports nothing, and \"{specifier}\" is no exception: it reaches everything through tools"
            ),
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

/// Whether the isolate's code runs now, and whether the daemon or the
/// heap cap ended that run, so an end requested between two runs never
/// reaches the next one.
#[derive(Default)]
pub struct Guard {
    state: Mutex<GuardState>,
}

#[derive(Default)]
struct GuardState {
    running: bool,
    ended: bool,
    over_heap: bool,
    handle: Option<v8::IsolateHandle>,
}

impl Guard {
    fn held(&self) -> std::sync::MutexGuard<'_, GuardState> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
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
}

enum Inbound {
    Message(String),
    Close,
}

/// What a message of the daemon is, read before it is handed on.
#[derive(Deserialize)]
struct Head {
    hs: String,
    id: Option<u32>,
}

/// Hands an answer to the request it answers; false for any other
/// message.
fn answered(js: &mut JsRuntime, text: &str) -> bool {
    let Ok(Head { hs, id: Some(id) }) = serde_json::from_str::<Head>(text) else {
        return false;
    };
    if hs != "res" {
        return false;
    }
    let state = js.op_state();
    let waiter = state
        .borrow_mut()
        .borrow_mut::<Opened>()
        .answers
        .remove(&id);
    if let Some(waiter) = waiter {
        let _ = waiter.send(text.to_string());
    }
    true
}

/// An isolate as the worker's reader drives it.
pub struct Isolate {
    inbox: UnboundedSender<Inbound>,
    guard: Arc<Guard>,
}

impl Isolate {
    pub fn deliver(&self, message: String) {
        let _ = self.inbox.send(Inbound::Message(message));
    }

    pub fn interrupt(&self) {
        self.guard.end_run();
    }

    pub fn close(&self) {
        let _ = self.inbox.send(Inbound::Close);
        self.guard.end_run();
    }
}

pub fn open(id: String, open: Open, out: Sender<String>) -> Isolate {
    let (inbox, inbound) = unbounded_channel();
    let guard = Arc::new(Guard::default());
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
                Ok(runtime) => runtime.block_on(run(&id, open, inbound, &out, &held)),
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
    Isolate { inbox, guard }
}

fn runtime_for(id: &str, open: Open, out: &Sender<String>) -> JsRuntime {
    let main = ModuleSpecifier::parse(match open.kind {
        Kind::Backend => "hearthscale:backend",
        Kind::Program => "hearthscale:program",
    })
    .expect("a fixed specifier parses");
    JsRuntime::new(RuntimeOptions {
        extensions: vec![hs::init(Opened {
            id: id.to_string(),
            out: out.clone(),
            source: open.source.clone(),
            tools: serde_json::to_string(&open.tools).unwrap_or_else(|_| "[]".into()),
            answers: HashMap::new(),
        })],
        module_loader: Some(Rc::new(Package {
            main,
            kind: open.kind,
            source: RefCell::new(Some(open.source)),
        })),
        create_params: Some(
            v8::CreateParams::default()
                .heap_limits(0, open.heap)
                .array_buffer_allocator(capped(open.heap)),
        ),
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

async fn run(
    id: &str,
    open: Open,
    mut inbound: UnboundedReceiver<Inbound>,
    out: &Sender<String>,
    guard: &Arc<Guard>,
) -> String {
    let kind = open.kind;
    let mut js = runtime_for(id, open, out);
    guard.attach(js.v8_isolate().thread_safe_handle());
    let near = guard.clone();
    js.add_near_heap_limit_callback(move |current, _initial| {
        near.heap_reached();
        current * 2
    });

    let prelude = format!(
        "((core) => {{\n{COMMON}\n{}\n}})(Deno.core);",
        match kind {
            Kind::Backend => BACKEND,
            Kind::Program => PROGRAM,
        }
    );
    guard.enter();
    let entered = js.execute_script("hearthscale:prelude", prelude);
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

    let mut idle = false;
    loop {
        if guard.over_heap() {
            return HEAP_WORDS.into();
        }
        let next = if idle {
            inbound.recv().await
        } else {
            tokio::select! {
                next = inbound.recv() => next,
                ended = stretch(&mut js, guard) => {
                    match ended {
                        Stretch::Idle => idle = true,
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
            Some(Inbound::Message(text)) => {
                if !answered(&mut js, &text) {
                    deliver(&mut js, guard, &receive, &text);
                }
                idle = false;
            }
            Some(Inbound::Close) | None => return "closed".into(),
        }
    }
}

/// Runs one isolate to a known answer; the exit code says whether it ran.
pub fn probe() -> i32 {
    let mut js = JsRuntime::new(RuntimeOptions {
        create_params: Some(v8::CreateParams::default().heap_limits(0, 16 * 1024 * 1024)),
        ..Default::default()
    });
    let answered = js.execute_script("hearthscale:probe", "6 * 7").ok();
    let right = answered.is_some_and(|value| {
        deno_core::scope!(scope, js);
        v8::Local::new(scope, value).int32_value(scope) == Some(42)
    });
    if right {
        println!("ran");
        0
    } else {
        println!("the isolate did not answer");
        1
    }
}
