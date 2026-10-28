// The last part of a bundled MCP server's prelude: the web globals a
// server gets beyond a backend's (`fetch` with `Headers`, `Request` and
// `Response`, and a console on the standard streams), its modules as Node
// loads them, and its lifecycle.
// The daemon's `start` names the entry under `/app`; the start answers
// once the entry finished evaluating, or with the words it threw. What
// the daemon sends as `mcp.in` arrives on `process.stdin`. An uncaught
// error or an unhandled rejection ends the server in its words, as it
// ends a Node process, and so does going idle with no input to read.

const { op_hs_resolve, op_hs_module } = core.ops;

// ---- fetch -----------------------------------------------------------------

class Headers {
  #map = new Map();

  constructor(init) {
    if (init === undefined || init === null) return;
    const pairs =
      init instanceof Headers || typeof init[Symbol.iterator] === 'function'
        ? init
        : Object.entries(init);
    for (const [name, value] of pairs) this.append(name, value);
  }

  append(name, value) {
    const key = String(name).toLowerCase();
    const held = this.#map.get(key);
    this.#map.set(key, held === undefined ? String(value) : `${held}, ${value}`);
  }

  set(name, value) {
    this.#map.set(String(name).toLowerCase(), String(value));
  }

  get(name) {
    return this.#map.get(String(name).toLowerCase()) ?? null;
  }

  has(name) {
    return this.#map.has(String(name).toLowerCase());
  }

  delete(name) {
    this.#map.delete(String(name).toLowerCase());
  }

  forEach(fn, self) {
    for (const [name, value] of this) fn.call(self, value, name, this);
  }

  keys() {
    return [...this.#map.keys()].sort()[Symbol.iterator]();
  }

  *entries() {
    for (const name of this.keys()) yield [name, this.#map.get(name)];
  }

  values() {
    return [...this.entries()].map(([, v]) => v)[Symbol.iterator]();
  }

  [Symbol.iterator]() {
    return this.entries();
  }
}

/** A body as bytes, and the content type it implies. */
function bodyOf(body) {
  if (body === undefined || body === null) return [null, null];
  if (typeof body === 'string') return [encodeUtf8(body), 'text/plain;charset=UTF-8'];
  if (body instanceof URLSearchParams) {
    return [encodeUtf8(body.toString()), 'application/x-www-form-urlencoded;charset=UTF-8'];
  }
  return [bytesOf(body), null];
}

/** The bytes a body holds, without reading it. */
let peek;

class Body {
  #bytes;
  #used = false;

  constructor(bytes) {
    this.#bytes = bytes;
  }

  static {
    peek = (body) => body.#bytes;
  }

  get bodyUsed() {
    return this.#used;
  }

  #take() {
    if (this.#used) throw new TypeError('Body is unusable: Body has already been read');
    this.#used = true;
    return this.#bytes ?? new Uint8Array(0);
  }

  async arrayBuffer() {
    const bytes = this.#take();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }

  async bytes() {
    return new Uint8Array(this.#take());
  }

  async text() {
    return core.decode(this.#take());
  }

  async json() {
    return JSON.parse(await this.text());
  }
}

class Request extends Body {
  constructor(input, init = {}) {
    const from = input instanceof Request ? input : null;
    const [bytes, type] = bodyOf(init.body);
    super(bytes);
    this.url = from ? from.url : new URL(String(input)).href;
    this.method = String(init.method ?? from?.method ?? 'GET').toUpperCase();
    this.headers = new Headers(init.headers ?? from?.headers);
    if (type && !this.headers.has('content-type')) this.headers.set('content-type', type);
    this.signal = init.signal ?? from?.signal ?? null;
  }
}

class Response extends Body {
  constructor(body, init = {}) {
    const [bytes, type] = bodyOf(body);
    super(bytes);
    this.status = init.status ?? 200;
    this.statusText = init.statusText ?? '';
    this.headers = new Headers(init.headers);
    if (type && !this.headers.has('content-type')) this.headers.set('content-type', type);
    this.url = init.url ?? '';
    this.redirected = false;
    this.type = 'basic';
  }

  get ok() {
    return this.status >= 200 && this.status < 300;
  }

  static json(data, init = {}) {
    const headers = new Headers(init.headers);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    return new Response(JSON.stringify(data), { ...init, headers });
  }
}

/** One HTTP request through the daemon's relay, to the hosts the server's
 *  network names; the body travels whole each way. */
async function fetch(input, init) {
  const request = new Request(input, init);
  const signal = request.signal;
  signal?.throwIfAborted();
  const payload = peek(request);
  const headers = Object.fromEntries(request.headers);
  // A fetch names its client, as every web fetch does: some services
  // refuse a request that names none.
  if (!request.headers.has('user-agent')) headers['user-agent'] = 'Hearthscale';
  const sent = rpc('net.fetch', {
    url: request.url,
    method: request.method,
    headers,
    ...(payload && { body: toBase64(payload) }),
  });
  const answer = await (signal
    ? new Promise((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        sent.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
      })
    : sent);
  return new Response(fromBase64(answer.body), {
    status: answer.status,
    headers: answer.headers,
    url: request.url,
  });
}

const console = {};
for (const [name, out] of [
  ['log', stdout],
  ['info', stdout],
  ['debug', stdout],
  ['warn', stderr],
  ['error', stderr],
  ['trace', stderr],
]) {
  console[name] = (...parts) => out.write(`${parts.map(show).join(' ')}\n`);
}

Object.assign(globalThis, {
  fetch,
  Headers,
  Request,
  Response,
  console,
});

// ---- Modules ---------------------------------------------------------------

/** The CommonJS modules by path, each loaded once. */
const commonjs = new Map();

function builtin(name) {
  const found = BUILTINS.get(name);
  if (!found) throw new Error(`a bundled MCP server cannot load node:${name}`);
  return found;
}

/** What a module exports when CommonJS code requires it. */
function load(file, format) {
  if (format === 'builtin') return builtin(file.slice('node:'.length));
  const held = commonjs.get(file);
  if (held) return held.exports;
  if (format === 'esm') {
    throw new Error(`require() of the ES module ${file} is not supported: import it instead`);
  }
  const [url, source] = op_hs_module(file);
  const module = {
    id: file,
    filename: file,
    path: path.dirname(file),
    exports: {},
    loaded: false,
    children: [],
  };
  commonjs.set(file, module);
  try {
    if (format === 'json') {
      module.exports = JSON.parse(source);
    } else {
      const body = source.startsWith('#!') ? `//${source}` : source;
      const [run, error] = core.compileFunction(body, url, undefined, [
        'exports',
        'require',
        'module',
        '__filename',
        '__dirname',
      ]);
      if (error) throw error.thrown;
      module.require = requireFrom(file);
      run.call(module.exports, module.exports, module.require, module, file, module.path);
    }
  } catch (e) {
    commonjs.delete(file);
    throw e;
  }
  module.loaded = true;
  return module.exports;
}

/** The `require` of the CommonJS module at `referrer`. */
function requireFrom(referrer) {
  const resolve = (specifier) => {
    try {
      return op_hs_resolve(String(specifier), referrer);
    } catch (e) {
      const error = new Error(words(e));
      if (error.message.startsWith('Cannot find')) error.code = 'MODULE_NOT_FOUND';
      throw error;
    }
  };
  const require = (specifier) => load(...resolve(specifier));
  require.resolve = (specifier) => resolve(specifier)[0];
  return require;
}

Object.defineProperty(globalThis, Symbol.for('hearthscale.node'), {
  value: Object.freeze({ builtin, load }),
});

// ---- Lifecycle -------------------------------------------------------------

let started = false;

const ended = (why) => (e) => exit(`${why}: ${failure(e)}`);

core.setUnhandledPromiseRejectionHandler((_promise, reason) => {
  ended('an unhandled rejection')(reason);
  return true;
});
core.setReportExceptionCallback(ended('an uncaught exception'));

onEvent('mcp.in', ({ line }) => {
  try {
    stdin.push(Buffer.from(`${line}\n`));
  } catch (e) {
    ended('an uncaught exception')(e);
  }
});

handlers.set('start', async ({ entry, env, platform }) => {
  Object.assign(process.env, env);
  process.argv = ['node', entry];
  process.platform = platform;
  try {
    await import(entry);
  } catch (e) {
    throw new Error(failure(e));
  }
  started = true;
  return null;
});

return {
  receive,
  failed: (text) => exit(text),
  idle: () => {
    if (started && !stdin.reading()) process.exit();
  },
};
