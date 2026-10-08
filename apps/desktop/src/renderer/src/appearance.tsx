/**
 * The renderer's live appearance: the preference the preload read at boot,
 * with the theme, the colourway of each scheme, the icon set and the font
 * it wears already read from disk. A change writes the shared file — the
 * main process watches it to recolour the window frame — and re-renders the
 * theme root, so switching anything never reloads the window. A change
 * another surface or program writes to the file is worn the same way. A
 * change under the themes folder arrives from the main process and is
 * re-read the same way; a folder that has gone clears the preference that
 * named it.
 */
import { useMemo, useSyncExternalStore } from 'react';
import type { ViewAppearance } from '@hearthscale/contract';
import { useScheme } from '@hearthscale/ui';
import { fontFaces } from '../../shared/font-faces.ts';
import { glassFactor } from '../../shared/palette.ts';

type Prefs = Window['hearthscale']['appearance'];
type Worn = ReturnType<Window['hearthscale']['theme']>;

export interface LiveAppearance extends Worn {
  prefs: Prefs;
}

let current: LiveAppearance = {
  prefs: window.hearthscale.appearance,
  ...window.hearthscale.theme(window.hearthscale.appearance),
};
const listeners = new Set<() => void>();

function announce(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppearance(): LiveAppearance {
  return useSyncExternalStore(subscribe, () => current);
}

/** What the window's views wear: the live appearance, for the scheme in
 *  effect. */
export function useViewAppearance(): ViewAppearance {
  const { prefs, theme, light, dark, font } = useAppearance();
  const scheme = useScheme();
  return useMemo(
    () => ({
      scheme,
      theme: theme?.css ?? '',
      colourway: (scheme === 'light' ? light : dark) ?? '',
      fontFaces: font ? fontFaces(font) : '',
      fontApp: font?.app ?? null,
      fontMono: font?.mono ?? null,
      glass: glassFactor(prefs.glass),
      chatSize: prefs.chatSize,
      zoom: prefs.uiSize / 100,
    }),
    [scheme, theme, light, dark, font, prefs.glass, prefs.chatSize, prefs.uiSize],
  );
}

/** Applies a draft appearance in place and without writing anything, so a
 *  pick can be seen before it is kept. An axis the draft leaves out shows
 *  the saved preference. */
export function previewAppearance(draft: Partial<Worn>): void {
  current = { prefs: current.prefs, ...window.hearthscale.theme(current.prefs), ...draft };
  announce();
}

/** What wearing a theme writes: its own folder on every axis one of its
 *  files supplies. The axes it brings nothing for are left alone. */
export function themePick(t: ThemeData): Partial<Prefs> {
  return {
    ...(t.css !== null && { theme: t.folder }),
    ...(t.light !== null && { light: t.folder }),
    ...(t.dark !== null && { dark: t.folder }),
    ...(t.icons && { icons: t.folder }),
    ...(t.font && { font: t.folder }),
  };
}

/** Persists the changed fields and applies them in place. A null folder is
 *  the built-in look on that axis. */
export function applyAppearance(patch: Partial<Prefs>): void {
  const prefs = { ...current.prefs, ...patch };
  window.hearthscale.setAppearance(prefs);
  current = { prefs, ...window.hearthscale.theme(prefs) };
  announce();
}

// The file as another surface or program wrote it; this window's own
// write reads back as the preference it already wears.
window.hearthscale.onAppearanceChanged((prefs) => {
  const keys = Object.keys(prefs) as (keyof Prefs)[];
  if (keys.every((key) => prefs[key] === current.prefs[key])) return;
  current = { prefs, ...window.hearthscale.theme(prefs) };
  announce();
});

// A theme folder that arrived, changed or went away: everything is read
// again. A preference naming a folder that is gone has nothing left to
// wear, so it clears; one whose folder failed keeps its name, and the
// Appearance page says what is wrong with it.
window.hearthscale.onThemesChanged(() => {
  const { theme, light, dark } = current.prefs;
  const gone = (folder: string | null) => folder !== null && !window.hearthscale.readTheme(folder);
  if (gone(theme) || gone(light) || gone(dark)) {
    applyAppearance({
      ...(gone(theme) && { theme: null }),
      ...(gone(light) && { light: null }),
      ...(gone(dark) && { dark: null }),
    });
    return;
  }
  current = { prefs: current.prefs, ...window.hearthscale.theme(current.prefs) };
  announce();
});
