/**
 * The appearance preference and the community-theme loader, shared by the
 * main process (window background color) and the preload script (what the
 * renderer paints).
 *
 * `appearance.json` in the machine-wide shared directory sets scheme and
 * theme for every Hearthscale app; a file of the same name in an app's own
 * data directory overrides either field for that app alone. A theme is a
 * folder under `<shared>/themes/<name>/` holding `manifest.json` (with the
 * `base` palette it extends) and `theme.css`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Scheme = 'system' | 'light' | 'dark';

export interface Appearance {
  scheme: Scheme;
  /** Folder name under `<shared>/themes/`, or null for the built-in look. */
  theme: string | null;
}

export interface LoadedTheme {
  name: string;
  /** The built-in palette the stylesheet extends; pins `data-theme`. */
  base: 'light' | 'dark';
  css: string;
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

export function readAppearance(sharedDir: string, dataDir: string): Appearance {
  const merged = {
    ...readJson(join(sharedDir, 'appearance.json')),
    ...readJson(join(dataDir, 'appearance.json')),
  };
  const scheme = merged.scheme;
  const theme = merged.theme;
  return {
    scheme: scheme === 'light' || scheme === 'dark' ? scheme : 'system',
    theme: typeof theme === 'string' && theme.length > 0 ? theme : null,
  };
}

/** The literal value a theme stylesheet assigns to a token, for consumers
 *  outside the CSS cascade (window background, caption-button overlay).
 *  Only plain color literals are found; a token built from var() chains
 *  yields undefined and the scheme default applies. The last assignment
 *  wins, matching the cascade within one stylesheet. */
export function themeColor(css: string, token: string): string | undefined {
  const matches = [
    ...css.matchAll(new RegExp(`--${token}:\\s*(#[0-9a-fA-F]{3,8}|rgba?\\([^)]*\\))`, 'g')),
  ];
  return matches.at(-1)?.[1];
}

/** A theme that is missing or malformed is reported and skipped — the app
 *  must always open, on the built-in look at worst. */
export function loadTheme(sharedDir: string, name: string): LoadedTheme | null {
  const dir = join(sharedDir, 'themes', name);
  const manifest = readJson(join(dir, 'manifest.json'));
  if (manifest.base !== 'light' && manifest.base !== 'dark') {
    console.warn(`theme "${name}": manifest.json must declare "base": "light" | "dark"; skipped`);
    return null;
  }
  try {
    return { name, base: manifest.base, css: readFileSync(join(dir, 'theme.css'), 'utf8') };
  } catch {
    console.warn(`theme "${name}": theme.css is missing or unreadable; skipped`);
    return null;
  }
}
