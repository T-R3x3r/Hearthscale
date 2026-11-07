// The third part of an app backend's prelude, after the web-standard
// globals: the console, the backend's `ctx`, built for each activation
// with every member, each one the manifest does not open refusing its
// calls in words, and the daemon's
// requests (`activate`, `tool.execute`, `tool.cancel`, `reader.invoke`,
// `dispose`). The backend's code is
// `hearthscale:backend`: an ES module with a default export, or a
// CommonJS script that sets `module.exports`.

const line =
  (error) =>
  (...parts) =>
    print(parts.map(show).join(' '), error);
globalThis.console = {
  log: line(false),
  info: line(false),
  debug: line(false),
  warn: line(true),
  error: line(true),
};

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

const asBytes = (value) => (typeof value === 'string' ? encodeUtf8(value) : new Uint8Array(value));

/** A value of `ctx.db` as it crosses: bytes as `{ $bytes }`. */
const dbValue = (value) =>
  value instanceof Uint8Array || value instanceof ArrayBuffer
    ? { $bytes: toBase64(new Uint8Array(value)) }
    : value;
const dbParams = (params) =>
  params === undefined || params === null
    ? undefined
    : Array.isArray(params)
      ? params.map(dbValue)
      : Object.fromEntries(Object.entries(params).map(([name, value]) => [name, dbValue(value)]));
/** A row as it arrived, its bytes as a `Uint8Array`. */
const dbRow = (row) =>
  Object.fromEntries(
    Object.entries(row).map(([name, value]) => [
      name,
      value !== null && typeof value === 'object' && '$bytes' in value
        ? fromBase64(value.$bytes)
        : value,
    ]),
  );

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

/** The `on` of a sensor the platform watches, whose events are
 *  `<word>.<event>` for each event `watched` names by the name `on` takes,
 *  and `<word>.ended`: a hook of a watched event starts the watch while
 *  none runs, and the last one that goes ends it. A watch that ends, as at
 *  the stop of all sensors, or cannot start, says why on `ended`, and the
 *  next hook of a watched event starts it again. */
function watchedOn(word, watched) {
  let hooked = 0;
  let watching = false;
  onEvent(`${word}.ended`, () => {
    watching = false;
  });
  const ended = (reason) => {
    for (const fn of eventHooks.get(`${word}.ended`) ?? []) fn({ reason });
  };
  return (event, fn) => {
    if (!Object.hasOwn(watched, event)) return onEvent(`${word}.ended`, (d) => fn(d));
    const off = onEvent(`${word}.${watched[event]}`, (d) => fn(d));
    hooked += 1;
    if (!watching) {
      watching = true;
      rpc(`${word}.watch`, {}).catch((e) => ended(words(e)));
    }
    let on = true;
    return () => {
      if (!on) return;
      on = false;
      off();
      hooked -= 1;
      if (hooked === 0 && watching) {
        watching = false;
        void rpc(`${word}.unwatch`, {}).catch(() => {});
      }
    };
  };
}

let nextListener = 1;

/** A port the backend listens on. The id is chosen here and its handler
 *  set before the core binds the port, so no connection arrives unheard;
 *  each connection reaches `onConnection` before its first bytes. */
async function listenerOf(port, onConnection) {
  const id = `l${nextListener++}`;
  const off = onEvent('net.accepted', (d) => {
    if (d.listener === id) onConnection(connectionOf(d.conn, 'plain'));
  });
  try {
    await rpc('net.listen', { listener: id, port });
  } catch (e) {
    off();
    throw e;
  }
  return {
    port,
    close: async () => {
      off();
      await rpc('net.unlisten', { listener: id });
    },
  };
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

/** The methods of a member that answer at once rather than a promise:
 *  its hooks. */
const HOOKS = new Set(['on', 'register']);

/** The refusal of a call whose manifest entry is missing, in the words
 *  the platform refuses it in. */
const refusal = (missing) => new Error(`capability.denied: ${missing}`);

/** A member's methods, as they are while `missing` is null; else each one
 *  refusing in words that name what the manifest lacks: a method that
 *  answers a promise rejects, a completion's stream rejects as it is
 *  read, and a hook throws. */
function gated(missing, methods) {
  if (missing === null) return methods;
  const refused = (name) => {
    if (HOOKS.has(name))
      return () => {
        throw refusal(missing);
      };
    if (name === 'complete')
      return () => ({
        [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(refusal(missing)) }),
      });
    return () => Promise.reject(refusal(missing));
  };
  return Object.fromEntries(Object.keys(methods).map((name) => [name, refused(name)]));
}

/** The context for one activation. Every member and method is present;
 *  one whose manifest entry, trigger or part is missing refuses each call
 *  in words that name it. */
function buildContext(params) {
  const uses = new Set(params.uses);
  /** Null while `uses` names the entry; else the words of its absence. */
  const using = (entry) => (uses.has(entry) ? null : `the manifest does not use "${entry}"`);
  /** Null while the manifest declares a trigger of the kind; else the
   *  words of its absence. */
  const triggered = (kind) =>
    params.triggers.some((t) => t.kind === kind)
      ? null
      : `the manifest declares no ${kind} trigger`;
  const reaches =
    params.environment.network.length > 0 ||
    params.environment.listen.length > 0 ||
    uses.has('net.ask') ||
    params.accounts;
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
  ctx.store = gated(using('store'), {
    get: (key) => rpc('store.get', { key }),
    set: (key, value) => rpc('store.set', { key, value }),
    delete: (key) => rpc('store.delete', { key }),
  });
  ctx.events = {
    ...gated(using('events'), { emit: (event) => rpc('events.emit', event) }),
    ...gated(params.publishes ? null : 'the manifest offers no event in "capabilities.events"', {
      publish: (event, data) => rpc('events.publish', { event, data: data ?? null }),
    }),
  };
  ctx.skills = gated(params.agent ? null : 'the manifest declares no agent to carry skills', {
    add: (skill) => rpc('skills.add', skill),
    remove: (name) => rpc('skills.remove', { name }),
    list: () => rpc('skills.list', {}),
  });
  // The platform refuses a source the manifest does not name in words that
  // name its entry.
  ctx.capture = {
    devices: (source) => rpc('capture.devices', { source }),
    start: (source, options) => rpc('capture.start', { ...(options ?? {}), source }),
    ...gated(
      [...uses].some((u) => u.startsWith('capture.'))
        ? null
        : 'the manifest does not use a "capture.*" entry',
      {
        stop: (capture) => rpc('capture.stop', { capture }),
        on: (event, fn) =>
          event === 'chunk'
            ? onEvent('capture.chunk', (d) =>
                fn(
                  d.kind === 'audio'
                    ? { ...d, pcm: fromBase64(d.pcm) }
                    : { ...d, image: fromBase64(d.image) },
                ),
              )
            : onEvent('capture.ended', (d) => fn(d)),
      },
    ),
  };
  ctx.desktop = {
    ...gated(using('desktop.context'), {
      context: () => rpc('desktop.context', {}),
      watch: () => rpc('desktop.watch', {}),
      unwatch: () => rpc('desktop.unwatch', {}),
      on: (event, fn) =>
        onEvent(event === 'change' ? 'desktop.change' : 'desktop.ended', (d) => fn(d)),
    }),
    ...gated(using('desktop.around'), {
      around: () => rpc('desktop.around'),
    }),
    ...gated(using('desktop.actions'), {
      front: () => rpc('desktop.front'),
      type: (text, options) => rpc('desktop.type', { text, ...options }),
      paste: (text, options) => rpc('desktop.paste', { text, ...options }),
      keys: (keys) => rpc('desktop.keys', { keys }),
    }),
  };
  ctx.controllers = gated(using('input.controller'), {
    list: () => rpc('controllers.list', {}),
    rumble: (controller, rumble) => rpc('controllers.rumble', { ...(rumble ?? {}), controller }),
    on: watchedOn('controllers', { change: 'change' }),
  });
  ctx.system = gated(using('system.state'), {
    state: () => rpc('system.state', {}),
    on: watchedOn('system', { change: 'change', mediaKey: 'media-key' }),
  });
  ctx.overlay = gated(using('desktop.overlay'), {
    show: (note) => rpc('overlay.show', note),
    hide: () => rpc('overlay.hide', {}),
    view: async (surface, options) =>
      (await rpc('overlay.view', { ...(options ?? {}), surface })).overlay,
    close: (overlay) => rpc('overlay.close', { overlay }),
    on: (_event, fn) => onEvent('overlay.closed', (d) => fn(d)),
  });
  ctx.handoff = gated(using('sessions'), {
    handoff: (request) => rpc('handoff', request),
  }).handoff;
  ctx.triggers = {
    ...gated(params.triggers.length > 0 ? null : 'the manifest declares no trigger', {
      on: (name, fn) =>
        onEvent('trigger', (d) => {
          if (d.name === name) fn(d.data, { kind: d.kind });
        }),
    }),
    ...gated(triggered('folder'), {
      watch: (name, at) => rpc('triggers.watch', { ...at, name }),
      unwatch: (name, at) => rpc('triggers.unwatch', { ...(at ?? {}), name }),
    }),
    hotkeys: gated(triggered('hotkey'), {
      arm: (name, on) => rpc('triggers.arm', { name, on }),
      list: () => rpc('triggers.hotkeys', {}),
      on: (_event, fn) => onEvent('triggers.hotkeys', (d) => fn(d.hotkeys)),
    }),
  };
  ctx.alarms = gated(triggered('time'), {
    set: (alarm) =>
      rpc('alarms.set', {
        ...alarm,
        ...(alarm.at instanceof Date && { at: alarm.at.toISOString() }),
      }),
    clear: (id) => rpc('alarms.clear', { id }),
    list: () => rpc('alarms.list', {}),
  });
  ctx.index = gated(using('index'), {
    put: async (document) => (await rpc('index.put', { document })).passages,
    remove: (source) => rpc('index.remove', { source }),
    search: (query, limit) => rpc('index.search', { query, ...(limit !== undefined && { limit }) }),
    watch: (at) => rpc('index.watch', at),
    unwatch: (at) => rpc('index.unwatch', at),
  });
  ctx.models = gated(using('models'), {
    complete: (request, signal) => completion(request, signal),
    list: (options) => rpc('models.list', options ?? {}),
    servers: () => rpc('models.servers', {}),
    discover: (server, search) => rpc('models.discover', { ...search, server }),
    repository: (server, repo) => rpc('models.repository', { server, repo }),
    recommended: (kind) => rpc('models.recommended', { kind }),
    install: (target) => rpc('models.install', { target }),
    on: (event, fn) =>
      event === 'chosen'
        ? onEvent('models.chosen', fn)
        : onEvent('models.download', (d) => fn(d.download)),
    for: (app) => rpc('models.for', app ? { app } : {}),
    effective: (kind, app) => rpc('models.effective', { kind, ...(app && { app }) }),
    languages: () => rpc('models.languages', {}),
    listen: async (options) => {
      const { stream } = await rpc('models.listen', options ?? {});
      // Each part leaves after the one before it has reached the Server,
      // so the Server hears the sound in the order it was written.
      let sending = Promise.resolve();
      return {
        id: stream,
        write: (pcm) => {
          const body = { stream, pcm: toBase64(asBytes(pcm)) };
          const sent = sending.then(() => rpc('models.listen.audio', body));
          sending = sent.catch(() => {});
          return sent;
        },
        end: () => rpc('models.listen.end', { stream }),
        close: () => rpc('models.listen.close', { stream }),
        on: (event, fn) =>
          onEvent('listen.event', (d) => {
            if (d.stream === stream && d.type === event) fn(d);
          }),
      };
    },
  });
  ctx.jobs = gated(using('jobs'), {
    submit: (request) => rpc('jobs.submit', request),
    get: (id) => rpc('jobs.get', { id }),
    cancel: (id) => rpc('jobs.cancel', { id }),
    on: (_event, fn) => onEvent('job.progress', (d) => fn(d.job)),
  });
  ctx.roots = gated(using('roots'), {
    list: () => rpc('roots.list', {}),
    request: (purpose, shape) => rpc('roots.request', { purpose, shape }),
  });
  ctx.fs = {
    read: async (at, options) => (await rpc('fs.read', { ...at, ...(options ?? {}) })).text,
    readBytes: async (at, range) =>
      fromBase64((await rpc('fs.readBytes', { ...at, ...(range && { range }) })).bytes),
    list: (at) => rpc('fs.list', at),
    stat: (at) => rpc('fs.stat', at),
    write: (at, text) => rpc('fs.write', { ...at, text }),
    writeBytes: (at, bytes) => rpc('fs.writeBytes', { ...at, bytes: toBase64(asBytes(bytes)) }),
    edit: (at, oldText, newText) => rpc('fs.edit', { ...at, old: oldText, new: newText }),
    mkdir: (at) => rpc('fs.mkdir', at),
    rename: (at, to) => rpc('fs.rename', { ...at, to }),
    remove: (at, options) => rpc('fs.remove', { ...at, ...(options ?? {}) }),
    export: (asset, at) => rpc('fs.export', { ...at, asset }),
  };
  ctx.db = gated(using('db'), {
    query: async (sql, params) =>
      (await rpc('db.query', { sql, params: dbParams(params) })).map(dbRow),
    exec: (sql, params) => rpc('db.exec', { sql, params: dbParams(params) }),
    batch: (statements) =>
      rpc('db.batch', {
        statements: statements.map(({ sql, params }) => ({ sql, params: dbParams(params) })),
      }),
  });
  ctx.net = {
    ...gated(
      reaches
        ? null
        : 'the manifest declares no host in "environment.network", no port in "environment.listen" and no "accounts", and does not use "net.ask"',
      {
        fetch: (request) => rpc('net.fetch', request),
        connect: async (host, port, tls) => {
          const answer = await rpc('net.connect', { host, port, tls });
          return connectionOf(answer.conn, answer.state);
        },
      },
    ),
    ...gated(
      params.environment.listen.length > 0
        ? null
        : 'the manifest declares no port in "environment.listen"',
      { listen: (port, onConnection) => listenerOf(port, onConnection) },
    ),
    ...gated(using('net.ask'), { ask: (request) => rpc('net.ask', request) }),
  };
  ctx.accounts = gated(params.accounts ? null : 'the manifest uses no accounts', {
    list: () => rpc('accounts.list', {}),
    add: (provider) => rpc('accounts.add', { provider }),
    credential: (id) => rpc('accounts.credential', { id }),
  });
  ctx.exec = gated(using('exec'), {
    run: async (argv, cwd, options) => {
      const answer = await rpc('exec.run', { argv, cwd, ...(options ?? {}) });
      return runOf(answer.run);
    },
  });
  ctx.secrets = gated(using('secrets'), {
    get: (name) => rpc('secrets.get', { name }),
    set: (name, value) => rpc('secrets.set', { name, value }),
    delete: (name) => rpc('secrets.delete', { name }),
  });
  ctx.notify = gated(using('notifications'), {
    notify: (notice) => rpc('notify', notice),
  }).notify;
  ctx.notifications = gated(using('notifications'), {
    on: (event, fn) => {
      if (event !== 'action') throw new TypeError('ctx.notifications.on hears "action"');
      return onEvent('notice.action', (d) => fn(d));
    },
  });
  ctx.sessions = gated(using('sessions'), {
    list: () => rpc('sessions.list', {}),
    open: (id) => rpc('sessions.open', { id }),
    create: (body) => rpc('sessions.create', body ?? {}),
    send: (id, text) => rpc('sessions.send', { id, text }),
    wait: (id) => rpc('sessions.wait', { id }),
    on: (event, fn) =>
      event === 'deleted'
        ? onEvent('session.deleted', (d) => fn(d.id))
        : onEvent('session.finished', fn),
  });
  ctx.capabilities = gated(using('catalogue'), {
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
  });
  ctx.ask = (question) => rpc('ask', question);
  ctx.region = () => rpc('region', {});
  ctx.surfaces = {
    show: (surface, options) => {
      if (
        options !== undefined &&
        (typeof options !== 'object' || options === null || Array.isArray(options))
      ) {
        throw new TypeError(
          'ctx.surfaces.show takes the surface and an object { app?, path?, file?, asset? }',
        );
      }
      return rpc('surfaces.show', { ...(options ?? {}), surface });
    },
  };
  ctx.surface = gated(using('surface'), {
    command: (op, args) => rpc('surface.command', { op, args: args ?? {} }),
  });
  ctx.projects = gated(using('sessions.create'), {
    list: (app) => rpc('projects.list', app ? { app } : {}),
  });
  ctx.peers = gated(using('peers'), {
    list: () => rpc('peers.list', {}),
    send: (room, data) => rpc('peers.send', { room, data }),
    leave: (room) => rpc('peers.leave', { room }),
    on: (event, fn) => {
      switch (event) {
        case 'message':
          return onEvent('peers.message', fn);
        case 'ended':
          return onEvent('peers.ended', (d) => fn(d.room));
        default:
          return onEvent('peers.changed', (d) => fn(d.room));
      }
    },
  });
  ctx.readers = gated(using('readers'), {
    register: (format, read) => {
      readers.set(format, read);
      void rpc('readers.register', { format });
      return () => {
        readers.delete(format);
        void rpc('readers.unregister', { format });
      };
    },
  });
  return ctx;
}

// ---- The backend's code ----------------------------------------------------

/** The backend's export: a CommonJS script's `module.exports`, or an ES
 *  module's namespace. A source that does not compile as a function body
 *  holds module syntax and loads as an ES module. */
async function load(source) {
  const [run, error] = core.compileFunction(source, 'hearthscale:backend', undefined, [
    'exports',
    'require',
    'module',
  ]);
  if (error) {
    if (!error.isCompileError) throw error.thrown;
    return import('hearthscale:backend');
  }
  const module = { exports: {} };
  const require = (name) => {
    if (name === '@hearthscale/app') return {};
    throw new Error(
      `backend.js requires "${name}", which a backend cannot load: hearthscale pack bundles what it imports`,
    );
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
