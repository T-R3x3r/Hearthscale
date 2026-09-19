import type { ReactNode } from 'react';
import { CATEGORIES, CATEGORY_NAMES, type Category, type MarketEntry } from '@hearthscale/contract';
import { SearchGlyph } from '../shell-icons.js';
import { MarketMark } from './MarketMark.js';
import { datesOf } from './facts.js';

type MarketKindFilter = 'all' | 'app' | 'plugin' | 'connector' | 'theme';
type MarketSort = 'name' | 'newest' | 'updated';

const MARKET_KINDS: { id: MarketKindFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'app', label: 'Apps' },
  { id: 'plugin', label: 'Plugins' },
  { id: 'connector', label: 'Connectors' },
  { id: 'theme', label: 'Themes' },
];

const MARKET_SORTS: { id: MarketSort; label: string }[] = [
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

/** How a host reaches an entry's page: the address of it, for a host that
 *  navigates by address, or a press, for one that navigates in memory. */
export type MarketLinking =
  | { hrefOf: (id: string) => string; onOpen?: undefined }
  | { onOpen: (id: string) => void; hrefOf?: undefined };

/** The entries a filter set leaves, in its order. */
function browse(entries: MarketEntry[], filters: MarketFilters): MarketEntry[] {
  const q = filters.query.trim().toLowerCase();
  const kept = entries.filter((e) => {
    if (filters.kind !== 'all' && e.kind !== filters.kind) return false;
    if (filters.category && !('categories' in e && e.categories.includes(filters.category))) {
      return false;
    }
    if (q && !`${e.name} ${e.id} ${e.description}`.toLowerCase().includes(q)) return false;
    return true;
  });
  return kept.sort((a, b) => {
    if (filters.sort === 'name') return a.name.localeCompare(b.name);
    const da = datesOf(a);
    const db = datesOf(b);
    if (!da || !db) return da ? -1 : db ? 1 : a.name.localeCompare(b.name);
    const key = filters.sort === 'newest' ? 'published' : 'updated';
    return db[key].localeCompare(da[key]) || a.name.localeCompare(b.name);
  });
}

/**
 * The store's browse screen: one horizontal row holding the kind switch,
 * the categories, the search field and the sort; the featured entries
 * large above the grid; then the grid of cards. Every filter is the
 * host's state, so the site can keep it in the address and the client in
 * memory. A card is a link where the host gives one an address, and a
 * press where it gives a handler.
 * @category Market
 */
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
  const linking = (hrefOf ? { hrefOf } : { onOpen }) as MarketLinking;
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
            <Link key={e.id} id={e.id} className="hs-market-feature" {...linking}>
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
          {shown.map((e) => {
            const word = status?.(e);
            return (
              <Link key={e.id} id={e.id} className="hs-market-card" {...linking}>
                <MarketMark entry={e} size={48} />
                <span className="hs-market-card-text">
                  <span className="hs-market-card-title">
                    <strong>{e.name}</strong>
                    {word && <em>{word}</em>}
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
            );
          })}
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
 *  button where it gives a handler. */
export function Link({
  id,
  className,
  children,
  ...linking
}: { id: string; className: string; children: ReactNode } & MarketLinking) {
  if (linking.hrefOf) {
    return (
      <a href={linking.hrefOf(id)} className={className}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" className={className} onClick={() => linking.onOpen(id)}>
      {children}
    </button>
  );
}
