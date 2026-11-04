/**
 * The shell's side of its key bindings: the overrides the person set, a
 * keydown read as a combination, and a combination drawn for this
 * platform. The commands and the canonical combination are the shared
 * ones in `shared/commands.ts`. Overrides live in
 * `<shared>/keybindings.json`.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { AppRecord } from '@hearthscale/contract';
import {
  COMMANDS,
  FIXED_COMMANDS,
  bindingIn,
  comboOf,
  commandIn,
  modifierNames,
  SIDE_BUTTONS,
  surfaceCommand,
  type KeyPress,
} from '../../../shared/commands.ts';
import { settingChanged } from './telemetry.ts';

/** A DOM keydown in the shared shape. */
function pressOf(e: KeyboardEvent): KeyPress {
  return { code: e.code, control: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey };
}

/** The canonical combination of a keydown, or null while only modifiers
 *  are down. Escape is never a combination. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  return comboOf(pressOf(e));
}

/** The combination of a press of the pointer's side button; null for any
 *  other button. */
export function comboFromPointer(e: MouseEvent): string | null {
  return e.button === 3 ? SIDE_BUTTONS.back : e.button === 4 ? SIDE_BUTTONS.forward : null;
}

/** The modifiers held during a keydown, for the recorder's live pill. */
export function modifiersOf(e: KeyboardEvent): string[] {
  return modifierNames(pressOf(e));
}

const MAC = window.hearthscale.platformName === 'darwin';
const LABELS: Record<string, string> = {
  Mouse4: 'Mouse 4',
  Mouse5: 'Mouse 5',
  ...(MAC
    ? { Control: '⌃', Shift: '⇧', Alt: '⌥', Meta: '⌘' }
    : { Control: 'Ctrl', Shift: 'Shift', Alt: 'Alt', Meta: 'Win' }),
};

/** A combination as the user reads it on this platform. */
export function displayCombo(combo: string): string {
  const parts = combo.split('+').map((p) => LABELS[p] ?? p);
  return MAC ? parts.join('') : parts.join('+');
}

/** The keys that copy from a terminal grid and paste into it on this
 *  platform, as the person reads them: the grid copies on `Ctrl+Shift+C`
 *  and `Cmd+C`, and a paste is the platform's own. */
export const TERMINAL_KEYS = {
  copy: displayCombo(MAC ? 'Meta+C' : 'Control+Shift+C'),
  paste: displayCombo(MAC ? 'Meta+V' : 'Control+V'),
};

/** The composer's own keys, which no binding changes, as the person
 *  reads them. */
export const COMPOSER_KEYS = {
  send: displayCombo('Enter'),
  newline: displayCombo('Shift+Enter'),
};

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

/** Every command the person binds: the fixed ones, then one for each
 *  surface an enabled app places in the rail or a tab. */
export function commandList(apps: AppRecord[]): { id: string; title: string }[] {
  const surfaces = apps
    .filter((app) => app.state === 'enabled')
    .flatMap((app) =>
      (app.manifest.surfaces ?? [])
        .filter((s) => s.placements.includes('rail') || s.placements.includes('tab'))
        .map((s) => ({
          id: surfaceCommand(app.id, s.id),
          title:
            s.title === app.manifest.name
              ? `Open ${s.title}`
              : `Open ${app.manifest.name}: ${s.title}`,
        })),
    );
  return [...COMMANDS, ...surfaces];
}

/** The combination bound to a command: the override when the file names
 *  the command, its default otherwise. */
export function bindingOf(
  id: string,
  from: Record<string, string | null> = overrides,
): string | null {
  return bindingIn(from, id);
}

let current: ReadonlySet<string> = FIXED_COMMANDS;

/** Keeps the commands that fire in step with the apps, here and in the
 *  main process, which reads the keys pressed in guest pages. */
export function useCurrentCommands(apps: AppRecord[]): void {
  useEffect(() => {
    const ids = commandList(apps).map((c) => c.id);
    current = new Set(ids);
    window.hearthscale.setCommands(ids);
  }, [apps]);
}

/** The command a combination fires, if any. */
export function commandFor(combo: string): string | null {
  return commandIn(overrides, combo, current);
}

function write(next: Record<string, string | null>): void {
  overrides = next;
  window.hearthscale.setKeybindings(next);
  settingChanged({ setting: 'keybinding' });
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
