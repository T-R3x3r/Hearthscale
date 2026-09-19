/**
 * The theme folder: a folder holding `manifest.json`, whose `id` equals
 * the folder name, and any of `theme.css`, `light.css`, `dark.css`,
 * `icons/` and `fonts/`. The files present decide which pickers offer
 * the folder. Folders are looked up in each directory given, in order,
 * and the first directory is the user's own, so a folder found there can
 * be removed from its tile. A sheet that fails the lint leaves its
 * reasons in `problems`; the folder is still listed and never worn.
 */
import { readdirSync } from 'node:fs';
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

export interface ThemeData {
  folder: string;
  manifest: ThemeManifest;
  name: string;
  /** The manifest's `author`, drawn under the name where there is one. */
  author: string | null;
  /** The folder sits in the user's own themes directory. */
  user: boolean;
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
function themeIn(dir: string, folder: string, user: boolean): ThemeData | null {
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
    user,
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
  };
}

export function readTheme(dirs: string[], folder: string): ThemeData | null {
  for (const [index, dir] of dirs.entries()) {
    if (!dir) continue;
    const theme = themeIn(dir, folder, index === 0);
    if (theme) return theme;
  }
  return null;
}

/** Every theme folder across the directories, the first directory winning a
 *  name that appears in several. */
export function listThemes(dirs: string[]): ThemeData[] {
  const found: ThemeData[] = [];
  const seen = new Set<string>();
  for (const [index, dir] of dirs.entries()) {
    if (!dir) continue;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || seen.has(entry.name)) continue;
      const theme = themeIn(dir, entry.name, index === 0);
      if (!theme) continue;
      seen.add(entry.name);
      found.push(theme);
    }
  }
  return found;
}
