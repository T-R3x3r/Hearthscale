// One program cell: an agent's JavaScript in QuickJS compiled to
// WebAssembly, on a worker thread of the platform. The code reaches
// nothing but the globals made here: `tools`, one async function per tool
// the cell may call, and `text`, `picture`, `store` and `load`. Every
// tool call, store and load crosses to the platform as a message and
// comes back as a settled promise. The heap has a limit; the platform's
// stop flag and the wall deadline interrupt the code between any two of
// its steps.
import { parentPort, workerData } from 'node:worker_threads';
import {
  newQuickJSWASMModuleFromVariant,
  shouldInterruptAfterDeadline,
} from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-wasmfile-release-sync';

const { code, tools, heapBytes, wallMs, stop } = workerData;

const QuickJS = await newQuickJSWASMModuleFromVariant(variant);
const runtime = QuickJS.newRuntime();
runtime.setMemoryLimit(heapBytes);
runtime.setMaxStackSize(1024 * 1024);
const pastWall = shouldInterruptAfterDeadline(Date.now() + wallMs);
runtime.setInterruptHandler(() => Atomics.load(stop, 0) === 1 || pastWall());
const vm = runtime.newContext();

/** The platform's answers still awaited, by request id. */
const pending = new Map();
let next = 1;
let ended = false;

const parse = vm.evalCode('JSON.parse').unwrap();

/** A JSON value from the platform, as a value of the code. */
function fromJson(value) {
  const text = vm.newString(JSON.stringify(value ?? null));
  const parsed = vm.callFunction(parse, vm.undefined, text).unwrap();
  text.dispose();
  return parsed;
}

/** A request to the platform whose answer settles a promise of the code. */
function ask(message) {
  const deferred = vm.newPromise();
  const id = next++;
  pending.set(id, deferred);
  parentPort.postMessage({ ...message, id });
  return deferred.handle;
}

const toolsObject = vm.newObject();
for (const name of tools) {
  vm.newFunction(name, (input) => ask({ kind: 'call', name, input: vm.dump(input) ?? {} })).consume(
    (fn) => vm.setProp(toolsObject, name, fn),
  );
}
vm.setProp(vm.global, 'tools', toolsObject);
toolsObject.dispose();
// A name beyond the tools given still reaches the platform, whose answer
// says why no such tool can be called.
vm.newFunction('call', (name, input) =>
  ask({ kind: 'call', name: vm.dump(name), input: vm.dump(input) ?? {} }),
).consume((fn) => vm.setProp(vm.global, '__call', fn));
vm.evalCode(
  `(() => {
    const call = globalThis.__call;
    delete globalThis.__call;
    globalThis.tools = new Proxy(globalThis.tools, {
      get: (known, name) =>
        typeof name !== 'string' || name === 'then' || name in known
          ? known[name]
          : (input) => call(name, input),
    });
  })()`,
)
  .unwrap()
  .dispose();

vm.newFunction('text', (value) => {
  const shown = vm.dump(value);
  parentPort.postMessage({
    kind: 'text',
    text: typeof shown === 'string' ? shown : JSON.stringify(shown, null, 2),
  });
}).consume((fn) => vm.setProp(vm.global, 'text', fn));
vm.newFunction('picture', (asset) => {
  parentPort.postMessage({ kind: 'picture', asset: String(vm.dump(asset)) });
}).consume((fn) => vm.setProp(vm.global, 'picture', fn));
vm.newFunction('store', (key, value) =>
  ask({ kind: 'store', key: String(vm.dump(key)), value: vm.dump(value) ?? null }),
).consume((fn) => vm.setProp(vm.global, 'store', fn));
vm.newFunction('load', (key) => ask({ kind: 'load', key: String(vm.dump(key)) })).consume((fn) =>
  vm.setProp(vm.global, 'load', fn),
);

/** The error the code ended with, in words. */
function words(error) {
  const dumped = vm.dump(error);
  if (dumped && typeof dumped === 'object' && typeof dumped.message === 'string') {
    const where = typeof dumped.stack === 'string' ? dumped.stack.trim().split('\n')[0] : '';
    return `${dumped.name ?? 'Error'}: ${dumped.message}${where ? ` (${where.trim()})` : ''}`;
  }
  return String(dumped);
}

function end(outcome, error) {
  if (ended) return;
  ended = true;
  parentPort.postMessage({ kind: 'end', outcome, ...(error && { error }) });
}

/** Runs the jobs the code queued. The cell ends once its module has
 *  settled and no answer of the platform is awaited, so work the code
 *  started without awaiting it runs to its end; a module that throws ends
 *  the cell at once. */
function advance(result) {
  const jobs = runtime.executePendingJobs();
  if (jobs.error) {
    end('failed', words(jobs.error));
    jobs.error.dispose();
    return;
  }
  const state = vm.getPromiseState(result);
  if (state.type === 'fulfilled') {
    // A module without a top-level await evaluates to no promise; its state
    // then holds the cell's own handle, which later answers still read.
    if (!state.notAPromise) state.value.dispose();
    if (pending.size === 0) end('finished');
  } else if (state.type === 'rejected') {
    end('failed', words(state.error));
    state.error.dispose();
  }
}

parentPort.on('message', (message) => {
  if (ended) return;
  const deferred = pending.get(message.id);
  if (!deferred) return;
  pending.delete(message.id);
  if (message.error !== undefined) {
    const error = vm.newError(message.error);
    deferred.reject(error);
    error.dispose();
  } else {
    const value = fromJson(message.value);
    deferred.resolve(value);
    value.dispose();
  }
  deferred.dispose();
  advance(cell);
});

const evaluated = vm.evalCode(code, 'program.js', { type: 'module' });
let cell;
if (evaluated.error) {
  end('failed', words(evaluated.error));
  evaluated.error.dispose();
} else {
  cell = evaluated.value;
  advance(cell);
}
