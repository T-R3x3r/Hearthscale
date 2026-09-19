/**
 * The marketplace (`docs/launch/13-marketplace.md`): one catalogue of four
 * kinds — an app, a plugin, a connector and a theme — the categories a
 * listing may name, the payment kinds it discloses, and the theme
 * manifest with the lint every theme sheet must pass. The api writes the
 * catalogue, the daemon and the client read it, and the packer, the
 * scanner and the client all validate a theme through the one parser and
 * the one lint here.
 */

import { APP_ID_PATTERN, type Schemed } from './app.ts';
import type { ConnectorConfig } from './platform.ts';

/** What an app or a plugin is for: one to three per listing, from this
 *  list and no other. */
export const CATEGORIES = {
  chat: 'Chat and assistants',
  writing: 'Writing',
  coding: 'Coding and developer tools',
  research: 'Research and knowledge',
  notes: 'Notes and documents',
  productivity: 'Productivity and tasks',
  communication: 'Communication',
  data: 'Data and spreadsheets',
  finance: 'Finance',
  design: 'Design and images',
  audio: 'Audio and music',
  video: 'Video',
  games: 'Games',
  education: 'Education',
  health: 'Health',
  lifestyle: 'Lifestyle',
  automation: 'Automation',
  utilities: 'Utilities',
} as const;

export type Category = keyof typeof CATEGORIES;

export const CATEGORY_NAMES = Object.keys(CATEGORIES) as Category[];

/** How many categories one listing may name. */
const MAX_CATEGORIES = 3;

/** What a listing discloses about money, never a price: nothing is paid,
 *  something behind it is, or the whole of it is. */
const PAYMENT_KINDS = ['free', 'optional', 'paid'] as const;

export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const PAYMENT_LABELS: Record<PaymentKind, string> = {
  free: 'Free',
  optional: 'Optional payment',
  paid: 'Paid',
};

/** Checks a manifest's `categories` and `payment` fields in place; throws
 *  with the reason on the first violation. Both are optional on a
 *  manifest, and a listing requires both. */
export function checkListingFields(m: Record<string, unknown>): void {
  if (m.categories !== undefined) {
    const list = m.categories;
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_CATEGORIES) {
      throw new Error(`"categories" must name one to ${MAX_CATEGORIES} categories`);
    }
    for (const c of list) {
      if (typeof c !== 'string' || !(c in CATEGORIES)) {
        throw new Error(
          `"categories" names "${String(c)}", which is not one of ${CATEGORY_NAMES.join(', ')}`,
        );
      }
    }
    if (new Set(list).size !== list.length) throw new Error('"categories" names one twice');
  }
  if (m.payment !== undefined && !PAYMENT_KINDS.includes(m.payment as PaymentKind)) {
    throw new Error(`"payment" must be one of ${PAYMENT_KINDS.join(', ')}`);
  }
}

// ---------- The catalogue ----------

/** What every listed artifact carries: one release on the publisher's
 *  own repository, and the pictures and text that live beside it at the
 *  release tag. */
interface MarketArtifactBase {
  id: string;
  name: string;
  version: string;
  description: string;
  payment: PaymentKind;
  author: string;
  homepage: string;
  /** GitHub's SPDX id for the repository's licence, or "Other". */
  license: string;
  /** The asset on the publisher's release. */
  url: string;
  sha256: string;
  bytes: number;
  /** An `https:` address at the release tag, or a `data:image/svg+xml` or
   *  `data:image/png` one on a seed row; a pair is the picture each colour
   *  scheme wears. */
  icon: Schemed<string>;
  /** `https:` addresses at the release tag, at most five. */
  screenshots: string[];
  /** The README's `https:` address at the release tag. */
  readme: string;
  source: {
    repo: string;
    publisher: string;
    firstPublished: string;
    /** The build on GitHub's runner matched the asset. `repo` names the
     *  source repository where it is public. */
    verified?: { repo?: string; at: string };
  };
  /** When the entry was first listed, and when this version's release was
   *  published. */
  publishedAt: string;
  updatedAt: string;
  /** Drawn large above the grid; written by an admin. */
  featured?: true;
}

/** An app or a plugin: one release artifact, and every consent fact the
 *  enable card would ask for. `kind` is computed from the manifest, and
 *  `facts` is `consentedFacts` of it, so the browse card cannot promise
 *  less than the installer enables. */
export interface MarketPackageEntry extends MarketArtifactBase {
  kind: 'app' | 'plugin';
  api: number;
  categories: Category[];
  facts: string[];
}

/** A theme: a folder of sheets the client installs into its own themes
 *  directory, with no facts and no api major. */
export interface MarketThemeEntry extends MarketArtifactBase {
  kind: 'theme';
  /** Which axes the folder supplies. */
  theme: { shape: boolean; light: boolean; dark: boolean; icons: boolean; font: boolean };
}

/** A connector: no artifact and no repository behind it, so it carries a
 *  `ConnectorConfig` template instead. `enabled` is not on it — the
 *  Install click is the consent, and nothing is written into
 *  `connectors.json` until then. */
export interface MarketConnectorEntry {
  kind: 'connector';
  id: string;
  name: string;
  description: string;
  homepage: string;
  config: Omit<ConnectorConfig, 'id' | 'enabled'>;
  /** Hearthscale's own editorial row: there is no repository behind it and
   *  no release to date. */
  source: { publisher: string };
  featured?: true;
}

/** One row of the catalogue. Ids are global across the four kinds. */
export type MarketEntry = MarketPackageEntry | MarketThemeEntry | MarketConnectorEntry;

// ---------- The archive ----------

/** What one artifact may unpack to and how many entries it may hold. The
 *  installer and the scanner both read these from inside the unzip filter,
 *  because a matching hash says nothing about what the bytes expand to. */
const ARCHIVE_LIMITS = { bytes: 64 * 1024 * 1024, entries: 2000 } as const;

/** Whether an archive entry's name reaches outside the folder it is
 *  unpacked into: a parent step, an absolute path, or a drive. */
function escapingPath(name: string): boolean {
  return (
    name.split(/[\\/]/).includes('..') ||
    name.startsWith('/') ||
    name.startsWith('\\') ||
    /^[a-zA-Z]:/.test(name)
  );
}

/** An unzip filter for one pass over an artifact: it throws on the first
 *  entry that takes the archive past its limits, names a path twice, or
 *  reaches outside the folder, so nothing past that point is unpacked. */
export function archiveFilter(): (file: { name: string; originalSize: number }) => boolean {
  const names = new Set<string>();
  let total = 0;
  return ({ name, originalSize }) => {
    total += originalSize;
    if (total > ARCHIVE_LIMITS.bytes) {
      throw new Error(`the archive unpacks to more than ${ARCHIVE_LIMITS.bytes / 1024 / 1024} MB`);
    }
    if (names.size >= ARCHIVE_LIMITS.entries) {
      throw new Error(`the archive holds more than ${ARCHIVE_LIMITS.entries} entries`);
    }
    if (names.has(name)) throw new Error(`the archive names "${name}" twice`);
    names.add(name);
    if (escapingPath(name)) throw new Error(`the archive holds the path "${name}"`);
    return true;
  };
}

// ---------- Themes ----------

/** The sheets a theme folder may hold, each worn on its own axis. */
export const THEME_SHEETS = ['theme.css', 'light.css', 'dark.css'] as const;

/** The folders a theme may hold beside its sheets. */
export const THEME_FOLDERS = ['icons', 'fonts'] as const;

export interface ThemeManifest {
  /** Equals the folder name. */
  id: string;
  name: string;
  /** Semver, shown and never interpreted. */
  version: string;
  description: string;
  author?: string;
  payment?: PaymentKind;
}

/** Parses and validates a theme's `manifest.json`; throws with the
 *  reason on the first violation. */
export function parseThemeManifest(value: unknown): ThemeManifest {
  const m = value as Record<string, unknown>;
  if (typeof m !== 'object' || m === null) throw new Error('manifest.json is not an object');
  for (const field of ['id', 'name', 'version', 'description'] as const) {
    if (typeof m[field] !== 'string' || !m[field]) throw new Error(`"${field}" must be a string`);
  }
  if (!APP_ID_PATTERN.test(m.id as string)) throw new Error('"id" must be lowercase kebab-case');
  if (m.author !== undefined && typeof m.author !== 'string') {
    throw new Error('"author" must be a string');
  }
  checkListingFields({ payment: m.payment });
  return m as unknown as ThemeManifest;
}

/** What a sheet may never contain: a reach off the machine, a declaration
 *  that outranks the layer above it. */
const BANNED: { find: RegExp; why: string }[] = [
  { find: /@import/g, why: '@import — a theme reads nothing off the network' },
  {
    find: /url\(\s*['"]?(?:https?:)?\/\//g,
    why: 'a remote url() — a theme reads nothing off the network',
  },
  { find: /!important/g, why: '!important — it would outrank the colourway above it' },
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

/** Every problem in one sheet, each naming the file and the line. */
export function lintThemeSheet(file: string, css: string): string[] {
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
