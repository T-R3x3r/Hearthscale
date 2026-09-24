/**
 * The fixed settings pages, in nav order, and the name of any page id.
 * `group` holds the words of the nav header a run of equal values draws.
 */
import type { ReactNode } from 'react';
import { UiIcon } from '@hearthscale/ui';

export type CorePageId =
  'general' | 'appearance' | 'keys' | 'providers' | 'permissions' | 'memory' | 'skills';

export const CORE_PAGES: { id: CorePageId; name: string; icon: ReactNode; group: string }[] = [
  { id: 'general', name: 'General', icon: <UiIcon name="general" />, group: 'General' },
  { id: 'appearance', name: 'Appearance', icon: <UiIcon name="appearance" />, group: 'General' },
  { id: 'keys', name: 'Keybindings', icon: <UiIcon name="keybindings" />, group: 'General' },
  { id: 'providers', name: 'Providers', icon: <UiIcon name="providers" />, group: 'Platform' },
  {
    id: 'permissions',
    name: 'Permissions',
    icon: <UiIcon name="permissions" />,
    group: 'Platform',
  },
  { id: 'memory', name: 'Memory', icon: <UiIcon name="memory" />, group: 'Platform' },
  { id: 'skills', name: 'Skills', icon: <UiIcon name="skills" />, group: 'Platform' },
];

/** The page id of one installed app's page. */
export const appPage = (id: string) => `app:${id}`;

export function appOfPage(page: string): string | null {
  return page.startsWith('app:') ? page.slice(4) : null;
}

export function pageName(page: string, apps: { id: string; name: string }[]): string {
  const app = appOfPage(page);
  if (app !== null) return apps.find((a) => a.id === app)?.name ?? app;
  return CORE_PAGES.find((p) => p.id === page)?.name ?? '';
}
