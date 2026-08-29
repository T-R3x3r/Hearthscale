/**
 * The renderer's live appearance. The preload reads the machine's choice at
 * boot; changing it here writes the file — which the main process watches to
 * recolour the window frame — and re-renders the theme root, so switching a
 * colourway or a community theme never reloads the window.
 */
import { useSyncExternalStore } from 'react';

type Appearance = Window['hearthscale']['appearance'];

let current: Appearance = window.hearthscale.appearance;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => current);
}

/** Persists the choice and applies it in place. `theme: null` is the
 *  built-in look. */
export function applyAppearance(scheme: 'dark' | 'light', theme: string | null): void {
  window.hearthscale.setAppearance({ scheme, theme });
  current = { scheme, theme: theme ? window.hearthscale.loadTheme(theme) : null };
  for (const listener of listeners) listener();
}
