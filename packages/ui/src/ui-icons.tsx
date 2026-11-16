/**
 * The interface's marks by role. Every place the UI names a topic — a nav
 * row, an app kind — draws through this table, so a topic wears one mark
 * everywhere. The glyphs themselves follow the icon set the appearance
 * preference picks. The chat transcript's tool marks are a separate
 * vocabulary and are not here.
 */
import type { ComponentType } from 'react';
import {
  CodeGlyph,
  FileSearchGlyph,
  GearGlyph,
  KeyboardGlyph,
  LockClosedGlyph,
  PackageGlyph,
  PaletteGlyph,
  PlugGlyph,
  SensingGlyph,
  ShieldGlyph,
  SkillsGlyph,
  MemoryGlyph,
  type GlyphProps,
} from './shell-icons.js';

export type UiIconName =
  | 'general'
  | 'appearance'
  | 'keybindings'
  | 'providers'
  | 'model-api'
  | 'connectors'
  | 'skills'
  | 'memory'
  | 'file-search'
  | 'permissions'
  | 'privacy'
  | 'sensors'
  | 'app'
  | 'headless';

const ICONS: Record<UiIconName, ComponentType<GlyphProps>> = {
  general: GearGlyph,
  appearance: PaletteGlyph,
  keybindings: KeyboardGlyph,
  providers: PackageGlyph,
  'model-api': CodeGlyph,
  connectors: PlugGlyph,
  skills: SkillsGlyph,
  memory: MemoryGlyph,
  'file-search': FileSearchGlyph,
  permissions: LockClosedGlyph,
  privacy: ShieldGlyph,
  sensors: SensingGlyph,
  app: PackageGlyph,
  headless: PlugGlyph,
};

/** A mark by role. @category Icons */
export function UiIcon({ name, size = 14 }: { name: UiIconName; size?: number }) {
  const Glyph = ICONS[name];
  return <Glyph size={size} />;
}
