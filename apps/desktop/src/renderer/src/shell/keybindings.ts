/**
 * The shell's commands and the one canonical form of a key combination,
 * shared by the dispatcher and the recorder so the two can never disagree.
 * A combination is the modifiers in the fixed order Control, Shift, Alt,
 * Meta, then the physical key from `KeyboardEvent.code`, joined by `+`.
 * Overrides live in `<shared>/keybindings.json`; a command absent from the
 * file uses its default, a null override is an unbound command.
 */
import { useSyncExternalStore } from 'react';

export interface ShellCommand {
  id: string;
  title: string;
  /** The combination the command ships with; null for one that starts unbound. */
  default: string | null;
}

export const COMMANDS: ShellCommand[] = [
  { id: 'sidebar.toggle', title: 'Toggle sidebar', default: 'Control+B' },
  { id: 'panel.toggle', title: 'Toggle panel', default: 'Control+.' },
  { id: 'tab.new', title: 'New browser tab', default: 'Control+T' },
  { id: 'files.open', title: 'Open files panel', default: 'Control+P' },
  { id: 'terminal.open', title: 'Open terminal', default: 'Control+`' },
  { id: 'settings.open', title: 'Open settings', default: 'Control+,' },
];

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

/** The canonical combination of a keydown, or null while only modifiers
 *  are down. Escape is never a combination. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  if (MODIFIER_CODES.has(e.code) || !e.code || e.code === 'Escape') return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Control');
  if (e.shiftKey) parts.push('Shift');
  if (e.altKey) parts.push('Alt');
  if (e.metaKey) parts.push('Meta');
  parts.push(keyName(e.code));
  return parts.join('+');
}

/** The modifiers held during a keydown, for the recorder's live pill. */
export function modifiersOf(e: KeyboardEvent): string[] {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Control');
  if (e.shiftKey) parts.push('Shift');
  if (e.altKey) parts.push('Alt');
  if (e.metaKey) parts.push('Meta');
  return parts;
}

const MAC = window.hearthscale.platformName === 'darwin';
const LABELS: Record<string, string> = MAC
  ? { Control: '⌃', Shift: '⇧', Alt: '⌥', Meta: '⌘' }
  : { Control: 'Ctrl', Shift: 'Shift', Alt: 'Alt', Meta: 'Win' };

/** A combination as the user reads it on this platform. */
export function displayCombo(combo: string): string {
  const parts = combo.split('+').map((p) => LABELS[p] ?? p);
  return MAC ? parts.join('') : parts.join('+');
}

let overrides: Record<string, string | null> = window.hearthscale.keybindings;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): Record<string, string | null> {
  return overrides;
}

export function useKeybindingOverrides(): Record<string, string | null> {
  return useSyncExternalStore(subscribe, snapshot);
}

/** The combination bound to a command: the override when the file names
 *  the command, its default otherwise. */
export function bindingOf(
  id: string,
  from: Record<string, string | null> = overrides,
): string | null {
  if (id in from) return from[id];
  return COMMANDS.find((c) => c.id === id)?.default ?? null;
}

/** The command a combination fires, if any. */
export function commandFor(combo: string): string | null {
  return COMMANDS.find((c) => bindingOf(c.id) === combo)?.id ?? null;
}

function write(next: Record<string, string | null>): void {
  overrides = next;
  window.hearthscale.setKeybindings(next);
  for (const listener of listeners) listener();
}

/** Binds a command; a combination equal to the default clears the override. */
export function setBinding(id: string, combo: string | null): void {
  const next = { ...overrides };
  const def = COMMANDS.find((c) => c.id === id)?.default ?? null;
  if (combo === def) delete next[id];
  else next[id] = combo;
  write(next);
}

export function resetBinding(id: string): void {
  const next = { ...overrides };
  delete next[id];
  write(next);
}

export function resetAllBindings(): void {
  write({});
}
