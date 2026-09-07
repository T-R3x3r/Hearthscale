/**
 * The fixed settings pages, in nav order, and the name of any page id —
 * an app's page is `p-<app id>` and takes the app's name.
 */
import type { ReactNode } from 'react';
import type { AppCatalogEntry } from '@hearthscale/contract';
import { UiIcon } from '@hearthscale/ui';

export const CORE_PAGES: { id: string; name: string; icon: ReactNode }[] = [
  { id: 'general', name: 'General', icon: <UiIcon name="general" /> },
  { id: 'appearance', name: 'Appearance', icon: <UiIcon name="appearance" /> },
  { id: 'keys', name: 'Keybindings', icon: <UiIcon name="keybindings" /> },
  { id: 'providers', name: 'Providers', icon: <UiIcon name="providers" /> },
  { id: 'connectors', name: 'Connectors', icon: <UiIcon name="connectors" /> },
  { id: 'permissions', name: 'Permissions', icon: <UiIcon name="permissions" /> },
  { id: 'schedules', name: 'Schedules', icon: <UiIcon name="schedules" /> },
  { id: 'market', name: 'Marketplace', icon: <UiIcon name="marketplace" /> },
];

export function appOfPage(page: string, apps: AppCatalogEntry[]): AppCatalogEntry | null {
  return page.startsWith('p-') ? (apps.find((a) => a.manifest.id === page.slice(2)) ?? null) : null;
}

export function pageName(page: string, apps: AppCatalogEntry[]): string {
  return CORE_PAGES.find((p) => p.id === page)?.name ?? appOfPage(page, apps)?.manifest.name ?? '';
}
