/**
 * Input to an app's web page as a person gives it: a press of the left
 * button at a point of the page's viewport, text typed into the element
 * with focus, and a key or a combination. Each goes through the page's
 * debugger as the browser's own input, so the page receives trusted
 * events and runs their default actions, while neither the window nor the
 * page needs the system's focus.
 */
import type { WebContents } from 'electron';

interface KeyDef {
  key: string;
  code: string;
  keyCode: number;
  text?: string;
}

const NAMED_KEYS: KeyDef[] = [
  { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  { key: 'Tab', code: 'Tab', keyCode: 9 },
  { key: 'Escape', code: 'Escape', keyCode: 27 },
  { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  { key: 'Delete', code: 'Delete', keyCode: 46 },
  { key: 'Insert', code: 'Insert', keyCode: 45 },
  { key: 'Home', code: 'Home', keyCode: 36 },
  { key: 'End', code: 'End', keyCode: 35 },
  { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  { key: 'PageDown', code: 'PageDown', keyCode: 34 },
  { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ...Array.from({ length: 12 }, (_, i) => ({
    key: `F${i + 1}`,
    code: `F${i + 1}`,
    keyCode: 112 + i,
  })),
];

/** A key by its name, without regard to case; the space bar is `Space`. */
const byName = new Map(
  NAMED_KEYS.map((def) => [(def.key === ' ' ? 'space' : def.key).toLowerCase(), def]),
);

/** The modifiers, each with its bit in the debugger's `modifiers`. */
const MODIFIERS: (KeyDef & { bit: number })[] = [
  { key: 'Alt', code: 'AltLeft', keyCode: 18, bit: 1 },
  { key: 'Control', code: 'ControlLeft', keyCode: 17, bit: 2 },
  { key: 'Meta', code: 'MetaLeft', keyCode: 91, bit: 4 },
  { key: 'Shift', code: 'ShiftLeft', keyCode: 16, bit: 8 },
];

/** The editing commands of the Meta shortcuts on a Mac, where the
 *  system's menus, not the page, run them; a key event alone runs none. */
const MAC_COMMANDS: Record<string, string> = {
  a: 'selectAll',
  c: 'copy',
  x: 'cut',
  z: 'undo',
  Z: 'redo',
};

/** Whether a combination pastes, and so gives the page what the clipboard
 *  holds: V with Control or Meta, and Insert with Shift. A page may not
 *  read the clipboard. */
function pastes(mods: typeof MODIFIERS, def: KeyDef): boolean {
  const held = (key: string) => mods.some((m) => m.key === key);
  return (
    (def.code === 'KeyV' && (held('Control') || held('Meta'))) ||
    (def.code === 'Insert' && held('Shift'))
  );
}

/** One character as the key that types it. */
function charKey(ch: string): KeyDef {
  if (/^[a-z]$/i.test(ch)) {
    const upper = ch.toUpperCase();
    return { key: ch, code: `Key${upper}`, keyCode: upper.charCodeAt(0), text: ch };
  }
  if (/^[0-9]$/.test(ch))
    return { key: ch, code: `Digit${ch}`, keyCode: 48 + Number(ch), text: ch };
  return { key: ch, code: '', keyCode: 0, text: ch };
}

/** The pages each debugger session serves, so a command that runs beside
 *  another on the same page leaves the debugger attached for it. */
const holders = new WeakMap<WebContents, number>();

async function withDebugger(page: WebContents, run: (send: Send) => Promise<void>): Promise<void> {
  const held = holders.get(page) ?? 0;
  if (held === 0 && !page.debugger.isAttached()) page.debugger.attach('1.3');
  holders.set(page, held + 1);
  try {
    await run((method, params) => page.debugger.sendCommand(method, params));
  } finally {
    const left = (holders.get(page) ?? 1) - 1;
    holders.set(page, left);
    if (left === 0 && page.debugger.isAttached()) page.debugger.detach();
  }
}

type Send = (method: string, params: Record<string, unknown>) => Promise<unknown>;

async function keyStroke(send: Send, def: KeyDef, modifiers: number): Promise<void> {
  // A combination with Control, Alt or Meta is a shortcut, which types no
  // character.
  const text = modifiers & 7 ? undefined : def.text;
  const common = {
    modifiers,
    key: def.key,
    code: def.code,
    windowsVirtualKeyCode: def.keyCode,
    nativeVirtualKeyCode: def.keyCode,
  };
  const command =
    process.platform === 'darwin' && modifiers & 4 ? MAC_COMMANDS[def.key] : undefined;
  await send('Input.dispatchKeyEvent', {
    ...common,
    type: text ? 'keyDown' : 'rawKeyDown',
    ...(text && { text, unmodifiedText: text }),
    ...(command && { commands: [command] }),
  });
  await send('Input.dispatchKeyEvent', { ...common, type: 'keyUp' });
}

/** A combination such as `Control+Shift+Tab`, its key last; the words of
 *  the refusal for one that names no key or that pastes. */
function parseCombo(combo: string): { mods: typeof MODIFIERS; def: KeyDef } | string {
  const [, prefix = '', keyName = ''] = /^((?:[A-Za-z]+\+)*)(.+)$/.exec(combo) ?? [];
  const mods: typeof MODIFIERS = [];
  for (const part of prefix.split('+').filter((p) => p !== '')) {
    const mod = MODIFIERS.find((m) => m.key.toLowerCase() === part.toLowerCase());
    if (!mod) return `"${part}" in "${combo}" is not a modifier: Control, Shift, Alt or Meta`;
    mods.push(mod);
  }
  const def =
    byName.get(keyName.toLowerCase()) ?? ([...keyName].length === 1 ? charKey(keyName) : null);
  if (!def)
    return `"${keyName}" is not a key: name a character, or a key such as Enter, Tab or ArrowDown`;
  if (pastes(mods, def))
    return `"${combo}" pastes the person's clipboard, which a page may not read: type the text instead`;
  const shifted = mods.some((m) => m.key === 'Shift') && def.text && /^[a-z]$/.test(def.text);
  return {
    mods,
    def: shifted ? { ...def, key: def.key.toUpperCase(), text: def.text!.toUpperCase() } : def,
  };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Sends one input command to the page: `click` at `x` and `y`, `type`
 *  with `text`, or `press` with `key`. Answers null once the page has
 *  taken it, or the words of the refusal. */
export async function sendPageInput(
  page: WebContents,
  op: unknown,
  args: unknown,
): Promise<string | null> {
  const a = (args ?? {}) as Record<string, unknown>;
  if (op === 'click') {
    if (!finite(a.x) || !finite(a.y))
      return 'click takes x and y, numbers in the CSS pixels of the page';
    const point = { x: a.x, y: a.y };
    await withDebugger(page, async (send) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        ...point,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
      await send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        ...point,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      });
    });
    return null;
  }
  if (op === 'type') {
    if (typeof a.text !== 'string') return 'type takes text, a string';
    const enter = byName.get('enter')!;
    const text = a.text.replace(/\r\n?/g, '\n');
    await withDebugger(page, async (send) => {
      for (const ch of text) await keyStroke(send, ch === '\n' ? enter : charKey(ch), 0);
    });
    return null;
  }
  if (op === 'press') {
    if (typeof a.key !== 'string' || !a.key.trim())
      return 'press takes key, such as Enter or Control+a';
    const parsed = parseCombo(a.key.trim());
    if (typeof parsed === 'string') return parsed;
    const bits = parsed.mods.reduce((sum, m) => sum | m.bit, 0);
    await withDebugger(page, async (send) => {
      let held = 0;
      for (const mod of parsed.mods) {
        held |= mod.bit;
        await send('Input.dispatchKeyEvent', {
          type: 'rawKeyDown',
          modifiers: held,
          key: mod.key,
          code: mod.code,
          windowsVirtualKeyCode: mod.keyCode,
        });
      }
      await keyStroke(send, parsed.def, bits);
      for (const mod of [...parsed.mods].reverse()) {
        held &= ~mod.bit;
        await send('Input.dispatchKeyEvent', {
          type: 'keyUp',
          modifiers: held,
          key: mod.key,
          code: mod.code,
          windowsVirtualKeyCode: mod.keyCode,
        });
      }
    });
    return null;
  }
  return `"${String(op)}" is not an input command`;
}
