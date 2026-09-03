/**
 * The renderer's live appearance: the preference the preload read at boot,
 * with the colourway each scheme wears loaded. A change writes the shared
 * file — the main process watches it to recolour the window frame — and
 * re-renders the theme root, so switching anything never reloads the window.
 */
import { useSyncExternalStore } from 'react';

type Prefs = Window['hearthscale']['appearance'];
type Colourway = NonNullable<Window['hearthscale']['colourways']['light']>;

export interface LiveAppearance {
  prefs: Prefs;
  /** The colourway the light scheme wears; null for the built-in look. */
  light: Colourway | null;
  /** The colourway the dark scheme wears; null for the built-in look. */
  dark: Colourway | null;
}

let current: LiveAppearance = {
  prefs: window.hearthscale.appearance,
  light: window.hearthscale.colourways.light,
  dark: window.hearthscale.colourways.dark,
};
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppearance(): LiveAppearance {
  return useSyncExternalStore(subscribe, () => current);
}

const load = (folder: string | null) => (folder ? window.hearthscale.loadColourway(folder) : null);

/** Applies a draft colourway to both schemes in place without writing
 *  anything, so a pick can be seen before it is kept. `null` returns to the
 *  saved preference. */
export function previewColourway(draft: Colourway | null): void {
  current = {
    prefs: current.prefs,
    light: draft ?? load(current.prefs.light),
    dark: draft ?? load(current.prefs.dark),
  };
  for (const listener of listeners) listener();
}

/** Persists the changed fields and applies them in place. A null folder is
 *  the built-in look for that scheme. */
export function applyAppearance(patch: Partial<Prefs>): void {
  const prefs = { ...current.prefs, ...patch };
  window.hearthscale.setAppearance(prefs);
  current = { prefs, light: load(prefs.light), dark: load(prefs.dark) };
  for (const listener of listeners) listener();
}
