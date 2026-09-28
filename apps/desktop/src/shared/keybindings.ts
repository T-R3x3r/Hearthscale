/**
 * The keybinding overrides, shared by the preload script that reads them
 * at boot, the settings page that writes them, and the main process, which
 * matches the keys pressed in guest pages against them. `keybindings.json` in
 * the machine-wide shared directory maps a command id to one canonical
 * combination, or to null for a command the user unbound. A command absent
 * from the file uses its code default.
 */
import { join } from 'node:path';
import { readUtf8 } from './interface.ts';

export type KeybindingOverrides = Record<string, string | null>;

export function keybindingsFile(sharedDir: string): string {
  return join(sharedDir, 'keybindings.json');
}

export function readKeybindings(sharedDir: string): KeybindingOverrides {
  try {
    const parsed: unknown = JSON.parse(readUtf8(keybindingsFile(sharedDir)));
    if (typeof parsed !== 'object' || parsed === null) return {};
    const out: KeybindingOverrides = {};
    for (const [id, combo] of Object.entries(parsed)) {
      if (typeof combo === 'string' || combo === null) out[id] = combo;
    }
    return out;
  } catch {
    return {};
  }
}
