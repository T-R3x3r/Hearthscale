/**
 * The fixed settings pages, in nav order, and the name of any page id —
 * an app's page is `p-<app id>` and takes the app's name.
 */
import type { ReactNode } from 'react';
import type { AppCatalogEntry } from '@hearthscale/contract';
import {
  ClockGlyph,
  GearGlyph,
  KeyboardGlyph,
  LockClosedGlyph,
  PackageGlyph,
  PaletteGlyph,
  PlugGlyph,
} from '@hearthscale/ui';

export const CORE_PAGES: { id: string; name: string; icon: ReactNode }[] = [
  { id: 'general', name: 'General', icon: <GearGlyph size={14} /> },
  { id: 'appearance', name: 'Appearance', icon: <PaletteGlyph size={14} /> },
  { id: 'keys', name: 'Keybindings', icon: <KeyboardGlyph size={14} /> },
  { id: 'providers', name: 'Providers', icon: <PackageGlyph size={14} /> },
  { id: 'connectors', name: 'Connectors', icon: <PlugGlyph size={14} /> },
  { id: 'permissions', name: 'Permissions', icon: <LockClosedGlyph size={14} /> },
  { id: 'schedules', name: 'Schedules', icon: <ClockGlyph size={14} /> },
];

export function appOfPage(page: string, apps: AppCatalogEntry[]): AppCatalogEntry | null {
  return page.startsWith('p-') ? (apps.find((a) => a.manifest.id === page.slice(2)) ?? null) : null;
}

export function pageName(page: string, apps: AppCatalogEntry[]): string {
  return CORE_PAGES.find((p) => p.id === page)?.name ?? appOfPage(page, apps)?.manifest.name ?? '';
}
