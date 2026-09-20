import { useEffect, useState } from 'react';
import {
  MarketBrowse,
  MarketDetail,
  MarketOpenInClient,
  browsePath,
  entryAt,
  entryHref,
  filtersAt,
  type MarketFilters,
} from '@hearthscale/ui';
import type { MarketEntry } from '@hearthscale/contract';
import { NotFound } from './NotFound.tsx';

/** The kinds' lists, by the kind an address names. */
const KINDS: Record<MarketEntry['kind'], string> = {
  app: 'apps',
  plugin: 'plugins',
  connector: 'connectors',
  theme: 'themes',
};

/**
 * The Marketplace on the site. The api fills the built frame on every
 * request and hands the rows over in a data script this file hydrates
 * from; the dev server has no such script and reads the catalogue itself.
 */

/** What the api writes into the frame for the page to hydrate from: the
 *  catalogue, and on an entry's page the entry with its README. */
type MarketData = { entries: MarketEntry[] } & (
  { entry: MarketEntry; readme: string } | { entry?: undefined; readme?: undefined }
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
}: {
  path: string;
  onStuck: (stuck: boolean) => void;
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
          />
        )}
      </div>
    </section>
  );
}

export function MarketplaceEntry({ path }: { path: string }) {
  const at = entryAt(path)!;
  const [data, setData] = useState<MarketData | null>(injected);
  useEffect(() => {
    if (data) return;
    void Promise.all([
      fetch('/api/market').then((r) =>
        r.ok ? (r.json() as Promise<{ entries: MarketEntry[] }>) : { entries: [] },
      ),
      fetch(`/api/market/${at.id}`).then((r) => (r.ok ? (r.json() as Promise<MarketEntry>) : null)),
    ]).then(async ([listing, found]) => {
      const entry = found && found.kind === at.kind ? found : null;
      const readme =
        entry && 'readme' in entry
          ? await fetch(entry.readme).then((r) => (r.ok ? r.text() : ''))
          : '';
      setData(entry ? { entries: listing.entries, entry, readme } : { entries: listing.entries });
    });
  }, [data, at.kind, at.id]);
  return (
    <section className="site-wrap site-store site-store-entry">
      <div id="market-slot">
        {data?.entry && (
          <MarketDetail
            entry={data.entry}
            entries={data.entries}
            install={<MarketOpenInClient id={data.entry.id} />}
            readme={data.readme}
            hrefOf={entryHref}
          />
        )}
        {data && !data.entry && (
          <NotFound
            what={`${at.kind} named ${at.id}`}
            back={{
              href: browsePath({ kind: at.kind, category: null, sort: 'name' }),
              label: `Back to the ${KINDS[at.kind]}`,
            }}
          />
        )}
      </div>
    </section>
  );
}
