import { useEffect, useState } from 'react';
import {
  MARKET_KINDS,
  MarketBrowse,
  MarketDetail,
  MarketOpenInClient,
  MarketRate,
  browsePath,
  entryAt,
  entryHref,
  filtersAt,
  type MarketFilters,
} from '@hearthscale/ui';
import type { MarketEntry } from '@hearthscale/contract';
import { track } from './analytics.ts';
import { NotFound } from './NotFound.tsx';

/**
 * The Marketplace on the site. The api fills the built frame on every
 * request and hands the rows over in a data script this file hydrates
 * from; the dev server has no such script and reads the catalogue itself.
 */

/** What the api writes into the frame for the page to hydrate from: the
 *  catalogue, and on an entry's page the entry with its README. */
type MarketData = { entries: MarketEntry[] } & (
  | { entry: MarketEntry; readme: string; versions: { version: string; at: string }[] }
  | { entry?: undefined; readme?: undefined; versions?: undefined }
);

const DATA_ID = 'market-data';

/** The page's data from the api's script, or null on the dev server. */
function injected(): MarketData | null {
  if (typeof document === 'undefined') return null;
  const script = document.getElementById(DATA_ID);
  return script?.textContent ? (JSON.parse(script.textContent) as MarketData) : null;
}

export function Marketplace({
  path,
  onStuck,
  barTheme,
}: {
  path: string;
  onStuck: (stuck: boolean) => void;
  /** The nav's scheme while the bar is joined to it. */
  barTheme: 'light' | 'dark' | undefined;
}) {
  const [data, setData] = useState<MarketData | null>(injected);
  const [filters, setFilters] = useState<MarketFilters>(() =>
    filtersAt(path, typeof location === 'undefined' ? '' : location.search),
  );
  useEffect(() => {
    if (data) return;
    void fetch('/api/market')
      .then((r) => (r.ok ? (r.json() as Promise<{ entries: MarketEntry[] }>) : null))
      .then((listing) => listing && setData({ entries: listing.entries }));
  }, [data]);
  const change = (next: MarketFilters) => {
    // A new kind or category has a banner of its own, read from the top.
    if (next.kind !== filters.kind || next.category !== filters.category) {
      scrollTo({ top: 0, behavior: 'smooth' });
    }
    setFilters(next);
    history.replaceState(null, '', browsePath(next));
  };
  return (
    <section className="site-wrap site-store">
      <div id="market-slot">
        {data && (
          <MarketBrowse
            entries={data.entries}
            filters={filters}
            onFilters={change}
            hrefOf={entryHref}
            bar="sticky"
            onStuck={onStuck}
            {...(barTheme && { barTheme })}
          />
        )}
      </div>
    </section>
  );
}

/** One entry's page. The build renders it once at the store's own address,
 *  which names no entry: that render is the empty frame the api fills. */
export function MarketplaceEntry({ path }: { path: string }) {
  const at = entryAt(path);
  const [data, setData] = useState<MarketData | null>(injected);
  useEffect(() => {
    if (data || !at) return;
    void Promise.all([
      fetch('/api/market').then((r) =>
        r.ok ? (r.json() as Promise<{ entries: MarketEntry[] }>) : { entries: [] },
      ),
      fetch(`/api/market/${at.id}`).then((r) => (r.ok ? (r.json() as Promise<MarketEntry>) : null)),
      fetch(`/api/market/${at.id}/versions`).then((r) =>
        r.ok
          ? (r.json() as Promise<{ versions: { version: string; at: string }[] }>)
          : { versions: [] },
      ),
    ]).then(async ([listing, found, history]) => {
      const entry = found && found.kind === at.kind ? found : null;
      const readme =
        entry && 'readme' in entry
          ? await fetch(entry.readme).then((r) => (r.ok ? r.text() : ''))
          : '';
      setData(
        entry
          ? { entries: listing.entries, entry, readme, versions: history.versions }
          : { entries: listing.entries },
      );
    });
  }, [data, path]);
  return (
    <section className="site-wrap site-store site-store-entry">
      <div id="market-slot">
        {data?.entry && (
          <MarketDetail
            entry={data.entry}
            entries={data.entries}
            install={
              <MarketOpenInClient
                id={data.entry.id}
                onOpen={(id) => track('marketplace_open_clicked', { entry_id: id })}
              />
            }
            rate={
              <MarketRate
                id={data.entry.id}
                returnTo={entryHref(data.entry)}
                onRated={(rating) => {
                  const { rating: _old, ...entry } = data.entry!;
                  setData({ ...data, entry: { ...entry, ...(rating && { rating }) } });
                }}
              />
            }
            readme={data.readme}
            versions={data.versions}
            hrefOf={entryHref}
          />
        )}
        {at && data && !data.entry && (
          <NotFound
            what={`${at.kind} named ${at.id}`}
            back={{
              href: browsePath({ kind: at.kind, category: null, sort: 'name' }),
              label: `Back to the ${MARKET_KINDS.find((k) => k.id === at.kind)!.label.toLowerCase()}`,
            }}
          />
        )}
      </div>
    </section>
  );
}
