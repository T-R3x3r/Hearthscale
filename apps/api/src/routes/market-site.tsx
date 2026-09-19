import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Router, type Request, type Response } from 'express';
import {
  KIND_SEGMENTS,
  MARKET_KINDS,
  MarketBrowse,
  MarketDetail,
  MarketOpenInClient,
  entryHref,
  filtersAt,
  renderToString,
} from '@hearthscale/ui/server';
import { perScheme, type MarketEntry } from '@hearthscale/contract';
import { listedEntries, listedEntry } from './market.js';

/**
 * The Marketplace's pages on the site (`docs/launch/13-marketplace.md`
 * D10): the browse screen and one entry's page, rendered on every request
 * from the live catalogue into the frame the site build wrote, with the
 * head written for the page, the rows handed over for hydration, and one
 * `SoftwareApplication` per entry. The sitemap gains every entry.
 */

const ORIGIN = 'https://hearthscale.com';
const SLOT = '<div id="market-slot"></div>';

/** A README, kept for ten minutes so a page paints without a read per
 *  request. */
const readmes = new Map<string, { text: string; at: number }>();
const README_TTL = 10 * 60 * 1000;
const README_BYTES = 1024 * 1024;

async function readme(url: string): Promise<string> {
  const now = Date.now();
  const held = readmes.get(url);
  if (held && now - held.at < README_TTL) return held.text;
  for (const [key, value] of readmes) if (now - value.at >= README_TTL) readmes.delete(key);
  const response = await fetch(url).catch(() => null);
  const text =
    response?.ok && Number(response.headers.get('content-length')) <= README_BYTES
      ? await response.text()
      : '';
  readmes.set(url, { text, at: now });
  return text;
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
  doc = doc.replace(/\s*<link rel="alternate" type="text\/markdown"[^>]*\/>/, '');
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
  const router = Router({ strict: true });

  const browse = async (req: Request, res: Response) => {
    const entries = await listedEntries();
    const filters = filtersAt(
      req.path,
      req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '',
    );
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
    res.type('html');
    const kind = MARKET_KINDS.find((k) => k.id === filters.kind)!;
    res.send(
      fill(
        frames.browse,
        {
          title:
            kind.id === 'all'
              ? 'Marketplace - Hearthscale'
              : `${kind.label} - Hearthscale Marketplace`,
          description:
            'Apps, plugins, connectors and themes for Hearthscale, each from its publisher’s own repository.',
          path: req.path,
        },
        slot,
        { entries },
        null,
      ),
    );
  };

  router.get(['/marketplace', ...KIND_SEGMENTS.map((k) => `/marketplace/${k}`)], (req, res, next) =>
    browse(req, res).catch(next),
  );
  router.get(/^\/marketplace\/(.+?)(\/|\.html)$/, (req, res) =>
    res.redirect(301, `/marketplace/${req.params[0]}`),
  );
  router.get('/marketplace/', (_req, res) => res.redirect(301, '/marketplace'));
  router.get('/marketplace.html', (_req, res) => res.redirect(301, '/marketplace'));

  router.get('/marketplace/:id', (req, res, next) => {
    void (async () => {
      const id = String(req.params.id);
      const entry = await listedEntry(id);
      if (!entry) return next();
      const [entries, text] = await Promise.all([
        listedEntries(),
        'readme' in entry ? readme(entry.readme) : Promise.resolve(''),
      ]);
      const others = entries.filter(
        (e) => e.id !== entry.id && e.source.publisher === entry.source.publisher,
      );
      const slot = renderToString(
        <MarketDetail
          entry={entry}
          install={<MarketOpenInClient id={entry.id} />}
          readme={text}
          others={others}
          hrefOf={entryHref}
        />,
      );
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html');
      res.send(
        fill(
          frames.entry,
          {
            title: `${entry.name} - Hearthscale Marketplace`,
            description: entry.description,
            path: entryHref(entry.id),
            ...('screenshots' in entry && entry.screenshots[0] && { image: entry.screenshots[0] }),
          },
          slot,
          { entries, entry, readme: text },
          structured(entry),
        ),
      );
    })().catch(next);
  });

  // The sitemap the build wrote, with every entry appended.
  router.get('/sitemap.xml', (_req, res, next) => {
    void (async () => {
      const entries = await listedEntries();
      const urls = [
        `<url><loc>${ORIGIN}/marketplace</loc></url>`,
        ...KIND_SEGMENTS.map((k) => `<url><loc>${ORIGIN}/marketplace/${k}</loc></url>`),
        ...entries.map(
          (e) =>
            `<url><loc>${ORIGIN}${entryHref(e.id)}</loc>${
              'updatedAt' in e ? `<lastmod>${e.updatedAt.slice(0, 10)}</lastmod>` : ''
            }</url>`,
        ),
      ].join('\n  ');
      res.type('application/xml');
      res.send(sitemap.replace('</urlset>', `  ${urls}\n</urlset>`));
    })().catch(next);
  });

  return router;
}

/** One entry as schema.org sees it. */
function structured(entry: MarketEntry): unknown {
  if (entry.kind === 'connector') return null;
  const icon = perScheme(entry.icon).light;
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: entry.name,
    description: entry.description,
    url: `${ORIGIN}${entryHref(entry.id)}`,
    softwareVersion: entry.version,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows, macOS, Linux',
    image: icon.startsWith('https:') ? icon : undefined,
    screenshot: entry.screenshots,
    datePublished: entry.publishedAt,
    dateModified: entry.updatedAt,
    author: { '@type': 'Person', name: entry.source.publisher },
    license: entry.license,
    isPartOf: { '@id': `${ORIGIN}/#website` },
    offers:
      entry.payment === 'free' ? { '@type': 'Offer', price: '0', priceCurrency: 'USD' } : undefined,
  };
}
