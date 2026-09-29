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
import { Chip } from '../Chip.js';
import { SettingsSearch } from '../settings.js';
import { MenuSurface, MItem, anchorFrom, type MenuAnchor } from '../ShellMenu.js';
import { MarketMark } from './MarketMark.js';
import { datesOf } from './facts.js';

type MarketKindFilter = 'all' | 'app' | 'plugin' | 'connector' | 'theme';
type MarketSort = 'name' | 'newest' | 'updated';

/** The kinds as the switch names them, each with the line its banner
 *  carries and the hue its banner wears. */
export const MARKET_KINDS: { id: MarketKindFilter; label: string; lead: string; hue: number }[] = [
  { id: 'all', label: 'All', lead: '', hue: 0 },
  { id: 'app', label: 'Apps', lead: 'Agents that work on your own computer.', hue: 30 },
  { id: 'plugin', label: 'Plugins', lead: 'What an app can carry along.', hue: 215 },
  { id: 'connector', label: 'Connectors', lead: 'The services an app can reach.', hue: 165 },
  { id: 'theme', label: 'Themes', lead: 'Colours and shapes for the shell.', hue: 290 },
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
  | { hrefOf: (entry: MarketEntry) => string; onOpen?: undefined }
  | { onOpen: (id: string) => void; hrefOf?: undefined };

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

/** A hue of a name's own, for a plate. */
function hueOf(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/**
 * The store's controls. The search reaches the whole catalogue whatever
 * the filters are and offers what it finds under the field; a pick opens
 * the entry.
 * @category Market
 */
export function MarketControls({
  entries,
  filters,
  onFilters,
  page = 'browse',
  hrefOf,
  onOpen,
}: {
  entries: MarketEntry[];
  filters: MarketFilters;
  onFilters: (filters: MarketFilters) => void;
  /** On an entry's page no kind is the current one, and the category and
   *  sort menus, which narrow a list, are absent. */
  page?: 'browse' | 'entry';
} & MarketLinking) {
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [query, setQuery] = useState('');
  const [offering, setOffering] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const set = (patch: Partial<MarketFilters>) => onFilters({ ...filters, ...patch });
  const opened = (key: string) => (menu?.key === key ? 'true' : undefined);
  const found = search(entries, query);
  const offered = offering && query.trim() !== '';
  const browsing = page === 'browse';
  const categorised = browsing && filters.kind !== 'connector' && filters.kind !== 'theme';
  // A wheel over the field while its offer is open moves nothing, as one
  // over the offer moves the offer alone.
  useEffect(() => {
    if (!offered) return;
    const element = field.current!;
    const still = (e: WheelEvent) => e.preventDefault();
    element.addEventListener('wheel', still, { passive: false });
    return () => element.removeEventListener('wheel', still);
  }, [offered]);
  const open = (entry: MarketEntry) => {
    setQuery('');
    if (hrefOf) location.assign(hrefOf(entry));
    else onOpen(entry.id);
  };
  // While the search offer is open, the first Escape closes the offer;
  // the next clears the field and goes no further: in the client it would
  // otherwise close the store.
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setQuery('');
    }
    if (e.key === 'Enter' && found[0]) open(found[0]);
  };
  return (
    <>
      <div className="hs-market-kinds" role="tablist">
        {MARKET_KINDS.map((k) => (
          <Chip
            key={k.id}
            selected={browsing && filters.kind === k.id}
            onClick={() => set({ kind: k.id, category: null })}
          >
            {k.label}
          </Chip>
        ))}
      </div>
      <button
        type="button"
        className="hs-market-menu-button hs-market-kind-menu"
        data-open={opened('kind')}
        onClick={(e) => setMenu(anchorFrom('kind', e))}
      >
        {browsing ? MARKET_KINDS.find((k) => k.id === filters.kind)!.label : 'Browse'}
        <ChevronDownGlyph size={12} />
      </button>
      <div
        ref={field}
        className="hs-market-search"
        onKeyDown={onKey}
        onFocus={() => setOffering(true)}
        onMouseEnter={() => setOffering(true)}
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
        <span className="hs-market-menu-slot" data-shown={categorised || undefined}>
          <button
            type="button"
            className="hs-market-menu-button"
            tabIndex={categorised ? undefined : -1}
            data-on={filters.category !== null || undefined}
            data-open={opened('category')}
            onClick={(e) => setMenu(anchorFrom('category', e))}
          >
            {filters.category ? CATEGORIES[filters.category] : 'All categories'}
            <ChevronDownGlyph size={12} />
          </button>
        </span>
        {browsing && (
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
        )}
      </div>
      {menu?.key === 'kind' && (
        <MenuSurface anchor={menu} align="left" onDismiss={() => setMenu(null)}>
          {MARKET_KINDS.map((k) => (
            <MItem
              key={k.id}
              label={k.label}
              checked={browsing && filters.kind === k.id}
              onClick={() => {
                setMenu(null);
                set({ kind: k.id, category: null });
              }}
            />
          ))}
        </MenuSurface>
      )}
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
      {offered && field.current && (
        <MenuSurface
          anchor={{ key: 'search', element: field.current, closing: false }}
          align="left"
          minWidth={field.current.offsetWidth}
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
                onClick={() => open(e)}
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
 * The store's browse screen: the front, or the rows a kind or a category
 * leaves. Every filter is the host's state, so the site can keep it in
 * the address and the client in memory.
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
  offline,
}: {
  entries: MarketEntry[];
  filters: MarketFilters;
  onFilters: (filters: MarketFilters) => void;
  /** A word beside an entry: "Installed", or nothing. */
  status?: (entry: MarketEntry) => ReactNode;
  /** Whether the host holds no copy of the catalogue and could not reach
   *  it. */
  offline?: boolean;
  /** Whether the screen draws the controls in its sticky bar, or the
   *  host draws them in a bar of its own. */
  bar: 'sticky' | 'host';
  /** Told when the bar takes to the top of the scroll and when it leaves
   *  it, for a host whose own bar sits there. */
  onStuck?: (stuck: boolean) => void;
} & MarketLinking) {
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = barRef.current;
    if (!element) return;
    // The host's own bar covers this one where they meet, so it reads the
    // height to cover from the shell root.
    const shell = element.closest<HTMLElement>('.hs-shell')!;
    const sizes = new ResizeObserver(() =>
      shell.style.setProperty('--market-bar-height', `${element.offsetHeight}px`),
    );
    sizes.observe(element);
    let was = false;
    // Where the bar sticks, on screen: its `top` is a layout length, and
    // the box on screen tells the zoom the host draws it at.
    const read = () => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const zoom = rect.height / parseFloat(style.height);
      const place = scrollportTop(element) + parseFloat(style.top) * zoom;
      const now = rect.top - place < zoom;
      if (now === was) return;
      was = now;
      onStuck?.(now);
    };
    read();
    document.addEventListener('scroll', read, { capture: true, passive: true });
    return () => {
      sizes.disconnect();
      shell.style.removeProperty('--market-bar-height');
      document.removeEventListener('scroll', read, { capture: true });
    };
  }, [onStuck]);

  const shown = browse(entries, filters);
  const kind = MARKET_KINDS.find((k) => k.id === filters.kind)!;
  const front = filters.kind === 'all' && filters.category === null;
  const featured = front ? shown.filter((e) => e.featured).slice(0, TILES) : [];
  const updated = front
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
          <Link key={e.id} entry={e} className="hs-market-tile" {...linking}>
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
    <MarketRows list={list} {...(status && { status })} {...linking} />
  );
  const section = (of: (typeof MARKET_KINDS)[number]) => {
    const list = shown.filter((e) => e.kind === of.id);
    if (list.length === 0) return null;
    return (
      <section key={of.id} className="hs-market-section">
        <h2 className="hs-market-section-title">
          <button type="button" onClick={() => set({ kind: of.id, category: null })}>
            {of.label}
            <ChevronDownGlyph size={13} />
          </button>
        </h2>
        {rows(list.slice(0, SECTION_ROWS))}
      </section>
    );
  };
  const [apps, plugins, connectors, themes] = MARKET_KINDS.slice(1);
  const hero = front
    ? {
        title: 'Discover what local AI can do.',
        lead: 'Get more out of Hearthscale with apps, plugins, connectors and themes.',
      }
    : filters.category
      ? {
          title: CATEGORIES[filters.category],
          lead: 'Apps and plugins for it.',
          hue: hueOf(filters.category),
        }
      : { title: kind.label, lead: kind.lead, hue: kind.hue };

  return (
    <div className="hs-market">
      <div
        className="hs-market-hero"
        data-plate={hero.hue === undefined ? undefined : 'true'}
        style={hero.hue === undefined ? undefined : ({ '--hue': hero.hue } as CSSProperties)}
      >
        <h1 className="hs-market-title">{hero.title}</h1>
        <p className="hs-market-lead">{hero.lead}</p>
      </div>
      {bar === 'sticky' && (
        <div ref={barRef} className="hs-market-bar">
          <MarketControls entries={entries} filters={filters} onFilters={onFilters} {...linking} />
        </div>
      )}
      <div key={`${filters.kind}/${filters.category ?? ''}`} className="hs-market-shelf">
        {shown.length === 0 ? (
          <p className="hs-market-empty">
            {offline
              ? 'Connect to the internet to browse the Marketplace.'
              : entries.length === 0
                ? 'The catalogue is empty.'
                : 'Nothing here yet.'}
          </p>
        ) : front ? (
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
          rows(shown)
        )}
      </div>
    </div>
  );
}

/** The compact rows: the mark, the name and the line, and the action. */
export function MarketRows({
  list,
  status,
  ...linking
}: {
  list: MarketEntry[];
  status?: (entry: MarketEntry) => ReactNode;
} & MarketLinking) {
  return (
    <div className="hs-market-rows">
      {list.map((e) => (
        <Link key={e.id} entry={e} className="hs-market-row" {...linking}>
          <MarketMark entry={e} size={44} />
          <span className="hs-market-row-text">
            <strong>{e.name}</strong>
            <span>{e.description}</span>
          </span>
          <span className="hs-market-view hs-glassbtn">{status?.(e) ?? 'View'}</span>
        </Link>
      ))}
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
  entry,
  className,
  children,
  ...linking
}: { entry: MarketEntry; className: string; children: ReactNode } & MarketLinking) {
  if (linking.hrefOf) {
    return (
      <a href={linking.hrefOf(entry)} className={className}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" className={className} onClick={() => linking.onOpen(entry.id)}>
      {children}
    </button>
  );
}
