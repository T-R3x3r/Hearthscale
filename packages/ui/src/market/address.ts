import { CATEGORY_NAMES, type Category, type MarketEntry } from '@hearthscale/contract';
import type { MarketFilters } from './MarketBrowse.js';

/**
 * The store's addresses on the site: the browse screen at `/marketplace`,
 * a kind at `/marketplace/apps`, `/plugins`, `/connectors` or `/themes`,
 * the category and the sort in the query, and one entry under its kind
 * at `/marketplace/app/<id>`, `/plugin/<id>`, `/connector/<id>` or
 * `/theme/<id>`. The api renders a page from an address and the site
 * hydrates it from the same address, through these functions.
 */

const KIND_PATHS: Record<string, MarketFilters['kind']> = {
  apps: 'app',
  plugins: 'plugin',
  connectors: 'connector',
  themes: 'theme',
};

/** The segments after `/marketplace/` that name a kind, not an entry. */
export const KIND_SEGMENTS = Object.keys(KIND_PATHS);

/** The address of one entry's page. */
export const entryHref = (entry: MarketEntry) => `/marketplace/${entry.kind}/${entry.id}`;

/** The kind and the id an entry's address names, or null for any other
 *  address. */
export function entryAt(path: string): { kind: MarketEntry['kind']; id: string } | null {
  const match = /^\/marketplace\/(app|plugin|connector|theme)\/([^/]+)\/?$/.exec(path);
  return match ? { kind: match[1] as MarketEntry['kind'], id: match[2]! } : null;
}

/** The browse filters a browse address names. */
export function filtersAt(path: string, search: string): MarketFilters {
  const segment = path.replace(/^\/marketplace\/?/, '').replace(/\/+$/, '');
  const query = new URLSearchParams(search);
  const sort = query.get('sort');
  const category = query.get('category');
  return {
    kind: KIND_PATHS[segment] ?? 'all',
    category: CATEGORY_NAMES.includes(category as Category) ? (category as Category) : null,
    sort: sort === 'newest' || sort === 'updated' ? sort : 'name',
  };
}

/** The browse address a filter set names. */
export function browsePath(filters: MarketFilters): string {
  const segment = Object.entries(KIND_PATHS).find(([, kind]) => kind === filters.kind)?.[0];
  const query = new URLSearchParams();
  if (filters.category) query.set('category', filters.category);
  if (filters.sort !== 'name') query.set('sort', filters.sort);
  const search = query.toString();
  return `/marketplace${segment ? `/${segment}` : ''}${search ? `?${search}` : ''}`;
}
