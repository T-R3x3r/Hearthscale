/**
 * The appearance preference and the colourway loader, shared by the main
 * process (window background colour) and the preload script (what the
 * renderer paints).
 *
 * `appearance.json` in the machine-wide shared directory sets the scheme,
 * the colourway, the glass opacity and the two text sizes for every
 * Hearthscale app; a file of the same name in an app's own data directory
 * overrides any field for that app alone. A colourway is a folder holding
 * `manifest.json` (its display name), `light.css` and `dark.css` — one
 * token stylesheet per scheme, injected for the scheme in effect. Folders
 * are looked up in each directory given, in order: the user's own first,
 * then the set bundled with the app.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAT_SIZE, GLASS, UI_SIZE, type Appearance, type Colourway } from './palette.ts';

export type { Appearance, Colourway, Scheme } from './palette.ts';
export { BUILT_IN, themeColor } from './palette.ts';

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

function clamped(value: unknown, range: { min: number; max: number; default: number }): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(range.max, Math.max(range.min, Math.round(value)))
    : range.default;
}

export function readAppearance(sharedDir: string, dataDir: string): Appearance {
  const merged = {
    ...readJson(join(sharedDir, 'appearance.json')),
    ...readJson(join(dataDir, 'appearance.json')),
  };
  const scheme = merged.scheme;
  const folder = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
  return {
    scheme: scheme === 'light' || scheme === 'dark' ? scheme : 'system',
    light: folder(merged.light),
    dark: folder(merged.dark),
    glass: clamped(merged.glass, GLASS),
    uiSize: clamped(merged.uiSize, UI_SIZE),
    chatSize: clamped(merged.chatSize, CHAT_SIZE),
    icons: merged.icons === 'lucide' ? 'lucide' : 'hearthscale',
    font: merged.font === 'system' ? 'system' : 'hearthscale',
  };
}

function readColourway(base: string, folder: string): Colourway | null {
  const dir = join(base, folder);
  const manifest = readJson(join(dir, 'manifest.json'));
  if (typeof manifest.name !== 'string' || !manifest.name) return null;
  try {
    return {
      folder,
      name: manifest.name,
      light: readFileSync(join(dir, 'light.css'), 'utf8'),
      dark: readFileSync(join(dir, 'dark.css'), 'utf8'),
    };
  } catch {
    return null;
  }
}

/** A colourway that is missing or malformed is reported and skipped — the
 *  app must always open, on the built-in look at worst. */
export function loadColourway(dirs: string[], folder: string): Colourway | null {
  for (const base of dirs) {
    if (!base) continue;
    const found = readColourway(base, folder);
    if (found) return found;
  }
  console.warn(
    `colourway "${folder}": no folder holds manifest.json, light.css and dark.css; skipped`,
  );
  return null;
}

/** Every loadable colourway folder name across the directories, the first
 *  directory winning a name that appears in several. */
export function listColourways(dirs: string[]): string[] {
  const seen = new Set<string>();
  for (const base of dirs) {
    if (!base) continue;
    let entries;
    try {
      entries = readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory() && !seen.has(entry.name) && readColourway(base, entry.name)) {
        seen.add(entry.name);
      }
    }
  }
  return [...seen];
}
