/**
 * The renderer's live appearance: the preference the preload read at boot,
 * with the selected colourway loaded. A change writes the shared file — the
 * main process watches it to recolour the window frame — and re-renders the
 * theme root, so switching anything never reloads the window.
 */
import { useSyncExternalStore } from 'react';

type Prefs = Window['hearthscale']['appearance'];
type Colourway = NonNullable<Window['hearthscale']['colourway']>;

export interface LiveAppearance {
  prefs: Prefs;
  colourway: Colourway | null;
}

let current: LiveAppearance = {
  prefs: window.hearthscale.appearance,
  colourway: window.hearthscale.colourway,
};
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppearance(): LiveAppearance {
  return useSyncExternalStore(subscribe, () => current);
}

/** Applies a colourway in place without writing anything, so a pick can be
 *  seen before it is kept. `null` returns to the saved preference. */
export function previewColourway(draft: Colourway | null): void {
  current = {
    prefs: current.prefs,
    colourway:
      draft ?? (current.prefs.theme ? window.hearthscale.loadColourway(current.prefs.theme) : null),
  };
  for (const listener of listeners) listener();
}

/** Persists the changed fields and applies them in place. `theme: null` is
 *  the built-in look. */
export function applyAppearance(patch: Partial<Prefs>): void {
  const prefs = { ...current.prefs, ...patch };
  window.hearthscale.setAppearance(prefs);
  current = {
    prefs,
    colourway: prefs.theme ? window.hearthscale.loadColourway(prefs.theme) : null,
  };
  for (const listener of listeners) listener();
}
