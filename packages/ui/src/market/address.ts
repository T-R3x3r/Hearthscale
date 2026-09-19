import { CATEGORY_NAMES, type Category } from '@hearthscale/contract';
import type { MarketFilters } from './MarketBrowse.js';

/**
 * The store's addresses on the site: the browse screen at `/marketplace`,
 * a kind at `/marketplace/apps`, `/plugins`, `/connectors` or `/themes`,
 * the category, the search and the sort in the query, and one entry at
 * `/marketplace/<id>`. The api renders a page from an address and the site
 * hydrates it from the same address, through these two functions.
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
export const entryHref = (id: string) => `/marketplace/${id}`;

/** The browse filters a browse address names. */
export function filtersAt(path: string, search: string): MarketFilters {
  const segment = path.replace(/^\/marketplace\/?/, '').replace(/\/+$/, '');
  const query = new URLSearchParams(search);
  const sort = query.get('sort');
  const category = query.get('category');
  return {
    kind: KIND_PATHS[segment] ?? 'all',
    category: CATEGORY_NAMES.includes(category as Category) ? (category as Category) : null,
    query: query.get('q') ?? '',
    sort: sort === 'newest' || sort === 'updated' ? sort : 'name',
  };
}

/** The browse address a filter set names. */
export function browsePath(filters: MarketFilters): string {
  const segment = Object.entries(KIND_PATHS).find(([, kind]) => kind === filters.kind)?.[0];
  const query = new URLSearchParams();
  if (filters.category) query.set('category', filters.category);
  if (filters.query.trim()) query.set('q', filters.query.trim());
  if (filters.sort !== 'name') query.set('sort', filters.sort);
  const search = query.toString();
  return `/marketplace${segment ? `/${segment}` : ''}${search ? `?${search}` : ''}`;
}
