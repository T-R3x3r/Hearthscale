import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { CATEGORIES, CATEGORY_NAMES, type Category, type MarketEntry } from '@hearthscale/contract';
import { ChevronDownGlyph } from '../shell-icons.js';
import { ModeChip, SettingsSearch } from '../settings.js';
import { MenuSurface, MItem, anchorFrom, type MenuAnchor } from '../ShellMenu.js';
import { MarketBanner } from './MarketBanner.js';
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

/** How many rows a kind's section lists before its title is the way to
 *  the rest: three columns of four. */
const SECTION_ROWS = 12;

/** How many entries a strip of large tiles holds. */
const TILES = 3;

/** How many entries the search offers. */
const SEARCH_ROWS = 8;

export interface MarketFilters {
  kind: MarketKindFilter;
  category: Category | null;
  sort: MarketSort;
}

/** How a host reaches an entry's page: the address of it, for a host that
 *  navigates by address, or a press, for one that navigates in memory. */
export type MarketLinking =
  | { hrefOf: (id: string) => string; onOpen?: undefined }
  | { onOpen: (id: string) => void; hrefOf?: undefined };

/** Whether a filter set shows the store's front — every kind, no
 *  category — or a list. */
export function isFront(filters: MarketFilters): boolean {
  return filters.kind === 'all' && filters.category === null;
}

/** What a list is of, as its title. */
function listTitle(filters: MarketFilters): string {
  if (filters.kind !== 'all') return MARKET_KINDS.find((k) => k.id === filters.kind)!.label;
  return CATEGORIES[filters.category!];
}

/** The entries a filter set leaves, in its order. */
function browse(entries: MarketEntry[], filters: MarketFilters): MarketEntry[] {
  const kept = entries.filter((e) => {
    if (filters.kind !== 'all' && e.kind !== filters.kind) return false;
    if (filters.category && !('categories' in e && e.categories.includes(filters.category))) {
      return false;
    }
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

/** The entries a search finds, by name first. */
function search(entries: MarketEntry[], query: string): MarketEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rank = (e: MarketEntry) =>
    e.name.toLowerCase().startsWith(q)
      ? 0
      : e.name.toLowerCase().includes(q)
        ? 1
        : `${e.id} ${e.description}`.toLowerCase().includes(q)
          ? 2
          : 3;
  return entries
    .map((e) => ({ e, r: rank(e) }))
    .filter(({ r }) => r < 3)
    .sort((a, b) => a.r - b.r || a.e.name.localeCompare(b.e.name))
    .slice(0, SEARCH_ROWS)
    .map(({ e }) => e);
}

/** A hue of the entry's own, for the plate a tile wears when it has no
 *  screenshot. */
function hueOf(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/**
 * The store's controls: the kind switch, the search, the category menu
 * and the sort menu. The search reaches the whole catalogue whatever the
 * filters are, and offers what it finds under the field; a pick opens
 * the entry. The site draws the controls in the bar under the hero, the
 * client in its toolbar.
 * @category Market
 */
export function MarketControls({
  entries,
  filters,
  onFilters,
  hrefOf,
  onOpen,
}: {
  entries: MarketEntry[];
  filters: MarketFilters;
  onFilters: (filters: MarketFilters) => void;
} & MarketLinking) {
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [query, setQuery] = useState('');
  const [offering, setOffering] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const set = (patch: Partial<MarketFilters>) => onFilters({ ...filters, ...patch });
  const opened = (key: string) => (menu?.key === key ? 'true' : undefined);
  const found = search(entries, query);
  const open = (id: string) => {
    setQuery('');
    if (hrefOf) location.assign(hrefOf(id));
    else onOpen(id);
  };
  // Escape clears the field and goes no further: in the client it would
  // otherwise close the store.
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setQuery('');
    }
    if (e.key === 'Enter' && found[0]) open(found[0].id);
  };
  return (
    <>
      <div className="hs-market-kinds" role="tablist">
        {MARKET_KINDS.map((k) => (
          <ModeChip
            key={k.id}
            label={k.label}
            selected={filters.kind === k.id}
            onClick={() => set({ kind: k.id, category: null })}
          />
        ))}
      </div>
      <div
        ref={field}
        className="hs-market-search"
        onKeyDown={onKey}
        onFocus={() => setOffering(true)}
      >
        <SettingsSearch
          value={query}
          placeholder="Search the Marketplace"
          onChange={(next) => {
            setQuery(next);
            setOffering(true);
          }}
        />
      </div>
      <div className="hs-market-menus">
        {filters.kind !== 'connector' && filters.kind !== 'theme' && (
          <button
            type="button"
            className="hs-market-menu-button"
            data-on={filters.category !== null || undefined}
            data-open={opened('category')}
            onClick={(e) => setMenu(anchorFrom('category', e))}
          >
            {filters.category ? CATEGORIES[filters.category] : 'All categories'}
            <ChevronDownGlyph size={12} />
          </button>
        )}
        <button
          type="button"
          className="hs-market-menu-button"
          data-open={opened('sort')}
          onClick={(e) => setMenu(anchorFrom('sort', e))}
        >
          <span>Sort by</span>
          {MARKET_SORTS.find((s) => s.id === filters.sort)!.label}
          <ChevronDownGlyph size={12} />
        </button>
      </div>
      {menu?.key === 'category' && (
        <MenuSurface anchor={menu} align="right" maxHeight={420} onDismiss={() => setMenu(null)}>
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
      {offering && query.trim() !== '' && field.current && (
        <MenuSurface
          anchor={{ key: 'search', element: field.current, closing: false }}
          align="left"
          fit
          onDismiss={() => setOffering(false)}
        >
          {found.length === 0 ? (
            <MItem label="Nothing matches" disabled />
          ) : (
            found.map((e) => (
              <MItem
                key={e.id}
                icon={<MarketMark entry={e} size={20} />}
                label={e.name}
                sub={`${kindLabel(e.kind)} by ${e.source.publisher}`}
                onClick={() => open(e.id)}
              />
            ))
          )}
        </MenuSurface>
      )}
    </>
  );
}

/** The scroll container an element scrolls in, and the top of its
 *  scrollport on screen; the document scrolls at the viewport's top. */
function scrollportTop(element: HTMLElement): number {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return node.getBoundingClientRect().top;
  }
  return 0;
}

/**
 * The store's browse screen, in one of two views. The front: the banner
 * with the store's line over it, then the featured entries as large
 * tiles, a row of compact entries per kind, and the recently updated
 * entries as tiles again. A list, once a kind or a category narrows the
 * front: the banner folded away, the rows under their title. Where the
 * host asks for the bar, the controls sit in a row under the banner that
 * sticks to the top of the scroll; on a list it sits there from the
 * start. Every filter is the host's state, so the site can keep it in
 * the address and the client in memory. An entry is a link where the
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
  bar,
  onStuck,
}: {
  entries: MarketEntry[];
  filters: MarketFilters;
  onFilters: (filters: MarketFilters) => void;
  /** A word beside an entry: "Installed", or nothing. */
  status?: (entry: MarketEntry) => ReactNode;
  /** Whether the screen draws the controls in its sticky bar, or the
   *  host draws them in a bar of its own. */
  bar: 'sticky' | 'host';
  /** Told when the bar takes to the top of the scroll and when it leaves
   *  it, for a host whose own bar sits there. */
  onStuck?: (stuck: boolean) => void;
} & MarketLinking) {
  const [stuck, setStuck] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = barRef.current;
    if (!element) return;
    let was = false;
    // Where the bar sticks, on screen: its `top` is a layout length, and
    // the box on screen tells the zoom the host draws it at. The banner
    // folding above the bar moves it as a scroll would.
    const read = () => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const zoom = rect.height / parseFloat(style.height);
      const place = scrollportTop(element) + parseFloat(style.top) * zoom;
      const now = rect.top - place < zoom;
      if (now === was) return;
      was = now;
      setStuck(now);
      onStuck?.(now);
    };
    read();
    const sizes = new ResizeObserver(read);
    sizes.observe(heroRef.current!);
    document.addEventListener('scroll', read, { capture: true, passive: true });
    return () => {
      sizes.disconnect();
      document.removeEventListener('scroll', read, { capture: true });
    };
  }, [onStuck]);

  const shown = browse(entries, filters);
  const curated = isFront(filters);
  const featured = curated ? shown.filter((e) => e.featured).slice(0, TILES) : [];
  const updated = curated
    ? [...shown]
        .filter((e) => !e.featured && datesOf(e))
        .sort((a, b) => datesOf(b)!.updated.localeCompare(datesOf(a)!.updated))
        .slice(0, TILES)
    : [];
  const set = (patch: Partial<MarketFilters>) => onFilters({ ...filters, ...patch });
  const linking = (hrefOf ? { hrefOf } : { onOpen }) as MarketLinking;
  const word = (e: MarketEntry) => status?.(e) ?? 'View';

  const tiles = (list: MarketEntry[]) => (
    <div className="hs-market-tiles">
      {list.map((e, i) => {
        const shot = 'screenshots' in e ? e.screenshots[0] : undefined;
        return (
          <Link key={e.id} id={e.id} className="hs-market-tile" {...linking}>
            {shot ? (
              <img className="hs-market-tile-shot" src={shot} alt="" loading="lazy" />
            ) : (
              <span
                className="hs-market-tile-plate"
                style={{ '--hue': hueOf(e.id) } as CSSProperties}
              >
                <MarketMark entry={e} size={i === 0 ? 128 : 72} />
              </span>
            )}
            <span className="hs-market-tile-copy">
              <span className="hs-market-tile-kind">{kindLabel(e.kind)}</span>
              <strong>{e.name}</strong>
              <span>{e.description}</span>
            </span>
            <span className="hs-market-tile-foot">
              <MarketMark entry={e} size={36} />
              <span className="hs-market-tile-who">
                <strong>{e.name}</strong>
                <span>{e.source.publisher}</span>
              </span>
              <span className="hs-market-view hs-glassbtn">{word(e)}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
  const rows = (list: MarketEntry[]) => (
    <div className="hs-market-rows">
      {list.map((e) => (
        <Link key={e.id} id={e.id} className="hs-market-row" {...linking}>
          <MarketMark entry={e} size={44} />
          <span className="hs-market-row-text">
            <strong>{e.name}</strong>
            <span>{e.description}</span>
          </span>
          <span className="hs-market-view hs-glassbtn">{word(e)}</span>
        </Link>
      ))}
    </div>
  );
  const section = (kind: (typeof MARKET_KINDS)[number]) => {
    const list = shown.filter((e) => e.kind === kind.id);
    if (list.length === 0) return null;
    return (
      <section key={kind.id} className="hs-market-section">
        <h2 className="hs-market-section-title">
          <button type="button" onClick={() => set({ kind: kind.id, category: null })}>
            {kind.label}
            <ChevronDownGlyph size={13} />
          </button>
        </h2>
        {rows(list.slice(0, SECTION_ROWS))}
      </section>
    );
  };
  const [apps, plugins, connectors, themes] = MARKET_KINDS.slice(1);
  const view = curated ? 'front' : 'list';

  return (
    <div className="hs-market" data-view={view}>
      <div ref={heroRef} className="hs-market-hero">
        <MarketBanner />
        <h1 className="hs-market-title">Discover what local AI can do.</h1>
        <p className="hs-market-lead">
          Make Hearthscale yours with apps, plugins, connectors and themes.
        </p>
      </div>
      {bar === 'sticky' && (
        <div ref={barRef} className="hs-market-bar" data-stuck={stuck || undefined}>
          <MarketControls entries={entries} filters={filters} onFilters={onFilters} {...linking} />
        </div>
      )}
      <div key={view} className="hs-market-body">
        {shown.length === 0 ? (
          <p className="hs-market-empty">
            {entries.length === 0 ? 'The catalogue is empty.' : 'Nothing here yet.'}
          </p>
        ) : curated ? (
          <>
            {featured.length > 0 && tiles(featured)}
            {section(apps!)}
            {section(plugins!)}
            {updated.length > 0 && (
              <section className="hs-market-section">
                <h2 className="hs-market-section-title">
                  <button type="button" onClick={() => set({ sort: 'updated' })}>
                    Recently updated
                    <ChevronDownGlyph size={13} />
                  </button>
                </h2>
                {tiles(updated)}
              </section>
            )}
            {section(connectors!)}
            {section(themes!)}
          </>
        ) : (
          <section className="hs-market-section">
            <h1 className="hs-market-section-title">{listTitle(filters)}</h1>
            {rows(shown)}
          </section>
        )}
      </div>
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

/** A card or a tile: an anchor where the host gives addresses, and a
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
