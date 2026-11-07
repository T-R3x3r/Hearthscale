/**
 * The window's part of the triggers: it reads the apps' triggers when it
 * attaches, when an app changes and when the person sets a hotkey's keys,
 * has the main process register them, and keeps the list, with the
 * triggers it could not register and why, which the main process also
 * tells when the native helper's answer changes, for each app's Settings
 * page. When the window leaves its platform, no trigger stays registered.
 * A key press reads as the keys of a hotkey in Electron's accelerator
 * words, for the page's key recorder.
 */
import { useEffect, useState } from 'react';
import type { PlatformEvent, TriggerState } from '@hearthscale/contract';
import { client } from '../platform.ts';
import type { PlatformState } from './platform.ts';

export interface TriggersWindow {
  states: TriggerState[];
  /** Why a trigger is not registered, by `<app>/<name>`. */
  unregistered: Record<string, string>;
}

function byName(unregistered: { app: string; name: string; reason: string }[]) {
  return Object.fromEntries(unregistered.map((u) => [`${u.app}/${u.name}`, u.reason]));
}

export function useTriggers({ platform }: { platform: PlatformState }): TriggersWindow {
  const [held, setHeld] = useState<TriggersWindow>({ states: [], unregistered: {} });
  const { subscribeTurn, daemon } = platform;
  const instance = daemon?.kind === 'running' ? daemon.instanceId : null;

  useEffect(
    () =>
      window.hearthscale.triggers.onUnregistered((unregistered) =>
        setHeld((held) => ({ ...held, unregistered: byName(unregistered) })),
      ),
    [],
  );

  useEffect(() => {
    if (!instance) return;
    let current = true;
    // Reads overlap and may answer out of order: an older list must not put
    // back the keys of a hotkey that let them go since.
    let lastRead = 0;
    const read = async () => {
      lastRead += 1;
      const asked = lastRead;
      const states = await client.triggers.list();
      if (!current || asked !== lastRead) return;
      const unregistered = await window.hearthscale.triggers.set(states);
      if (!current || asked !== lastRead) return;
      setHeld({ states, unregistered: byName(unregistered) });
    };
    const again = () => void read().catch(() => {});
    again();
    const off = subscribeTurn((event: PlatformEvent) => {
      if (['app.changed', 'triggers.changed', 'resync'].includes(event.type)) again();
    });
    return () => {
      current = false;
      off();
      void window.hearthscale.triggers.set([]);
    };
  }, [subscribeTurn, instance]);

  return held;
}

const MAC = window.hearthscale.platformName === 'darwin';

/** The keys a hotkey may end with, by the code of the key pressed, in
 *  Electron's accelerator words. */
const NAMED_KEYS: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
};

function acceleratorKey(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  return NAMED_KEYS[code] ?? null;
}

/** The keys a hotkey may be alone, by the code of the key pressed: those
 *  of the platform's rule, which do not type text. */
const KEYS_ALONE: Record<string, string> = {
  ControlLeft: 'LeftControl',
  ControlRight: 'RightControl',
  ShiftLeft: 'LeftShift',
  ShiftRight: 'RightShift',
  AltLeft: 'LeftAlt',
  AltRight: 'RightAlt',
  MetaLeft: 'LeftSuper',
  MetaRight: 'RightSuper',
  CapsLock: 'CapsLock',
  NumLock: 'NumLock',
  ScrollLock: 'ScrollLock',
  Pause: 'Pause',
  ContextMenu: 'Menu',
  Insert: 'Insert',
};

/** The keys of a hotkey as the person reads them: each of two words apart. */
export function keysShown(keys: string): string {
  return keys
    .split('+')
    .map((word) =>
      word.replace(/^([A-Z][a-z]+)([A-Z][a-z]+)$/, '$1 $2').replace(/^Mouse/, 'Mouse '),
    )
    .join('+');
}

/** Modifiers of one side in one order, so that either order of the press names
 *  the same keys. */
const SIDED_ORDER = ['Control', 'Alt', 'Shift', 'Super'];
const sidedRank = (key: string) =>
  SIDED_ORDER.findIndex((modifier) => key.endsWith(modifier)) * 2 +
  (key.startsWith('Right') ? 1 : 0);

/** Keys down together as the keys of a hotkey: one key alone, or modifiers of
 *  one side; null for any other mix. */
export function keysTogether(keys: string[]): { keys: string; shown: string } | null {
  if (keys.length > 1 && !keys.every((key) => /^(Left|Right)/.test(key))) return null;
  const ordered = [...keys].sort((a, b) => sidedRank(a) - sidedRank(b)).join('+');
  return { keys: ordered, shown: keysShown(ordered) };
}

/** The mouse buttons a hotkey may name, by the button of a press: not the left
 *  and right ones, which every click needs. */
const MOUSE_BUTTONS: Record<number, string> = { 1: 'Mouse3', 3: 'Mouse4', 4: 'Mouse5' };

/** A press of a mouse button as the keys of a hotkey, with the modifiers held. */
export function mouseButtonOf(e: MouseEvent): string | null {
  const button = MOUSE_BUTTONS[e.button];
  if (!button) return null;
  return [
    e.ctrlKey && 'Control',
    e.altKey && 'Alt',
    e.shiftKey && 'Shift',
    e.metaKey && (MAC ? 'Command' : 'Super'),
    button,
  ]
    .filter((word) => word !== false)
    .join('+');
}

/** A key press as the keys of a hotkey: the modifiers held and the key,
 *  or null while only modifiers are down, with no modifier, or for a key
 *  no hotkey ends with; and the key as a hotkey alone, where it may be
 *  one. */
export function acceleratorOf(e: KeyboardEvent): {
  combo: string | null;
  held: string;
  alone: string | null;
} {
  const modifiers = [
    e.ctrlKey && 'Control',
    e.altKey && 'Alt',
    e.shiftKey && 'Shift',
    e.metaKey && (MAC ? 'Command' : 'Super'),
  ].filter((word) => word !== false);
  const key = acceleratorKey(e.code);
  const alone = /^F([1-9]|1[0-9]|2[0-4])$/.test(e.code) ? e.code : KEYS_ALONE[e.code];
  return {
    combo: key && modifiers.length > 0 ? [...modifiers, key].join('+') : null,
    held: modifiers.join('+'),
    alone: alone ?? null,
  };
}
