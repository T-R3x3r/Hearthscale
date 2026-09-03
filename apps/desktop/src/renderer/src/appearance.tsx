/**
 * The renderer's live appearance: the preference the preload read at boot,
 * with the colourway each scheme wears loaded. A change writes the shared
 * file — the main process watches it to recolour the window frame — and
 * re-renders the theme root, so switching anything never reloads the window.
 */
import { useSyncExternalStore } from 'react';

type Prefs = Window['hearthscale']['appearance'];
type Colourway = NonNullable<Window['hearthscale']['colourways']['light']>;
type IconSetData = NonNullable<ReturnType<Window['hearthscale']['loadIconSet']>>;
type FontSetData = NonNullable<ReturnType<Window['hearthscale']['loadFontSet']>>;

export interface LiveAppearance {
  prefs: Prefs;
  /** The colourway the light scheme wears; null for the built-in look. */
  light: Colourway | null;
  /** The colourway the dark scheme wears; null for the built-in look. */
  dark: Colourway | null;
  /** The drop-in icon set in front of the built-in marks; null for none. */
  icons: IconSetData | null;
  /** The drop-in font the interface is set in; null for the built-in stack. */
  font: FontSetData | null;
}

const loadIcons = (folder: string | null) =>
  folder ? window.hearthscale.loadIconSet(folder) : null;
const loadFont = (folder: string | null) =>
  folder ? window.hearthscale.loadFontSet(folder) : null;

let current: LiveAppearance = {
  prefs: window.hearthscale.appearance,
  light: window.hearthscale.colourways.light,
  dark: window.hearthscale.colourways.dark,
  icons: loadIcons(window.hearthscale.appearance.icons),
  font: loadFont(window.hearthscale.appearance.font),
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

/** Applies a draft colourway to the schemes it names, in place and without
 *  writing anything, so a pick can be seen before it is kept. A scheme the
 *  draft leaves null shows the saved preference. */
export function previewColourway(draft: { light: Colourway | null; dark: Colourway | null }): void {
  current = {
    ...current,
    light: draft.light ?? load(current.prefs.light),
    dark: draft.dark ?? load(current.prefs.dark),
  };
  for (const listener of listeners) listener();
}

/** Persists the changed fields and applies them in place. A null folder is
 *  the built-in look for that scheme. */
export function applyAppearance(patch: Partial<Prefs>): void {
  const prefs = { ...current.prefs, ...patch };
  window.hearthscale.setAppearance(prefs);
  current = {
    prefs,
    light: load(prefs.light),
    dark: load(prefs.dark),
    icons: loadIcons(prefs.icons),
    font: loadFont(prefs.font),
  };
  for (const listener of listeners) listener();
}
