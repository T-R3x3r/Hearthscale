/**
 * The shell's commands and the one canonical form of a key combination,
 * shared by the shell's dispatcher and recorder and by the main process,
 * which reads the keys pressed inside a guest page, so the three can never
 * disagree. A combination is the modifiers in the fixed order Control,
 * Shift, Alt, Meta, then the physical key from `KeyboardEvent.code` or a
 * side button of the pointer, joined by `+`. A command the overrides do not
 * name uses its default; a
 * null override is an unbound command. Beside the fixed commands, each
 * surface an app places in the rail or a tab has a command that opens it.
 */

interface ShellCommand {
  id: string;
  title: string;
  /** The combination the command ships with; null for one that starts unbound. */
  default: string | null;
}

export const COMMANDS: ShellCommand[] = [
  { id: 'settings.navigation', title: 'Toggle settings navigation', default: null },
  { id: 'tab.new', title: 'New browser tab', default: 'Control+T' },
  { id: 'settings.open', title: 'Open settings', default: 'Control+,' },
  { id: 'tile.split', title: 'Split right', default: 'Control+\\' },
  { id: 'tile.maximize', title: 'Maximize or restore tile', default: 'Control+Shift+M' },
  { id: 'tile.close', title: 'Close tab', default: 'Control+W' },
  { id: 'navigate.back', title: 'Go back', default: 'Mouse4' },
  { id: 'navigate.forward', title: 'Go forward', default: 'Mouse5' },
];

/** One key press as a DOM keydown and Electron's input event both
 *  describe it. */
export interface KeyPress {
  code: string;
  control: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

const MODIFIER_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

const PUNCTUATION: Record<string, string> = {
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

/** The physical key's name inside a combination: letters and digits bare,
 *  punctuation as the symbol on a US layout, everything else by its code. */
function keyName(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return PUNCTUATION[code] ?? code;
}

/** The modifiers held during a key press, in the canonical order. */
export function modifierNames(press: KeyPress): string[] {
  const parts: string[] = [];
  if (press.control) parts.push('Control');
  if (press.shift) parts.push('Shift');
  if (press.alt) parts.push('Alt');
  if (press.meta) parts.push('Meta');
  return parts;
}

/** The canonical combination of a key press, or null while only
 *  modifiers are down. Escape is never a combination. */
export function comboOf(press: KeyPress): string | null {
  if (MODIFIER_CODES.has(press.code) || !press.code || press.code === 'Escape') return null;
  return [...modifierNames(press), keyName(press.code)].join('+');
}

/** The combination of each side button of the pointer. It takes no modifiers:
 *  the main process, which hears a press over a frame or a guest page, is not
 *  told them. */
export const SIDE_BUTTONS = { back: 'Mouse4', forward: 'Mouse5' };

/** The command that opens a surface an app places in the rail or a tab,
 *  which starts unbound. */
export function surfaceCommand(app: string, surface: string): string {
  return `surface:${app}/${surface}`;
}

/** The app and the surface a surface command opens; null for any other
 *  command. */
export function surfaceOf(command: string): { app: string; surface: string } | null {
  const named = /^surface:([^/]+)\/(.+)$/.exec(command);
  return named ? { app: named[1]!, surface: named[2]! } : null;
}

/** The combination bound to a command under the overrides. */
export function bindingIn(overrides: Record<string, string | null>, id: string): string | null {
  if (id in overrides) return overrides[id] ?? null;
  return COMMANDS.find((c) => c.id === id)?.default ?? null;
}

/** The command a combination fires under the overrides, if any: a current
 *  command the overrides bind to it, or else one whose default it is. The
 *  binding of a command that is not current, such as a surface of an app
 *  that is off, stays in the overrides and fires nothing. */
export function commandIn(
  overrides: Record<string, string | null>,
  combo: string,
  current: ReadonlySet<string>,
): string | null {
  const bound = Object.keys(overrides).find((id) => current.has(id) && overrides[id] === combo);
  return bound ?? COMMANDS.find((c) => !(c.id in overrides) && c.default === combo)?.id ?? null;
}

/** The fixed commands, which are current before the apps are known. */
export const FIXED_COMMANDS: ReadonlySet<string> = new Set(COMMANDS.map((c) => c.id));

/** Whether a key a view takes from its pages leaves the page's typing
 *  alone: it holds Control, Alt or Meta, or it is a function key. Plain
 *  letters, Enter and the like stay the page's, so no view reads what is
 *  typed into a page, a password among it. */
export function takesFromPages(combo: string): boolean {
  const parts = combo.split('+');
  const key = parts.pop() ?? '';
  const modifiers = new Set(['Control', 'Shift', 'Alt', 'Meta']);
  if (!key || !parts.every((part) => modifiers.has(part))) return false;
  return parts.some((part) => part !== 'Shift') || /^F(?:[1-9]|1\d|2[0-4])$/.test(key);
}
