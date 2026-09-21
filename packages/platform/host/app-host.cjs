/**
 * The app host: one forked child per running app, holding the app's
 * `backend.js` and nothing else of the platform. Data, not code, crosses
 * the seam — every message is JSON over the fork IPC channel, and the
 * channel itself is the app's identity.
 *
 * Plain CommonJS with no imports beyond Node core, so it forks unchanged
 * from the bundled daemon, the dev runner and the Electron main process.
 */
'use strict';
const Module = require('module');
const path = require('path');
const { AsyncLocalStorage } = require('node:async_hooks');

/** callId -> AbortController for running tool bodies. */
const runningTools = new Map();
/** The call a tool body runs under, so a core capability the body reaches
 *  is scoped to whoever called the tool rather than to this app. */
const calls = new AsyncLocalStorage();
/** Local implementations: tool name -> execute. */
const toolBodies = new Map();
/** Dynamic prompt layers: name -> (context) => string. */
const dynamicLayers = new Map();
/** Command handlers: id -> run. */
/** Live reader implementations: format id -> read(handle, opts). */
const readerImpls = new Map();
let callHandler = null;
let appDefinition = null;
const readyHooks = [];
const disposeHooks = [];
const appAbort = new AbortController();

// ---- RPC plumbing -------------------------------------------------------

let nextId = 1;
const pending = new Map();

function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    process.send({ hs: 'req', id, method, params });
  });
}

const handlers = new Map();

process.on('message', (message) => {
  if (!message || typeof message !== 'object') return;
  if (message.hs === 'res') {
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.ok) waiter.resolve(message.value);
    else waiter.reject(new Error(message.error || 'rpc failed'));
    return;
  }
  if (message.hs === 'req') {
    const handler = handlers.get(message.method);
    Promise.resolve()
      .then(() => {
        if (!handler) throw new Error(`no handler for ${message.method}`);
        return handler(message.params);
      })
      .then(
        (value) => process.send({ hs: 'res', id: message.id, ok: true, value: value ?? null }),
        (e) =>
          process.send({
            hs: 'res',
            id: message.id,
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          }),
      );
  }
});

process.on('disconnect', () => process.exit(0));

// ---- The SDK the app imports -------------------------------------------

/** Schema sugar: `p.string('why')` and friends produce plain JSON Schema. */
const p = {
  string: (description) => ({ type: 'string', ...(description && { description }) }),
  number: (description) => ({ type: 'number', ...(description && { description }) }),
  boolean: (description) => ({ type: 'boolean', ...(description && { description }) }),
  array: (items, description) => ({ type: 'array', items, ...(description && { description }) }),
  object: (properties, required) => ({
    type: 'object',
    properties,
    ...(required && { required }),
  }),
};

function defineApp(definition) {
  return definition;
}

/** Pairs a declared tool with its body; `ctx.tools.register` consumes it. */
function tool(declaration) {
  return declaration;
}

const sdk = { defineApp, tool, p };

// `require('@hearthscale/app')` resolves to the host's own runtime; an app
// bundles nothing of the platform.
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === '@hearthscale/app') return '@hearthscale/app';
  return originalResolve.call(this, request, ...rest);
};
require.cache['@hearthscale/app'] = {
  id: '@hearthscale/app',
  filename: '@hearthscale/app',
  loaded: true,
  exports: sdk,
};

// ---- The agent builder --------------------------------------------------

/** The declarative agent spec that crosses to the core. */
const agentSpec = {
  layers: [],
  skillDirs: [],
  use: [],
  add: [],
};

function addLayer(name, text, volatility) {
  if (typeof text === 'function') {
    dynamicLayers.set(name, text);
    agentSpec.layers.push({ name, volatility, dynamic: true });
  } else {
    agentSpec.layers.push({ name, volatility, text });
  }
}

function makeBuilder(appDir) {
  return {
    prompt: {
      layer: (name, text, volatility) => addLayer(name, text, volatility),
    },
    skills: {
      fromFolder: (dir) => {
        agentSpec.skillDirs.push(path.resolve(appDir, dir));
      },
    },
    tools: {
      use: (...refs) => {
        for (const ref of refs) agentSpec.use.push(typeof ref === 'string' ? ref : ref.name);
      },
      add: (...names) => {
        agentSpec.add.push(...names);
      },
    },
  };
}

// ---- ctx ---------------------------------------------------------------

function buildContext(params) {
  const { appId, version, appDir, dataDir, api, capabilities } = params;
  const has = (capability) => capabilities.includes(capability);

  const ctx = {
    app: { id: appId, version, dataDir },
    api,
    signal: appAbort.signal,
    log: (level, message, fields) => rpc('log', { level, message, fields: fields ?? null }),

    agent: async (build) => {
      build(makeBuilder(appDir));
      await rpc('agent', agentSpec);
      return async () => {};
    },

    tools: {
      register: async (declaration) => {
        const { execute, ...decl } = declaration;
        if (typeof execute !== 'function') {
          throw new Error(`tool "${decl.name}" has no execute`);
        }
        toolBodies.set(decl.name, execute);
        await rpc('tools.register', { decl });
        return async () => {
          toolBodies.delete(decl.name);
        };
      },
    },

    prompt: {
      layer: async (name, text, volatility) => {
        addLayer(name, text, volatility);
        await rpc('prompt.layer', {
          name,
          volatility,
          dynamic: typeof text === 'function',
          text: typeof text === 'function' ? null : text,
        });
        return async () => {};
      },
      skills: async (dir) => {
        await rpc('prompt.skills', { dir: path.resolve(appDir, dir) });
        return async () => {};
      },
    },

    store: {
      get: (key) => rpc('store.get', { key }),
      set: (key, value) => rpc('store.set', { key, value }),
      delete: (key) => rpc('store.delete', { key }),
      sessionGet: (sessionId, key) => rpc('store.sessionGet', { sessionId, key }),
      sessionSet: (sessionId, key, value) => rpc('store.sessionSet', { sessionId, key, value }),
    },

    ask: (a) => rpc('ask', a),

    connectors: {
      onChange: (fn) => hook('connector.changed', fn),
    },

    events: {
      emit: (e) => rpc('events.emit', e),
    },

    call: async (handler) => {
      callHandler = handler;
      return async () => {
        callHandler = null;
      };
    },

    files: {
      read: (handle, opts) => rpc('files.read', { handle, ...(opts ?? {}) }),
      bytes: async (handle, range) => {
        const b64 = await rpc('files.bytes', { handle, ...(range ?? {}) });
        return new Uint8Array(Buffer.from(b64, 'base64'));
      },
    },

    onReady: (fn) => {
      readyHooks.push(fn);
    },
    onDispose: (fn) => {
      disposeHooks.push(fn);
    },
  };

  if (has('tools.file')) {
    ctx.tools.file = (root) => rpc('tools.file', { root });
  }
  if (has('tools.shell') || has('exec')) {
    ctx.tools.shell = (root) => rpc('tools.shell', { root });
  }
  if (has('tools.image')) {
    ctx.tools.image = () => rpc('tools.image', {});
  }
  if (has('roots')) {
    ctx.roots = {
      request: (label, purpose, want, shape) =>
        rpc('roots.request', { label, purpose, want, shape }),
      list: () => rpc('roots.list', {}),
    };
  }
  if (has('sessions')) {
    ctx.sessions = {
      list: () => rpc('sessions.list', {}),
      open: (id) => rpc('sessions.open', { id }),
      append: (id, entry) => rpc('sessions.append', { id, ...entry }),
      spawn: (o) => rpc('sessions.spawn', o),
      continue: (id, text) => rpc('sessions.continue', { id, text }),
      wait: (id) => rpc('sessions.wait', { id }),
      onDeleted: (fn) => hook('session.deleted', fn),
    };
  }
  if (has('exec')) {
    ctx.sandbox = {
      exec: (argv, o) => rpc('sandbox.exec', { argv, ...(o ?? {}) }),
      wait: (runId) => rpc('sandbox.wait', { runId }),
      provideProvider: async (id) => {
        await rpc('sandbox.provide', { id });
        return async () => {};
      },
    };
  }
  if (has('secrets')) {
    ctx.secrets = {
      get: async (name) => (await rpc('secrets.get', { name })) ?? undefined,
      set: (name, value) => rpc('secrets.set', { name, value }),
    };
  }
  if (has('notifications')) {
    ctx.notify = (n) => rpc('notify', n);
  }
  if (has('scheduler')) {
    // `callId` rides in the params, as `tool.output` and `run.file` do:
    // it names the running call the core resolves the subject from.
    ctx.schedule = {
      create: (o) => rpc('schedule.create', { ...o, callId: calls.getStore() }),
      set: (id, patch) => rpc('schedule.set', { id, ...patch, callId: calls.getStore() }),
      remove: (id) => rpc('schedule.remove', { id, callId: calls.getStore() }),
      list: () => rpc('schedule.list', { callId: calls.getStore() }),
    };
  }
  if (has('scheduler.all')) {
    ctx.schedules = {
      all: () => rpc('schedules.all', {}),
      createFor: (app, draft) => rpc('schedules.createFor', { app, ...draft }),
      setFor: (app, id, patch) => rpc('schedules.setFor', { app, id, ...patch }),
      removeFor: (app, id) => rpc('schedules.removeFor', { app, id }),
      runs: (id) => rpc('schedules.runs', { id }),
      runNow: (id) => rpc('schedules.runNow', { id }),
      stop: (id) => rpc('schedules.stop', { id }),
      onChange: (fn) => hook('schedules.changed', fn),
    };
  }
  ctx.extensions = () => rpc('extensions', {});
  ctx.apps = { list: () => rpc('apps.list', {}) };
  ctx.models = { for: (app) => rpc('models.for', { app }) };
  ctx.inference = { run: (slot, request) => rpc('inference.run', { slot, request }) };
  ctx.projects = { list: (app) => rpc('projects.list', { app }) };
  if (has('readers')) {
    ctx.readers = {
      register: async (id, read) => {
        readerImpls.set(id, read);
        await rpc('readers.register', { id });
        return async () => {
          readerImpls.delete(id);
          await rpc('readers.unregister', { id });
        };
      },
    };
  }
  return ctx;
}

const noticeHooks = new Map();
function hook(kind, fn) {
  const set = noticeHooks.get(kind) ?? new Set();
  set.add(fn);
  noticeHooks.set(kind, set);
  return () => set.delete(fn);
}

// ---- Core-driven methods ------------------------------------------------

handlers.set('activate', async (params) => {
  const backend = require(path.join(params.appDir, 'backend.js'));
  appDefinition = backend && backend.default ? backend.default : backend;
  if (!appDefinition || typeof appDefinition.activate !== 'function') {
    throw new Error('backend.js default-exports no activate()');
  }
  await appDefinition.activate(buildContext(params));
  for (const fn of readyHooks) {
    Promise.resolve()
      .then(fn)
      .catch((e) => rpc('log', { level: 'error', message: `onReady: ${e.message}`, fields: null }));
  }
  return {};
});

handlers.set('tool.execute', async ({ name, callId, args, sessionId }) => {
  const body = toolBodies.get(name);
  if (!body) throw new Error(`no tool body bound for "${name}"`);
  const controller = new AbortController();
  runningTools.set(callId, controller);
  try {
    const run = {
      sessionId,
      callId,
      signal: controller.signal,
      progress: (output) => {
        void rpc('tool.output', { callId, output: String(output) });
      },
      file: async (data, ext) => {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
        return rpc('run.file', { callId, dataBase64: buffer.toString('base64'), ext });
      },
      artifact: (path) => rpc('run.artifact', { callId, path }),
    };
    const result = await calls.run(callId, () => body(args, run));
    // A published tool may return `{ text, gate }`: the gate names the web
    // origin a read touched and whether it was signed in, and the core
    // holds the caller's per-origin grant against it (§7.11).
    if (result && typeof result === 'object' && 'gate' in result) {
      return {
        result: typeof result.text === 'string' ? result.text : '',
        ...(result.gate ? { gate: result.gate } : {}),
      };
    }
    return { result: typeof result === 'string' ? result : JSON.stringify(result) };
  } finally {
    runningTools.delete(callId);
  }
});

handlers.set('tool.cancel', ({ callId }) => {
  runningTools.get(callId)?.abort();
  return {};
});

handlers.set('prompt.evaluate', async ({ name, sessionId, workspace, project }) => {
  const layer = dynamicLayers.get(name);
  if (!layer) return { text: '' };
  const text = await layer({ sessionId, workspace, project });
  return { text: typeof text === 'string' ? text : '' };
});

handlers.set('call', async ({ name, body, caller }) => {
  if (!callHandler) throw new Error('the app registered no call handler');
  const value = await callHandler(name, body, caller);
  return { value: value ?? null };
});

handlers.set('reader.invoke', async ({ id, handle, page }) => {
  const read = readerImpls.get(id);
  if (!read) throw new Error(`no reader registered for "${id}"`);
  const result = await read(handle, page === undefined ? undefined : { page });
  return {
    text: result && typeof result.text === 'string' ? result.text : '',
    ...(result && result.unreadable ? { unreadable: result.unreadable } : {}),
  };
});

handlers.set('notice', ({ kind, args }) => {
  for (const fn of noticeHooks.get(kind) ?? []) {
    try {
      fn(...(args ?? []));
    } catch {
      // A notice is informational; a throwing hook is the app's own bug.
    }
  }
  return {};
});

handlers.set('dispose', async () => {
  appAbort.abort();
  for (const fn of disposeHooks) {
    await Promise.resolve()
      .then(fn)
      .catch(() => {});
  }
  if (appDefinition && typeof appDefinition.deactivate === 'function') {
    await appDefinition.deactivate();
  }
  setTimeout(() => process.exit(0), 20).unref();
  return {};
});
