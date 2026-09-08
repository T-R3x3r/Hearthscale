/**
 * The appearance preference, shared by the main process (the window's frame
 * colour) and the preload script (what the renderer paints).
 *
 * `appearance.json` in the machine-wide shared directory holds it: the
 * scheme, the theme, the colourway each scheme wears, the glass opacity,
 * the two text sizes, the icon set and the font. One file, for every
 * Hearthscale surface on the machine.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAT_SIZE, GLASS, UI_SIZE, type Appearance } from './palette.ts';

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

export function readAppearance(sharedDir: string): Appearance {
  const held = readJson(join(sharedDir, 'appearance.json'));
  const scheme = held.scheme;
  const folder = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
  return {
    scheme: scheme === 'light' || scheme === 'dark' ? scheme : 'system',
    theme: folder(held.theme),
    light: folder(held.light),
    dark: folder(held.dark),
    glass: clamped(held.glass, GLASS),
    uiSize: clamped(held.uiSize, UI_SIZE),
    chatSize: clamped(held.chatSize, CHAT_SIZE),
    icons: folder(held.icons),
    font: folder(held.font),
  };
}
