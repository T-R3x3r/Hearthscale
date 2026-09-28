/**
 * The marketplace: one catalogue of four kinds — an app, a plugin, a
 * connector and a theme — and the theme manifest with the lint every theme
 * sheet must pass. The api writes the catalogue, the daemon and the client
 * read it, and the packer, the scanner and the client all validate a theme
 * through the one parser and the one lint here.
 */

import { z } from 'zod';
import {
  APP_ID_PATTERN,
  parsed,
  paymentSchema,
  type Category,
  type PaymentKind,
  type Schemed,
} from './manifest.ts';

// ---------- The catalogue ----------

/** Whether an address names this machine. */
export function isLoopbackUrl(url: string): boolean {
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
   *  `data:image/png` one; a pair is the picture each colour scheme
   *  wears. */
  icon: Schemed;
  /** `https:` addresses at the release tag, at most ten. */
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
 *  `facts` is `consentFacts` of it, so the browse card cannot promise
 *  less than the installer enables. */
export interface MarketPackageEntry extends MarketArtifactBase {
  kind: 'app' | 'plugin';
  api: number;
  categories: Category[];
  facts: string[];
  /** What the package offers other apps, as the scan summarised it. */
  capabilities?: MarketCapabilities;
}

/** The capabilities summary of a listing: enough for the catalogue to
 *  index and suggest, never a schema. */
export interface MarketCapabilities {
  tools: { name: string; title: string; summary: string; mutating: boolean; outbound: boolean }[];
  views: { id: string; title: string }[];
  skills: number;
}

/** A theme: a folder of sheets the client installs into its own themes
 *  directory, with no facts and no api major. */
export interface MarketThemeEntry extends MarketArtifactBase {
  kind: 'theme';
  /** Which axes the folder supplies. */
  theme: { shape: boolean; light: boolean; dark: boolean; icons: boolean; font: boolean };
}

/** A connector: an http server by address with its OAuth scope, written
 *  by an admin, or a stdio server delivered as an artifact from a
 *  repository's `connectors/<id>/` folder. The Install click is the
 *  consent; nothing is written until then. A connector is always free. */
export type MarketConnectorEntry = {
  kind: 'connector';
  id: string;
  name: string;
  description: string;
  homepage: string;
  icon?: Schemed;
  source: { publisher: string; repo?: string; verified?: { repo?: string; at: string } };
  publishedAt: string;
  updatedAt: string;
  featured?: true;
} & (
  | {
      http: {
        url: string;
        headers?: Record<string, string>;
        scope?: string;
        clientId?: string;
      };
    }
  | {
      artifact: {
        version: string;
        url: string;
        sha256: string;
        bytes: number;
        license: string;
        entry: string;
        endpoints?: string[];
        env?: string[];
      };
    }
);

/** One row of the catalogue. Ids are global across the four kinds. */
export type MarketEntry = MarketPackageEntry | MarketThemeEntry | MarketConnectorEntry;

/** The ids an entry recommends, read out of the facts its listing carries. */
export function recommendsOf(entry: MarketEntry): string[] {
  if (!('facts' in entry)) return [];
  return entry.facts
    .filter((fact) => fact.startsWith('recommends:'))
    .map((fact) => fact.slice('recommends:'.length));
}

/** What `GET /market` answers. */
export interface MarketListing {
  entries: MarketEntry[];
  fetchedAt: string | null;
  stale: boolean;
  /** The ids this machine took from the catalogue. */
  installed: string[];
}

/** What `POST /market/refresh` answers: 200 replaced the entries, 304
 *  confirmed the ones in hand. */
export interface MarketRefresh {
  status: 200 | 304;
  fetchedAt: string;
}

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

const themeManifestSchema = z.strictObject({
  /** Equals the folder name. */
  id: z.string().regex(APP_ID_PATTERN, 'must be lowercase kebab-case'),
  name: z.string().min(1),
  /** Semver, shown and never interpreted. */
  version: z.string().min(1),
  description: z.string().min(1),
  author: z.string().min(1).optional(),
  payment: paymentSchema.optional(),
});

export type ThemeManifest = z.infer<typeof themeManifestSchema>;

/** Parses and validates a theme's `manifest.json`; throws with every
 *  problem it finds. */
export function parseThemeManifest(value: unknown): ThemeManifest {
  return parsed(themeManifestSchema, 'manifest.json', value);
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
