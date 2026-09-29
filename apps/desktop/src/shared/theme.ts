/**
 * The theme folder: a folder holding `manifest.json`, whose `id` equals
 * the folder name, and any of `theme.css`, `light.css`, `dark.css`,
 * `icons/` and `fonts/`. The files present decide which pickers offer
 * the folder. Folders are looked up in each directory given, in order.
 * A sheet that fails the lint leaves its reasons in `problems`; the
 * folder is still listed and never worn. A folder the Marketplace put in
 * place holds `MARKET_MARK`, which no theme archive may carry.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lintThemeSheet, parseThemeManifest, type ThemeManifest } from '@hearthscale/contract';
import {
  readFontSet,
  readIconSet,
  readUtf8,
  type FontSetData,
  type IconSetData,
} from './interface.ts';
import { themeColor, themeValue } from './palette.ts';

/** The file a Marketplace install writes into the theme's folder. */
export const MARKET_MARK = 'marketplace.json';

export interface ThemeData {
  folder: string;
  manifest: ThemeManifest;
  name: string;
  /** The manifest's `author`, drawn under the name where there is one. */
  author: string | null;
  /** `theme.css`, the shape sheet worn in the `hs.theme` layer. */
  css: string | null;
  /** `light.css` and `dark.css`, one scheme's colours each. */
  light: string | null;
  dark: string | null;
  /** The folder's own `icons/` and `fonts/`, read as a set. */
  icons: IconSetData | null;
  font: FontSetData | null;
  /** Lint failures, each naming the file and the line. */
  problems: string[];
  /** Whether the Marketplace put the folder in place, so it follows the
   *  catalogue's version. */
  market: boolean;
}

/** The 1-based line of the last declaration of a token. */
function tokenLine(css: string, token: string): number {
  const matches = [...css.matchAll(new RegExp(`--${token}:`, 'g'))];
  return css.slice(0, matches.at(-1)?.index ?? 0).split('\n').length;
}

/** The window frame and the preview tiles read `--bg` and `--capt` as
 *  literals, outside the cascade. A scheme sheet that writes either as
 *  anything else is named, rather than leaving the frame a colour the shell
 *  does not wear. */
function frameProblems(file: string, css: string): string[] {
  const problems: string[] = [];
  for (const token of ['bg', 'capt'] as const) {
    const value = themeValue(css, token);
    if (value === undefined || themeColor(css, token) !== undefined) continue;
    problems.push(
      `${file}:${tokenLine(css, token)}: --${token} is "${value}", which the window frame cannot read; it takes a plain colour`,
    );
  }
  return problems;
}

/** The folder's manifest, or null where there is none or it does not
 *  parse. */
function readManifest(path: string): ThemeManifest | null {
  try {
    return parseThemeManifest(JSON.parse(readUtf8(path)));
  } catch {
    return null;
  }
}

function readText(dir: string, file: string): string | null {
  try {
    return readUtf8(join(dir, file));
  } catch {
    return null;
  }
}

/** The folder inside one directory, or null when it holds no manifest
 *  naming it — which is what makes a directory a theme at all. */
function themeIn(dir: string, folder: string): ThemeData | null {
  const base = join(dir, folder);
  const manifest = readManifest(join(base, 'manifest.json'));
  if (!manifest || manifest.id !== folder) return null;
  const css = readText(base, 'theme.css');
  const light = readText(base, 'light.css');
  const dark = readText(base, 'dark.css');
  return {
    folder,
    manifest,
    name: manifest.name,
    author: manifest.author ?? null,
    css,
    light,
    dark,
    icons: readIconSet([], [dir], folder),
    font: readFontSet([], [dir], folder),
    problems: [
      ...(css ? lintThemeSheet('theme.css', css) : []),
      ...(light
        ? [...lintThemeSheet('light.css', light), ...frameProblems('light.css', light)]
        : []),
      ...(dark ? [...lintThemeSheet('dark.css', dark), ...frameProblems('dark.css', dark)] : []),
    ],
    market: existsSync(join(base, MARKET_MARK)),
  };
}

export function readTheme(dirs: string[], folder: string): ThemeData | null {
  for (const dir of dirs) {
    const theme = themeIn(dir, folder);
    if (theme) return theme;
  }
  return null;
}

/** The names of the theme folders in one directory, read no further than
 *  their manifests. */
export function themeFolders(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        readManifest(join(dir, entry.name, 'manifest.json'))?.id === entry.name,
    )
    .map((entry) => entry.name);
}

/** The theme folders in one directory that the Marketplace put in place,
 *  each with the version its manifest names. */
export function marketThemes(dir: string): { folder: string; version: string }[] {
  return themeFolders(dir).flatMap((folder) => {
    const manifest = existsSync(join(dir, folder, MARKET_MARK))
      ? readManifest(join(dir, folder, 'manifest.json'))
      : null;
    return manifest ? [{ folder, version: manifest.version }] : [];
  });
}

/** Every theme folder across the directories, the first directory winning a
 *  name that appears in several. */
export function listThemes(dirs: string[]): ThemeData[] {
  const found = new Map<string, ThemeData>();
  for (const dir of dirs) {
    for (const folder of themeFolders(dir)) {
      if (found.has(folder)) continue;
      const theme = themeIn(dir, folder);
      if (theme) found.set(folder, theme);
    }
  }
  return [...found.values()];
}
