// The second part of the prelude of an app backend and of a bundled MCP
// server: the web-standard globals the engine lacks. Timers run their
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
});
