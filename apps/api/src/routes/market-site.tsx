import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Router, type Request, type Response } from 'express';
import {
  KIND_SEGMENTS,
  MarketBrowse,
  MarketDetail,
  MarketOpenInClient,
  entryHref,
  filtersAt,
  renderToString,
} from '@hearthscale/ui/server';
import type { MarketEntry } from '@hearthscale/contract';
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

async function readme(url: string): Promise<string> {
  const held = readmes.get(url);
  if (held && Date.now() - held.at < README_TTL) return held.text;
  const response = await fetch(url).catch(() => null);
  const text = response?.ok ? await response.text() : '';
  readmes.set(url, { text, at: Date.now() });
  return text;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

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
  let doc = frame
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`)
    .replace(/\s*<link rel="alternate" type="text\/markdown"[^>]*\/>/, '')
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, `$1${description}$2`)
    .replace(
      '</head>',
      structured
        ? `<script type="application/ld+json">${JSON.stringify(structured)}</script></head>`
        : '</head>',
    );
  if (page.image) {
    doc = doc
      .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${page.image}$2`)
      .replace(/\s*<meta property="og:image:(width|height|alt)"[^>]*\/>/g, '')
      .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${page.image}$2`);
  }
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return doc
    .replace(SLOT, `<div id="market-slot">${slot}</div>`)
    .replace('</body>', `<script id="market-data" type="application/json">${json}</script></body>`);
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
      <MarketBrowse entries={entries} filters={filters} onFilters={() => {}} hrefOf={entryHref} />,
    );
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html');
    res.send(
      fill(
        frames.browse,
        {
          title: 'Marketplace - Hearthscale',
          description:
            'Apps, plugins, connectors and themes for Hearthscale, each from its publisher’s own repository.',
          path: req.path === '/marketplace' ? '/marketplace' : req.path,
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
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: entry.name,
    description: entry.description,
    url: `${ORIGIN}${entryHref(entry.id)}`,
    softwareVersion: entry.version,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows, macOS, Linux',
    image: entry.icon.startsWith('https:') ? entry.icon : undefined,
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
