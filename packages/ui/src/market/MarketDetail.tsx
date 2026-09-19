import type { ReactNode } from 'react';
import { CATEGORIES, PAYMENT_LABELS, type MarketEntry } from '@hearthscale/contract';
import { DocsMarkdown } from '../docs/DocsMarkdown.js';
import { Link, kindLabel, type MarketLinking } from './MarketBrowse.js';
import { MarketMark } from './MarketMark.js';
import { absoluteReadme, factLabel, factValue } from './facts.js';

/**
 * One entry's page: the header block with the logo, the name, the
 * publisher, the version, the categories, the payment kind and the install
 * control the host fills; the screenshot strip; the README; what it asks
 * for; the provenance line and the safety line; and the publisher's other
 * entries. The README is read by the host, which alone knows how to fetch.
 * @category Market
 */
export function MarketDetail({
  entry,
  install,
  readme,
  others,
  hrefOf,
  onOpen,
  onExternal,
}: {
  entry: MarketEntry;
  /** The host's install control, drawn in the header. */
  install: ReactNode;
  /** The README's Markdown, null while it is being read or has none. */
  readme: string | null;
  /** The publisher's other listed entries. */
  others: MarketEntry[];
  /** Where a link off the page goes: a host with no tabs hands it out. */
  onExternal?: ((href: string) => void) | undefined;
} & MarketLinking) {
  const packaged = 'facts' in entry;
  const dated = 'publishedAt' in entry;
  const linking = (hrefOf ? { hrefOf } : { onOpen }) as MarketLinking;
  return (
    <div className="hs-market hs-market-detail">
      <div className="hs-market-head">
        <MarketMark entry={entry} size={96} />
        <div className="hs-market-head-text">
          <h1>{entry.name}</h1>
          <p className="hs-market-head-line">
            <span>{kindLabel(entry.kind)}</span>
            <span>by {entry.source.publisher}</span>
            {'version' in entry && <span>{entry.version}</span>}
            {'payment' in entry && <span>{PAYMENT_LABELS[entry.payment]}</span>}
          </p>
          <p className="hs-market-head-description">{entry.description}</p>
          {'categories' in entry && entry.categories.length > 0 && (
            <p className="hs-market-head-categories">
              {entry.categories.map((c) => (
                <span key={c} className="hs-market-tag">
                  {CATEGORIES[c]}
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="hs-market-head-install">{install}</div>
      </div>

      {'screenshots' in entry && entry.screenshots.length > 0 && (
        <div className="hs-market-shots">
          {entry.screenshots.map((src) => (
            <img key={src} src={src} alt="" loading="lazy" />
          ))}
        </div>
      )}

      <div className="hs-market-body">
        <div className="hs-market-readme hs-docs-prose">
          {readme !== null && 'readme' in entry ? (
            <DocsMarkdown
              source={absoluteReadme(readme, entry.readme)}
              {...(onExternal && { onNavigate: onExternal, onExternal })}
            />
          ) : null}
        </div>
        <aside className="hs-market-aside">
          {packaged && (
            <section>
              <h2>What it asks for</h2>
              {entry.facts.length === 0 ? (
                <p>Nothing beyond its own folder.</p>
              ) : (
                <dl>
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
          {entry.kind === 'connector' && (
            <section>
              <h2>The server</h2>
              <dl>
                <div>
                  <dt>Transport</dt>
                  <dd>{entry.config.transport.kind}</dd>
                </div>
                <div>
                  <dt>{entry.config.transport.kind === 'http' ? 'URL' : 'Runs'}</dt>
                  <dd>
                    {entry.config.transport.kind === 'http'
                      ? entry.config.transport.url
                      : entry.config.transport.kind === 'stdio'
                        ? `${entry.config.transport.command} ${(entry.config.transport.args ?? []).join(' ')}`.trim()
                        : entry.config.transport.app}
                  </dd>
                </div>
                {entry.config.scope && (
                  <div>
                    <dt>Asks for</dt>
                    <dd>{entry.config.scope}</dd>
                  </div>
                )}
              </dl>
            </section>
          )}
          {entry.kind === 'theme' && (
            <section>
              <h2>Supplies</h2>
              <p>
                {Object.entries(entry.theme)
                  .filter(([, on]) => on)
                  .map(([axis]) => AXIS[axis] ?? axis)
                  .join(', ')}
              </p>
            </section>
          )}
          <section>
            <h2>Provenance</h2>
            <p>
              {entry.kind === 'connector'
                ? `Published by ${entry.source.publisher}.`
                : [
                    `Published by ${entry.source.publisher}`,
                    `github.com/${entry.source.repo}`,
                    entry.license,
                    entry.version,
                    `since ${entry.source.firstPublished.slice(0, 10)}`,
                  ].join(' · ')}
            </p>
            {dated && (
              <p>
                {entry.source.verified
                  ? `Build verified from ${entry.source.verified.repo ?? 'a private repository'} on ${entry.source.verified.at.slice(0, 10)}.`
                  : `Scanned on ${entry.updatedAt.slice(0, 10)}. Nobody has read the source.`}
              </p>
            )}
            {'homepage' in entry && (
              <p>
                <a
                  href={entry.homepage}
                  onClick={(e) => {
                    if (!onExternal) return;
                    e.preventDefault();
                    onExternal(entry.homepage);
                  }}
                >
                  {entry.homepage.replace(/^https?:\/\//, '')}
                </a>
              </p>
            )}
          </section>
        </aside>
      </div>

      {others.length > 0 && (
        <div className="hs-market-others">
          <h2>Also from {entry.source.publisher}</h2>
          <div className="hs-market-grid">
            {others.map((e) => (
              <Link key={e.id} id={e.id} className="hs-market-card" {...linking}>
                <MarketMark entry={e} size={48} />
                <span className="hs-market-card-text">
                  <span className="hs-market-card-title">
                    <strong>{e.name}</strong>
                  </span>
                  <span className="hs-market-card-description">{e.description}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const AXIS: Record<string, string> = {
  shape: 'the shape',
  light: 'a light colourway',
  dark: 'a dark colourway',
  icons: 'an icon set',
  font: 'a font',
};
