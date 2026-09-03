/**
 * The interface's marks by role. Every place the UI names a topic — a nav
 * row, a section heading, an app kind — draws through this table, so the
 * whole set changes in one call and a theme can bring its own. The chat
 * transcript's tool marks are a separate vocabulary and are not here.
 */
import type { ComponentType, CSSProperties } from 'react';
import {
  ArchiveGlyph,
  ChatGlyph,
  ClockGlyph,
  DocGlyph,
  GearGlyph,
  KeyboardGlyph,
  LockClosedGlyph,
  MarketGlyph,
  PackageGlyph,
  PaletteGlyph,
  PlugGlyph,
  type GlyphProps,
} from './shell-icons.js';

export type UiIconName =
  | 'general'
  | 'appearance'
  | 'keybindings'
  | 'providers'
  | 'connectors'
  | 'permissions'
  | 'schedules'
  | 'about'
  | 'archive'
  | 'sessions'
  | 'publishes'
  | 'app'
  | 'plugin'
  | 'marketplace';

export type UiIconSet = Record<UiIconName, ComponentType<GlyphProps>>;

const DEFAULT: UiIconSet = {
  general: GearGlyph,
  appearance: PaletteGlyph,
  keybindings: KeyboardGlyph,
  providers: PackageGlyph,
  connectors: PlugGlyph,
  permissions: LockClosedGlyph,
  schedules: ClockGlyph,
  about: DocGlyph,
  archive: ArchiveGlyph,
  sessions: ChatGlyph,
  publishes: PlugGlyph,
  app: PackageGlyph,
  plugin: PlugGlyph,
  marketplace: MarketGlyph,
};

let current: UiIconSet = DEFAULT;

/** Replaces some or all of the set; a theme's icons land here. */
export function setUiIcons(next: Partial<UiIconSet>): void {
  current = { ...current, ...next };
}

/** A mark by role. @category Icons */
export function UiIcon({
  name,
  size = 14,
  style,
}: {
  name: UiIconName;
  size?: number;
  style?: CSSProperties;
}) {
  const Glyph = current[name];
  return <Glyph size={size} {...(style && { style })} />;
}
