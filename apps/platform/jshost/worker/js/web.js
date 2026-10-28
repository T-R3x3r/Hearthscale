// The second part of the prelude of an app backend and of a bundled MCP
// server: the web-standard globals the engine lacks, among them `URL`,
// `Blob`, `crypto` and a `TextDecoder` of every WHATWG encoding. Timers run their
// callbacks in the async context they were set in; base64 is decoded and
// encoded by ops, so large values cost no JavaScript loop.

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
globalThis.setTimeout = (fn, ms, ...args) =>
  core.createTimer(bound(fn, args), ms, undefined, false, true);
globalThis.setInterval = (fn, ms, ...args) =>
  core.createTimer(bound(fn, args), ms, undefined, true, true);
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

const { op_hs_utf8_length, op_hs_utf8_write } = core.ops;

/** A string as UTF-8 bytes, in a buffer the isolate's cap counts. */
const encodeUtf8 = (text) => {
  const s = String(text);
  const bytes = new Uint8Array(op_hs_utf8_length(s));
  op_hs_utf8_write(s, bytes);
  return bytes;
};

class TextEncoder {
  get encoding() {
    return 'utf-8';
  }
  encode(text = '') {
    return encodeUtf8(text);
  }
}

const { op_hs_encoding_name, op_hs_decoder_new, op_hs_decoder_decode, op_hs_decoder_drop } =
  core.ops;

/** Ends the decoder of a `TextDecoder` the collector took. */
const decoders = new FinalizationRegistry((id) => op_hs_decoder_drop(id));

/** Bytes as a view of their own buffer. */
const viewOf = (bytes) =>
  ArrayBuffer.isView(bytes)
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);

class TextDecoder {
  #id;
  #encoding;
  #fatal;
  #ignoreBOM;

  constructor(label = 'utf-8', options = {}) {
    const encoding = op_hs_encoding_name(String(label));
    if (encoding === '') {
      throw new RangeError(`The encoding label provided ('${label}') is invalid.`);
    }
    this.#encoding = encoding;
    this.#fatal = Boolean(options.fatal);
    this.#ignoreBOM = Boolean(options.ignoreBOM);
    this.#id = op_hs_decoder_new(encoding, this.#ignoreBOM);
    decoders.register(this, this.#id);
  }

  get encoding() {
    return this.#encoding;
  }

  get fatal() {
    return this.#fatal;
  }

  get ignoreBOM() {
    return this.#ignoreBOM;
  }

  decode(bytes, options = {}) {
    const view = bytes === undefined ? new Uint8Array(0) : viewOf(bytes);
    return op_hs_decoder_decode(this.#id, view, Boolean(options.stream), this.#fatal);
  }
}

const { op_hs_base64_encode, op_hs_base64_decode, op_hs_atob, op_hs_btoa } = core.ops;

/** Bytes as base64. */
const toBase64 = (bytes) => op_hs_base64_encode(bytes, false);

/** Base64 as bytes, in a buffer the isolate's cap counts: three bytes for
 *  each four characters before the first `=`, cut to what the characters
 *  that are base64 make. */
const fromBase64 = (text) => {
  const s = String(text);
  const end = s.indexOf('=');
  const bytes = new Uint8Array(Math.floor(((end < 0 ? s.length : end) * 3) / 4));
  const written = op_hs_base64_decode(s, bytes);
  return written === bytes.length ? bytes : bytes.slice(0, written);
};

globalThis.btoa = (text) => {
  const encoded = op_hs_btoa(String(text));
  if (encoded === null) throw new DOMException('Invalid character', 'InvalidCharacterError');
  return encoded;
};
globalThis.atob = (text) => {
  const decoded = op_hs_atob(String(text));
  if (decoded === null) {
    throw new DOMException(
      'The string to be decoded is not correctly encoded.',
      'InvalidCharacterError',
    );
  }
  return decoded;
};

const {
  op_hs_url_parse,
  op_hs_url_set,
  op_hs_form_parse,
  op_hs_form_serialize,
  op_hs_random_fill,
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

// ---- Blob ------------------------------------------------------------------

class Blob {
  #bytes;
  #type;

  constructor(parts = [], options = {}) {
    const chunks = Array.from(parts, (part) =>
      part instanceof Blob
        ? part.#bytes
        : ArrayBuffer.isView(part) || part instanceof ArrayBuffer
          ? viewOf(part)
          : encodeUtf8(String(part)),
    );
    this.#bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
    let at = 0;
    for (const chunk of chunks) {
      this.#bytes.set(chunk, at);
      at += chunk.byteLength;
    }
    const type = options.type === undefined ? '' : String(options.type);
    this.#type = /^[ -~]*$/.test(type) ? type.toLowerCase() : '';
  }

  get size() {
    return this.#bytes.byteLength;
  }

  get type() {
    return this.#type;
  }

  slice(start = 0, end = this.size, type = '') {
    const part = new Blob([], { type });
    part.#bytes = this.#bytes.slice(start, end);
    return part;
  }

  async arrayBuffer() {
    return this.#bytes.slice().buffer;
  }

  async bytes() {
    return this.#bytes.slice();
  }

  async text() {
    return new TextDecoder().decode(this.#bytes);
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
  op_hs_random_fill(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  return array;
}

function randomUUID() {
  const bytes = new Uint8Array(16);
  op_hs_random_fill(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The digests `crypto.subtle` makes, by the WebCrypto name. */
const DIGESTS = { 'SHA-1': 'sha1', 'SHA-256': 'sha256', 'SHA-384': 'sha384', 'SHA-512': 'sha512' };
const { op_hs_hash: hashOf } = core.ops;

const subtle = {
  async digest(algorithm, data) {
    const name = typeof algorithm === 'object' && algorithm !== null ? algorithm.name : algorithm;
    const hash = DIGESTS[String(name).toUpperCase()];
    if (hash === undefined) {
      throw new DOMException(`The digest ${name} is not supported`, 'NotSupportedError');
    }
    return new Uint8Array(hashOf(hash, viewOf(data))).buffer;
  },
};

const show = (value) => {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};

Object.assign(globalThis, {
  Event,
  EventTarget,
  AbortSignal,
  AbortController,
  DOMException,
  TextEncoder,
  TextDecoder,
  URL,
  URLSearchParams,
  Blob,
  crypto: { getRandomValues, randomUUID, subtle },
});
