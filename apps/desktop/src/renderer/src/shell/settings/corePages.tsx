/**
 * The fixed settings pages, in nav order, and the name of any page id.
 * `group` holds the words of the nav header a run of equal values draws.
 */
import type { ReactNode } from 'react';
import { UiIcon } from '@hearthscale/ui';

export type CorePageId = 'general' | 'appearance' | 'keys' | 'permissions';

export const CORE_PAGES: { id: CorePageId; name: string; icon: ReactNode; group: string }[] = [
  { id: 'general', name: 'General', icon: <UiIcon name="general" />, group: 'General' },
  { id: 'appearance', name: 'Appearance', icon: <UiIcon name="appearance" />, group: 'General' },
  { id: 'keys', name: 'Keybindings', icon: <UiIcon name="keybindings" />, group: 'General' },
  {
    id: 'permissions',
    name: 'Permissions',
    icon: <UiIcon name="permissions" />,
    group: 'Platform',
  },
];

export function pageName(page: string): string {
  return CORE_PAGES.find((p) => p.id === page)?.name ?? '';
}
