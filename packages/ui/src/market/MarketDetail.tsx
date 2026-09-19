import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { CATEGORIES, PAYMENT_LABELS, type MarketEntry } from '@hearthscale/contract';
import { DocsMarkdown } from '../docs/DocsMarkdown.js';
import {
  MarketControls,
  MarketRows,
  hueOf,
  kindLabel,
  measureBar,
  type MarketFilters,
  type MarketLinking,
} from './MarketBrowse.js';
import { MarketMark, hasPicture } from './MarketMark.js';
import { absoluteReadme, factLabel, factValue } from './facts.js';

/**
 * One entry's page: a banner under the store's bar with the entry's own
 * picture blurred large behind its name, a strip of facts, the screenshots,
 * the README, what it asks for, an information table, and the rows of the
 * publisher's other entries and of entries like it. The install control
 * is the host's, and the README is read by the host, which alone knows
 * how to fetch.
 * @category Market
 */
export function MarketDetail({
  entry,
  entries,
  install,
  readme,
  status,
  bar,
  onFilters,
  onStuck,
  hrefOf,
  onOpen,
  onExternal,
}: {
  entry: MarketEntry;
  /** The whole catalogue, for the rows under the page. */
  entries: MarketEntry[];
  /** The host's install control, drawn in the banner. */
  install: ReactNode;
  /** The README's Markdown, null while it is being read or has none. */
  readme: string | null;
  /** A word beside an entry in the rows: "Installed", or nothing. */
  status?: (entry: MarketEntry) => ReactNode;
  /** Whether the page draws the store's controls in a bar at its top, or
   *  the host draws them in a bar of its own. */
  bar: 'sticky' | 'host';
  /** Where the bar's controls lead: the browse screen with these filters. */
  onFilters?: (filters: MarketFilters) => void;
  /** Told that the bar stands at the top of the scroll for as long as the
   *  page is on screen, for a host whose own bar sits there. */
  onStuck?: (stuck: boolean) => void;
  /** Where a link off the page goes: a host with no tabs hands it out. */
  onExternal?: ((href: string) => void) | undefined;
} & MarketLinking) {
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = barRef.current;
    if (!element) return;
    onStuck?.(true);
    const stop = measureBar(element);
    return () => {
      stop();
      onStuck?.(false);
    };
  }, [onStuck]);

  const linking = (hrefOf ? { hrefOf } : { onOpen }) as MarketLinking;
  const packaged = 'facts' in entry;
  const dated = 'publishedAt' in entry;
  const pictured = hasPicture(entry);
  const others = entries.filter(
    (e) => e.id !== entry.id && e.source.publisher === entry.source.publisher,
  );
  const alike = entries
    .filter((e) => e.kind === entry.kind && e.source.publisher !== entry.source.publisher)
    .sort((a, b) => shared(b, entry) - shared(a, entry))
    .slice(0, 6);
  const facts = strip(entry);
  const info = information(entry);

  return (
    <div className="hs-market hs-market-detail">
      {bar === 'sticky' && (
        <div ref={barRef} className="hs-market-bar">
          <MarketControls
            entries={entries}
            filters={{ kind: 'all', category: null, sort: 'name' }}
            onFilters={onFilters ?? (() => {})}
            page="entry"
            {...linking}
          />
        </div>
      )}

      <div
        className="hs-market-banner"
        data-plate={pictured ? undefined : 'true'}
        style={pictured ? undefined : ({ '--hue': hueOf(entry.id) } as CSSProperties)}
      >
        <div className="hs-market-banner-art" aria-hidden>
          {pictured && <MarketMark entry={entry} size={960} />}
        </div>
        <div className="hs-market-banner-body">
          <MarketMark entry={entry} size={128} />
          <div className="hs-market-banner-text">
            <h1>{entry.name}</h1>
            <p className="hs-market-banner-line">{entry.description}</p>
            <p className="hs-market-banner-who">
              {kindLabel(entry.kind)} by {entry.source.publisher}
            </p>
            <div className="hs-market-banner-install">{install}</div>
          </div>
        </div>
      </div>

      <div className="hs-market-strip">
        {facts.map((f) => (
          <div key={f.label} className="hs-market-strip-item">
            <strong>{f.value}</strong>
            <span>{f.label}</span>
          </div>
        ))}
      </div>

      {'screenshots' in entry && entry.screenshots.length > 0 && (
        <div className="hs-market-shots">
          {entry.screenshots.map((src) => (
            <img key={src} src={src} alt="" loading="lazy" />
          ))}
        </div>
      )}

      {readme !== null && 'readme' in entry && readme !== '' && (
        <section className="hs-market-part">
          <h2>About</h2>
          <div className="hs-market-readme">
            <DocsMarkdown
              source={absoluteReadme(readme, entry.readme)}
              {...(onExternal && { onNavigate: onExternal, onExternal })}
            />
          </div>
        </section>
      )}

      {packaged && (
        <section className="hs-market-part">
          <h2>What it asks for</h2>
          {entry.facts.length === 0 ? (
            <p className="hs-market-note">Nothing beyond its own folder.</p>
          ) : (
            <dl className="hs-market-asks">
              {entry.facts.map((fact) => (
                <div key={fact}>
                  <dt>{factLabel(fact)}</dt>
                  <dd>{factValue(fact)}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}

      <section className="hs-market-part">
        <h2>Information</h2>
        <dl className="hs-market-info">
          {info.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>
                {row.href ? (
                  <a
                    href={row.href}
                    onClick={(e) => {
                      if (!onExternal) return;
                      e.preventDefault();
                      onExternal(row.href!);
                    }}
                  >
                    {row.value}
                  </a>
                ) : (
                  row.value
                )}
              </dd>
            </div>
          ))}
        </dl>
        {dated && (
          <p className="hs-market-note">
            {entry.source.verified
              ? `The build was verified from ${entry.source.verified.repo ?? 'a private repository'} on ${entry.source.verified.at.slice(0, 10)}.`
              : `Scanned on ${entry.updatedAt.slice(0, 10)}. Nobody has read the source.`}
          </p>
        )}
      </section>

      {others.length > 0 && (
        <section className="hs-market-part">
          <h2>Also from {entry.source.publisher}</h2>
          <MarketRows list={others} {...(status && { status })} {...linking} />
        </section>
      )}

      {alike.length > 0 && (
        <section className="hs-market-part">
          <h2>You might also like</h2>
          <MarketRows list={alike} {...(status && { status })} {...linking} />
        </section>
      )}
    </div>
  );
}

/** How many categories two entries share; none where either has none. */
function shared(a: MarketEntry, b: MarketEntry): number {
  if (!('categories' in a) || !('categories' in b)) return 0;
  return a.categories.filter((c) => b.categories.includes(c)).length;
}

/** The facts the strip under the banner carries, each a value over its
 *  label. */
function strip(entry: MarketEntry): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [
    { label: 'Publisher', value: entry.source.publisher },
  ];
  if (entry.kind === 'connector') {
    facts.push({ label: 'Transport', value: entry.config.transport.kind });
    return facts;
  }
  facts.push(
    { label: 'Version', value: entry.version },
    { label: 'Price', value: PAYMENT_LABELS[entry.payment] },
    { label: 'Size', value: measure(entry.bytes) },
    { label: 'Licence', value: entry.license },
  );
  if ('categories' in entry && entry.categories[0]) {
    facts.push({ label: 'Category', value: CATEGORIES[entry.categories[0]] });
  }
  if (entry.kind === 'theme') facts.push({ label: 'Supplies', value: supplies(entry.theme) });
  facts.push(
    entry.source.verified
      ? { label: `Build · ${entry.source.verified.at.slice(0, 10)}`, value: 'Verified' }
      : { label: `Build · ${entry.updatedAt.slice(0, 10)}`, value: 'Scanned' },
  );
  return facts;
}

/** The rows of the information table. */
function information(entry: MarketEntry): { label: string; value: string; href?: string }[] {
  const site = {
    label: 'Website',
    value: entry.homepage.replace(/^https?:\/\//, ''),
    href: entry.homepage,
  };
  if (entry.kind === 'connector') {
    const t = entry.config.transport;
    return [
      { label: 'Publisher', value: entry.source.publisher },
      site,
      { label: 'Transport', value: t.kind },
      t.kind === 'http'
        ? { label: 'URL', value: t.url }
        : t.kind === 'stdio'
          ? { label: 'Runs', value: `${t.command} ${(t.args ?? []).join(' ')}`.trim() }
          : { label: 'App', value: t.app },
      ...(entry.config.scope ? [{ label: 'Asks for', value: entry.config.scope }] : []),
    ];
  }
  return [
    { label: 'Publisher', value: entry.source.publisher },
    {
      label: 'Repository',
      value: `github.com/${entry.source.repo}`,
      href: `https://github.com/${entry.source.repo}`,
    },
    site,
    { label: 'Version', value: entry.version },
    { label: 'Price', value: PAYMENT_LABELS[entry.payment] },
    { label: 'Licence', value: entry.license },
    { label: 'Size', value: measure(entry.bytes) },
    ...('categories' in entry && entry.categories.length > 0
      ? [{ label: 'Categories', value: entry.categories.map((c) => CATEGORIES[c]).join(', ') }]
      : []),
    ...(entry.kind === 'theme' ? [{ label: 'Supplies', value: supplies(entry.theme) }] : []),
    { label: 'First published', value: entry.source.firstPublished.slice(0, 10) },
    { label: 'Updated', value: entry.updatedAt.slice(0, 10) },
  ];
}

/** Bytes at the precision a person reads: whole units below a megabyte,
 *  one decimal above. */
function measure(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The axes a theme supplies, in words. */
function supplies(theme: Record<string, boolean>): string {
  return Object.entries(theme)
    .filter(([, on]) => on)
    .map(([axis]) => AXIS[axis] ?? axis)
    .join(', ');
}

const AXIS: Record<string, string> = {
  shape: 'Shape',
  light: 'Light colours',
  dark: 'Dark colours',
  icons: 'Icons',
  font: 'Font',
};
