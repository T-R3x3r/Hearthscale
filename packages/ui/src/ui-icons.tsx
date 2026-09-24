/**
 * The interface's marks by role. Every place the UI names a topic — a nav
 * row, an app kind — draws through this table, so a topic wears one mark
 * everywhere. The glyphs themselves follow the icon set the appearance
 * preference picks. The chat transcript's tool marks are a separate
 * vocabulary and are not here.
 */
import type { ComponentType, CSSProperties } from 'react';
import {
  ArchiveGlyph,
  ChatGlyph,
  DocGlyph,
  GearGlyph,
  KeyboardGlyph,
  LockClosedGlyph,
  MarketGlyph,
  PackageGlyph,
  PaletteGlyph,
  PlugGlyph,
  SkillsGlyph,
  MemoryGlyph,
  type GlyphProps,
} from './shell-icons.js';

export type UiIconName =
  | 'general'
  | 'appearance'
  | 'keybindings'
  | 'providers'
  | 'connectors'
  | 'skills'
  | 'memory'
  | 'permissions'
  | 'about'
  | 'archive'
  | 'sessions'
  | 'publishes'
  | 'app'
  | 'plugin'
  | 'marketplace';

const ICONS: Record<UiIconName, ComponentType<GlyphProps>> = {
  general: GearGlyph,
  appearance: PaletteGlyph,
  keybindings: KeyboardGlyph,
  providers: PackageGlyph,
  connectors: PlugGlyph,
  skills: SkillsGlyph,
  memory: MemoryGlyph,
  permissions: LockClosedGlyph,
  about: DocGlyph,
  archive: ArchiveGlyph,
  sessions: ChatGlyph,
  publishes: PlugGlyph,
  app: PackageGlyph,
  plugin: PlugGlyph,
  marketplace: MarketGlyph,
};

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
  const Glyph = ICONS[name];
  return <Glyph size={size} {...(style && { style })} />;
}
