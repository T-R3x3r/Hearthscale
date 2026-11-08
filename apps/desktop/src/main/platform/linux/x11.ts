/**
 * Other programs on an X11 desktop, through Xlib and the XTEST extension,
 * loaded with koffi. The window in front is the one the window manager
 * names active, else the one with the input focus, else the one under the
 * pointer; its title and program come from its own properties. Typing and
 * a combination send each character's key, with Shift where the key holds
 * it second; a character no key carries is bound for the moment to a spare
 * keycode, as xdotool does. Typing reads the window in front before each
 * key and stops once it is another. An X error, such as a window that
 * closed meanwhile, is passed over. An action waits for the person's modifiers to
 * come up, or the program would read them with its keys.
 */
import { readFileSync, readlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { clipboard } from 'electron';
import type * as Koffi from 'koffi';
import {
  AROUND_UNBUILT,
  unreachableDesktop,
  type Combination,
  type Desktop,
  type KeyName,
} from '../platform.ts';
import { inTurn, pasteWithKeys, selectionsThroughX11 } from './paste.ts';

/** How long an action waits for the person's modifiers to come up. */
const KEYS_UP_MS = 2000;

/** The keysyms of the modifiers a person may still hold. */
const HELD_MODIFIERS = [0xffe1, 0xffe2, 0xffe3, 0xffe4, 0xffe9, 0xffea, 0xffeb, 0xffec, 0xfe03];

/** The pause after each key, so the program in front reads a change of
 *  the keyboard mapping before the key that needs it. */
const KEY_PAUSE_MS = 8;

/** The keysyms of the named keys. */
const NAMED: Record<KeyName, number> = {
  enter: 0xff0d,
  tab: 0xff09,
  escape: 0xff1b,
  backspace: 0xff08,
  delete: 0xffff,
  insert: 0xff63,
  space: 0x20,
  up: 0xff52,
  down: 0xff54,
  left: 0xff51,
  right: 0xff53,
  home: 0xff50,
  end: 0xff57,
  pageup: 0xff55,
  pagedown: 0xff56,
  f1: 0xffbe,
  f2: 0xffbf,
  f3: 0xffc0,
  f4: 0xffc1,
  f5: 0xffc2,
  f6: 0xffc3,
  f7: 0xffc4,
  f8: 0xffc5,
  f9: 0xffc6,
  f10: 0xffc7,
  f11: 0xffc8,
  f12: 0xffc9,
};

const MODIFIERS: Record<Combination['modifiers'][number], number> = {
  ctrl: 0xffe3,
  shift: 0xffe1,
  alt: 0xffe9,
  meta: 0xffeb,
};

/** The keysym of one character: Latin-1 as itself, the rest as Unicode. */
function keysymOf(char: string): number {
  if (char === '\n') return NAMED.enter;
  if (char === '\t') return NAMED.tab;
  const point = char.codePointAt(0)!;
  if ((point >= 0x20 && point <= 0x7e) || (point >= 0xa0 && point <= 0xff)) return point;
  return 0x01000000 | point;
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Call = (...args: unknown[]) => unknown;

interface Xlib {
  koffi: typeof Koffi;
  display: unknown;
  root: number;
  atom(name: string): number;
  getWindowProperty: Call;
  getInputFocus: Call;
  queryPointer: Call;
  queryTree: Call;
  free: Call;
  displayKeycodes: Call;
  getKeyboardMapping: Call;
  changeKeyboardMapping: Call;
  sync: Call;
  flush: Call;
  fakeKey: Call;
  queryKeymap: Call;
}

function openXlib(): Xlib | null {
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi;
  const x = koffi.load('libX11.so.6');
  const xtest = koffi.load('libXtst.so.6');
  koffi.opaque('Display');
  const handler = koffi.proto('int XErrorHandler(Display *, void *)');
  x.func('void *XSetErrorHandler(XErrorHandler *)')(
    koffi.register(() => 0, koffi.pointer(handler)),
  );
  const display = x.func('Display *XOpenDisplay(const char *)')(null);
  if (!display) return null;
  const internAtom = x.func('unsigned long XInternAtom(Display *, const char *, int)');
  const atoms = new Map<string, number>();
  return {
    koffi,
    display,
    root: Number(x.func('unsigned long XDefaultRootWindow(Display *)')(display)),
    atom(name) {
      let atom = atoms.get(name);
      if (atom === undefined) {
        atom = Number(internAtom(display, name, 0));
        atoms.set(name, atom);
      }
      return atom;
    },
    getWindowProperty: x.func(
      'int XGetWindowProperty(Display *, unsigned long, unsigned long, long, long, int, unsigned long, _Out_ unsigned long *, _Out_ int *, _Out_ unsigned long *, _Out_ unsigned long *, _Out_ void **)',
    ),
    getInputFocus: x.func('int XGetInputFocus(Display *, _Out_ unsigned long *, _Out_ int *)'),
    queryPointer: x.func(
      'int XQueryPointer(Display *, unsigned long, _Out_ unsigned long *, _Out_ unsigned long *, _Out_ int *, _Out_ int *, _Out_ int *, _Out_ int *, _Out_ unsigned int *)',
    ),
    queryTree: x.func(
      'int XQueryTree(Display *, unsigned long, _Out_ unsigned long *, _Out_ unsigned long *, _Out_ void **, _Out_ unsigned int *)',
    ),
    free: x.func('int XFree(void *)'),
    displayKeycodes: x.func('int XDisplayKeycodes(Display *, _Out_ int *, _Out_ int *)'),
    getKeyboardMapping: x.func('void *XGetKeyboardMapping(Display *, uint8_t, int, _Out_ int *)'),
    changeKeyboardMapping: x.func(
      'int XChangeKeyboardMapping(Display *, int, int, unsigned long *, int)',
    ),
    sync: x.func('int XSync(Display *, int)'),
    flush: x.func('int XFlush(Display *)'),
    fakeKey: xtest.func('int XTestFakeKeyEvent(Display *, unsigned int, int, unsigned long)'),
    queryKeymap: x.func('int XQueryKeymap(Display *, void *)'),
  };
}

/** One property of a window: its format and its items, as bytes for
 *  format 8 and as numbers for format 32; null when the window has none. */
function property(
  x: Xlib,
  window: number,
  name: string,
): { bytes: Uint8Array; items: number[] } | null {
  const type = [0];
  const format = [0];
  const count = [0];
  const after = [0];
  const data: unknown[] = [null];
  const failed = x.getWindowProperty(
    x.display,
    window,
    x.atom(name),
    0,
    4096,
    0,
    0,
    type,
    format,
    count,
    after,
    data,
  );
  if (failed !== 0 || !data[0]) return null;
  const n = Number(count[0]);
  try {
    if (format[0] === 8) {
      const bytes = x.koffi.decode(data[0], x.koffi.array('uint8_t', n, 'Typed')) as Uint8Array;
      return { bytes: Uint8Array.from(bytes), items: [] };
    }
    if (format[0] === 32) {
      const items = x.koffi.decode(data[0], x.koffi.array('unsigned long', n)) as Iterable<
        number | bigint
      >;
      return { bytes: new Uint8Array(), items: Array.from(items, Number) };
    }
    return null;
  } finally {
    x.free(data[0]);
  }
}

function titleOf(x: Xlib, window: number): string | null {
  const wide = property(x, window, '_NET_WM_NAME');
  if (wide && wide.bytes.length > 0) return Buffer.from(wide.bytes).toString('utf8');
  const plain = property(x, window, 'WM_NAME');
  if (plain && plain.bytes.length > 0) return Buffer.from(plain.bytes).toString('latin1');
  return null;
}

/** The process a window names as its own; null where it names none. */
function pidOf(x: Xlib, window: number): number | null {
  return property(x, window, '_NET_WM_PID')?.items[0] || null;
}

/** The path of a process's program; null for a process of another user,
 *  in another namespace, or one that ended. */
function pathOf(pid: number): string | null {
  try {
    return readlinkSync(`/proc/${pid}/exe`);
  } catch {
    return null;
  }
}

function programOf(x: Xlib, window: number): string | null {
  const pid = pidOf(x, window);
  if (pid) {
    try {
      return readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
    } catch {
      // A process in another namespace, or one that ended: the class says.
    }
  }
  const names = property(x, window, 'WM_CLASS');
  if (!names) return null;
  const [instance, kind] = Buffer.from(names.bytes).toString('latin1').split('\0');
  return kind || instance || null;
}

/** A window's parent and children; null for one that is gone. */
function tree(x: Xlib, window: number): { parent: number; children: number[] } | null {
  const root = [0];
  const parent = [0];
  const children: unknown[] = [null];
  const count = [0];
  if (!x.queryTree(x.display, window, root, parent, children, count)) return null;
  let listed: number[] = [];
  if (children[0]) {
    listed = Array.from(
      x.koffi.decode(children[0], x.koffi.array('unsigned long', count[0]!)) as Iterable<
        number | bigint
      >,
      Number,
    );
    x.free(children[0]);
  }
  return { parent: Number(parent[0]), children: listed };
}

/** The window that carries a title: the window itself or one above it,
 *  else one a frame of the window manager holds below its top level. */
function client(x: Xlib, window: number): number | null {
  let at = window;
  let top = window;
  for (let depth = 0; depth < 32 && at > 1 && at !== x.root; depth += 1) {
    if (titleOf(x, at) !== null) return at;
    top = at;
    at = tree(x, at)?.parent ?? 0;
  }
  let level = [top];
  for (let depth = 0; depth < 3 && level.length > 0; depth += 1) {
    const next: number[] = [];
    for (const one of level) {
      if (titleOf(x, one) !== null) return one;
      next.push(...(tree(x, one)?.children ?? []));
    }
    level = next;
  }
  return null;
}

/** The window in front, as the window manager, the focus or the pointer
 *  names it. */
function frontWindow(x: Xlib): number | null {
  const active = property(x, x.root, '_NET_ACTIVE_WINDOW')?.items[0];
  if (active) return active;
  const focus = [0];
  const revert = [0];
  x.getInputFocus(x.display, focus, revert);
  if (Number(focus[0]) > 1) return Number(focus[0]);
  const out = Array.from({ length: 7 }, () => [0]);
  if (!x.queryPointer(x.display, x.root, ...out)) return null;
  const child = Number(out[1]![0]);
  return child > 0 ? child : null;
}

/** The keyboard mapping: the keysyms of each keycode from `first` on. */
function keyboard(x: Xlib): { first: number; per: number; syms: number[][] } {
  const min = [0];
  const max = [0];
  x.displayKeycodes(x.display, min, max);
  const first = min[0]!;
  const count = max[0]! - first + 1;
  const per = [0];
  const map = x.getKeyboardMapping(x.display, first, count, per);
  const flat = Array.from(
    x.koffi.decode(map, x.koffi.array('unsigned long', count * per[0]!)) as Iterable<
      number | bigint
    >,
    Number,
  );
  x.free(map);
  const syms = Array.from({ length: count }, (_, i) => flat.slice(i * per[0]!, (i + 1) * per[0]!));
  return { first, per: per[0]!, syms };
}

/** Keys through XTEST, with the spare keycodes bound for the moment
 *  given back at the end. */
class Keys {
  private readonly map: { first: number; per: number; syms: number[][] };
  private readonly spare: number[];
  private readonly bound = new Map<number, number>();
  private next = 0;

  constructor(private readonly x: Xlib) {
    this.map = keyboard(x);
    this.spare = this.map.syms
      .map((syms, i) => (syms.every((s) => s === 0) ? this.map.first + i : -1))
      .filter((code) => code >= 0);
  }

  /** The keycode that carries a keysym, and whether Shift reaches it. */
  private find(keysym: number): { code: number; shift: boolean } | null {
    for (const [i, syms] of this.map.syms.entries()) {
      if (syms[0] === keysym) return { code: this.map.first + i, shift: false };
    }
    for (const [i, syms] of this.map.syms.entries()) {
      if (syms[1] === keysym) return { code: this.map.first + i, shift: true };
    }
    return this.bound.has(keysym) ? { code: this.bound.get(keysym)!, shift: false } : null;
  }

  /** A keycode for a keysym no key carries: a spare one, bound now. */
  private async bind(keysym: number): Promise<number> {
    if (this.spare.length === 0) throw new Error('the keyboard has no spare key to type this');
    const code = this.spare[this.next % this.spare.length]!;
    this.next += 1;
    for (const [sym, held] of this.bound) if (held === code) this.bound.delete(sym);
    this.remap(code, keysym);
    this.bound.set(keysym, code);
    await pause(KEY_PAUSE_MS);
    return code;
  }

  private remap(code: number, keysym: number) {
    const syms = new Array<number>(this.map.per).fill(0);
    syms[0] = keysym;
    syms[1] = keysym;
    this.x.changeKeyboardMapping(this.x.display, code, this.map.per, syms, 1);
    this.x.sync(this.x.display, 0);
  }

  async code(keysym: number): Promise<{ code: number; shift: boolean }> {
    return this.find(keysym) ?? { code: await this.bind(keysym), shift: false };
  }

  async tap(codes: number[], code: number) {
    for (const held of codes) this.x.fakeKey(this.x.display, held, 1, 0);
    this.x.fakeKey(this.x.display, code, 1, 0);
    this.x.fakeKey(this.x.display, code, 0, 0);
    for (const held of [...codes].reverse()) this.x.fakeKey(this.x.display, held, 0, 0);
    this.x.flush(this.x.display);
    await pause(KEY_PAUSE_MS);
  }

  /** Gives the spare keycodes back once the program in front has read
   *  the keys sent with them. */
  async release() {
    if (this.bound.size === 0) return;
    await pause(50);
    for (const code of new Set(this.bound.values())) this.remap(code, 0);
    this.bound.clear();
  }
}

/** Waits until the person holds no modifier. */
async function modifiersUp(x: Xlib): Promise<void> {
  const map = keyboard(x);
  const codes = map.syms.flatMap((syms, i) =>
    syms.some((sym) => HELD_MODIFIERS.includes(sym)) ? [map.first + i] : [],
  );
  const state = Buffer.alloc(32);
  const since = Date.now();
  for (;;) {
    x.queryKeymap(x.display, state);
    if (!codes.some((code) => state[code >> 3]! & (1 << (code & 7)))) return;
    if (Date.now() - since > KEYS_UP_MS) {
      throw new Error('A key stayed down, so nothing was typed.');
    }
    await pause(KEY_PAUSE_MS);
  }
}

/** The process of the window the window manager names active, by the window's
 *  own `_NET_WM_PID`. Through XWayland it names an X11 window alone: while a
 *  Wayland window has the focus, the active window is the window manager's own
 *  and names none. */
export function activeProcess(): () => { pid: number; path: string | null } | null {
  const x = openXlib();
  return () => {
    const active = x && property(x, x.root, '_NET_ACTIVE_WINDOW')?.items[0];
    const pid = x && active ? pidOf(x, active) : null;
    return pid === null ? null : { pid, path: pathOf(pid) };
  };
}

/** Whether the desktop session is Wayland's rather than X11's. */
export function onWayland(): boolean {
  return (
    process.env.XDG_SESSION_TYPE === 'wayland' ||
    (Boolean(process.env.WAYLAND_DISPLAY) && !process.env.DISPLAY)
  );
}

/** The desktop of an X11 session; with no display to open, each part says why it
 *  is not there. */
export function x11Desktop(): Desktop {
  const x = openXlib();
  if (!x) {
    return unreachableDesktop({
      front: 'No X display is open to read the program in front.',
      selection: null,
      typing: 'No X display is open to type into.',
    });
  }
  const frontId = () => {
    const window = frontWindow(x);
    return window === null ? null : String(window);
  };
  const press = async ({ modifiers, key }: Combination) => {
    await modifiersUp(x);
    const keys = new Keys(x);
    try {
      const held: number[] = [];
      for (const modifier of modifiers) held.push((await keys.code(MODIFIERS[modifier])).code);
      const keysym = key in NAMED ? NAMED[key as KeyName] : keysymOf(key);
      const { code, shift } = await keys.code(keysym);
      const shiftCode = (await keys.code(MODIFIERS.shift)).code;
      if (shift && !held.includes(shiftCode)) held.push(shiftCode);
      await keys.tap(held, code);
    } finally {
      await keys.release();
    }
  };
  return {
    frontReason: null,
    selectionReason: null,
    typingReason: null,
    aroundReason: AROUND_UNBUILT,
    front() {
      const window = frontWindow(x);
      const named = window === null ? null : client(x, window);
      if (named === null) return {};
      const title = titleOf(x, named);
      const program = programOf(x, named);
      return { ...(program && { program }), ...(title && { window: title }) };
    },
    frontId,
    around: () => Promise.resolve(null),
    texts: () =>
      Promise.resolve({
        selection: clipboard.readText('selection'),
        clipboard: clipboard.readText(),
      }),
    frontProcess() {
      const window = frontWindow(x);
      const named = window === null ? null : client(x, window);
      const pid = named === null ? null : pidOf(x, named);
      return pid === null ? null : { pid, path: pathOf(pid) };
    },
    windowProcess(window) {
      const named = client(x, window);
      const pid = named === null ? null : pidOf(x, named);
      return pid === null ? null : { pid, path: pathOf(pid) };
    },
    async type(text, front, signal) {
      await modifiersUp(x);
      const keys = new Keys(x);
      try {
        const shift = await keys.code(MODIFIERS.shift);
        for (const char of text) {
          const { code, shift: shifted } = await keys.code(keysymOf(char));
          signal.throwIfAborted();
          if (frontId() !== front) {
            throw new Error('The window in front changed, so the typing stopped.');
          }
          await keys.tap(shifted ? [shift.code] : [], code);
        }
      } finally {
        await keys.release();
      }
    },
    press: (combination) => inTurn(() => press(combination)),
    paste: (text, front) =>
      inTurn(() =>
        pasteWithKeys(
          text,
          (combination) => {
            if (frontId() !== front) {
              throw new Error('The window in front changed, so nothing was pasted.');
            }
            return press(combination);
          },
          selectionsThroughX11,
        ),
      ),
  };
}
