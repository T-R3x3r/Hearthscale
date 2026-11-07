import { useRef, type CSSProperties, type ReactNode } from 'react';
import {
  CATEGORIES,
  PAYMENT_LABELS,
  recommendsOf,
  type MarketEntry,
  type ThemeAxes,
} from '@hearthscale/contract';
import { sizeWords } from '../chat/tool-words.js';
import { DocsMarkdown } from '../docs/DocsMarkdown.js';
import { HelpTip } from '../settings.js';
import { ChevronDownGlyph, RatedGlyph, ScanGlyph, VerifiedGlyph } from '../shell-icons.js';
import { MarketRows, Link, kindLabel, listingKind, type MarketLinking } from './MarketBrowse.js';
import { MarketMark } from './MarketMark.js';
import { MarketShots } from './MarketShots.js';
import { useEdges } from './edges.js';
import { absoluteReadme, factLines } from './facts.js';
import { usePalette, type Palette } from './palette.js';

/**
 * One entry's page: a banner in the colours of the entry's own picture
 * behind its name, a strip of facts, the screenshots, the sample prompts
 * of a package that names some, the README beside what installs with the
 * entry, its access and requirements, an information table, the reader's
 * rating where the host offers one, the versions, and the rows of the
 * publisher's other entries and of entries like it. The install and
 * rating controls are the host's, and the README is read by the host,
 * which alone knows how to fetch.
 * @category Market
 */
export function MarketDetail({
  entry,
  entries,
  install,
  rate,
  readme,
  status,
  versions,
  keysOf,
  hrefOf,
  onOpen,
  onExternal,
}: {
  entry: MarketEntry;
  /** The whole catalogue, for the rows under the page. */
  entries: MarketEntry[];
  /** The host's install control, drawn in the banner. */
  install: ReactNode;
  /** The host's rating control, drawn under the information; absent
   *  where the host takes no ratings. */
  rate?: ReactNode;
  /** The README's Markdown, null while it is being read or has none. */
  readme: string | null;
  /** A word beside an entry in the rows: "Installed", or nothing. */
  status?: (entry: MarketEntry) => ReactNode;
  /** The versions the registry listed, newest first, each with the day;
   *  absent where the host does not read them. */
  versions?: { version: string; at: string }[];
  /** The keys of a hotkey in the words of the reader's system, where the
   *  host knows it. */
  keysOf: (keys: string) => string;
  /** Where a link off the page goes: a host with no tabs hands it out. */
  onExternal?: ((href: string) => void) | undefined;
} & MarketLinking) {
  const linking = (hrefOf ? { hrefOf } : { onOpen }) as MarketLinking;
  const asks =
    'facts' in entry
      ? factLines(entry, (id) => entries.find((e) => e.id === id)?.name ?? id, keysOf)
      : null;
  // The banner's colours are the picture's own; a picture without colour
  // gets a grey wash at its own lightness.
  const palette = usePalette(entry);
  const blobs = palette === null ? null : blobsOf(entry.id, palette);
  const recommended = recommendsOf(entry).map((id) => entries.find((e) => e.id === id) ?? id);
  const others = entries.filter(
    (e) => e.id !== entry.id && e.source.publisher === entry.source.publisher,
  );
  const alike = entries
    .filter(
      (e) =>
        listingKind(e.kind) === listingKind(entry.kind) &&
        e.source.publisher !== entry.source.publisher,
    )
    .sort((a, b) => shared(b, entry) - shared(a, entry))
    .slice(0, 6);
  const facts = strip(entry);
  const info = information(entry);

  return (
    <div className="hs-market hs-market-detail">
      <div className="hs-market-banner" style={blobs === null ? undefined : blobs}>
        <div className="hs-market-banner-art" data-shown={blobs === null ? undefined : 'true'} />
        <div className="hs-market-banner-body">
          <MarketMark entry={entry} size={128} />
          <div className="hs-market-banner-text">
            <h1>{entry.name}</h1>
            <p className="hs-market-banner-line">{entry.description}</p>
            <p className="hs-market-banner-who">
              {kindLabel(entry.kind)} by {entry.source.publisher}
            </p>
          </div>
          <div className="hs-market-banner-install">{install}</div>
        </div>
      </div>

      <Strip facts={facts} />

      {entry.screenshots.length > 0 && <MarketShots shots={entry.screenshots} name={entry.name} />}

      {entry.kind !== 'theme' && entry.examples && (
        <section className="hs-market-part">
          <h2>Try asking</h2>
          <ul className="hs-market-examples">
            {entry.examples.map((prompt, i) => (
              <li key={i}>{prompt}</li>
            ))}
          </ul>
        </section>
      )}

      {readme !== null && readme !== '' && (
        <section className="hs-market-part hs-market-about">
          <div className="hs-market-readme">
            <h2>About</h2>
            <DocsMarkdown
              source={absoluteReadme(readme, entry.readme)}
              {...(onExternal && { onNavigate: onExternal, onExternal })}
            />
          </div>
          {recommended.length > 0 && (
            <aside className="hs-market-recommended">
              <h2>Also installed</h2>
              <p className="hs-market-note">
                {entry.name} also installs these {companionsWord(recommended)}. You can choose which
                of them not to install. Without them, {entry.name} has limited capability.
              </p>
              {recommended.map((rec) =>
                typeof rec === 'string' ? (
                  <span key={rec} className="hs-market-recommended-row">
                    <span
                      className="hs-market-logo"
                      style={{ width: 'calc(var(--space) * 9)', height: 'calc(var(--space) * 9)' }}
                    />
                    <span className="hs-market-recommended-text">
                      <strong>{rec}</strong>
                      <span>Not in the catalogue</span>
                    </span>
                  </span>
                ) : (
                  <Link key={rec.id} entry={rec} className="hs-market-recommended-row" {...linking}>
                    <MarketMark entry={rec} size={36} />
                    <span className="hs-market-recommended-text">
                      <strong>{rec.name}</strong>
                      <span>
                        {kindLabel(rec.kind)} by {rec.source.publisher}
                      </span>
                    </span>
                  </Link>
                ),
              )}
            </aside>
          )}
        </section>
      )}

      {asks && (
        <section className="hs-market-part">
          <h2>Access and requirements</h2>
          {asks.length === 0 ? (
            <p className="hs-market-note">
              This package needs no access outside the package folder.
            </p>
          ) : (
            <ul className="hs-market-asks">
              {asks.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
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
        <p className="hs-market-note">
          {entry.source.verified
            ? `The build was verified from ${entry.source.verified.repo ?? 'a private repository'} on ${entry.source.verified.at.slice(0, 10)}.`
            : `The release was scanned automatically on ${entry.updatedAt.slice(0, 10)}.`}
        </p>
      </section>

      {rate && (
        <section className="hs-market-part">
          <h2>Your rating</h2>
          {rate}
        </section>
      )}

      {versions && versions.length > 0 && (
        <section className="hs-market-part">
          <h2>Version history</h2>
          <dl className="hs-market-versions">
            {versions.map((v) => (
              <div key={v.version}>
                <dt>{v.version}</dt>
                <dd>{v.at.slice(0, 10)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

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

/** The strip of facts under the banner. It never scrolls under the
 *  pointer: where the tiles outgrow the width, an arrow at the end shifts
 *  the hidden ones into view, and one at the start shifts them back. */
function Strip({ facts }: { facts: StripFact[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const edges = useEdges(strip, facts.length);
  const shift = (direction: -1 | 1) => {
    const element = strip.current!;
    element.scrollBy({ left: direction * element.clientWidth * 0.8, behavior: 'smooth' });
  };
  return (
    <div className="hs-market-strip-wrap">
      <div ref={strip} className="hs-market-strip">
        {facts.map((f) => (
          <div key={f.label} className="hs-market-strip-item">
            <strong>
              {f.icon}
              {f.value}
              {f.hint && <HelpTip text={f.hint} />}
            </strong>
            <span>{f.label}</span>
          </div>
        ))}
      </div>
      {!edges.start && (
        <button
          type="button"
          className="hs-market-strip-arrow"
          data-side="start"
          aria-label="Earlier facts"
          onClick={() => shift(-1)}
        >
          <ChevronDownGlyph size={16} />
        </button>
      )}
      {!edges.end && (
        <button
          type="button"
          className="hs-market-strip-arrow"
          data-side="end"
          aria-label="More facts"
          onClick={() => shift(1)}
        >
          <ChevronDownGlyph size={16} />
        </button>
      )}
    </div>
  );
}

/** The blobs of the banner's wash, as the custom properties the
 *  stylesheet draws them from. Each colour's blob stands at an angle
 *  about the column that its hue and the entry's id set, so two entries
 *  never wear the same arrangement; it carries the colour's own lightness
 *  and chroma, is as strong as the colour's share, and as wide and tall
 *  as the colour spreads in the picture. A picture with fewer than four
 *  colours gets the last one again, a little lighter and a little darker
 *  and turned a few degrees; a picture with none gets grey at its own
 *  lightness. */
function blobsOf(id: string, palette: Palette): CSSProperties {
  const four = [...palette.swatches];
  if (four.length === 0) {
    four.push({
      hue: 0,
      lightness: palette.lightness,
      chroma: 0,
      share: 1,
      x: 0.5,
      y: 0.5,
      spreadX: 0.5,
      spreadY: 0.5,
    });
  }
  while (four.length < 4) {
    const last = four[four.length - 1]!;
    const deeper = four.length % 2 === 1;
    four.push({
      ...last,
      hue: (last.hue + (deeper ? 350 : 14)) % 360,
      lightness: Math.min(1, Math.max(0, last.lightness + (deeper ? -0.18 : 0.12))),
      chroma: last.chroma * (deeper ? 1.1 : 0.7),
      share: last.share * 0.55,
    });
  }
  let seed = 0;
  for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) % 360;
  const vars: Record<string, string | number> = {};
  four.forEach((s, i) => {
    const n = i + 1;
    const angle = ((s.hue + seed + i * 97) % 360) * (Math.PI / 180);
    const reach = 200 + Math.min(1, s.share) * 220;
    vars[`--b${n}-h`] = s.hue;
    vars[`--b${n}-l`] = s.lightness.toFixed(3);
    vars[`--b${n}-c`] = s.chroma.toFixed(3);
    vars[`--b${n}-x`] = `${Math.round(Math.cos(angle) * reach)}px`;
    vars[`--b${n}-y`] = `${Math.round(12 + ((Math.sin(angle) + 1) / 2) * 64)}%`;
    vars[`--b${n}-w`] =
      `${Math.round(360 + s.share * 300 + s.spreadX * 260 + Math.abs(Math.cos(angle)) * 200)}px`;
    vars[`--b${n}-t`] =
      `${Math.round(220 + s.share * 160 + s.spreadY * 200 + Math.abs(Math.sin(angle)) * 180)}px`;
    vars[`--b${n}-a`] = `${Math.round(36 + s.share * 46)}%`;
  });
  return vars as CSSProperties;
}

/** How many categories two entries share; none where either has none. */
function shared(a: MarketEntry, b: MarketEntry): number {
  if (!('categories' in a) || !('categories' in b)) return 0;
  return a.categories.filter((c) => b.categories.includes(c)).length;
}

/** One tile of the strip under the banner: a value over its label, with
 *  a mark before the value and an explanation behind a question mark
 *  where the value alone does not say enough. */
interface StripFact {
  label: string;
  value: string;
  icon?: ReactNode;
  hint?: string;
}

const SCANNED =
  'This release was checked automatically: the files in the package, the code it imports, and the servers it connects to. The package matches the listing and contains no hidden code. The check does not assess what the code does.';
const VERIFIED =
  'GitHub built this release from its source code and produced identical files, so the package contains only the code the publisher committed. This is a higher level of assurance than the automatic check alone.';

/** The word for what an entry installs with: apps or connectors where all
 *  of it is one of them, packages otherwise. An id the catalogue does not
 *  list is of no known kind. @category Market */
export function companionsWord(companions: (MarketEntry | string)[]): string {
  const kinds = new Set(
    companions.map((c) => (typeof c === 'string' ? null : listingKind(c.kind))),
  );
  if (kinds.size === 1 && kinds.has('app')) return 'apps';
  if (kinds.size === 1 && kinds.has('connector')) return 'connectors';
  return 'packages';
}

/** The facts the strip under the banner carries. */
function strip(entry: MarketEntry): StripFact[] {
  const facts: StripFact[] = [{ label: 'Publisher', value: entry.source.publisher }];
  facts.push(
    { label: 'Version', value: entry.version },
    { label: 'Price', value: PAYMENT_LABELS[entry.payment] },
    { label: 'Size', value: sizeWords(entry.bytes) },
    { label: 'Licence', value: entry.license },
  );
  if (entry.kind !== 'theme' && entry.categories[0]) {
    facts.push({ label: 'Category', value: CATEGORIES[entry.categories[0]] });
  }
  if (entry.kind === 'theme') facts.push({ label: 'Supplies', value: supplies(entry.theme) });
  if (entry.rating) {
    facts.push({
      label: ratingsWord(entry.rating.count),
      value: entry.rating.average.toFixed(1),
      icon: <RatedGlyph size={16} />,
    });
  }
  facts.push({ label: 'Downloads', value: COUNT.format(entry.downloads) });
  facts.push(
    entry.source.verified
      ? {
          label: `Build of ${entry.source.verified.at.slice(0, 10)}`,
          value: 'Verified',
          icon: <VerifiedGlyph size={16} />,
          hint: VERIFIED,
        }
      : {
          label: `Build of ${entry.updatedAt.slice(0, 10)}`,
          value: 'Scanned',
          icon: <ScanGlyph size={16} />,
          hint: SCANNED,
        },
  );
  return facts;
}

/** The rows of the information table. */
export function information(entry: MarketEntry): { label: string; value: string; href?: string }[] {
  const site = {
    label: 'Website',
    value: entry.homepage.replace(/^https?:\/\//, ''),
    href: entry.homepage,
  };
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
    { label: 'Size', value: sizeWords(entry.bytes) },
    ...(entry.kind !== 'theme' && entry.categories.length > 0
      ? [{ label: 'Categories', value: entry.categories.map((c) => CATEGORIES[c]).join(', ') }]
      : []),
    ...(entry.kind === 'theme' ? [{ label: 'Supplies', value: supplies(entry.theme) }] : []),
    ...(entry.rating
      ? [
          {
            label: 'Rating',
            value: `${entry.rating.average.toFixed(1)} of 5, from ${ratingsWord(entry.rating.count)}`,
          },
        ]
      : []),
    { label: 'Downloads', value: COUNT.format(entry.downloads) },
    { label: 'First published', value: entry.source.firstPublished.slice(0, 10) },
    { label: 'Updated', value: entry.updatedAt.slice(0, 10) },
  ];
}

/** A count as the page writes it, the same on the server and in any
 *  browser. */
const COUNT = new Intl.NumberFormat('en');

/** A number of ratings in words. */
function ratingsWord(count: number): string {
  return `${COUNT.format(count)} ${count === 1 ? 'rating' : 'ratings'}`;
}

/** The axes a theme supplies, in words. */
function supplies(theme: ThemeAxes): string {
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
