/**
 * The renderer's live appearance: the preference the preload read at boot,
 * with the theme, the colourway of each scheme, the icon set and the font
 * it wears already read from disk. A change writes the shared file — the
 * main process watches it to recolour the window frame — and re-renders the
 * theme root, so switching anything never reloads the window; the person's
 * own change is also recorded as a usage event. A change
 * another surface or program writes to the file is worn the same way. A
 * change under the themes folder arrives from the main process and is
 * re-read the same way; a folder that has gone clears the preference that
 * named it.
 */
import { useMemo, useSyncExternalStore } from 'react';
import type { ViewAppearance } from '@hearthscale/contract';
import { useScheme } from '@hearthscale/ui';
import { fontFaces } from './font-faces.ts';
import { settingChanged } from './shell/telemetry.ts';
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

/** What wearing a theme writes. A theme with a shape is a whole look: its
 *  own folder on every axis one of its files supplies, and the built-in
 *  look on every other. A folder with no shape, a colourway, an icon set or
 *  a font, writes only the axes it supplies. */
export function themePick(t: ThemeData): Partial<Prefs> {
  if (t.css === null) {
    return {
      ...(t.light !== null && { light: t.folder }),
      ...(t.dark !== null && { dark: t.folder }),
      ...(t.icons && { icons: t.folder }),
      ...(t.font && { font: t.folder }),
    };
  }
  const own = (supplied: unknown) => (supplied ? t.folder : null);
  return {
    theme: t.folder,
    light: own(t.light !== null),
    dark: own(t.dark !== null),
    icons: own(t.icons),
    font: own(t.font),
  };
}

/** The built-in look on every axis a theme sets. */
export const BUILT_IN_LOOK: Partial<Prefs> = {
  theme: null,
  light: null,
  dark: null,
  icons: null,
  font: null,
};

/** Whether the window wears every axis of a pick. */
export function wearing(prefs: Prefs, pick: Partial<Prefs>): boolean {
  return (Object.keys(pick) as (keyof Prefs)[]).every((key) => prefs[key] === pick[key]);
}

/** Shows a pick in place, as `previewAppearance` does, with every axis it
 *  leaves out as saved. */
export function previewPick(pick: Partial<Prefs>): void {
  previewAppearance(window.hearthscale.theme({ ...current.prefs, ...pick }));
}

/** The colourways that ship with the client, by their folders. */
const BUNDLED_COLOURWAYS = ['ember', 'moss', 'ocean'] as const;

/** How long the glass slider rests before its change is recorded. */
const GLASS_REST_MS = 1000;
let glassRest: ReturnType<typeof setTimeout> | undefined;

/** Records the person's change of each axis that moved: the built-in look
 *  or another for a folder, a bundled colourway by its name, and the
 *  glass once its slider rests. */
function recordAppearance(before: Prefs, after: Prefs): void {
  const moved = (key: keyof Prefs) => before[key] !== after[key];
  const look = (folder: string | null) => (folder === null ? 'default' : 'other');
  if (moved('scheme')) settingChanged({ setting: 'scheme', value: after.scheme });
  if (moved('theme')) settingChanged({ setting: 'theme', value: look(after.theme) });
  if (moved('light') || moved('dark')) {
    const way = moved('light') ? after.light : after.dark;
    const bundled = BUNDLED_COLOURWAYS.find((name) => name === way);
    settingChanged({
      setting: 'colourway',
      value: way === null ? 'default' : (bundled ?? 'other'),
    });
  }
  if (moved('icons')) settingChanged({ setting: 'icons', value: look(after.icons) });
  if (moved('font')) settingChanged({ setting: 'font', value: look(after.font) });
  if (moved('uiSize')) settingChanged({ setting: 'ui_size' });
  if (moved('chatSize')) settingChanged({ setting: 'chat_size' });
  if (moved('glass')) {
    clearTimeout(glassRest);
    glassRest = setTimeout(() => settingChanged({ setting: 'glass' }), GLASS_REST_MS);
  }
}

/** Persists the changed fields and applies them in place. A null folder is
 *  the built-in look on that axis. */
function writeAppearance(patch: Partial<Prefs>): void {
  const prefs = { ...current.prefs, ...patch };
  window.hearthscale.setAppearance(prefs);
  current = { prefs, ...window.hearthscale.theme(prefs) };
  announce();
}

/** The person's change of the appearance: written, applied in place and
 *  recorded. */
export function applyAppearance(patch: Partial<Prefs>): void {
  const before = current.prefs;
  writeAppearance(patch);
  recordAppearance(before, current.prefs);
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
    writeAppearance({
      ...(gone(theme) && { theme: null }),
      ...(gone(light) && { light: null }),
      ...(gone(dark) && { dark: null }),
    });
    return;
  }
  current = { prefs: current.prefs, ...window.hearthscale.theme(current.prefs) };
  announce();
});
