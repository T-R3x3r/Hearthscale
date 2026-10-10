// The third part of a bundled MCP server's prelude: the Node built-ins a
// server gets, each the platform's own confined version, and nothing
// else: `process`, `Buffer`, `path` (POSIX), `os.homedir`,
// `crypto.createHash` and `fs`. The server sees POSIX paths only: `/app`
// is its package, read only, and `/home` its data folder, its home and
// its working folder. Every file operation is a request to the daemon,
// which maps the path, follows links and refuses what leaves those
// folders; the sync forms block the isolate until the daemon answers.

const { op_hs_sync, op_hs_hash, op_hs_exit } = core.ops;

const HOME = '/home';

/** One request to the daemon that blocks until it answers. */
const ask = (method, params) => settle(op_hs_sync(method, JSON.stringify(params)));

// ---- Events --------------------------------------------------------------

class Emitter {
  #listeners = new Map();

  on(name, fn) {
    const list = this.#listeners.get(name) ?? [];
    list.push(fn);
    this.#listeners.set(name, list);
    return this;
  }

  addListener(name, fn) {
    return this.on(name, fn);
  }

  once(name, fn) {
    const once = (...args) => {
      this.off(name, once);
      fn.apply(this, args);
    };
    once.listener = fn;
    return this.on(name, once);
  }

  off(name, fn) {
    const list = this.#listeners.get(name);
    const at = list ? list.findLastIndex((l) => l === fn || l.listener === fn) : -1;
    if (at >= 0) list.splice(at, 1);
    return this;
  }

  removeListener(name, fn) {
    return this.off(name, fn);
  }

  removeAllListeners(name) {
    if (name === undefined) this.#listeners.clear();
    else this.#listeners.delete(name);
    return this;
  }

  emit(name, ...args) {
    const list = this.#listeners.get(name);
    if (!list || list.length === 0) return false;
    for (const fn of [...list]) fn.apply(this, args);
    return true;
  }

  listenerCount(name) {
    return this.#listeners.get(name)?.length ?? 0;
  }

  listeners(name) {
    return (this.#listeners.get(name) ?? []).map((l) => l.listener ?? l);
  }
}

// ---- Buffer --------------------------------------------------------------

const ENCODINGS = new Map([
  ['utf8', 'utf8'],
  ['utf-8', 'utf8'],
  ['base64', 'base64'],
  ['base64url', 'base64url'],
  ['hex', 'hex'],
  ['latin1', 'latin1'],
  ['binary', 'latin1'],
  ['ascii', 'ascii'],
  ['ucs2', 'utf16le'],
  ['ucs-2', 'utf16le'],
  ['utf16le', 'utf16le'],
  ['utf-16le', 'utf16le'],
]);

function encodingOf(name) {
  if (name === undefined || name === null) return 'utf8';
  const found = ENCODINGS.get(String(name).toLowerCase());
  if (!found) throw new TypeError(`Unknown encoding: ${name}`);
  return found;
}

/** A string as bytes in an encoding. */
function encode(text, encoding) {
  const s = String(text);
  switch (encodingOf(encoding)) {
    case 'utf8':
      return encodeUtf8(s);
    case 'base64':
    case 'base64url':
      return fromBase64(s);
    case 'hex': {
      const out = new Uint8Array(s.length >> 1);
      let at = 0;
      while (at < out.length && /^[0-9a-fA-F]{2}$/.test(s.slice(at * 2, at * 2 + 2))) {
        out[at] = Number.parseInt(s.slice(at * 2, at * 2 + 2), 16);
        at++;
      }
      return out.subarray(0, at);
    }
    case 'utf16le': {
      const out = new Uint8Array(s.length * 2);
      for (let i = 0; i < s.length; i++) {
        const code = s.charCodeAt(i);
        out[i * 2] = code & 255;
        out[i * 2 + 1] = code >> 8;
      }
      return out;
    }
    default: {
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
      return out;
    }
  }
}

/** Bytes as a string of one character per code, in slices that no call
 *  argument list overflows. */
function charCodes(codes) {
  let out = '';
  for (let i = 0; i < codes.length; i += 8192)
    out += String.fromCharCode.apply(null, codes.subarray(i, i + 8192));
  return out;
}

/** Bytes as a string in an encoding. */
function decode(bytes, encoding) {
  switch (encodingOf(encoding)) {
    case 'utf8': {
      const text = core.decode(bytes);
      const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
      return bom ? `\uFEFF${text}` : text;
    }
    case 'base64':
      return op_hs_base64_encode(bytes, false);
    case 'base64url':
      return op_hs_base64_encode(bytes, true);
    case 'hex': {
      let out = '';
      for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
      return out;
    }
    case 'utf16le': {
      const codes = new Uint16Array(bytes.length >> 1);
      for (let i = 0; i < codes.length; i++) codes[i] = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
      return charCodes(codes);
    }
    case 'ascii':
      return charCodes(bytes.map((b) => b & 127));
    default:
      return charCodes(bytes);
  }
}

function compareBytes(a, b) {
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

/** Where a value occurs in bytes, searched forward or, with `last`,
 *  backward from `byteOffset`. */
function search(bytes, value, byteOffset, encoding, last) {
  if (typeof byteOffset === 'string') {
    encoding = byteOffset;
    byteOffset = undefined;
  }
  const needle =
    typeof value === 'number'
      ? new Uint8Array([value & 255])
      : typeof value === 'string'
        ? encode(value, encoding)
        : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  let from = Number(byteOffset ?? (last ? bytes.length : 0));
  if (Number.isNaN(from)) from = last ? bytes.length : 0;
  if (from < 0) from += bytes.length;
  if (needle.length === 0) return Math.min(Math.max(from, 0), bytes.length);
  if (last) {
    for (let i = Math.min(from, bytes.length - needle.length); i >= 0; i--) {
      if (needle.every((byte, k) => bytes[i + k] === byte)) return i;
    }
    return -1;
  }
  for (let i = Math.max(from, 0); i <= bytes.length - needle.length; i++) {
    i = Uint8Array.prototype.indexOf.call(bytes, needle[0], i);
    if (i < 0 || i > bytes.length - needle.length) return -1;
    let k = 1;
    while (k < needle.length && bytes[i + k] === needle[k]) k++;
    if (k === needle.length) return i;
  }
  return -1;
}

class Buffer extends Uint8Array {
  static from(value, encodingOrOffset, length) {
    if (typeof value === 'string') {
      const bytes = encode(value, encodingOrOffset);
      return new Buffer(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    if (value instanceof ArrayBuffer || value instanceof SharedArrayBuffer) {
      const offset = Number(encodingOrOffset ?? 0);
      return new Buffer(value, offset, length ?? value.byteLength - offset);
    }
    if (value instanceof Uint8Array) {
      const out = new Buffer(value.length);
      out.set(value);
      return out;
    }
    if (ArrayBuffer.isView(value) || Array.isArray(value)) {
      const out = new Buffer(value.length);
      for (let i = 0; i < value.length; i++) out[i] = Number(value[i]) & 255;
      return out;
    }
    if (value && value.type === 'Buffer' && Array.isArray(value.data))
      return Buffer.from(value.data);
    if (value && typeof value.length === 'number') return Buffer.from(Array.from(value));
    throw new TypeError(
      'The first argument must be of type string or an instance of Buffer, ArrayBuffer, or Array or an Array-like Object.',
    );
  }

  static alloc(size, fill, encoding) {
    const out = new Buffer(size);
    if (fill !== undefined && fill !== 0) out.fill(fill, 0, out.length, encoding);
    return out;
  }

  static allocUnsafe(size) {
    return new Buffer(size);
  }

  static allocUnsafeSlow(size) {
    return new Buffer(size);
  }

  static isBuffer(value) {
    return value instanceof Buffer;
  }

  static isEncoding(name) {
    return typeof name === 'string' && ENCODINGS.has(name.toLowerCase());
  }

  static byteLength(value, encoding) {
    if (typeof value !== 'string') return value.byteLength;
    return encodingOf(encoding) === 'utf8'
      ? core.byteLength(value)
      : encode(value, encoding).length;
  }

  static concat(list, totalLength) {
    const total = totalLength ?? list.reduce((sum, item) => sum + item.length, 0);
    const out = Buffer.alloc(total);
    let at = 0;
    for (const item of list) {
      if (at >= total) break;
      const part = item.length > total - at ? item.subarray(0, total - at) : item;
      out.set(part, at);
      at += part.length;
    }
    return out;
  }

  static compare(a, b) {
    return compareBytes(a, b);
  }

  toString(encoding, start = 0, end = this.length) {
    const from = Math.max(0, Math.min(Number(start) || 0, this.length));
    const to = Math.max(
      from,
      Math.min(end === undefined ? this.length : Number(end) || 0, this.length),
    );
    return decode(this.subarray(from, to), encoding);
  }

  toJSON() {
    return { type: 'Buffer', data: Array.from(this) };
  }

  equals(other) {
    return compareBytes(this, other) === 0;
  }

  compare(other) {
    return compareBytes(this, other);
  }

  slice(start, end) {
    return this.subarray(start, end);
  }

  indexOf(value, byteOffset, encoding) {
    return search(this, value, byteOffset, encoding, false);
  }

  lastIndexOf(value, byteOffset, encoding) {
    return search(this, value, byteOffset, encoding, true);
  }

  includes(value, byteOffset, encoding) {
    return this.indexOf(value, byteOffset, encoding) !== -1;
  }

  write(text, offset, length, encoding) {
    if (typeof offset === 'string') {
      encoding = offset;
      offset = 0;
      length = undefined;
    } else if (typeof length === 'string') {
      encoding = length;
      length = undefined;
    }
    const at = offset ?? 0;
    const bytes = encode(text, encoding);
    const count = Math.min(bytes.length, length ?? this.length - at, this.length - at);
    this.set(bytes.subarray(0, count), at);
    return count;
  }

  copy(target, targetStart = 0, sourceStart = 0, sourceEnd = this.length) {
    const part = this.subarray(sourceStart, sourceEnd);
    const count = Math.min(part.length, target.length - targetStart);
    target.set(part.subarray(0, count), targetStart);
    return count;
  }

  fill(value, offset = 0, end = this.length, encoding) {
    if (typeof offset === 'string') {
      encoding = offset;
      offset = 0;
      end = this.length;
    } else if (typeof end === 'string') {
      encoding = end;
      end = this.length;
    }
    if (typeof value !== 'string' && !ArrayBuffer.isView(value)) {
      return super.fill(Number(value) & 255, offset, end);
    }
    const bytes = typeof value === 'string' ? encode(value, encoding) : value;
    if (bytes.length === 0) return super.fill(0, offset, end);
    for (let i = offset; i < end; i++) this[i] = bytes[(i - offset) % bytes.length];
    return this;
  }
}

/** The fixed-size numbers a Buffer reads and writes, by Node's name and
 *  the DataView's. */
const NUMBERS = [
  ['UInt8', 'Uint8', 1],
  ['Int8', 'Int8', 1],
  ['UInt16', 'Uint16', 2],
  ['Int16', 'Int16', 2],
  ['UInt32', 'Uint32', 4],
  ['Int32', 'Int32', 4],
  ['Float', 'Float32', 4],
  ['Double', 'Float64', 8],
  ['BigUInt64', 'BigUint64', 8],
  ['BigInt64', 'BigInt64', 8],
];

function within(bytes, offset, size) {
  if (!Number.isInteger(offset) || offset < 0 || offset + size > bytes.length) {
    throw new RangeError(
      `The value of "offset" is out of range. It must be >= 0 and <= ${bytes.length - size}. Received ${offset}`,
    );
  }
}

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

for (const [name, type, size] of NUMBERS) {
  for (const [end, little] of size === 1
    ? [['', false]]
    : [
        ['LE', true],
        ['BE', false],
      ]) {
    const read = function (offset = 0) {
      within(this, offset, size);
      return view(this)[`get${type}`](offset, little);
    };
    const write = function (value, offset = 0) {
      within(this, offset, size);
      view(this)[`set${type}`](offset, value, little);
      return offset + size;
    };
    for (const spelled of new Set([name, name.replace('UInt', 'Uint')])) {
      Buffer.prototype[`read${spelled}${end}`] = read;
      Buffer.prototype[`write${spelled}${end}`] = write;
    }
  }
}

// ---- path ----------------------------------------------------------------

function assertPath(value, name = 'path') {
  if (typeof value !== 'string') {
    throw new TypeError(`The "${name}" argument must be of type string. Received ${typeof value}`);
  }
}

/** A path with its `.` and `..` parts and repeated slashes resolved;
 *  `..` stays at the start of a relative path when `aboveRoot`. */
function normalizeString(path, aboveRoot) {
  let res = '';
  let lastSegmentLength = 0;
  let lastSlash = -1;
  let dots = 0;
  let code = 0;
  for (let i = 0; i <= path.length; ++i) {
    if (i < path.length) code = path.charCodeAt(i);
    else if (code === 47) break;
    else code = 47;
    if (code === 47) {
      if (lastSlash === i - 1 || dots === 1) {
        // An empty part or a `.` adds nothing.
      } else if (dots === 2) {
        if (
          res.length < 2 ||
          lastSegmentLength !== 2 ||
          res.charCodeAt(res.length - 1) !== 46 ||
          res.charCodeAt(res.length - 2) !== 46
        ) {
          if (res.length > 2) {
            const lastSlashIndex = res.lastIndexOf('/');
            if (lastSlashIndex === -1) {
              res = '';
              lastSegmentLength = 0;
            } else {
              res = res.slice(0, lastSlashIndex);
              lastSegmentLength = res.length - 1 - res.lastIndexOf('/');
            }
            lastSlash = i;
            dots = 0;
            continue;
          } else if (res.length !== 0) {
            res = '';
            lastSegmentLength = 0;
            lastSlash = i;
            dots = 0;
            continue;
          }
        }
        if (aboveRoot) {
          res += res.length > 0 ? '/..' : '..';
          lastSegmentLength = 2;
        }
      } else {
        if (res.length > 0) res += `/${path.slice(lastSlash + 1, i)}`;
        else res = path.slice(lastSlash + 1, i);
        lastSegmentLength = i - lastSlash - 1;
      }
      lastSlash = i;
      dots = 0;
    } else if (code === 46 && dots !== -1) {
      ++dots;
    } else {
      dots = -1;
    }
  }
  return res;
}

/** The parts of a path's last segment: where its extension starts, where
 *  the segment starts and ends. */
function lastSegment(path, start) {
  let startDot = -1;
  let startPart = start;
  let end = -1;
  let matchedSlash = true;
  let preDotState = 0;
  for (let i = path.length - 1; i >= start; --i) {
    const code = path.charCodeAt(i);
    if (code === 47) {
      if (!matchedSlash) {
        startPart = i + 1;
        break;
      }
      continue;
    }
    if (end === -1) {
      matchedSlash = false;
      end = i + 1;
    }
    if (code === 46) {
      if (startDot === -1) startDot = i;
      else if (preDotState !== 1) preDotState = 1;
    } else if (startDot !== -1) {
      preDotState = -1;
    }
  }
  const noExtension =
    startDot === -1 ||
    preDotState === 0 ||
    (preDotState === 1 && startDot === end - 1 && startDot === startPart + 1);
  return { startDot: noExtension ? -1 : startDot, startPart, end };
}

const path = {
  sep: '/',
  delimiter: ':',
  resolve(...args) {
    let resolved = '';
    let absolute = false;
    for (let i = args.length - 1; i >= -1 && !absolute; i--) {
      const part = i >= 0 ? args[i] : HOME;
      assertPath(part, `paths[${i}]`);
      if (part.length === 0) continue;
      resolved = `${part}/${resolved}`;
      absolute = part.charCodeAt(0) === 47;
    }
    resolved = normalizeString(resolved, !absolute);
    if (absolute) return `/${resolved}`;
    return resolved.length > 0 ? resolved : '.';
  },
  normalize(p) {
    assertPath(p);
    if (p.length === 0) return '.';
    const absolute = p.charCodeAt(0) === 47;
    const trailing = p.charCodeAt(p.length - 1) === 47;
    let out = normalizeString(p, !absolute);
    if (out.length === 0) {
      if (absolute) return '/';
      return trailing ? './' : '.';
    }
    if (trailing) out += '/';
    return absolute ? `/${out}` : out;
  },
  isAbsolute(p) {
    assertPath(p);
    return p.length > 0 && p.charCodeAt(0) === 47;
  },
  join(...args) {
    let joined;
    for (const arg of args) {
      assertPath(arg);
      if (arg.length > 0) joined = joined === undefined ? arg : `${joined}/${arg}`;
    }
    return joined === undefined ? '.' : path.normalize(joined);
  },
  relative(from, to) {
    assertPath(from, 'from');
    assertPath(to, 'to');
    if (from === to) return '';
    from = path.resolve(from);
    to = path.resolve(to);
    if (from === to) return '';
    const fromLen = from.length - 1;
    const toLen = to.length - 1;
    const length = Math.min(fromLen, toLen);
    let lastCommonSep = -1;
    let i = 0;
    for (; i < length; i++) {
      const code = from.charCodeAt(1 + i);
      if (code !== to.charCodeAt(1 + i)) break;
      if (code === 47) lastCommonSep = i;
    }
    if (i === length) {
      if (toLen > length) {
        if (to.charCodeAt(1 + i) === 47) return to.slice(1 + i + 1);
        if (i === 0) return to.slice(1 + i);
      } else if (fromLen > length) {
        if (from.charCodeAt(1 + i) === 47) lastCommonSep = i;
        else if (i === 0) lastCommonSep = 0;
      }
    }
    let out = '';
    for (i = 1 + lastCommonSep + 1; i <= from.length; ++i) {
      if (i === from.length || from.charCodeAt(i) === 47) out += out.length === 0 ? '..' : '/..';
    }
    return `${out}${to.slice(1 + lastCommonSep)}`;
  },
  toNamespacedPath(p) {
    return p;
  },
  dirname(p) {
    assertPath(p);
    if (p.length === 0) return '.';
    const hasRoot = p.charCodeAt(0) === 47;
    let end = -1;
    let matchedSlash = true;
    for (let i = p.length - 1; i >= 1; --i) {
      if (p.charCodeAt(i) === 47) {
        if (!matchedSlash) {
          end = i;
          break;
        }
      } else {
        matchedSlash = false;
      }
    }
    if (end === -1) return hasRoot ? '/' : '.';
    if (hasRoot && end === 1) return '//';
    return p.slice(0, end);
  },
  basename(p, suffix) {
    if (suffix !== undefined) assertPath(suffix, 'suffix');
    assertPath(p);
    let start = 0;
    let end = -1;
    let matchedSlash = true;
    if (suffix !== undefined && suffix.length > 0 && suffix.length <= p.length) {
      if (suffix === p) return '';
      let extIdx = suffix.length - 1;
      let firstNonSlashEnd = -1;
      for (let i = p.length - 1; i >= 0; --i) {
        const code = p.charCodeAt(i);
        if (code === 47) {
          if (!matchedSlash) {
            start = i + 1;
            break;
          }
        } else {
          if (firstNonSlashEnd === -1) {
            matchedSlash = false;
            firstNonSlashEnd = i + 1;
          }
          if (extIdx >= 0) {
            if (code === suffix.charCodeAt(extIdx)) {
              if (--extIdx === -1) end = i;
            } else {
              extIdx = -1;
              end = firstNonSlashEnd;
            }
          }
        }
      }
      if (start === end) end = firstNonSlashEnd;
      else if (end === -1) end = p.length;
      return p.slice(start, end);
    }
    for (let i = p.length - 1; i >= 0; --i) {
      if (p.charCodeAt(i) === 47) {
        if (!matchedSlash) {
          start = i + 1;
          break;
        }
      } else if (end === -1) {
        matchedSlash = false;
        end = i + 1;
      }
    }
    return end === -1 ? '' : p.slice(start, end);
  },
  extname(p) {
    assertPath(p);
    const { startDot, end } = lastSegment(p, 0);
    return startDot === -1 || end === -1 ? '' : p.slice(startDot, end);
  },
  format(parts) {
    const dir = parts.dir || parts.root;
    const ext = parts.ext ? `${parts.ext[0] === '.' ? '' : '.'}${parts.ext}` : '';
    const base = parts.base || `${parts.name || ''}${ext}`;
    if (!dir) return base;
    return dir === parts.root ? `${dir}${base}` : `${dir}/${base}`;
  },
  parse(p) {
    assertPath(p);
    const out = { root: '', dir: '', base: '', ext: '', name: '' };
    if (p.length === 0) return out;
    const absolute = p.charCodeAt(0) === 47;
    if (absolute) out.root = '/';
    const { startDot, startPart, end } = lastSegment(p, absolute ? 1 : 0);
    if (end !== -1) {
      const start = startPart === 0 && absolute ? 1 : startPart;
      out.base = p.slice(start, end);
      if (startDot === -1) {
        out.name = out.base;
      } else {
        out.name = p.slice(start, startDot);
        out.ext = p.slice(startDot, end);
      }
    }
    if (startPart > 0) out.dir = p.slice(0, startPart - 1);
    else if (absolute) out.dir = '/';
    return out;
  },
};
path.posix = path;
path.win32 = path;

// ---- process -------------------------------------------------------------

/** The server's standard input: the daemon's lines, emitted as `data`
 *  while it flows, which a `data` listener starts and `pause` stops. */
class Input extends Emitter {
  #flowing = null;
  #queued = [];
  #encoding = null;
  fd = 0;
  isTTY = false;

  on(name, fn) {
    super.on(name, fn);
    if (name === 'data' && this.#flowing !== false) this.resume();
    return this;
  }

  push(chunk) {
    if (this.#flowing && this.#queued.length === 0) this.#emit(chunk);
    else this.#queued.push(chunk);
  }

  #emit(chunk) {
    this.emit('data', this.#encoding ? chunk.toString(this.#encoding) : chunk);
  }

  pause() {
    this.#flowing = false;
    return this;
  }

  resume() {
    this.#flowing = true;
    queueMicrotask(() => {
      while (this.#flowing && this.#queued.length > 0) this.#emit(this.#queued.shift());
    });
    return this;
  }

  isPaused() {
    return this.#flowing === false;
  }

  setEncoding(encoding) {
    this.#encoding = encodingOf(encoding);
    return this;
  }

  /** Whether a Node process would stay up for this input. */
  reading() {
    return this.#flowing === true && this.listenerCount('data') > 0;
  }
}

/** The server's standard output or error, cut into lines. */
class Output extends Emitter {
  #pending = '';
  #line;
  isTTY = false;
  writable = true;

  constructor(fd, line) {
    super();
    this.fd = fd;
    this.#line = line;
  }

  write(chunk, encoding, callback) {
    const done = typeof encoding === 'function' ? encoding : callback;
    this.#pending +=
      typeof chunk === 'string'
        ? chunk
        : decode(chunk, typeof encoding === 'string' ? encoding : 'utf8');
    let cut = this.#pending.indexOf('\n');
    while (cut !== -1) {
      this.#line(this.#pending.slice(0, cut));
      this.#pending = this.#pending.slice(cut + 1);
      cut = this.#pending.indexOf('\n');
    }
    if (typeof done === 'function') queueMicrotask(done);
    return true;
  }

  end(chunk, encoding, callback) {
    if (typeof chunk === 'function') callback = chunk;
    else if (chunk !== undefined && chunk !== null) this.write(chunk, encoding);
    this.flush();
    if (typeof callback === 'function') queueMicrotask(callback);
    return this;
  }

  /** Hands on a last line that has no line end. */
  flush() {
    if (this.#pending.length > 0) this.#line(this.#pending);
    this.#pending = '';
  }
}

/** A line on standard error, the server's own words. */
const logged = (line) => {
  const text = line.trim();
  if (text.length > 0) tell('mcp.log', { line: text });
};

/** A line on standard output: one that starts with `{` is an MCP message
 *  for the daemon, and any other is the server's own words. */
const said = (line) => {
  const text = line.trim();
  if (text.startsWith('{')) tell('mcp.out', { line: text });
  else logged(text);
};

const stdin = new Input();
const stdout = new Output(1, said);
const stderr = new Output(2, logged);

/** Ends the server in these words, its unfinished output handed on. */
function exit(words) {
  stdout.flush();
  stderr.flush();
  op_hs_exit(String(words));
}

const process = new (class Process extends Emitter {})();
Object.assign(process, {
  env: {},
  argv: [],
  platform: '',
  exitCode: undefined,
  stdin,
  stdout,
  stderr,
  cwd: () => HOME,
  exit: (code) => exit(`the server exited with code ${code ?? process.exitCode ?? 0}`),
  nextTick: (fn, ...args) => queueMicrotask(() => fn(...args)),
});

// ---- os and crypto ---------------------------------------------------------

const os = { homedir: () => HOME };

const HASHES = new Map([
  ['sha1', 'sha1'],
  ['sha256', 'sha256'],
  ['sha512', 'sha512'],
  ['md5', 'md5'],
]);

class Hash {
  #algorithm;
  #chunks = [];

  constructor(algorithm) {
    this.#algorithm = algorithm;
  }

  update(data, encoding) {
    this.#chunks.push(typeof data === 'string' ? encode(data, encoding) : bytesOf(data));
    return this;
  }

  digest(encoding) {
    const digest = Buffer.from(op_hs_hash(this.#algorithm, Buffer.concat(this.#chunks)));
    return encoding === undefined || encoding === 'buffer' ? digest : digest.toString(encoding);
  }

  copy() {
    const copy = new Hash(this.#algorithm);
    for (const chunk of this.#chunks) copy.update(chunk);
    return copy;
  }
}

const crypto = {
  createHash(algorithm) {
    const found = HASHES.get(String(algorithm).toLowerCase().replace('-', ''));
    if (!found) throw new Error('Digest method not supported');
    return new Hash(found);
  },
};

// ---- fs --------------------------------------------------------------------

/** Bytes of a buffer, a typed array, a DataView or an ArrayBuffer. */
function bytesOf(value) {
  if (ArrayBuffer.isView(value))
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError(
    'The "data" argument must be of type string or an instance of Buffer, TypedArray, or DataView.',
  );
}

/** The path a `file:` URL names. */
function fileURLToPath(url) {
  const parsed = typeof url === 'string' ? new URL(url) : url;
  if (parsed.protocol !== 'file:') throw new TypeError('The URL must be of scheme file');
  if (parsed.hostname !== '' && parsed.hostname !== 'localhost') {
    throw new TypeError('File URL host must be "localhost" or empty');
  }
  if (/%2f/i.test(parsed.pathname))
    throw new TypeError('File URL path must not include encoded / characters');
  return decodeURIComponent(parsed.pathname);
}

/** A path argument as an absolute POSIX path. */
function pathOf(value) {
  if (typeof value === 'string') return path.resolve(value);
  if (value instanceof Uint8Array) return path.resolve(decode(value, 'utf8'));
  if (value instanceof URL) return fileURLToPath(value);
  throw new TypeError(
    'The "path" argument must be of type string or an instance of Buffer or URL.',
  );
}

/** The daemon's refusal as Node's error: its code, its syscall and its
 *  path read from words such as `ENOENT: no such file or directory, open
 *  '/home/a'`. */
function nodeError(e) {
  const message = words(e);
  const error = new Error(message);
  const found = /^([A-Z][A-Z0-9_]+): [^,]*, (\w+)(?: '(.*)')?$/s.exec(message);
  if (found) {
    error.code = found[1];
    error.syscall = found[2];
    if (found[3] !== undefined) error.path = found[3];
  }
  return error;
}

const constants = Object.freeze({
  O_RDONLY: 0,
  O_WRONLY: 1,
  O_RDWR: 2,
  O_CREAT: 64,
  O_EXCL: 128,
  O_TRUNC: 512,
  O_APPEND: 1024,
  O_NONBLOCK: 2048,
  O_DIRECTORY: 65536,
  O_NOFOLLOW: 131072,
  O_SYNC: 1052672,
  S_IFMT: 61440,
  S_IFREG: 32768,
  S_IFDIR: 16384,
  S_IFLNK: 40960,
  F_OK: 0,
  R_OK: 4,
  W_OK: 2,
  X_OK: 1,
});

const FLAGS = new Map([
  ['r', { read: true }],
  ['rs', { read: true }],
  ['r+', { read: true, write: true }],
  ['rs+', { read: true, write: true }],
  ['w', { write: true, create: true, truncate: true }],
  ['wx', { write: true, create: true, truncate: true, exclusive: true }],
  ['w+', { read: true, write: true, create: true, truncate: true }],
  ['wx+', { read: true, write: true, create: true, truncate: true, exclusive: true }],
  ['a', { append: true, create: true }],
  ['ax', { append: true, create: true, exclusive: true }],
  ['a+', { read: true, append: true, create: true }],
  ['ax+', { read: true, append: true, create: true, exclusive: true }],
]);

/** Open flags, as a string or as `constants.O_*` bits, as what the file
 *  is opened for. */
function flagsOf(flags) {
  if (flags === undefined || flags === null) return FLAGS.get('r');
  if (typeof flags === 'number') {
    const access = flags & 3;
    return {
      read: access !== constants.O_WRONLY,
      write: access !== constants.O_RDONLY && (flags & constants.O_APPEND) === 0,
      append: (flags & constants.O_APPEND) !== 0,
      create: (flags & constants.O_CREAT) !== 0,
      truncate: (flags & constants.O_TRUNC) !== 0,
      exclusive: (flags & constants.O_EXCL) !== 0,
    };
  }
  const found = FLAGS.get(String(flags));
  if (!found) throw new TypeError(`The value "${flags}" is invalid for option "flags"`);
  return found;
}

class Stats {
  #kind;

  constructor({ kind, size, mode, mtimeMs, atimeMs, ctimeMs, birthtimeMs }) {
    this.#kind = kind;
    Object.assign(this, { size, mode, mtimeMs, atimeMs, ctimeMs, birthtimeMs });
    this.mtime = new Date(mtimeMs);
    this.atime = new Date(atimeMs);
    this.ctime = new Date(ctimeMs);
    this.birthtime = new Date(birthtimeMs);
  }

  isFile() {
    return this.#kind === 'file';
  }

  isDirectory() {
    return this.#kind === 'dir';
  }

  isSymbolicLink() {
    return this.#kind === 'link';
  }
}

class Dirent {
  #kind;

  constructor(name, kind, parentPath) {
    this.#kind = kind;
    this.name = name;
    this.parentPath = parentPath;
    this.path = parentPath;
  }

  isFile() {
    return this.#kind === 'file';
  }

  isDirectory() {
    return this.#kind === 'dir';
  }

  isSymbolicLink() {
    return this.#kind === 'link';
  }
}

const optionsOf = (options) =>
  typeof options === 'string' ? { encoding: options } : (options ?? {});

/** What a write sends: text as it is, anything else as base64. */
function payload(data, encoding) {
  if (typeof data === 'string') {
    return encodingOf(encoding) === 'utf8'
      ? { text: data }
      : { data: toBase64(encode(data, encoding)) };
  }
  return { data: toBase64(bytesOf(data)) };
}

/** The file operations, each the daemon request it makes and what its
 *  answer becomes; the sync and the promise forms share them. */
const OPERATIONS = {
  readFile: {
    request: (file, options) => {
      const { encoding } = optionsOf(options);
      return [
        'fs.read',
        { path: pathOf(file), text: encoding !== undefined && encodingOf(encoding) === 'utf8' },
      ];
    },
    answer: (value, _file, options) => {
      if ('text' in value) return value.text;
      const bytes = Buffer.from(fromBase64(value.data));
      const { encoding } = optionsOf(options);
      return encoding === undefined || encoding === null ? bytes : bytes.toString(encoding);
    },
  },
  writeFile: {
    request: (file, data, options) => {
      const { encoding, flag } = optionsOf(options);
      return ['fs.write', { path: pathOf(file), flag: flag ?? 'w', ...payload(data, encoding) }];
    },
    answer: () => undefined,
  },
  appendFile: {
    request: (file, data, options) => {
      const { encoding, flag } = optionsOf(options);
      return ['fs.write', { path: pathOf(file), flag: flag ?? 'a', ...payload(data, encoding) }];
    },
    answer: () => undefined,
  },
  mkdir: {
    request: (dir, options) => [
      'fs.mkdir',
      { path: pathOf(dir), recursive: typeof options === 'object' && options?.recursive === true },
    ],
    answer: () => undefined,
  },
  rename: {
    request: (from, to) => ['fs.rename', { from: pathOf(from), to: pathOf(to) }],
    answer: () => undefined,
  },
  rm: {
    request: (target, options) => [
      'fs.rm',
      {
        path: pathOf(target),
        recursive: options?.recursive === true,
        force: options?.force === true,
      },
    ],
    answer: () => undefined,
  },
  unlink: {
    request: (file) => ['fs.unlink', { path: pathOf(file) }],
    answer: () => undefined,
  },
  rmdir: {
    request: (dir) => ['fs.rmdir', { path: pathOf(dir) }],
    answer: () => undefined,
  },
  stat: {
    request: (target) => ['fs.stat', { path: pathOf(target), follow: true }],
    answer: (value) => new Stats(value),
  },
  lstat: {
    request: (target) => ['fs.stat', { path: pathOf(target), follow: false }],
    answer: (value) => new Stats(value),
  },
  readdir: {
    request: (dir) => ['fs.readdir', { path: pathOf(dir) }],
    answer: (entries, dir, options) =>
      options?.withFileTypes === true
        ? entries.map(({ name, kind }) => new Dirent(name, kind, pathOf(dir)))
        : entries.map(({ name }) => name),
  },
  access: {
    request: (target, mode) => [
      'fs.access',
      { path: pathOf(target), write: ((mode ?? 0) & constants.W_OK) !== 0 },
    ],
    answer: () => undefined,
  },
};

/** One operation through the daemon; `send` makes the request. */
function operate(name, send, args) {
  const { request, answer } = OPERATIONS[name];
  const [method, params] = request(...args);
  const settled = (value) => answer(value, ...args);
  return send(method, params, settled);
}

const sendSync = (method, params, settled) => {
  let value;
  try {
    value = ask(method, params);
  } catch (e) {
    throw nodeError(e);
  }
  return settled(value);
};

const sendAsync = (method, params, settled) =>
  rpc(method, params).then(settled, (e) => {
    throw nodeError(e);
  });

/** Calls a file request through the promise form, as the file handles
 *  make them. */
const request = (method, params) =>
  rpc(method, params).catch((e) => {
    throw nodeError(e);
  });

class FileHandle {
  #fd;

  constructor(fd) {
    this.#fd = fd;
  }

  get fd() {
    return this.#fd;
  }

  async read(buffer, offset, length, position) {
    if (buffer !== undefined && buffer !== null && !ArrayBuffer.isView(buffer)) {
      ({ buffer, offset, length, position } = buffer);
    }
    const target = buffer ?? Buffer.alloc(16384);
    const at = offset ?? 0;
    const wanted = length ?? target.byteLength - at;
    const { data } = await request('fs.fread', {
      fd: this.#fd,
      length: wanted,
      position: position ?? null,
    });
    const bytes = fromBase64(data);
    new Uint8Array(target.buffer, target.byteOffset + at, bytes.length).set(bytes);
    return { bytesRead: bytes.length, buffer: target };
  }

  async readFile(options) {
    const chunks = [];
    for (;;) {
      const { data } = await request('fs.fread', { fd: this.#fd, length: 1 << 20, position: null });
      const bytes = fromBase64(data);
      if (bytes.length === 0) break;
      chunks.push(bytes);
    }
    const all = Buffer.concat(chunks);
    const { encoding } = optionsOf(options);
    return encoding === undefined || encoding === null ? all : all.toString(encoding);
  }

  async write(data, offset, length, position) {
    let bytes;
    let at = null;
    if (typeof data === 'string') {
      bytes = encode(data, typeof length === 'string' ? length : 'utf8');
      at = offset ?? null;
    } else {
      const all = bytesOf(data);
      const from = offset ?? 0;
      bytes = all.subarray(from, from + (length ?? all.length - from));
      at = position ?? null;
    }
    const { written } = await request('fs.fwrite', {
      fd: this.#fd,
      data: toBase64(bytes),
      position: at,
    });
    return { bytesWritten: written, buffer: data };
  }

  async stat() {
    return new Stats(await request('fs.fstat', { fd: this.#fd }));
  }

  async close() {
    await request('fs.close', { fd: this.#fd });
  }
}

const promises = { constants };
const fs = { constants, promises };
for (const name of Object.keys(OPERATIONS)) {
  promises[name] = (...args) => operate(name, sendAsync, args);
  fs[`${name}Sync`] = (...args) => operate(name, sendSync, args);
}
promises.open = async (file, flags) => {
  const { fd } = await request('fs.open', { path: pathOf(file), flags: flagsOf(flags) });
  return new FileHandle(fd);
};
fs.existsSync = (target) => {
  try {
    fs.statSync(target);
    return true;
  } catch {
    return false;
  }
};

/** The built-in modules a server may import or require, by name. An
 *  import names only the properties that `OFFERED` in
 *  `jshost/src/servers/modules.rs` lists for the module. */
const BUILTINS = new Map([
  ['process', process],
  ['buffer', { Buffer }],
  ['path', path],
  ['os', os],
  ['crypto', crypto],
  ['fs', fs],
  ['fs/promises', promises],
]);

Object.assign(globalThis, { process, Buffer });
