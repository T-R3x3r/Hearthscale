// The last part of a bundled MCP server's prelude: the web globals a
// server gets beyond a backend's (`URL`, `URLSearchParams`, `crypto`,
// `fetch` with `Headers`, `Request` and `Response`, and a console on the
// standard streams), its modules as Node loads them, and its lifecycle.
// The daemon's `start` names the entry under `/app`; the start answers
// once the entry finished evaluating, or with the words it threw. What
// the daemon sends as `mcp.in` arrives on `process.stdin`. An uncaught
// error or an unhandled rejection ends the server in its words, as it
// ends a Node process, and so does going idle with no input to read.

const {
  op_hs_url_parse,
  op_hs_url_set,
  op_hs_form_parse,
  op_hs_form_serialize,
  op_hs_random,
  op_hs_resolve,
  op_hs_module,
  op_hs_builtins,
} = core.ops;

// ---- URL -------------------------------------------------------------------

/** The parts of a parsed URL, in the order the URL ops answer them. */
const URL_PARTS = [
  'href',
  'origin',
  'protocol',
  'username',
  'password',
  'host',
  'hostname',
  'port',
  'pathname',
  'search',
  'hash',
];

/** Ties search parameters to the URL whose query they are. */
let linkParams;

class URLSearchParams {
  #pairs = [];
  #owner = null;

  constructor(init) {
    if (init === undefined || init === null) return;
    if (typeof init === 'string') {
      this.#pairs = op_hs_form_parse(init.startsWith('?') ? init.slice(1) : init);
    } else if (typeof init[Symbol.iterator] === 'function') {
      for (const pair of init) this.#pairs.push([String(pair[0]), String(pair[1])]);
    } else {
      for (const [name, value] of Object.entries(init)) this.#pairs.push([name, String(value)]);
    }
  }

  static {
    linkParams = (params, owner, search) => {
      params.#owner = owner;
      params.#pairs = op_hs_form_parse(search.startsWith('?') ? search.slice(1) : search);
    };
  }

  #changed() {
    if (this.#owner) this.#owner.search = this.toString();
  }

  get size() {
    return this.#pairs.length;
  }

  append(name, value) {
    this.#pairs.push([String(name), String(value)]);
    this.#changed();
  }

  delete(name, value) {
    this.#pairs = this.#pairs.filter(
      ([n, v]) => n !== String(name) || (value !== undefined && v !== String(value)),
    );
    this.#changed();
  }

  get(name) {
    return this.#pairs.find(([n]) => n === String(name))?.[1] ?? null;
  }

  getAll(name) {
    return this.#pairs.filter(([n]) => n === String(name)).map(([, v]) => v);
  }

  has(name, value) {
    return this.#pairs.some(
      ([n, v]) => n === String(name) && (value === undefined || v === String(value)),
    );
  }

  set(name, value) {
    const key = String(name);
    const at = this.#pairs.findIndex(([n]) => n === key);
    if (at === -1) {
      this.#pairs.push([key, String(value)]);
    } else {
      this.#pairs[at] = [key, String(value)];
      this.#pairs = this.#pairs.filter(([n], i) => n !== key || i === at);
    }
    this.#changed();
  }

  sort() {
    this.#pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    this.#changed();
  }

  forEach(fn, self) {
    for (const [name, value] of this.#pairs) fn.call(self, value, name, this);
  }

  keys() {
    return this.#pairs.map(([n]) => n)[Symbol.iterator]();
  }

  values() {
    return this.#pairs.map(([, v]) => v)[Symbol.iterator]();
  }

  entries() {
    return this.#pairs.map(([n, v]) => [n, v])[Symbol.iterator]();
  }

  [Symbol.iterator]() {
    return this.entries();
  }

  toString() {
    return op_hs_form_serialize(this.#pairs);
  }
}

class URL {
  #parts;
  #params = new URLSearchParams();

  constructor(url, base) {
    const parts = op_hs_url_parse(String(url), base === undefined ? null : String(base));
    if (parts === null) {
      const error = new TypeError('Invalid URL');
      error.code = 'ERR_INVALID_URL';
      error.input = String(url);
      throw error;
    }
    this.#take(parts);
  }

  static canParse(url, base) {
    return op_hs_url_parse(String(url), base === undefined ? null : String(base)) !== null;
  }

  static parse(url, base) {
    return URL.canParse(url, base) ? new URL(url, base) : null;
  }

  #take(parts) {
    this.#parts = Object.fromEntries(URL_PARTS.map((name, i) => [name, parts[i]]));
    linkParams(this.#params, this, this.#parts.search);
  }

  #set(name, value) {
    const parts = op_hs_url_set(this.#parts.href, name, String(value));
    if (parts === null) throw new TypeError('Invalid URL');
    this.#take(parts);
  }

  get searchParams() {
    return this.#params;
  }

  toString() {
    return this.#parts.href;
  }

  toJSON() {
    return this.#parts.href;
  }

  static {
    for (const name of URL_PARTS) {
      Object.defineProperty(URL.prototype, name, {
        get() {
          return this.#parts[name];
        },
        set:
          name === 'origin'
            ? undefined
            : function (value) {
                this.#set(name, value);
              },
        enumerable: true,
        configurable: true,
      });
    }
  }
}

// ---- crypto ----------------------------------------------------------------

function getRandomValues(array) {
  if (
    !ArrayBuffer.isView(array) ||
    array instanceof Float32Array ||
    array instanceof Float64Array
  ) {
    throw new DOMException('The provided value is not an integer typed array', 'TypeMismatchError');
  }
  if (array.byteLength > 65536) {
    throw new DOMException(
      `The ArrayBufferView's byte length (${array.byteLength}) exceeds 65536`,
      'QuotaExceededError',
    );
  }
  new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(
    op_hs_random(array.byteLength),
  );
  return array;
}

function randomUUID() {
  const bytes = op_hs_random(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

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
  if (typeof body === 'string') return [core.encode(body), 'text/plain;charset=UTF-8'];
  if (body instanceof URLSearchParams) {
    return [core.encode(body.toString()), 'application/x-www-form-urlencoded;charset=UTF-8'];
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
  URL,
  URLSearchParams,
  crypto: { getRandomValues, randomUUID },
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
op_hs_builtins(
  JSON.stringify(
    Object.fromEntries([...BUILTINS].map(([name, exports]) => [name, Object.keys(exports)])),
  ),
);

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
