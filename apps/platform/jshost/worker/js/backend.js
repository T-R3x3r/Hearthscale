// The second part of an app backend's prelude: the web-standard globals
// the engine lacks, the backend's `ctx`, built for each activation from
// the namespaces its manifest's `uses` names, and the daemon's requests
// (`activate`, `tool.execute`, `tool.cancel`, `invoke`, `reader.invoke`,
// `dispose`). The backend's code is `hearthscale:backend`: an ES module
// with a default export, or a CommonJS script that sets `module.exports`.

// ---- Web-standard globals ------------------------------------------------

/** A callback that runs in the async context it was scheduled in, so a
 *  request a timer makes names the call that set the timer. */
const bound = (fn, args) => {
  const context = core.getAsyncContext();
  return () => {
    const previous = core.getAsyncContext();
    core.setAsyncContext(context);
    try {
      fn(...args);
    } finally {
      core.setAsyncContext(previous);
    }
  };
};
globalThis.setTimeout = (fn, ms, ...args) => core.createTimer(bound(fn, args), ms, undefined, false, true);
globalThis.setInterval = (fn, ms, ...args) => core.createTimer(bound(fn, args), ms, undefined, true, true);
globalThis.clearTimeout = (timer) => {
  if (timer) core.cancelTimer(timer);
};
globalThis.clearInterval = globalThis.clearTimeout;
globalThis.structuredClone = (value) => core.structuredClone(value);

class Event {
  #type;
  constructor(type) {
    this.#type = String(type);
  }
  get type() {
    return this.#type;
  }
}

class EventTarget {
  #listeners = new Map();
  addEventListener(type, fn, options) {
    if (typeof fn !== 'function') return;
    const set = this.#listeners.get(type) ?? new Map();
    set.set(fn, options?.once === true);
    this.#listeners.set(type, set);
  }
  removeEventListener(type, fn) {
    this.#listeners.get(type)?.delete(fn);
  }
  dispatchEvent(event) {
    const set = this.#listeners.get(event.type);
    if (!set) return true;
    for (const [fn, once] of [...set]) {
      if (once) set.delete(fn);
      try {
        fn.call(this, event);
      } catch (e) {
        print(`an event listener threw: ${words(e)}`, true);
      }
    }
    return true;
  }
}

const ABORT = Symbol('abort');

class AbortSignal extends EventTarget {
  #aborted = false;
  #reason = undefined;
  onabort = null;
  get aborted() {
    return this.#aborted;
  }
  get reason() {
    return this.#reason;
  }
  throwIfAborted() {
    if (this.#aborted) throw this.#reason;
  }
  [ABORT](reason) {
    if (this.#aborted) return;
    this.#aborted = true;
    this.#reason = reason ?? new DOMException('This operation was aborted', 'AbortError');
    const event = new Event('abort');
    if (typeof this.onabort === 'function') this.onabort(event);
    this.dispatchEvent(event);
  }
  static abort(reason) {
    const controller = new AbortController();
    controller.abort(reason);
    return controller.signal;
  }
  static timeout(ms) {
    const controller = new AbortController();
    core.createTimer(
      () => controller.abort(new DOMException('The operation timed out', 'TimeoutError')),
      ms,
      undefined,
      false,
      false,
    );
    return controller.signal;
  }
  static any(signals) {
    const controller = new AbortController();
    for (const signal of signals) {
      if (signal.aborted) {
        controller.abort(signal.reason);
        break;
      }
      signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
    }
    return controller.signal;
  }
}

class AbortController {
  #signal = new AbortSignal();
  get signal() {
    return this.#signal;
  }
  abort(reason) {
    this.#signal[ABORT](reason);
  }
}

class DOMException extends Error {
  constructor(message = '', name = 'Error') {
    super(message);
    this.name = name;
  }
}

class TextEncoder {
  get encoding() {
    return 'utf-8';
  }
  encode(text = '') {
    return core.encode(String(text));
  }
}

class TextDecoder {
  get encoding() {
    return 'utf-8';
  }
  decode(bytes) {
    if (bytes === undefined) return '';
    const view = ArrayBuffer.isView(bytes)
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : new Uint8Array(bytes);
    return core.decode(view);
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Bytes as base64. */
function toBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return out;
}

/** Base64 as bytes; a character outside the alphabet throws. */
function fromBase64(text) {
  const clean = String(text).replace(/[\t\n\f\r ]/g, '').replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let at = 0;
  for (const c of clean) {
    const digit = B64.indexOf(c);
    if (digit < 0) throw new DOMException('The string to be decoded is not correctly encoded.', 'InvalidCharacterError');
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = (value >> bits) & 255;
    }
  }
  return out;
}

globalThis.btoa = (text) => {
  const s = String(text);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code > 255) throw new DOMException('Invalid character', 'InvalidCharacterError');
    bytes[i] = code;
  }
  return toBase64(bytes);
};
globalThis.atob = (text) => String.fromCharCode(...fromBase64(text));

const show = (value) => {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};
const line = (error) => (...parts) => print(parts.map(show).join(' '), error);
globalThis.console = {
  log: line(false),
  info: line(false),
  debug: line(false),
  warn: line(true),
  error: line(true),
};

Object.assign(globalThis, {
  Event,
  EventTarget,
  AbortSignal,
  AbortController,
  DOMException,
  TextEncoder,
  TextDecoder,
});

core.setUnhandledPromiseRejectionHandler((_promise, reason) => {
  print(`an unhandled rejection: ${show(reason)}`, true);
  return true;
});
core.setReportExceptionCallback((error) => print(`an uncaught exception: ${show(error)}`, true));

// ---- The context ---------------------------------------------------------

const hostAbort = new AbortController();
/** callId -> the AbortController of each tool body running now. */
const runningTools = new Map();
/** The live readers, by format id. */
const readers = new Map();

const asBytes = (value) => (typeof value === 'string' ? core.encode(value) : new Uint8Array(value));

/** A relayed connection as the app drives it. */
function connectionOf(id, state) {
  const hooks = new Map();
  const hook = (event, fn) => {
    const set = hooks.get(event) ?? new Set();
    set.add(fn);
    hooks.set(event, set);
    return () => set.delete(fn);
  };
  const fire = (event, value) => {
    for (const fn of hooks.get(event) ?? []) fn(value);
  };
  const offs = [
    onEvent('net.data', (d) => {
      if (d.conn !== id) return;
      const bytes = fromBase64(d.bytes);
      fire('data', bytes);
      void rpc('net.ack', { conn: id, bytes: bytes.byteLength }).catch(() => {});
    }),
    onEvent('net.end', (d) => {
      if (d.conn === id) fire('end');
    }),
    onEvent('net.error', (d) => {
      if (d.conn === id) fire('error', { code: d.code, message: d.message });
    }),
    onEvent('net.closed', (d) => {
      if (d.conn === id) {
        fire('closed');
        for (const off of offs) off();
      }
    }),
  ];
  const conn = {
    id,
    state,
    write: (bytes) => rpc('net.write', { conn: id, bytes: toBase64(asBytes(bytes)) }),
    startTls: async () => {
      await rpc('net.startTls', { conn: id });
      conn.state = 'tls';
    },
    close: () => rpc('net.close', { conn: id }),
    on: hook,
  };
  return conn;
}

let nextStream = 1;
let nextCapabilityCall = 1;

/** One streaming completion as an async iterable of deltas: the frames
 *  arrive as `models.delta` events for the stream id chosen here, and the
 *  iterable ends on the `done` frame; an abort cancels it in the core. */
function completion(request, signal) {
  const stream = `s${nextStream++}`;
  const queue = [];
  let wake = null;
  let ended = false;
  const off = onEvent('models.delta', (d) => {
    if (d.stream !== stream) return;
    queue.push(d.delta);
    if ('done' in d.delta) ended = true;
    if (wake) wake();
  });
  const cancel = () => void rpc('models.cancel', { stream }).catch(() => {});
  signal?.addEventListener('abort', cancel, { once: true });
  const call = rpc('models.complete', { ...request, stream }).catch((e) => {
    queue.push({ done: true, stop: 'error', error: words(e) });
    ended = true;
    if (wake) wake();
  });
  return {
    [Symbol.asyncIterator]: async function* () {
      try {
        for (;;) {
          while (queue.length === 0 && !ended) await new Promise((resolve) => (wake = resolve));
          wake = null;
          const delta = queue.shift();
          if (delta === undefined) return;
          yield delta;
          if ('done' in delta) return;
        }
      } finally {
        off();
        signal?.removeEventListener('abort', cancel);
        await call;
      }
    },
  };
}

function runOf(id) {
  const hooks = new Set();
  const off = onEvent('exec.output', (d) => {
    if (d.run === id) for (const fn of hooks) fn(d.output);
  });
  return {
    id,
    wait: async () => {
      try {
        return await rpc('exec.wait', { run: id });
      } finally {
        off();
      }
    },
    cancel: () => rpc('exec.cancel', { run: id }),
    on: (_event, fn) => {
      hooks.add(fn);
      return () => hooks.delete(fn);
    },
  };
}

/** The context for one activation: only the namespaces `uses` allows
 *  exist on it. */
function buildContext(params) {
  const uses = new Set(params.uses);
  const ctx = {
    app: { id: params.app, version: params.version },
    api: params.api,
    mounts: params.mounts,
    signal: hostAbort.signal,
    log: (level, message) => rpc('log', { level, message }),
    assets: {
      get: async (id, range) => {
        const answer = await rpc('assets.get', { id, ...(range && { range }) });
        return { bytes: fromBase64(answer.bytes), mediaType: answer.mediaType };
      },
      put: (bytes, mediaType, name) =>
        rpc('assets.put', { bytes: toBase64(asBytes(bytes)), mediaType, ...(name && { name }) }),
      import: (at, mediaType) => rpc('assets.import', { ...at, mediaType }),
      release: (id) => rpc('assets.release', { id }),
    },
    apps: {
      list: () => rpc('apps.list', {}),
      on: (_event, fn) => onEvent('apps.changed', () => fn()),
    },
    settings: {
      get: () => rpc('settings.get', {}),
      on: (_event, fn) => onEvent('settings.changed', (d) => fn(d.values)),
    },
  };
  if (uses.has('store')) {
    ctx.store = {
      get: (key) => rpc('store.get', { key }),
      set: (key, value) => rpc('store.set', { key, value }),
      delete: (key) => rpc('store.delete', { key }),
    };
  }
  if (uses.has('events')) {
    ctx.events = { emit: (event) => rpc('events.emit', event) };
  }
  if (uses.has('models')) {
    ctx.models = {
      complete: (request, signal) => completion(request, signal),
      for: (app) => rpc('models.for', app ? { app } : {}),
      effective: (kind, app) => rpc('models.effective', { kind, ...(app && { app }) }),
    };
  }
  if (uses.has('jobs')) {
    ctx.jobs = {
      submit: (kind, input) => rpc('jobs.submit', { kind, input }),
      get: (id) => rpc('jobs.get', { id }),
      cancel: (id) => rpc('jobs.cancel', { id }),
      on: (_event, fn) => onEvent('job.progress', (d) => fn(d.job)),
    };
  }
  if (uses.has('roots')) {
    ctx.roots = {
      list: () => rpc('roots.list', {}),
      request: (purpose, shape) => rpc('roots.request', { purpose, shape }),
    };
    ctx.fs = {
      read: async (at, options) => (await rpc('fs.read', { ...at, ...(options ?? {}) })).text,
      list: (at) => rpc('fs.list', at),
      write: (at, text) => rpc('fs.write', { ...at, text }),
      edit: (at, oldText, newText) => rpc('fs.edit', { ...at, old: oldText, new: newText }),
      export: (asset, at) => rpc('fs.export', { ...at, asset }),
    };
  }
  if (params.environment.network.length > 0) {
    ctx.net = {
      fetch: (request) => rpc('net.fetch', request),
      connect: async (host, port, tls) => {
        const answer = await rpc('net.connect', { host, port, tls });
        return connectionOf(answer.conn, answer.state);
      },
    };
  }
  if (uses.has('exec')) {
    ctx.exec = {
      run: async (argv, cwd, options) => {
        const answer = await rpc('exec.run', { argv, cwd, ...(options ?? {}) });
        return runOf(answer.run);
      },
    };
  }
  if (uses.has('secrets')) {
    ctx.secrets = {
      get: (name) => rpc('secrets.get', { name }),
      set: (name, value) => rpc('secrets.set', { name, value }),
      delete: (name) => rpc('secrets.delete', { name }),
    };
  }
  if (uses.has('oauth')) {
    ctx.oauth = {
      login: (request) => rpc('oauth.login', request),
      token: (issuer) => rpc('oauth.token', { issuer }),
      logout: (issuer) => rpc('oauth.logout', { issuer }),
    };
  }
  if (uses.has('notifications')) {
    ctx.notify = (notice) => rpc('notify', notice);
  }
  if (uses.has('sessions')) {
    ctx.sessions = {
      list: () => rpc('sessions.list', {}),
      open: (id) => rpc('sessions.open', { id }),
      create: (body) => rpc('sessions.create', body ?? {}),
      send: (id, text) => rpc('sessions.send', { id, text }),
      wait: (id) => rpc('sessions.wait', { id }),
      on: (event, fn) =>
        event === 'deleted' ? onEvent('session.deleted', (d) => fn(d.id)) : onEvent('session.finished', fn),
    };
  }
  if (uses.has('catalogue')) {
    ctx.capabilities = {
      search: (queries, limit) =>
        rpc('capabilities.search', {
          queries: Array.isArray(queries) ? queries : [queries],
          ...(limit && { limit }),
        }),
      call: async (name, input, options) => {
        const id = `c${nextCapabilityCall++}`;
        const signal = options?.signal;
        const cancel = () => void rpc('capabilities.cancel', { id }).catch(() => {});
        signal?.addEventListener('abort', cancel, { once: true });
        try {
          const answer = await rpc('capabilities.call', { id, name, input: input ?? {} });
          return {
            text: answer.content
              .map((part) => (part.kind === 'text' ? part.text : part.kind === 'resource_link' ? part.uri : ''))
              .filter(Boolean)
              .join('\n'),
            ...(answer.structured && { structured: answer.structured }),
            assets: answer.content
              .filter((part) => part.kind === 'asset')
              .map((part) => ({ id: part.asset, mediaType: part.mediaType, ...(part.name && { name: part.name }) })),
          };
        } finally {
          signal?.removeEventListener('abort', cancel);
        }
      },
    };
  }
  ctx.ask = (question) => rpc('ask', question);
  if (uses.has('surface')) {
    ctx.surface = { command: (op, args) => rpc('surface.command', { op, args: args ?? {} }) };
  }
  if (uses.has('sessions.create')) {
    ctx.projects = { list: (app) => rpc('projects.list', app ? { app } : {}) };
  }
  if (uses.has('readers')) {
    ctx.readers = {
      register: (format, read) => {
        readers.set(format, read);
        void rpc('readers.register', { format });
        return () => {
          readers.delete(format);
          void rpc('readers.unregister', { format });
        };
      },
    };
  }
  return ctx;
}

// ---- The backend's code ----------------------------------------------------

/** The backend's export: a CommonJS script's `module.exports`, or an ES
 *  module's namespace. A source that does not compile as a function body
 *  holds module syntax and loads as an ES module. */
async function load(source) {
  const [run, error] = core.compileFunction(source, 'hearthscale:backend', undefined, ['exports', 'require', 'module']);
  if (error) {
    if (!error.isCompileError) throw error.thrown;
    return import('hearthscale:backend');
  }
  const module = { exports: {} };
  const require = (name) => {
    if (name === '@hearthscale/app') return {};
    throw new Error(`backend.js requires "${name}", which a backend cannot load: hearthscale pack bundles what it imports`);
  };
  run(module.exports, require, module);
  return module.exports;
}

/** What a body answered: text, content, content with its structured
 *  object and view, or one structured object alone. */
function answerOf(result) {
  if (typeof result === 'string') return { content: [{ kind: 'text', text: result }] };
  if (Array.isArray(result)) return { content: result };
  if (result && typeof result === 'object') {
    return Array.isArray(result.content) ? result : { content: [], structured: result };
  }
  if (result === undefined || result === null) return { content: [] };
  return { content: [{ kind: 'text', text: JSON.stringify(result) }] };
}

let backend = null;
let context = null;

handlers.set('activate', async (params) => {
  const loaded = await load(core.ops.op_hs_source());
  backend = loaded && loaded.default ? loaded.default : loaded;
  if (!backend || typeof backend !== 'object') {
    throw new Error('backend.js exports no object');
  }
  const bodies = new Set(Object.keys(backend.tools ?? {}));
  const declared = new Set(params.tools);
  for (const name of declared) {
    if (!bodies.has(name)) throw new Error(`the manifest declares the tool "${name}" and backend.js exports no body for it`);
  }
  for (const name of bodies) {
    if (!declared.has(name)) throw new Error(`backend.js exports the tool "${name}", which the manifest does not declare`);
  }
  context = buildContext(params);
  if (typeof backend.activate === 'function') await backend.activate(context);
  return null;
});

handlers.set('tool.execute', async ({ callId, name, input, context: callContext }) => {
  const body = backend?.tools?.[name];
  if (typeof body !== 'function') throw new Error(`no body for the tool "${name}"`);
  const controller = new AbortController();
  runningTools.set(callId, controller);
  const run = {
    callId,
    context: callContext,
    signal: controller.signal,
    progress: (text) => {
      void rpc('tool.progress', { output: String(text) }).catch(() => {});
    },
  };
  try {
    return answerOf(await enter(callId, () => body(input, run)));
  } finally {
    runningTools.delete(callId);
  }
});

handlers.set('tool.cancel', ({ callId }) => {
  runningTools.get(callId)?.abort();
  return null;
});

handlers.set('invoke', async ({ callId, method, params }) => {
  const handler = backend?.invoke?.[method];
  if (typeof handler !== 'function') throw new Error(`no invoke method "${method}"`);
  return (await enter(callId, () => handler(params, context))) ?? null;
});

handlers.set('reader.invoke', async ({ callId, format, name, bytes }) => {
  const read = readers.get(format);
  if (!read) throw new Error(`no live reader for "${format}"`);
  const text = await enter(callId, () => read(fromBase64(bytes), name));
  if (typeof text !== 'string') throw new Error('a reader answers a string');
  return { text };
});

handlers.set('dispose', async () => {
  hostAbort.abort();
  if (backend && typeof backend.deactivate === 'function') {
    await Promise.resolve()
      .then(() => backend.deactivate())
      .catch(() => {});
  }
  return null;
});

return { receive, failed: (text) => print(text, true) };
