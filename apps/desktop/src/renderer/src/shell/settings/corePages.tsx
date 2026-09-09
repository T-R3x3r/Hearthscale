/**
 * The fixed settings pages, in nav order, and the name of any page id —
 * an app's page is `p-<app id>` and takes the app's name. `group` holds
 * the words of the nav header a run of equal values draws, and those
 * words lowercased name the header's own mark.
 */
import type { ReactNode } from 'react';
import type { AppCatalogEntry } from '@hearthscale/contract';
import { UiIcon } from '@hearthscale/ui';

export type CorePageId =
  | 'general'
  | 'appearance'
  | 'keys'
  | 'providers'
  | 'permissions'
  | 'schedules'
  | 'market'
  | 'connectors'
  | 'skills';

export const CORE_PAGES: { id: CorePageId; name: string; icon: ReactNode; group: string }[] = [
  { id: 'general', name: 'General', icon: <UiIcon name="general" />, group: 'General' },
  { id: 'appearance', name: 'Appearance', icon: <UiIcon name="appearance" />, group: 'General' },
  { id: 'keys', name: 'Keybindings', icon: <UiIcon name="keybindings" />, group: 'General' },
  { id: 'providers', name: 'Providers', icon: <UiIcon name="providers" />, group: 'General' },
  { id: 'permissions', name: 'Permissions', icon: <UiIcon name="permissions" />, group: 'General' },
  { id: 'schedules', name: 'Schedules', icon: <UiIcon name="schedules" />, group: 'General' },
  { id: 'market', name: 'Marketplace', icon: <UiIcon name="marketplace" />, group: 'General' },
  {
    id: 'connectors',
    name: 'Connectors',
    icon: <UiIcon name="connectors" />,
    group: 'Integrations',
  },
  { id: 'skills', name: 'Skills', icon: <UiIcon name="skills" />, group: 'Integrations' },
];

export function appOfPage(page: string, apps: AppCatalogEntry[]): AppCatalogEntry | null {
  return page.startsWith('p-') ? (apps.find((a) => a.manifest.id === page.slice(2)) ?? null) : null;
}

export function pageName(page: string, apps: AppCatalogEntry[]): string {
  return CORE_PAGES.find((p) => p.id === page)?.name ?? appOfPage(page, apps)?.manifest.name ?? '';
}
