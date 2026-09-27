/**
 * The app host: one process per running app, holding the app's
 * `backend.js` and nothing else of the platform. It runs under Node's
 * permission model, inside the fence where the machine has one, and
 * reaches the core over one channel it creates itself: a named pipe on
 * Windows, a socket in the temp folder elsewhere. The core connects and
 * proves the host's token first; every message after that is one JSON
 * line. Data, not code, crosses the seam.
 *
 * Plain CommonJS with no imports beyond Node core, so it runs unchanged
 * from the bundled daemon and from the workspace.
 */
'use strict';
const { AsyncLocalStorage } = require('node:async_hooks');
const Module = require('node:module');
const net = require('node:net');
const path = require('node:path');
const readline = require('node:readline');

const appId = process.env.HEARTHSCALE_APP_ID;
const appDir = process.env.HEARTHSCALE_APP_DIR;
const channelName = process.env.HEARTHSCALE_CHANNEL;
const channelDir = process.env.HEARTHSCALE_CHANNEL_DIR;
const channelToken = process.env.HEARTHSCALE_CHANNEL_TOKEN;
if (!appId || !appDir || !channelName || !channelDir || !channelToken) {
  process.stderr.write('the host was started without its environment\n');
  process.exit(64);
}
/** The channel's listener: a named pipe on Windows, a socket elsewhere. */
const channelPath =
  process.platform === 'win32'
    ? `\\\\.\\pipe\\${channelName}`
    : path.join(channelDir, `${channelName}.sock`);

// `require('@hearthscale/app')` is types only; a bundle that left the
// import in place gets an empty module instead of a missing one.
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === '@hearthscale/app') return '@hearthscale/app';
  return originalResolve.call(this, request, ...rest);
};
require.cache['@hearthscale/app'] = {
  id: '@hearthscale/app',
  filename: '@hearthscale/app',
  loaded: true,
  exports: {},
};

// ---- The channel ---------------------------------------------------------

/** The running call, a tool body, a reader or a private invoke, so a
 *  request it makes names it and the core holds the call's flags against
 *  what it asks for. */
const calls = new AsyncLocalStorage();
/** callId -> { controller, flags } of the tool bodies running now. */
const runningTools = new Map();
const hostAbort = new AbortController();

let socket = null;
let nextId = 1;
const pending = new Map();
const handlers = new Map();
const eventHooks = new Map();

function send(message) {
  if (!socket || socket.destroyed) return;
  socket.write(`${JSON.stringify(message)}\n`);
}

/** One request to the core; the call id rides along when a tool body is
 *  what asks. */
function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    const call = calls.getStore();
    send({ hs: 'req', id, method, params, ...(call && { call: call.callId }) });
  });
}

function onEvent(name, fn) {
  const set = eventHooks.get(name) ?? new Set();
  set.add(fn);
  eventHooks.set(name, set);
  return () => set.delete(fn);
}

function onMessage(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (!message || typeof message !== 'object') return;
  if (message.hs === 'res') {
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.ok) waiter.resolve(message.value);
    else waiter.reject(new Error(message.error || 'the core refused the call'));
    return;
  }
  if (message.hs === 'event') {
    for (const fn of eventHooks.get(message.name) ?? []) {
      try {
        fn(message.data);
      } catch {
        // A hook that throws is the app's own bug; the event stands.
      }
    }
    return;
  }
  if (message.hs === 'req') {
    const handler = handlers.get(message.method);
    Promise.resolve()
      .then(() => {
        if (!handler) throw new Error(`capability.denied: no method ${message.method}`);
        return handler(message.params);
      })
      .then(
        (value) => send({ hs: 'res', id: message.id, ok: true, value: value ?? null }),
        (e) =>
          send({
            hs: 'res',
            id: message.id,
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          }),
      );
  }
}

/** One connection, which must open with the token; a second one is
 *  refused, and the host ends when the core's connection closes. */
const server = net.createServer((connection) => {
  if (socket) {
    connection.destroy();
    return;
  }
  const lines = readline.createInterface({ input: connection });
  let proven = false;
  lines.on('line', (line) => {
    if (!proven) {
      if (line !== channelToken) {
        connection.destroy();
        lines.close();
        return;
      }
      proven = true;
      socket = connection;
      return;
    }
    onMessage(line);
  });
  connection.on('close', () => {
    if (socket === connection) process.exit(0);
  });
  connection.on('error', () => {});
});
server.on('error', (e) => {
  process.stderr.write(`the channel could not open: ${e.message}\n`);
  process.exit(65);
});
server.listen(
  process.platform === 'win32'
    ? { path: channelPath, readableAll: true, writableAll: true }
    : { path: channelPath },
  () => process.stdout.write('READY\n'),
);

// ---- The context ---------------------------------------------------------

const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const fromB64 = (text) => new Uint8Array(Buffer.from(text, 'base64'));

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
      const bytes = fromB64(d.bytes);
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
    write: (bytes) => rpc('net.write', { conn: id, bytes: b64(bytes) }),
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
    queue.push({ done: true, stop: 'error', error: e instanceof Error ? e.message : String(e) });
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

/** Builds the context for one activation: only the namespaces `uses`
 *  allows exist on it. */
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
        return { bytes: fromB64(answer.bytes), mediaType: answer.mediaType };
      },
      put: (bytes, mediaType, name) =>
        rpc('assets.put', { bytes: b64(bytes), mediaType, ...(name && { name }) }),
      import: (at, mediaType) => rpc('assets.import', { ...at, mediaType }),
      release: (id) => rpc('assets.release', { id }),
    },
    store: {
      get: (key) => rpc('store.get', { key }),
      set: (key, value) => rpc('store.set', { key, value }),
      delete: (key) => rpc('store.delete', { key }),
    },
    events: {
      emit: (event) => rpc('events.emit', event),
    },
    apps: {
      list: () => rpc('apps.list', {}),
      on: (_event, fn) => onEvent('apps.changed', () => fn()),
    },
    models: {
      complete: (request, signal) => completion(request, signal),
      for: (app) => rpc('models.for', app ? { app } : {}),
      effective: (kind, app) => rpc('models.effective', { kind, ...(app && { app }) }),
    },
    jobs: {
      submit: (kind, input) => rpc('jobs.submit', { kind, input }),
      get: (id) => rpc('jobs.get', { id }),
      cancel: (id) => rpc('jobs.cancel', { id }),
      on: (_event, fn) => onEvent('job.progress', (d) => fn(d.job)),
    },
  };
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
        event === 'deleted'
          ? onEvent('session.deleted', (d) => fn(d.id))
          : onEvent('session.finished', fn),
    };
  }
  if (uses.has('catalogue')) {
    ctx.capabilities = {
      search: (queries, limit) =>
        rpc('capabilities.search', {
          queries: Array.isArray(queries) ? queries : [queries],
          ...(limit && { limit }),
        }),
      describe: (names) =>
        rpc('capabilities.describe', { names: Array.isArray(names) ? names : [names] }),
      call: async (name, input, options) => {
        const id = `c${nextCapabilityCall++}`;
        const signal = options?.signal;
        const cancel = () => void rpc('capabilities.cancel', { id }).catch(() => {});
        signal?.addEventListener('abort', cancel, { once: true });
        try {
          const answer = await rpc('capabilities.call', { id, name, input: input ?? {} });
          return {
            text: answer.content
              .map((part) =>
                part.kind === 'text' ? part.text : part.kind === 'resource_link' ? part.uri : '',
              )
              .filter(Boolean)
              .join('\n'),
            ...(answer.structured && { structured: answer.structured }),
            assets: answer.content
              .filter((part) => part.kind === 'asset')
              .map((part) => ({
                id: part.asset,
                mediaType: part.mediaType,
                ...(part.name && { name: part.name }),
              })),
          };
        } finally {
          signal?.removeEventListener('abort', cancel);
        }
      },
    };
  }
  ctx.ask = (question) => rpc('ask', question);
  if (uses.has('surface')) {
    ctx.surface = {
      command: (op, args) => rpc('surface.command', { op, args: args ?? {} }),
    };
  }
  if (uses.has('sessions.create')) {
    ctx.projects = {
      list: (app) => rpc('projects.list', app ? { app } : {}),
    };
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

/** The live readers, by format id. */
const readers = new Map();

handlers.set('reader.invoke', async ({ callId, format, name, bytes }) => {
  const read = readers.get(format);
  if (!read) throw new Error(`no live reader for "${format}"`);
  const text = await calls.run({ callId }, () => read(fromB64(bytes), name));
  if (typeof text !== 'string') throw new Error('a reader answers a string');
  return { text };
});

// ---- What the core calls -------------------------------------------------

let backend = null;
let context = null;

handlers.set('activate', async (params) => {
  const loaded = require(path.join(appDir, 'backend.js'));
  backend = loaded && loaded.default ? loaded.default : loaded;
  if (!backend || typeof backend !== 'object') {
    throw new Error('backend.js exports no object');
  }
  const bodies = new Set(Object.keys(backend.tools ?? {}));
  const declared = new Set(params.tools);
  for (const name of declared) {
    if (!bodies.has(name))
      throw new Error(
        `the manifest declares the tool "${name}" and backend.js exports no body for it`,
      );
  }
  for (const name of bodies) {
    if (!declared.has(name))
      throw new Error(`backend.js exports the tool "${name}", which the manifest does not declare`);
  }
  context = buildContext(params);
  if (typeof backend.activate === 'function') await backend.activate(context);
  return null;
});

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

handlers.set('tool.execute', async ({ callId, name, input, context: callContext }) => {
  const body = backend?.tools?.[name];
  if (typeof body !== 'function') throw new Error(`no body for the tool "${name}"`);
  const controller = new AbortController();
  runningTools.set(callId, controller);
  let output = '';
  const run = {
    callId,
    context: callContext,
    signal: controller.signal,
    progress: (text) => {
      output = String(text);
      void rpc('tool.progress', { output }).catch(() => {});
    },
  };
  try {
    const result = await calls.run({ callId }, () => body(input, run));
    return answerOf(result);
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
  return (await calls.run({ callId }, () => handler(params, context))) ?? null;
});

handlers.set('dispose', async () => {
  hostAbort.abort();
  if (backend && typeof backend.deactivate === 'function') {
    await Promise.resolve()
      .then(() => backend.deactivate())
      .catch(() => {});
  }
  setTimeout(() => process.exit(0), 20).unref();
  return null;
});
