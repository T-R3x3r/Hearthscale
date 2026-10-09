/**
 * The theme folder: a folder holding `manifest.json`, whose `id` equals
 * the folder name, and any of `theme.css`, `light.css`, `dark.css`,
 * `icons/` and `fonts/`. The files present decide which pickers offer
 * the folder. Folders are looked up in each place given, in order: a
 * directory of theme folders, or one theme folder of any name, known by
 * its manifest's `id`, which is how a development build reads the theme
 * being written. A sheet that fails the lint leaves its reasons in
 * `problems`; the folder is still listed and never worn. A folder the
 * Marketplace put in place holds `MARKET_MARK`, which no theme archive
 * may carry; when its manifest does not make it a theme, it is listed
 * apart as broken.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lintThemeSheet, parseThemeManifest, type ThemeManifest } from '@hearthscale/contract';
import {
  readFontSet,
  readIconSet,
  readUtf8,
  themeSets,
  type FontSetData,
  type IconSetData,
} from './interface.ts';
import { themeColor, themeValue } from './palette.ts';

/** The file a Marketplace install writes into the theme's folder. */
export const MARKET_MARK = 'marketplace.json';

/** A place theme folders are read from: a directory whose folders are
 *  themes, or `{ folder }`, one theme folder whatever its name. */
export type ThemeDir = string | { folder: string };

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

/** The folder's manifest, or the words for why it has none that parses. */
export function manifestOf(path: string): ThemeManifest | string {
  if (!existsSync(path)) return 'manifest.json is missing';
  try {
    return parseThemeManifest(JSON.parse(readUtf8(path)));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return message.startsWith('manifest.json') ? message : `manifest.json: ${message}`;
  }
}

/** The folder's manifest, or null where there is none or it does not
 *  parse. */
function readManifest(path: string): ThemeManifest | null {
  const manifest = manifestOf(path);
  return typeof manifest === 'string' ? null : manifest;
}

function readText(dir: string, file: string): string | null {
  try {
    return readUtf8(join(dir, file));
  } catch {
    return null;
  }
}

/** The lint failures of a folder's sheets, each naming the file and the
 *  line. */
function sheetProblems(css: string | null, light: string | null, dark: string | null): string[] {
  return [
    ...(css ? lintThemeSheet('theme.css', css) : []),
    ...(light ? [...lintThemeSheet('light.css', light), ...frameProblems('light.css', light)] : []),
    ...(dark ? [...lintThemeSheet('dark.css', dark), ...frameProblems('dark.css', dark)] : []),
  ];
}

/** Where the theme folder of this id would sit in one place, or null where
 *  the place cannot hold it. */
export function themePath(dir: ThemeDir, folder: string): string | null {
  if (typeof dir === 'string') return join(dir, folder);
  return readManifest(join(dir.folder, 'manifest.json'))?.id === folder ? dir.folder : null;
}

/** A theme folder's manifest and sheets, with their lint failures. */
interface ThemeSheets {
  base: string;
  manifest: ThemeManifest;
  css: string | null;
  light: string | null;
  dark: string | null;
  problems: string[];
}

/** The manifest and sheets of the theme folder of this id in one place, or
 *  null when the place holds no manifest naming it — which is what makes a
 *  directory a theme at all. */
function sheetsIn(dir: ThemeDir, folder: string): ThemeSheets | null {
  const base = themePath(dir, folder);
  if (!base) return null;
  const manifest = readManifest(join(base, 'manifest.json'));
  if (!manifest || manifest.id !== folder) return null;
  const css = readText(base, 'theme.css');
  const light = readText(base, 'light.css');
  const dark = readText(base, 'dark.css');
  return { base, manifest, css, light, dark, problems: sheetProblems(css, light, dark) };
}

/** The theme folder of this id in one place, or null when the place holds
 *  no manifest naming it. */
function themeIn(dir: ThemeDir, folder: string): ThemeData | null {
  const sheets = sheetsIn(dir, folder);
  if (!sheets) return null;
  const { base, manifest, css, light, dark, problems } = sheets;
  return {
    folder,
    manifest,
    name: manifest.name,
    author: manifest.author ?? null,
    css,
    light,
    dark,
    icons: readIconSet([], [base], folder),
    font: readFontSet([], [base], folder),
    problems,
    market: existsSync(join(base, MARKET_MARK)),
  };
}

/** What `read` finds in the first place that holds it. */
function firstIn<T>(dirs: ThemeDir[], read: (dir: ThemeDir) => T | null): T | null {
  for (const dir of dirs) {
    const found = read(dir);
    if (found) return found;
  }
  return null;
}

export function readTheme(dirs: ThemeDir[], folder: string): ThemeData | null {
  return firstIn(dirs, (dir) => themeIn(dir, folder));
}

/** The theme folder of this id as `readTheme` finds it, read no further
 *  than its manifest and sheets. */
export function readSheets(dirs: ThemeDir[], folder: string): ThemeSheets | null {
  return firstIn(dirs, (dir) => sheetsIn(dir, folder));
}

/** The names of the folders in one directory, or the id a single theme
 *  folder's manifest names. */
function foldersIn(dir: ThemeDir): string[] {
  if (typeof dir !== 'string') {
    const id = readManifest(join(dir.folder, 'manifest.json'))?.id;
    return id ? [id] : [];
  }
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

/** The names of the theme folders in one directory, read no further than
 *  their manifests. */
export function themeFolders(dir: string): string[] {
  return foldersIn(dir).filter(
    (folder) => readManifest(join(dir, folder, 'manifest.json'))?.id === folder,
  );
}

/** Whether a folder in one directory is a theme the Marketplace put in
 *  place, its manifest whole. */
export function isMarketTheme(dir: string, folder: string): boolean {
  return (
    existsSync(join(dir, folder, MARKET_MARK)) &&
    readManifest(join(dir, folder, 'manifest.json'))?.id === folder
  );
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

/** The folders in one directory that the Marketplace put in place and
 *  whose manifest does not make a theme of them, each with why. */
export function brokenMarketThemes(dir: string): { folder: string; problem: string }[] {
  return foldersIn(dir).flatMap((folder) => {
    if (!existsSync(join(dir, folder, MARKET_MARK))) return [];
    const manifest = manifestOf(join(dir, folder, 'manifest.json'));
    if (typeof manifest === 'string') return [{ folder, problem: manifest }];
    return manifest.id === folder
      ? []
      : [{ folder, problem: `manifest.json names "${manifest.id}", not the folder's name` }];
  });
}

/** Every theme folder across the places, the first place winning a name
 *  that appears in several. */
export function listThemes(dirs: ThemeDir[]): ThemeData[] {
  const found = new Map<string, ThemeData>();
  for (const dir of dirs) {
    for (const folder of foldersIn(dir)) {
      if (found.has(folder)) continue;
      const theme = themeIn(dir, folder);
      if (theme) found.set(folder, theme);
    }
  }
  return [...found.values()];
}

/** What a theme folder offers, for a list that names it: the pickers its
 *  files put it in, and none where a sheet fails the lint. */
export interface ThemeKinds {
  folder: string;
  name: string;
  theme: boolean;
  colourway: boolean;
  icons: boolean;
  font: boolean;
}

/** Every theme folder across the places, as `listThemes` finds them, read
 *  no further than the manifests and the sheets. */
export function listThemeKinds(dirs: ThemeDir[]): ThemeKinds[] {
  const found = new Map<string, ThemeKinds>();
  for (const dir of dirs) {
    for (const folder of foldersIn(dir)) {
      if (found.has(folder)) continue;
      const sheets = sheetsIn(dir, folder);
      if (!sheets) continue;
      const { base, manifest, css, light, dark } = sheets;
      const clean = sheets.problems.length === 0;
      const sets = themeSets(base);
      found.set(folder, {
        folder,
        name: manifest.name,
        theme: clean && css !== null,
        colourway: clean && light !== null && dark !== null,
        icons: clean && sets.icons,
        font: clean && sets.font,
      });
    }
  }
  return [...found.values()];
}
