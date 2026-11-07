import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Router, type Request, type Response } from 'express';
import {
  KIND_SEGMENTS,
  MARKET_KINDS,
  MarketBrowse,
  MarketDetail,
  MarketOpenInClient,
  MarketRate,
  entryAt,
  entryHref,
  entryInformation,
  factLines,
  filtersAt,
  hotkeyWords,
  kindLabel,
  listingKind,
  renderToString,
} from '@hearthscale/ui/server';
import { PAYMENT_LABELS, perScheme, recommendsOf, type MarketEntry } from '@hearthscale/contract';
import { listedEntries, listedEntry, listedVersions } from './market.js';
import { ORIGIN, pageLinks, prefersMarkdown } from './site.js';

/**
 * The Marketplace's pages on the site, rendered on every request from the
 * live catalogue into the frame the site build wrote: the head, the rows
 * handed over for hydration, and the structured data. Every page has a
 * Markdown twin at its address with `.md` appended, which a reader that
 * ranks Markdown ahead of HTML is given at the address itself; the sitemap
 * and `llms.txt` name every page.
 */

const SLOT = '<div id="market-slot"></div>';

/** A README, kept for ten minutes so a page paints without a read per
 *  request. One that takes longer than ten seconds or weighs more than a
 *  megabyte is left out of the page. */
const readmes = new Map<string, { text: string; at: number }>();
const README_TTL = 10 * 60 * 1000;
const README_BYTES = 1024 * 1024;

async function readme(url: string): Promise<string> {
  const now = Date.now();
  const held = readmes.get(url);
  if (held && now - held.at < README_TTL) return held.text;
  for (const [key, value] of readmes) if (now - value.at >= README_TTL) readmes.delete(key);
  const text = await readCapped(url).catch(() => '');
  readmes.set(url, { text, at: now });
  return text;
}

/** The text at an address, or `` when it does not answer, answers an
 *  error or passes `README_BYTES`. */
async function readCapped(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok || !response.body) return '';
  const chunks: Uint8Array[] = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > README_BYTES) {
      await response.body.cancel();
      return '';
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** JSON that cannot end the script element it sits in. */
const jsonForHtml = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

/** The frame with its head written for one page and its slot filled. */
function fill(
  frame: string,
  page: { title: string; description: string; path: string; image?: string },
  slot: string,
  data: unknown,
  structured: unknown,
): string {
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const url = `${ORIGIN}${page.path}`;
  let doc = frame;
  // Replacement text is publisher-written, so every replace takes a function
  // to keep `$` sequences in it literal.
  const attr = (pattern: RegExp, value: string) => {
    doc = doc.replace(pattern, (_match, open: string, close: string) => `${open}${value}${close}`);
  };
  doc = doc.replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`);
  attr(/(<meta\s+name="description"\s+content=")[^"]*(")/, description);
  attr(/(<link rel="canonical" href=")[^"]*(")/, url);
  attr(/(<link rel="alternate" type="text\/markdown" href=")[^"]*(")/, `${url}.md`);
  attr(/(<meta property="og:url" content=")[^"]*(")/, url);
  attr(/(<meta property="og:title" content=")[^"]*(")/, title);
  attr(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, description);
  attr(/(<meta name="twitter:title" content=")[^"]*(")/, title);
  attr(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, description);
  if (structured) {
    doc = doc.replace(
      '</head>',
      () => `<script type="application/ld+json">${jsonForHtml(structured)}</script></head>`,
    );
  }
  if (page.image) {
    const image = escapeHtml(page.image);
    attr(/(<meta property="og:image" content=")[^"]*(")/, image);
    doc = doc.replace(/\s*<meta property="og:image:(width|height|alt)"[^>]*\/>/g, '');
    attr(/(<meta name="twitter:image" content=")[^"]*(")/, image);
  }
  const json = jsonForHtml(data);
  return doc
    .replace(SLOT, () => `<div id="market-slot">${slot}</div>`)
    .replace(
      '</body>',
      () => `<script id="market-data" type="application/json">${json}</script></body>`,
    );
}

/** The router over the built site's two frames. */
export function marketSiteRouter(dist: string): Router {
  const frames = {
    browse: readFileSync(join(dist, 'marketplace.html'), 'utf8'),
    entry: readFileSync(join(dist, 'marketplace-entry.html'), 'utf8'),
  };
  for (const [name, frame] of Object.entries(frames)) {
    if (!frame.includes(SLOT)) throw new Error(`the ${name} frame has no market slot`);
  }
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  const llms = readFileSync(join(dist, 'llms.txt'), 'utf8');
  const router = Router({ strict: true });

  const browse = async (req: Request, res: Response) => {
    const entries = await listedEntries();
    const path = req.path.replace(/\.md$/, '');
    const filters = filtersAt(
      path,
      req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '',
    );
    const kind = MARKET_KINDS.find((k) => k.id === filters.kind)!;
    const title =
      kind.id === 'all' ? 'Marketplace - Hearthscale' : `${kind.label} - Hearthscale Marketplace`;
    const description =
      'Apps, connectors and themes for Hearthscale, each from the publisher’s own repository.';
    res.setHeader('Vary', 'Accept');
    if (req.path.endsWith('.md') || prefersMarkdown(req.get('accept'))) {
      res.type('text/markdown');
      res.send(browseMarkdown(entries, filters.kind, { title, description, path }));
      return;
    }
    const slot = renderToString(
      <MarketBrowse
        entries={entries}
        filters={filters}
        onFilters={() => {}}
        hrefOf={entryHref}
        bar="sticky"
      />,
    );
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Link', pageLinks(`${ORIGIN}${path}.md`));
    res.type('html');
    const listed =
      filters.kind === 'all'
        ? entries
        : entries.filter((e) => listingKind(e.kind) === filters.kind);
    res.send(
      fill(
        frames.browse,
        { title, description, path },
        slot,
        { entries },
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: title,
          description,
          url: `${ORIGIN}${path}`,
          isPartOf: { '@id': `${ORIGIN}/#website` },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: listed.length,
            itemListElement: listed.map((e, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              url: `${ORIGIN}${entryHref(e)}`,
              name: e.name,
            })),
          },
        },
      ),
    );
  };

  const browsePaths = ['/marketplace', ...KIND_SEGMENTS.map((k) => `/marketplace/${k}`)];
  router.get([...browsePaths, ...browsePaths.map((p) => `${p}.md`)], browse);
  router.get(/^\/marketplace\/(.+?)(\/|\.html)$/, (req, res) =>
    res.redirect(301, `/marketplace/${req.params[0]}`),
  );
  router.get('/marketplace/', (_req, res) => res.redirect(301, '/marketplace'));
  router.get('/marketplace.html', (_req, res) => res.redirect(301, '/marketplace'));

  router.get('/marketplace/:kind/:id', async (req, res, next) => {
    const wantsMarkdown = req.path.endsWith('.md');
    const at = entryAt(req.path.replace(/\.md$/, ''));
    if (!at) return next();
    const entry = await listedEntry(at.id);
    if (!entry || listingKind(entry.kind) !== at.kind) return next();
    const [entries, text, versions] = await Promise.all([
      listedEntries(),
      readme(entry.readme),
      listedVersions(entry.id),
    ]);
    res.setHeader('Vary', 'Accept');
    if (wantsMarkdown || prefersMarkdown(req.get('accept'))) {
      res.type('text/markdown');
      return res.send(entryMarkdown(entry, text, entries, versions));
    }
    const slot = renderToString(
      <MarketDetail
        entry={entry}
        entries={entries}
        install={<MarketOpenInClient id={entry.id} />}
        rate={<MarketRate id={entry.id} returnTo={entryHref(entry)} onRated={() => {}} />}
        readme={text}
        versions={versions}
        keysOf={hotkeyWords}
        hrefOf={entryHref}
      />,
    );
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Link', pageLinks(`${ORIGIN}${entryHref(entry)}.md`));
    res.type('html');
    return res.send(
      fill(
        frames.entry,
        {
          title: `${entry.name} - Hearthscale Marketplace`,
          description: entry.description,
          path: entryHref(entry),
          ...(entry.screenshots[0] && { image: entry.screenshots[0] }),
        },
        slot,
        { entries, entry, readme: text, versions },
        [breadcrumbs(entry), structured(entry)],
      ),
    );
  });

  // llms.txt as the build wrote it, with the store's pages appended.
  router.get('/llms.txt', async (_req, res) => {
    const entries = await listedEntries();
    const kinds = MARKET_KINDS.slice(1)
      .map(
        (k) =>
          `- [${k.label} - Hearthscale Marketplace](${ORIGIN}/marketplace/${k.id}s): ${k.lead}`,
      )
      .join('\n');
    const rows = entries
      .map((e) => `- [${e.name}](${ORIGIN}${entryHref(e)}): ${e.description}`)
      .join('\n');
    res.type('text/plain');
    res.send(
      `${llms.trimEnd()}\n\n## API\n\n- [OpenAPI description](${ORIGIN}/openapi.json): the public catalogue routes, \`GET /api/market\`, \`GET /api/market/{id}\` and \`GET /api/market/{id}/versions\`.\n- [API catalog](${ORIGIN}/.well-known/api-catalog): the same api as an RFC 9727 linkset.\n\n## Marketplace\n\nEvery page below is also plain Markdown at its address with \`.md\` appended.\n\n- [Marketplace - Hearthscale](${ORIGIN}/marketplace): Apps, connectors and themes for Hearthscale.\n${kinds}\n\n### Entries\n\n${rows}\n`,
    );
  });

  // The sitemap the build wrote, with every page of the store appended,
  // each dated the day the newest entry it lists was updated.
  router.get('/sitemap.xml', async (_req, res) => {
    const entries = await listedEntries();
    const url = (path: string, listed: MarketEntry[]) => {
      const newest = listed.reduce((at, e) => (e.updatedAt > at ? e.updatedAt : at), '');
      const lastmod = newest && `<lastmod>${newest.slice(0, 10)}</lastmod>`;
      return `<url><loc>${ORIGIN}${path}</loc>${lastmod}</url>`;
    };
    const urls = [
      url('/marketplace', entries),
      ...KIND_SEGMENTS.map((k) =>
        url(
          `/marketplace/${k}`,
          entries.filter((e) => entryHref(e).startsWith(`/marketplace/${k}/`)),
        ),
      ),
      ...entries.map((e) => url(entryHref(e), [e])),
    ].join('\n  ');
    res.type('application/xml');
    res.send(sitemap.replace('</urlset>', `  ${urls}\n</urlset>`));
  });

  return router;
}

/** The way to an entry's page, as schema.org sees it. */
function breadcrumbs(entry: MarketEntry): unknown {
  const kind = MARKET_KINDS.find((k) => k.id === listingKind(entry.kind))!;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Marketplace', item: `${ORIGIN}/marketplace` },
      {
        '@type': 'ListItem',
        position: 2,
        name: kind.label,
        item: `${ORIGIN}/marketplace/${kind.id}s`,
      },
      { '@type': 'ListItem', position: 3, name: entry.name, item: `${ORIGIN}${entryHref(entry)}` },
    ],
  };
}

/** The front matter that opens every Markdown page of the store: its
 *  title, description, address and the day it last changed. */
function frontMatter(page: {
  title: string;
  description: string;
  path: string;
  updatedAt: string;
}): string[] {
  return [
    '---',
    `title: ${JSON.stringify(page.title)}`,
    `description: ${JSON.stringify(page.description)}`,
    `canonical: ${ORIGIN}${page.path}`,
    `last-updated: ${page.updatedAt.slice(0, 10)}`,
    '---',
    '',
  ];
}

/** One line of a listing in Markdown. */
function line(e: MarketEntry): string {
  const facts = [
    kindLabel(e.kind),
    `by ${e.source.publisher}`,
    e.version,
    PAYMENT_LABELS[e.payment],
  ];
  return `- [${e.name}](${ORIGIN}${entryHref(e)}): ${e.description} (${facts.join(', ')})`;
}

/** The browse screen or a kind's list as Markdown. */
function browseMarkdown(
  entries: MarketEntry[],
  kind: (typeof MARKET_KINDS)[number]['id'],
  { title, description, path }: { title: string; description: string; path: string },
): string {
  const sections =
    kind === 'all'
      ? MARKET_KINDS.slice(1).map((k) => ({
          label: k.label,
          rows: entries.filter((e) => listingKind(e.kind) === k.id),
        }))
      : [
          {
            label: MARKET_KINDS.find((k) => k.id === kind)!.label,
            rows: entries.filter((e) => listingKind(e.kind) === kind),
          },
        ];
  const listed = sections.flatMap(({ rows }) => rows);
  const updatedAt = listed.reduce((at, e) => (e.updatedAt > at ? e.updatedAt : at), '');
  return [
    ...(updatedAt ? frontMatter({ title, description, path, updatedAt }) : []),
    `# ${title}`,
    '',
    `> ${description}`,
    '',
    ...sections.flatMap(({ label, rows }) =>
      rows.length === 0 ? [] : [`## ${label}`, '', ...rows.map(line), ''],
    ),
  ].join('\n');
}

/** One entry's page as Markdown: the facts, the install links, the README
 *  without the heading the page already carries, its access and
 *  requirements, its information, its versions, and the rows under it. */
function entryMarkdown(
  entry: MarketEntry,
  text: string,
  entries: MarketEntry[],
  versions: { version: string; at: string }[],
): string {
  const out: string[] = [
    ...frontMatter({
      title: `${entry.name} - Hearthscale Marketplace`,
      description: entry.description,
      path: entryHref(entry),
      updatedAt: entry.updatedAt,
    }),
    `# ${entry.name}`,
    '',
    `> ${entry.description}`,
    '',
  ];
  out.push(`${kindLabel(entry.kind)} by ${entry.source.publisher}.`, '');
  out.push(
    `Install: [Open in Hearthscale](hearthscale://install?id=${entry.id}) or [Get Hearthscale](${ORIGIN}/download)`,
    '',
  );
  if (entry.screenshots.length > 0) {
    out.push('## Screenshots', '', ...entry.screenshots.map((s, i) => `${i + 1}. ${s}`), '');
  }
  if (text) {
    out.push('## About', '', text.replace(/^#\s[^\n]*\n+/, '').trim(), '');
  }
  if ('facts' in entry) {
    const lines = factLines(
      entry,
      (id) => entries.find((e) => e.id === id)?.name ?? id,
      hotkeyWords,
    );
    out.push('## Access and requirements', '');
    out.push(
      ...(lines.length === 0
        ? ['This package needs no access outside the package folder.']
        : lines.map((line) => `- ${line}`)),
      '',
    );
  }
  out.push('## Information', '');
  for (const row of entryInformation(entry)) {
    out.push(`- ${row.label}: ${row.href ? `[${row.value}](${row.href})` : row.value}`);
  }
  out.push(
    `- Build: ${
      entry.source.verified
        ? `verified from ${entry.source.verified.repo ?? 'a private repository'} on ${entry.source.verified.at.slice(0, 10)}`
        : `scanned on ${entry.updatedAt.slice(0, 10)}`
    }`,
  );
  out.push('');
  if (versions.length > 0) {
    out.push(
      '## Version history',
      '',
      ...versions.map((v) => `- ${v.version}: ${v.at.slice(0, 10)}`),
      '',
    );
  }
  const also = recommendsOf(entry).map((id) => entries.find((e) => e.id === id) ?? id);
  if (also.length > 0) {
    out.push('## Also installed', '');
    out.push(
      ...also.map((r) => (typeof r === 'string' ? `- ${r} (not in the catalogue)` : line(r))),
      '',
    );
  }
  const others = entries.filter(
    (e) => e.id !== entry.id && e.source.publisher === entry.source.publisher,
  );
  if (others.length > 0)
    out.push(`## Also from ${entry.source.publisher}`, '', ...others.map(line), '');
  return out.join('\n');
}

/** One entry as schema.org sees it. */
function structured(entry: MarketEntry): unknown {
  const icon = perScheme(entry.icon).light;
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: entry.name,
    description: entry.description,
    url: `${ORIGIN}${entryHref(entry)}`,
    softwareVersion: entry.version,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows, Linux',
    image: icon.startsWith('https:') ? icon : undefined,
    screenshot: entry.screenshots,
    datePublished: entry.publishedAt,
    dateModified: entry.updatedAt,
    author: { '@type': 'Person', name: entry.source.publisher },
    license: entry.license,
    isPartOf: { '@id': `${ORIGIN}/#website` },
    offers:
      entry.payment === 'free' ? { '@type': 'Offer', price: '0', priceCurrency: 'USD' } : undefined,
    aggregateRating: entry.rating && {
      '@type': 'AggregateRating',
      ratingValue: entry.rating.average,
      ratingCount: entry.rating.count,
      bestRating: 5,
      worstRating: 1,
    },
    interactionStatistic: {
      '@type': 'InteractionCounter',
      interactionType: 'https://schema.org/DownloadAction',
      userInteractionCount: entry.downloads,
    },
  };
}
