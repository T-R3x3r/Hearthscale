/**
 * The fixed settings pages, in nav order, the pages under them (an app's,
 * a connector's, a skill's), and the trail of names any page id shows.
 * `group` holds the words of the nav header a run of equal values draws.
 */
import type { ReactNode } from 'react';
import { UiIcon } from '@hearthscale/ui';

export type CorePageId =
  | 'general'
  | 'appearance'
  | 'keys'
  | 'providers'
  | 'model-api'
  | 'permissions'
  | 'connectors'
  | 'memory'
  | 'search'
  | 'skills'
  | 'sensors'
  | 'privacy';

export const CORE_PAGES: { id: CorePageId; name: string; icon: ReactNode; group: string }[] = [
  { id: 'general', name: 'General', icon: <UiIcon name="general" />, group: 'General' },
  { id: 'appearance', name: 'Appearance', icon: <UiIcon name="appearance" />, group: 'General' },
  { id: 'keys', name: 'Keybindings', icon: <UiIcon name="keybindings" />, group: 'General' },
  { id: 'providers', name: 'Providers', icon: <UiIcon name="providers" />, group: 'Platform' },
  { id: 'model-api', name: 'Model API', icon: <UiIcon name="model-api" />, group: 'Platform' },
  {
    id: 'permissions',
    name: 'Permissions',
    icon: <UiIcon name="permissions" />,
    group: 'Platform',
  },
  {
    id: 'connectors',
    name: 'Connectors',
    icon: <UiIcon name="connectors" />,
    group: 'Platform',
  },
  { id: 'memory', name: 'Memory', icon: <UiIcon name="memory" />, group: 'Platform' },
  {
    id: 'search',
    name: 'File search',
    icon: <UiIcon name="file-search" />,
    group: 'Platform',
  },
  { id: 'skills', name: 'Skills', icon: <UiIcon name="skills" />, group: 'Platform' },
  { id: 'sensors', name: 'Sensors', icon: <UiIcon name="sensors" />, group: 'Platform' },
  { id: 'privacy', name: 'Privacy', icon: <UiIcon name="privacy" />, group: 'Platform' },
];

/** The page id of one installed app's page. */
export const appPage = (id: string) => `app:${id}`;

export function appOfPage(page: string): string | null {
  return page.startsWith('app:') ? page.slice(4) : null;
}

/** The page id of one connector's own page, under Connectors. */
export const connectorPage = (id: string) => `connector:${id}`;

export function connectorOfPage(page: string): string | null {
  return page.startsWith('connector:') ? page.slice(10) : null;
}

/** The page id of one skill's own page, under Skills; `owner` is an
 *  app id or `user`. */
export const skillPage = (owner: string, name: string) => `skill:${owner}/${name}`;

export function skillOfPage(page: string): { owner: string; name: string } | null {
  if (!page.startsWith('skill:')) return null;
  const rest = page.slice(6);
  const cut = rest.indexOf('/');
  return cut === -1 ? null : { owner: rest.slice(0, cut), name: rest.slice(cut + 1) };
}

/** The nav row a page sits under: a connector's own page under
 *  Connectors, a skill's under Skills. */
export function navPage(page: string): string {
  if (connectorOfPage(page) !== null) return 'connectors';
  if (skillOfPage(page) !== null) return 'skills';
  return page;
}

/** The names the trail shows for pages with a name of their own. */
export interface PageNames {
  apps: { id: string; name: string }[];
  connectors: { id: string; name: string }[];
  skills: { owner: string; name: string; title: string }[];
}

/** The trail after "Settings": each name with the page it opens, the
 *  last one the page on screen. */
export function crumbsOf(page: string, names: PageNames): { name: string; page: string }[] {
  const core = (id: string) => ({
    name: CORE_PAGES.find((p) => p.id === id)?.name ?? '',
    page: id,
  });
  const app = appOfPage(page);
  if (app !== null) return [{ name: names.apps.find((a) => a.id === app)?.name ?? app, page }];
  const connector = connectorOfPage(page);
  if (connector !== null) {
    const name = names.connectors.find((c) => c.id === connector)?.name ?? connector;
    return [core('connectors'), { name, page }];
  }
  const skill = skillOfPage(page);
  if (skill !== null) {
    const title =
      names.skills.find((s) => s.owner === skill.owner && s.name === skill.name)?.title ??
      skill.name;
    return [core('skills'), { name: title, page }];
  }
  return [core(page)];
}

/** A page's whole name, as a search result names where it lands. */
export const pageName = (page: string, names: PageNames): string =>
  crumbsOf(page, names)
    .map((c) => c.name)
    .join(' / ');
