/**
 * The Marketplace's rules beside its types, which `platform.ts` holds: the
 * assets a catalogue may list, the archive caps, and the theme manifest
 * with the lint every theme sheet must pass. The scan in the api and the
 * client validate a theme through the one parser and the one lint here;
 * `hearthscale pack` applies the Rust copy of them, in the same words.
 */

import { z } from 'zod';
import { APP_ID_PATTERN, exactly, parsed, paymentSchema } from './manifest.ts';
import type { MarketEntry, ThemeManifest } from './platform.ts';

// ---------- The catalogue ----------

/** Whether an address names this machine. */
function isLoopbackUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

/** Whether a catalogue may list an asset at an address: the published
 *  catalogue lists https assets only, and a catalogue served from this
 *  machine may also list assets served from this machine. */
export function assetAllowed(catalogueUrl: string, assetUrl: string): boolean {
  return assetUrl.startsWith('https:') || (isLoopbackUrl(catalogueUrl) && isLoopbackUrl(assetUrl));
}

/** The ids an entry recommends, read out of the facts its listing carries. */
export function recommendsOf(entry: MarketEntry): string[] {
  if (!('facts' in entry)) return [];
  return entry.facts
    .filter((fact) => fact.startsWith('recommends:'))
    .map((fact) => fact.slice('recommends:'.length));
}

// ---------- The archive ----------

/** What one artifact may unpack to and how many entries it may hold: an
 *  app package, and a theme, which the client unpacks in memory. The
 *  installers and the scanner read these from inside the unzip filter,
 *  because a matching hash says nothing about what the bytes expand to. */
export const PACKAGE_LIMITS = { bytes: 2_000_000_000, entries: 20_000 } as const;
export const THEME_LIMITS = { bytes: 64 * 1024 * 1024, entries: 2000 } as const;

/** Whether an archive entry's name is other than one plain path inside the
 *  folder it is unpacked into: an empty, `.` or `..` step, an absolute
 *  path, or a drive. A folder's entry ends in `/`. */
function strayPath(name: string): boolean {
  const steps = name.replace(/\/$/, '').split(/[\\/]/);
  return (
    steps.some((step) => step === '' || step === '.' || step === '..') || /^[a-zA-Z]:/.test(name)
  );
}

/** An unzip filter for one pass over an artifact: it throws on the first
 *  entry that takes the archive past its limits, stores other bytes than
 *  it declares, names one file twice on a disk that ignores case, or is
 *  not a plain path inside the folder, so nothing past that point is
 *  unpacked. `size` is the entry's stored length, `originalSize` the length
 *  it declares unpacked, and `compression` 0 for a stored entry. */
export function archiveFilter(limits: {
  bytes: number;
  entries: number;
}): (file: { name: string; size: number; originalSize: number; compression: number }) => boolean {
  const names = new Map<string, string>();
  let total = 0;
  return ({ name, size, originalSize, compression }) => {
    total += originalSize;
    if (total > limits.bytes) {
      throw new Error(`the archive unpacks to more than ${limits.bytes} bytes`);
    }
    if (names.size >= limits.entries) {
      throw new Error(`the archive holds more than ${limits.entries} entries`);
    }
    if (compression === 0 && size !== originalSize) {
      throw new Error(
        `the archive stores ${size} bytes for "${name}" and declares ${originalSize}`,
      );
    }
    const key = name.replace(/\\/g, '/').toLowerCase();
    const earlier = names.get(key);
    if (earlier === name) throw new Error(`the archive names "${name}" twice`);
    if (earlier !== undefined) {
      throw new Error(
        `the archive names "${earlier}" and "${name}", one file where case is ignored`,
      );
    }
    names.set(key, name);
    if (strayPath(name)) throw new Error(`the archive holds the path "${name}"`);
    return true;
  };
}

// ---------- Themes ----------

/** The sheets a theme folder may hold, each worn on its own axis. */
const THEME_SHEETS = ['theme.css', 'light.css', 'dark.css'] as const;

/** The folders a theme may hold beside its sheets. */
const THEME_FOLDERS = ['icons', 'fonts'] as const;

const themeManifestSchema = exactly<ThemeManifest>()(
  z.strictObject({
    id: z.string().regex(APP_ID_PATTERN, 'must be lowercase kebab-case'),
    name: z.string().min(1),
    version: z.string().min(1),
    description: z.string().min(1),
    author: z.string().min(1).exactOptional(),
    payment: paymentSchema.exactOptional(),
  }),
);

/** Parses and validates a theme's `manifest.json`; throws with every
 *  problem it finds. */
export function parseThemeManifest(value: unknown): ThemeManifest {
  return parsed(themeManifestSchema, 'manifest.json', value);
}

/** What a sheet may never contain, in any case: a reach off the machine,
 *  as an `@import`, a `url()` or a quoted address that names `http:`,
 *  `https:` or `//`, and a declaration that outranks the layer above it. */
const BANNED: { find: RegExp; why: (match: string) => string }[] = [
  { find: /@import/gi, why: () => '@import — a theme reads nothing off the network' },
  {
    find: /(?:url\(\s*['"]?|['"])\s*(?:https?:|\/\/)/gi,
    why: (match) =>
      /^url/i.test(match)
        ? 'a remote url() — a theme reads nothing off the network'
        : 'a remote address — a theme reads nothing off the network',
  },
  {
    find: /!(?:\s|\/\*[\s\S]*?\*\/)*important/gi,
    why: () => '!important — it would outrank the colourway above it',
  },
];

/** A reader of the 1-based line a character index of `text` falls on. It
 *  counts on from the index it read last, so indexes read in rising order
 *  pass over the text once, and an earlier index counts from the start. */
export function lineReader(text: string): (index: number) => number {
  let at = 0;
  let line = 1;
  return (index) => {
    if (index < at) {
      at = 0;
      line = 1;
    }
    for (let i = text.indexOf('\n', at); i !== -1 && i < index; i = text.indexOf('\n', i + 1)) {
      line += 1;
    }
    at = index;
    return line;
  };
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

/** The last declaration of a token in a sheet, with its value as the
 *  first group. */
function lastDeclaration(css: string, token: string): RegExpExecArray | undefined {
  return [...css.matchAll(new RegExp(`--${token}:\\s*([^;}]+)`, 'g'))].at(-1);
}

/** The declaration text a sheet assigns to a token, for what reads it
 *  outside the cascade: the window's frame, the caption buttons and the
 *  preview tiles. The last assignment wins, as within one sheet; undefined
 *  when the sheet never sets the token. */
export function themeValue(css: string, token: string): string | undefined {
  return lastDeclaration(css, token)?.[1]?.trim();
}

const COLOUR = /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))$/;

/** The same value when it is a plain colour literal. A token built from
 *  `var()` chains or `color-mix()` yields undefined: the frame paints
 *  before any cascade exists and can read nothing else. */
export function themeColor(css: string, token: string): string | undefined {
  const value = themeValue(css, token);
  return value !== undefined && COLOUR.test(value) ? value : undefined;
}

/** The sheets of one scheme's colours, whose `--bg` and `--capt` the
 *  window's frame reads. */
const SCHEME_SHEETS: readonly string[] = ['light.css', 'dark.css'];

/** A scheme sheet's `--bg` or `--capt` written as anything but a plain
 *  colour, which would leave the frame a colour the shell does not wear. */
function frameProblems(file: string, css: string): string[] {
  if (!SCHEME_SHEETS.includes(file)) return [];
  const problems: string[] = [];
  const lineAt = lineReader(css);
  for (const token of ['bg', 'capt']) {
    const last = lastDeclaration(css, token);
    const value = last?.[1]?.trim();
    if (!last || value === undefined || COLOUR.test(value)) continue;
    problems.push(
      `${file}:${lineAt(last.index)}: --${token} is "${value}", which the window frame cannot read; it takes a plain colour`,
    );
  }
  return problems;
}

/** Every problem in one sheet, each naming the file and the line. */
export function lintThemeSheet(file: string, css: string): string[] {
  const problems: string[] = [];
  const lineAt = lineReader(css);
  for (const { find, why } of BANNED) {
    for (const match of css.matchAll(find)) {
      problems.push(`${file}:${lineAt(match.index)}: ${why(match[0])}`);
    }
  }
  const brace = braceProblem(css);
  if (brace) problems.push(`${file}:${brace}`);
  problems.push(...frameProblems(file, css));
  return problems;
}

/** Every problem with an unpacked theme archive, given its file names and
 *  a reader for one file's text: a file a theme does not hold, and each
 *  lint finding of its sheets, as `file:line: why`. */
export function checkThemeFiles(names: string[], text: (name: string) => string): string[] {
  const problems: string[] = [];
  const allowed = new Set<string>(['manifest.json', ...THEME_SHEETS]);
  for (const name of names) {
    const top = name.split('/')[0] ?? '';
    if (!allowed.has(name) && !(THEME_FOLDERS as readonly string[]).includes(top)) {
      problems.push(`${name}: is not a file a theme holds`);
    }
  }
  for (const sheet of THEME_SHEETS) {
    if (names.includes(sheet)) problems.push(...lintThemeSheet(sheet, text(sheet)));
  }
  return problems;
}
