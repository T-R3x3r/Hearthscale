// The first part of every isolate's prelude, run inside a function that
// receives `core` (deno_core's `Deno.core`) and returns the isolate's
// entry points. It takes `Deno`, `__bootstrap` and `__infra` off the
// global scope, so the code the isolate runs reaches the daemon only
// through what the prelude builds, and opens the isolate's channel: one
// JSON message per `post`, the answers to its requests through
// `op_hs_answer`, and the daemon's other messages through `receive`.
delete globalThis.Deno;
delete globalThis.__bootstrap;
delete globalThis.__infra;
const { op_hs_post, op_hs_print, op_hs_answer } = core.ops;

const post = (message) => op_hs_post(JSON.stringify(message));
const print = (text, error) => op_hs_print(String(text), error === true);
const words = (e) => (e instanceof Error ? e.message : String(e));

/** An error in words: its name, its message and where it was thrown. */
function failure(e) {
  if (e instanceof Error) {
    const where =
      typeof e.stack === 'string'
        ? e.stack.split('\n').find((l) => l.trim().startsWith('at '))
        : undefined;
    return `${e.name}: ${e.message}${where ? ` (${where.trim()})` : ''}`;
  }
  return String(e);
}

/** The call a request is made for, carried across every await of it. */
const current = new core.AsyncVariable();
const enter = (call, fn) => {
  const previous = current.enter(call);
  try {
    return fn();
  } finally {
    core.setAsyncContext(previous);
  }
};

let nextId = 1;
/** The daemon's requests, by method. */
const handlers = new Map();
const eventHooks = new Map();

/** The value of the daemon's answer to a request; a refusal throws its
 *  words. */
function settle(text) {
  const message = JSON.parse(text);
  if (message.ok) return message.value;
  throw new Error(message.error || 'the core refused the call');
}

/** One request to the daemon, named by the call it is made in. Its
 *  answer comes back through an op, so the isolate's event loop knows the
 *  request is still waited for. */
function rpc(method, params) {
  const id = nextId++;
  const call = current.get();
  post({ hs: 'req', id, method, params: params ?? {}, ...(call && { call }) });
  return op_hs_answer(id).then(settle);
}

/** Tells the daemon something that wants no answer. */
const tell = (name, data) => post({ hs: 'event', name, data });

function onEvent(name, fn) {
  const set = eventHooks.get(name) ?? new Set();
  set.add(fn);
  eventHooks.set(name, set);
  return () => set.delete(fn);
}

function answer(id, work) {
  Promise.resolve()
    .then(work)
    .then(
      (value) => post({ hs: 'res', id, ok: true, value: value ?? null }),
      (e) => post({ hs: 'res', id, ok: false, error: words(e) }),
    )
    .catch((e) => post({ hs: 'res', id, ok: false, error: words(e) }));
}

/** One message of the daemon that is not an answer. */
function receive(text) {
  const message = JSON.parse(text);
  if (message.hs === 'event') {
    for (const fn of eventHooks.get(message.name) ?? []) {
      try {
        fn(message.data);
      } catch {
        // A hook that throws stops no other hook; the event stands.
      }
    }
  } else if (message.hs === 'req') {
    const handler = handlers.get(message.method);
    answer(message.id, () => {
      if (!handler) throw new Error(`capability.denied: no method ${message.method}`);
      return handler(message.params);
    });
  }
}
