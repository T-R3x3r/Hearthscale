/**
 * The shell's commands and the one canonical form of a key combination,
 * shared by the shell's dispatcher and recorder and by the main process,
 * which reads the keys pressed inside a guest page, so the three can never
 * disagree. A combination is the modifiers in the fixed order Control,
 * Shift, Alt, Meta, then the physical key from `KeyboardEvent.code`,
 * joined by `+`. A command the overrides do not name uses its default; a
 * null override is an unbound command.
 */

interface ShellCommand {
  id: string;
  title: string;
  /** The combination the command ships with; null for one that starts unbound. */
  default: string | null;
}

export const COMMANDS: ShellCommand[] = [
  { id: 'sidebar.toggle', title: 'Toggle sidebar', default: 'Control+B' },
  { id: 'tab.new', title: 'New browser tab', default: 'Control+T' },
  { id: 'files.open', title: 'Open files panel', default: 'Control+P' },
  { id: 'terminal.open', title: 'Open terminal', default: 'Control+`' },
  { id: 'settings.open', title: 'Open settings', default: 'Control+,' },
  { id: 'tile.split', title: 'Split right', default: 'Control+\\' },
  { id: 'tile.maximize', title: 'Maximize or restore tile', default: 'Control+Shift+M' },
  { id: 'tile.close', title: 'Close tab', default: 'Control+W' },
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

/** The combination bound to a command under the overrides. */
export function bindingIn(overrides: Record<string, string | null>, id: string): string | null {
  if (id in overrides) return overrides[id] ?? null;
  return COMMANDS.find((c) => c.id === id)?.default ?? null;
}

/** The command a combination fires under the overrides, if any. */
export function commandIn(overrides: Record<string, string | null>, combo: string): string | null {
  return COMMANDS.find((c) => bindingIn(overrides, c.id) === combo)?.id ?? null;
}
