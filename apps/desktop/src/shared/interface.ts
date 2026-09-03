/**
 * Drop-in interface sets, read by the preload. An icon set is a folder under
 * `<shared>/icons/<name>/` holding `manifest.json` (`{ "name" }`) and one
 * monochrome SVG per role it covers, named `<role>.svg`; a role it leaves
 * out keeps the built-in mark. A font is a folder under
 * `<shared>/fonts/<name>/` holding `manifest.json` — `name`, the `app`
 * stack, an optional `mono` stack, and `faces` naming the font files beside
 * it with their family, weight and style. Only the built-in set and stack
 * live in the code; everything else arrives as a folder, dropped in by hand
 * or by a theme on install.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

export interface IconSetData {
  folder: string;
  name: string;
  /** Role → data URL of the SVG that draws it. */
  icons: Record<string, string>;
}

export interface FontFace {
  family: string;
  weight: number;
  style: string;
  /** Data URL of the font file. */
  url: string;
}

export interface FontSetData {
  folder: string;
  name: string;
  app: string;
  mono: string | null;
  faces: FontFace[];
}

function manifestName(dir: string): string | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    const name = (parsed as { name?: unknown }).name;
    return typeof name === 'string' && name ? name : null;
  } catch {
    return null;
  }
}

/** The folders under `dir` that carry a named manifest. */
export function listSets(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && manifestName(join(dir, entry.name)))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

const FONT_MIME: Record<string, string> = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

export function loadIconSet(dir: string, folder: string): IconSetData | null {
  const base = join(dir, folder);
  const name = manifestName(base);
  if (!name) return null;
  const icons: Record<string, string> = {};
  for (const file of readdirSync(base)) {
    if (extname(file) !== '.svg') continue;
    const svg = readFileSync(join(base, file));
    icons[file.slice(0, -4)] = `data:image/svg+xml;base64,${svg.toString('base64')}`;
  }
  return { folder, name, icons };
}

export function loadFontSet(dir: string, folder: string): FontSetData | null {
  const base = join(dir, folder);
  let manifest: {
    name?: unknown;
    app?: unknown;
    mono?: unknown;
    faces?: { family?: unknown; file?: unknown; weight?: unknown; style?: unknown }[];
  };
  try {
    manifest = JSON.parse(readFileSync(join(base, 'manifest.json'), 'utf8'));
  } catch {
    return null;
  }
  if (typeof manifest.name !== 'string' || typeof manifest.app !== 'string') return null;
  const faces: FontFace[] = [];
  for (const face of Array.isArray(manifest.faces) ? manifest.faces : []) {
    if (typeof face.family !== 'string' || typeof face.file !== 'string') continue;
    const mime = FONT_MIME[extname(face.file).toLowerCase()];
    if (!mime) continue;
    let bytes: Buffer;
    try {
      bytes = readFileSync(join(base, face.file));
    } catch {
      continue;
    }
    faces.push({
      family: face.family,
      weight: typeof face.weight === 'number' ? face.weight : 400,
      style: typeof face.style === 'string' ? face.style : 'normal',
      url: `data:${mime};base64,${bytes.toString('base64')}`,
    });
  }
  return {
    folder,
    name: manifest.name,
    app: manifest.app,
    mono: typeof manifest.mono === 'string' && manifest.mono ? manifest.mono : null,
    faces,
  };
}
