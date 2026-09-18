import type { MouseEvent, ReactNode } from 'react';
import { CATEGORIES, CATEGORY_NAMES, type Category, type MarketEntry } from '@hearthscale/contract';
import { SearchGlyph } from '../shell-icons.js';
import { MarketMark } from './MarketMark.js';
import { datesOf } from './facts.js';

/**
 * The store's browse screen: one horizontal row holding the kind switch,
 * the categories, the search field and the sort; the featured entries
 * large above the grid; then the grid of cards. Every filter is the
 * host's state, so the site can keep it in the address and the client in
 * memory. A card is a link where the host gives one an address, and a
 * press where it gives a handler.
 * @category Market
 */

export type MarketKindFilter = 'all' | 'app' | 'plugin' | 'connector' | 'theme';
export type MarketSort = 'name' | 'newest' | 'updated';

export const MARKET_KINDS: { id: MarketKindFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'app', label: 'Apps' },
  { id: 'plugin', label: 'Plugins' },
  { id: 'connector', label: 'Connectors' },
  { id: 'theme', label: 'Themes' },
];

export const MARKET_SORTS: { id: MarketSort; label: string }[] = [
  { id: 'name', label: 'Name' },
  { id: 'newest', label: 'Newest' },
  { id: 'updated', label: 'Recently updated' },
];

export interface MarketFilters {
  kind: MarketKindFilter;
  category: Category | null;
  query: string;
  sort: MarketSort;
}

export interface MarketLinking {
  /** The address of an entry's page, for a host that navigates by address. */
  hrefOf?: ((id: string) => string) | undefined;
  /** A press on an entry, for a host that navigates in memory. */
  onOpen?: ((id: string) => void) | undefined;
}

/** The entries a filter set leaves, in its order. */
export function browse(entries: MarketEntry[], filters: MarketFilters): MarketEntry[] {
  const q = filters.query.trim().toLowerCase();
  const kept = entries.filter((e) => {
    if (filters.kind !== 'all' && e.kind !== filters.kind) return false;
    if (filters.category && !('categories' in e && e.categories.includes(filters.category))) {
      return false;
    }
    if (q && !`${e.name} ${e.id} ${e.description}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const by = (e: MarketEntry) => datesOf(e);
  return kept.sort((a, b) => {
    if (filters.sort === 'name') return a.name.localeCompare(b.name);
    const da = by(a);
    const db = by(b);
    if (!da || !db) return da ? -1 : db ? 1 : a.name.localeCompare(b.name);
    const key = filters.sort === 'newest' ? 'published' : 'updated';
    return db[key].localeCompare(da[key]) || a.name.localeCompare(b.name);
  });
}

export function MarketBrowse({
  entries,
  filters,
  onFilters,
  hrefOf,
  onOpen,
  status,
}: {
  entries: MarketEntry[];
  filters: MarketFilters;
  onFilters: (filters: MarketFilters) => void;
  /** A word beside an entry on its card: "Installed", or nothing. */
  status?: (entry: MarketEntry) => ReactNode;
} & MarketLinking) {
  const shown = browse(entries, filters);
  const featured =
    filters.query.trim() === '' && filters.category === null
      ? shown.filter((e) => e.featured).slice(0, 3)
      : [];
  const categories = filters.kind === 'connector' || filters.kind === 'theme' ? [] : CATEGORY_NAMES;
  const set = (patch: Partial<MarketFilters>) => onFilters({ ...filters, ...patch });
  return (
    <div className="hs-market">
      <div className="hs-market-bar">
        <div className="hs-market-kinds" role="tablist">
          {MARKET_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="tab"
              aria-selected={filters.kind === k.id}
              className="hs-market-chip"
              data-on={filters.kind === k.id || undefined}
              onClick={() => set({ kind: k.id, category: null })}
            >
              {k.label}
            </button>
          ))}
        </div>
        <label className="hs-market-search">
          <SearchGlyph size={13} />
          <input
            type="search"
            placeholder="Search"
            aria-label="Search the Marketplace"
            value={filters.query}
            onChange={(e) => set({ query: e.target.value })}
          />
        </label>
        <label className="hs-market-sort">
          <span>Sort</span>
          <select
            value={filters.sort}
            onChange={(e) => set({ sort: e.target.value as MarketSort })}
          >
            {MARKET_SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {categories.length > 0 && (
        <div className="hs-market-categories">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              className="hs-market-chip hs-market-chip-small"
              data-on={filters.category === c || undefined}
              onClick={() => set({ category: filters.category === c ? null : c })}
            >
              {CATEGORIES[c]}
            </button>
          ))}
        </div>
      )}
      {featured.length > 0 && (
        <div className="hs-market-featured">
          {featured.map((e) => (
            <Link
              key={e.id}
              id={e.id}
              className="hs-market-feature"
              hrefOf={hrefOf}
              onOpen={onOpen}
            >
              {'screenshots' in e && e.screenshots[0] && (
                <img
                  className="hs-market-feature-shot"
                  src={e.screenshots[0]}
                  alt=""
                  loading="lazy"
                />
              )}
              <span className="hs-market-feature-text">
                <MarketMark entry={e} size={44} />
                <span>
                  <strong>{e.name}</strong>
                  <span>{e.description}</span>
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="hs-market-empty">
          {entries.length === 0 ? 'The catalogue is empty.' : 'Nothing matches.'}
        </p>
      ) : (
        <div className="hs-market-grid">
          {shown.map((e) => (
            <Link key={e.id} id={e.id} className="hs-market-card" hrefOf={hrefOf} onOpen={onOpen}>
              <MarketMark entry={e} size={48} />
              <span className="hs-market-card-text">
                <span className="hs-market-card-title">
                  <strong>{e.name}</strong>
                  {status && <em>{status(e)}</em>}
                </span>
                <span className="hs-market-card-description">{e.description}</span>
                <span className="hs-market-card-meta">
                  <span>{e.source.publisher}</span>
                  {'categories' in e ? (
                    e.categories.map((c) => <span key={c}>{CATEGORIES[c]}</span>)
                  ) : (
                    <span>{kindLabel(e.kind)}</span>
                  )}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** A kind's name on a card. */
export function kindLabel(kind: MarketEntry['kind']): string {
  return kind === 'app'
    ? 'App'
    : kind === 'plugin'
      ? 'Plugin'
      : kind === 'connector'
        ? 'Connector'
        : 'Theme';
}

/** A card or a feature: an anchor where the host gives addresses, and a
 *  press where it gives a handler. */
export function Link({
  id,
  className,
  hrefOf,
  onOpen,
  children,
}: { id: string; className: string; children: ReactNode } & MarketLinking) {
  const press = (event: MouseEvent) => {
    if (!onOpen) return;
    event.preventDefault();
    onOpen(id);
  };
  return (
    <a href={hrefOf ? hrefOf(id) : `#${id}`} className={className} onClick={press}>
      {children}
    </a>
  );
}
