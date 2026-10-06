/**
 * Drop-in interface sets, read by the preload. An icon set is a folder under
 * `<shared>/icons/<name>/` holding `manifest.json` (`{ "name" }`) and one
 * monochrome SVG per role it covers, named `<role>.svg`; a role it leaves
 * out keeps the built-in mark. The transcript's marks are their own
 * vocabulary, read the same way from the folder's optional `chat/`
 * subfolder. A font is a folder under
 * `<shared>/fonts/<name>/` holding `manifest.json` — `name`, the `app`
 * stack, an optional `mono` stack, and `faces` naming the font files beside
 * it with their family, weight and style. Folders are looked up in each
 * directory given, in order: the user's own first, then what ships with the
 * app; then, under the same name, inside a theme folder's own `icons/` or
 * `fonts/`, which is how a theme brings a set with it. Only the built-in
 * set and stack live in the code.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

export interface IconSetData {
  folder: string;
  name: string;
  /** Interface role → data URL of the SVG that draws it. */
  icons: Record<string, string>;
  /** The same for the transcript's roles, from the `chat/` subfolder. */
  chat: Record<string, string>;
}

interface FontFace {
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

/** A UTF-8 file's text without a leading byte-order mark, which an outside
 *  editor writes and which is not content. */
export function readUtf8(path: string): string {
  const text = readFileSync(path, 'utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function manifestName(dir: string): string | null {
  try {
    const parsed: unknown = JSON.parse(readUtf8(join(dir, 'manifest.json')));
    const name = (parsed as { name?: unknown }).name;
    return typeof name === 'string' && name ? name : null;
  } catch {
    return null;
  }
}

/** The folders across `dirs` that carry a named manifest, with that name,
 *  the first directory winning a folder that appears in several. */
export function listSets(dirs: string[]): { folder: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const dir of dirs) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || seen.has(entry.name)) continue;
      const name = manifestName(join(dir, entry.name));
      if (name) seen.set(entry.name, name);
    }
  }
  return [...seen].map(([folder, name]) => ({ folder, name }));
}

/** The directory a named set sits in: a drop-in folder of its own first,
 *  then the subfolder of a theme folder of that name, given by its path. */
function setDir(
  dirs: string[],
  themeFolders: string[],
  folder: string,
  kind: 'icons' | 'fonts',
): string | null {
  for (const dir of dirs) {
    if (manifestName(join(dir, folder))) return join(dir, folder);
  }
  for (const base of themeFolders) {
    if (manifestName(join(base, kind))) return join(base, kind);
  }
  return null;
}

const FONT_MIME: Record<string, string> = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

/** Role → data URL for every SVG directly inside `dir`; none when the
 *  directory is absent. */
function svgsIn(dir: string): Record<string, string> {
  const icons: Record<string, string> = {};
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return icons;
  }
  for (const file of files) {
    if (extname(file) !== '.svg') continue;
    const svg = readFileSync(join(dir, file));
    icons[file.slice(0, -4)] = `data:image/svg+xml;base64,${svg.toString('base64')}`;
  }
  return icons;
}

export function readIconSet(
  iconDirs: string[],
  themeFolders: string[],
  folder: string,
): IconSetData | null {
  const base = setDir(iconDirs, themeFolders, folder, 'icons');
  const name = base && manifestName(base);
  if (!base || !name) return null;
  return { folder, name, icons: svgsIn(base), chat: svgsIn(join(base, 'chat')) };
}

interface FontManifest {
  name: string;
  app: string;
  mono?: unknown;
  faces?: { family?: unknown; file?: unknown; weight?: unknown; style?: unknown }[];
}

/** A font folder's manifest, or null where it names no font: `name` and
 *  `app` are required. */
function fontManifest(dir: string): FontManifest | null {
  let manifest: { name?: unknown; app?: unknown };
  try {
    manifest = JSON.parse(readUtf8(join(dir, 'manifest.json')));
  } catch {
    return null;
  }
  return typeof manifest.name === 'string' && manifest.name && typeof manifest.app === 'string'
    ? (manifest as FontManifest)
    : null;
}

/** Whether a theme folder brings an icon set and a font of its own, read
 *  no further than their manifests. */
export function themeSets(base: string): { icons: boolean; font: boolean } {
  return {
    icons: manifestName(join(base, 'icons')) !== null,
    font: fontManifest(join(base, 'fonts')) !== null,
  };
}

export function readFontSet(
  fontDirs: string[],
  themeFolders: string[],
  folder: string,
): FontSetData | null {
  const base = setDir(fontDirs, themeFolders, folder, 'fonts');
  const manifest = base && fontManifest(base);
  if (!base || !manifest) return null;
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
