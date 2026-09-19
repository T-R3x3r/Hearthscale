import { useEffect, useState } from 'react';
import {
  MarketBrowse,
  MarketDetail,
  MarketOpenInClient,
  browsePath,
  entryHref,
  filtersAt,
  type MarketFilters,
} from '@hearthscale/ui';
import type { MarketEntry } from '@hearthscale/contract';

/**
 * The Marketplace on the site: the browse screen at `/marketplace` and one
 * entry's page at `/marketplace/<id>`, drawn with the store components both
 * hosts share. The built page is a frame the api fills on every request
 * with the same components rendered from the live catalogue, and hands the
 * rows over in a data script this file reads to hydrate; the dev server,
 * which has no api behind the page, reads the catalogue itself.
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

export function Marketplace({ path }: { path: string }) {
  const [data, setData] = useState<MarketData | null>(injected);
  const [filters, setFilters] = useState<MarketFilters>(() =>
    filtersAt(path, typeof location === 'undefined' ? '' : location.search),
  );
  useEffect(() => {
    if (data) return;
    void fetch('/api/market')
      .then((r) => r.json())
      .then((listing: { entries: MarketEntry[] }) => setData({ entries: listing.entries }));
  }, [data]);
  const change = (next: MarketFilters) => {
    setFilters(next);
    history.replaceState(null, '', browsePath(next));
  };
  return (
    <section className="site-wrap site-store">
      <h1 className="site-h2">Marketplace</h1>
      <p className="site-tier-lead">
        Apps, plugins, connectors and themes for Hearthscale, each from its publisher's own
        repository. Install from here, or from the client.
      </p>
      <div id="market-slot">
        {data && (
          <MarketBrowse
            entries={data.entries}
            filters={filters}
            onFilters={change}
            hrefOf={entryHref}
          />
        )}
      </div>
    </section>
  );
}

export function MarketplaceEntry({ path }: { path: string }) {
  const id = path.replace(/^\/marketplace\//, '').replace(/\/+$/, '');
  const [data, setData] = useState<MarketData | null>(injected);
  useEffect(() => {
    if (data) return;
    void Promise.all([
      fetch('/api/market').then((r) => r.json() as Promise<{ entries: MarketEntry[] }>),
      fetch(`/api/market/${id}`).then((r) => (r.ok ? (r.json() as Promise<MarketEntry>) : null)),
    ]).then(async ([listing, entry]) => {
      const readme =
        entry && 'readme' in entry
          ? await fetch(entry.readme).then((r) => (r.ok ? r.text() : ''))
          : '';
      setData(entry ? { entries: listing.entries, entry, readme } : { entries: listing.entries });
    });
  }, [data, id]);
  return (
    <section className="site-wrap site-store">
      <a href="/marketplace" className="site-more">
        Marketplace
      </a>
      <div id="market-slot">
        {data?.entry && (
          <MarketDetail
            entry={data.entry}
            install={<MarketOpenInClient id={data.entry.id} />}
            readme={data.readme}
            others={data.entries.filter(
              (e) => e.id !== data.entry.id && e.source.publisher === data.entry.source.publisher,
            )}
            hrefOf={entryHref}
          />
        )}
        {data && !data.entry && <p className="site-tier-lead">There is no entry named {id}.</p>}
      </div>
    </section>
  );
}
