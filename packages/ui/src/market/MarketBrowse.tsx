import { useState, type CSSProperties, type ReactNode } from 'react';
import { CATEGORIES, CATEGORY_NAMES, type Category, type MarketEntry } from '@hearthscale/contract';
import { ChevronDownGlyph, SearchGlyph } from '../shell-icons.js';
import { MenuSurface, MItem, anchorFrom, type MenuAnchor } from '../ShellMenu.js';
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

/** The tiles of the hero's mosaic: a row of five over a row of four. */
const MOSAIC_TILES = 9;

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

/** A hue of the entry's own, for the plate a feature tile wears when it
 *  has no screenshot. */
function hueOf(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/**
 * The store's browse screen. The hero: the catalogue's marks as a mosaic,
 * the store's line, and the search. Then the bar: the kind switch, the
 * category menu and the sort menu. Then the featured entries as large
 * tiles, and the entries in a row per kind, or in one grid where a filter
 * narrows them. Every filter is the host's state, so the site can keep it
 * in the address and the client in memory. A card is a link where the
 * host gives one an address, and a press where it gives a handler.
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
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const shown = browse(entries, filters);
  const narrowed = filters.query.trim() !== '' || filters.category !== null;
  const featured = narrowed ? [] : shown.filter((e) => e.featured).slice(0, 3);
  const mosaic = [...entries.filter((e) => e.featured), ...entries.filter((e) => !e.featured)];
  const set = (patch: Partial<MarketFilters>) => onFilters({ ...filters, ...patch });
  const linking = (hrefOf ? { hrefOf } : { onOpen }) as MarketLinking;
  const sections =
    filters.kind === 'all' && !narrowed
      ? MARKET_KINDS.slice(1)
          .map((k) => ({ ...k, entries: shown.filter((e) => e.kind === k.id) }))
          .filter((k) => k.entries.length > 0)
      : [{ id: 'all', label: '', entries: shown }];
  const cards = (list: MarketEntry[]) => (
    <div className="hs-market-grid">
      {list.map((e) => {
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
  );
  return (
    <div className="hs-market">
      <div className="hs-market-hero">
        <div className="hs-market-mosaic" aria-hidden="true">
          {Array.from({ length: MOSAIC_TILES }, (_, i) => {
            const e = mosaic[i];
            return e ? (
              <span key={e.id} className="hs-market-mosaic-tile">
                <MarketMark entry={e} size={64} />
              </span>
            ) : (
              <span key={i} className="hs-market-mosaic-tile hs-market-mosaic-blank" />
            );
          })}
        </div>
        <h1 className="hs-market-title">Make Hearthscale yours.</h1>
        <p className="hs-market-lead">
          Apps, plugins, connectors and themes from independent publishers, each from its own
          repository. Discover what local AI can do.
        </p>
        <label className="hs-market-search">
          <SearchGlyph size={15} />
          <input
            type="search"
            placeholder="Search the Marketplace"
            aria-label="Search the Marketplace"
            value={filters.query}
            onChange={(e) => set({ query: e.target.value })}
          />
        </label>
      </div>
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
        {filters.kind !== 'connector' && filters.kind !== 'theme' && (
          <button
            type="button"
            className="hs-market-menu-button"
            data-on={filters.category !== null || undefined}
            onClick={(e) => setMenu(anchorFrom('category', e))}
          >
            {filters.category ? CATEGORIES[filters.category] : 'All categories'}
            <ChevronDownGlyph size={12} />
          </button>
        )}
        <button
          type="button"
          className="hs-market-menu-button hs-market-sort"
          onClick={(e) => setMenu(anchorFrom('sort', e))}
        >
          <span>Sort by</span>
          {MARKET_SORTS.find((s) => s.id === filters.sort)!.label}
          <ChevronDownGlyph size={12} />
        </button>
        {menu?.key === 'category' && (
          <MenuSurface anchor={menu} align="left" maxHeight={420} onDismiss={() => setMenu(null)}>
            <MItem
              label="All categories"
              checked={filters.category === null}
              onClick={() => {
                setMenu(null);
                set({ category: null });
              }}
            />
            {CATEGORY_NAMES.map((c) => (
              <MItem
                key={c}
                label={CATEGORIES[c]}
                checked={filters.category === c}
                onClick={() => {
                  setMenu(null);
                  set({ category: c });
                }}
              />
            ))}
          </MenuSurface>
        )}
        {menu?.key === 'sort' && (
          <MenuSurface anchor={menu} align="right" onDismiss={() => setMenu(null)}>
            {MARKET_SORTS.map((s) => (
              <MItem
                key={s.id}
                label={s.label}
                checked={filters.sort === s.id}
                onClick={() => {
                  setMenu(null);
                  set({ sort: s.id });
                }}
              />
            ))}
          </MenuSurface>
        )}
      </div>
      {featured.length > 0 && (
        <div className="hs-market-featured">
          {featured.map((e, i) => {
            const shot = 'screenshots' in e ? e.screenshots[0] : undefined;
            return (
              <Link key={e.id} id={e.id} className="hs-market-feature" {...linking}>
                {shot ? (
                  <img className="hs-market-feature-shot" src={shot} alt="" loading="lazy" />
                ) : (
                  <span
                    className="hs-market-feature-plate"
                    style={{ '--hue': hueOf(e.id) } as CSSProperties}
                  >
                    <MarketMark entry={e} size={i === 0 ? 128 : 72} />
                  </span>
                )}
                <span className="hs-market-feature-copy">
                  <span className="hs-market-feature-kind">{kindLabel(e.kind)}</span>
                  <strong>{e.name}</strong>
                  <span>{e.description}</span>
                </span>
                <span className="hs-market-feature-foot">
                  <MarketMark entry={e} size={36} />
                  <span className="hs-market-feature-who">
                    <strong>{e.name}</strong>
                    <span>{e.source.publisher}</span>
                  </span>
                  <span className="hs-market-feature-view">{status?.(e) ?? 'View'}</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="hs-market-empty">
          {entries.length === 0 ? 'The catalogue is empty.' : 'Nothing matches.'}
        </p>
      ) : (
        sections.map((s) => (
          <section key={s.id} className="hs-market-section">
            {s.label && (
              <h2 className="hs-market-section-title">
                <button
                  type="button"
                  onClick={() => set({ kind: s.id as MarketKindFilter, category: null })}
                >
                  {s.label}
                  <ChevronDownGlyph size={13} />
                </button>
              </h2>
            )}
            {cards(s.entries)}
          </section>
        ))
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
