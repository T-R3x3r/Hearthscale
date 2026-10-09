import { CATEGORY_NAMES, type Category, type MarketEntry } from '@hearthscale/contract';
import { listingKind, type ListingKind, type MarketFilters } from './MarketBrowse.js';

/**
 * The store's addresses on the site: the browse screen at `/marketplace`,
 * a kind at `/marketplace/apps`, `/connectors` or `/themes`, the category
 * and the sort in the query, and one entry under its kind's list at
 * `/marketplace/apps/<id>`, where a headless app stands too. The api
 * renders a page from an address and the site hydrates it from the same
 * address, through these functions.
 */

const KIND_PATHS: Record<string, ListingKind> = {
  apps: 'app',
  connectors: 'connector',
  themes: 'theme',
};

/** The segments after `/marketplace/` that name a kind. */
export const KIND_SEGMENTS = Object.keys(KIND_PATHS);

/** The address of one entry's page. */
export const entryHref = (entry: MarketEntry) =>
  `/marketplace/${KIND_SEGMENTS.find((k) => KIND_PATHS[k] === listingKind(entry.kind))}/${entry.id}`;

/** The kind and the id an entry's address names, or null for any other
 *  address. */
export function entryAt(path: string): { kind: ListingKind; id: string } | null {
  const match = /^\/marketplace\/([a-z]+)\/([^/]+)\/?$/.exec(path);
  const kind = match && KIND_PATHS[match[1]!];
  return kind ? { kind, id: match[2]! } : null;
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
