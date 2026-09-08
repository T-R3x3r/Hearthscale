/**
 * The theme folder: what one holds, how a named folder is found, and the
 * lint every stylesheet in it must pass.
 *
 * A theme is a folder holding `manifest.json` (`{ "name" }`, plus an
 * optional `author`) and any of `theme.css` (the shape), `light.css` and
 * `dark.css` (the colours of one scheme each), `icons/` and `fonts/`. The
 * files present decide which pickers offer the folder; nothing is declared.
 * Folders are looked up in each directory given, in order, and **the first
 * directory is the user's own** — a folder found there carries `user`, so
 * it can be removed from its tile.
 *
 * A sheet that fails the lint leaves its reasons in `problems`, naming the
 * file and the line: the folder is still listed, so the reason can be read,
 * and nothing that carries a problem is worn.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readFontSet, readIconSet, type FontSetData, type IconSetData } from './interface.ts';
import { themeColor, themeValue } from './palette.ts';

export interface ThemeData {
  folder: string;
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

/** What a sheet may never contain: a reach off the machine, a declaration
 *  that outranks the layer above it, or the approval surfaces' classes. */
const BANNED: { find: RegExp; why: string }[] = [
  { find: /@import/g, why: '@import — a theme reads nothing off the network' },
  {
    find: /url\(\s*['"]?(?:https?:)?\/\//g,
    why: 'a remote url() — a theme reads nothing off the network',
  },
  { find: /!important/g, why: '!important — it would outrank the colourway above it' },
  {
    find: /\.hs-(?:confirm|grantrow|tog)/g,
    why: 'an approval surface — .hs-confirm, .hs-grantrow and .hs-tog cannot be restyled',
  },
];

/** The 1-based line a character index falls on. */
function lineAt(css: string, index: number): number {
  return css.slice(0, index).split('\n').length;
}

/**
 * The line of the brace that does not balance, with what is wrong with it,
 * or null when the sheet returns to depth zero exactly at its end. Braces
 * inside a string or a comment are text, not structure. A sheet is applied
 * by wrapping it in `@layer hs.theme { … }`, so one stray brace would close
 * that wrapper and leave the rest of the sheet unlayered, above everything.
 */
function braceProblem(css: string): string | null {
  let depth = 0;
  let line = 1;
  let quote: string | null = null;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '\n') line++;
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '/' && css[i + 1] === '*') {
      i += 2;
      while (i < css.length && !(css[i] === '*' && css[i + 1] === '/')) {
        if (css[i] === '\n') line++;
        i++;
      }
      i++;
    } else if (c === '{') {
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth < 0) return `${line}: a closing brace with no rule to close`;
    }
  }
  return depth > 0 ? `${line}: ${depth} rule${depth === 1 ? '' : 's'} left open` : null;
}

/** The line of the last declaration of a token. */
function tokenLine(css: string, token: string): number {
  const matches = [...css.matchAll(new RegExp(`--${token}:`, 'g'))];
  return lineAt(css, matches.at(-1)?.index ?? 0);
}

function lint(file: string, css: string): string[] {
  const problems: string[] = [];
  for (const { find, why } of BANNED) {
    for (const match of css.matchAll(find)) {
      problems.push(`${file}:${lineAt(css, match.index)}: ${why}`);
    }
  }
  const brace = braceProblem(css);
  if (brace) problems.push(`${file}:${brace}`);
  return problems;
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

function readJson(path: string): Record<string, unknown> {
  try {
    const text = readFileSync(path, 'utf8');
    // A byte-order mark (an outside editor's, typically) is not content.
    const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    const parsed: unknown = JSON.parse(clean);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function readText(dir: string, file: string): string | null {
  try {
    return readFileSync(join(dir, file), 'utf8');
  } catch {
    return null;
  }
}

/** The folder inside one directory, or null when it holds no named
 *  manifest — which is what makes a directory a theme at all. */
function themeIn(dir: string, folder: string, user: boolean): ThemeData | null {
  const base = join(dir, folder);
  const manifest = readJson(join(base, 'manifest.json'));
  if (typeof manifest.name !== 'string' || !manifest.name) return null;
  const css = readText(base, 'theme.css');
  const light = readText(base, 'light.css');
  const dark = readText(base, 'dark.css');
  return {
    folder,
    name: manifest.name,
    author: typeof manifest.author === 'string' && manifest.author ? manifest.author : null,
    user,
    css,
    light,
    dark,
    icons: readIconSet([], [dir], folder),
    font: readFontSet([], [dir], folder),
    problems: [
      ...(css ? lint('theme.css', css) : []),
      ...(light ? [...lint('light.css', light), ...frameProblems('light.css', light)] : []),
      ...(dark ? [...lint('dark.css', dark), ...frameProblems('dark.css', dark)] : []),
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
