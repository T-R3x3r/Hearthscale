/**
 * The last build step. Renders every page to HTML and writes each into its
 * own file, cut from the built `index.html` with the head rewritten for the
 * page, so a fetch without JavaScript reads the whole page; writes each page
 * as Markdown beside it, for readers that ask for text; writes the
 * missing-page as `404.html`, with no canonical address and no indexing; and
 * writes the sitemap with today's date. Runs after `vite build` has produced
 * `dist/` and the build-time render bundle in the temp folder named in
 * `vite.config.ts`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://hearthscale.com';
const dist = new URL('../dist/', import.meta.url);

/** The pages with an address, with the description each one carries. The
 *  front page's head is the one written in `index.html`; the others rewrite
 *  it, with the title the page names for itself. A page marked `index:
 *  false` asks not to be indexed, names no canonical address, and is left
 *  out of the sitemap. */
const PAGES = [
  { page: 'home', file: 'index', path: '/' },
  {
    page: 'pricing',
    file: 'pricing',
    path: '/pricing',
    description:
      'Hearthscale is free, with no account and nothing that runs out. Supporting it is optional; organisations buy a licence.',
  },
  {
    page: 'download',
    file: 'download',
    path: '/download',
    description:
      'Hearthscale for Windows and Linux, Hearthscale Server, and one-line installs for machines with no desktop. Free. The macOS build is not released yet.',
  },
  {
    page: 'account',
    file: 'account',
    path: '/account',
    description: 'Log in to Hearthscale, or create an account.',
    index: false,
  },
  {
    page: 'privacy',
    file: 'legal-privacy',
    path: '/legal/privacy',
    description:
      'What Hearthscale processes and what it never sees: the app runs on your computer, an account is optional, and this page names every third party involved.',
  },
  {
    page: 'terms',
    file: 'legal-terms',
    path: '/legal/terms',
    description:
      'The terms for using Hearthscale, Hearthscale Server, the Marketplace and an account: the free licence, acceptable use, third-party models, paid plans, and liability.',
  },
  {
    page: 'enterprise',
    file: 'enterprise',
    path: '/enterprise',
    description:
      'Hearthscale for organisations: local AI on every desk, the Enterprise licence at 20 USD per user a month or 200 USD a year, and a form for what your organisation needs.',
  },
];

const { render, structuredData, title } = await import(
  pathToFileURL(join(tmpdir(), 'hearthscale-landing-ssr', 'entry-server.js')).href
);
const shell = readFileSync(new URL('index.html', dist), 'utf8');
const mount = '<div id="root"></div>';
if (!shell.includes(mount)) throw new Error('index.html has no empty root to fill');

for (const { page, file, path, description, index = true } of PAGES) {
  const html = render(page);
  const root = page === 'home' ? '<div id="root">' : `<div id="root" data-page="${page}">`;
  let doc = shell.replace(mount, `${root}${html}</div>`);
  if (page !== 'home') {
    doc = doc
      .replace(/<title>[^<]*<\/title>/, `<title>${title(page)}</title>`)
      .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${description}$2`)
      .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${ORIGIN}${path}$2`)
      .replace(
        /(<link rel="alternate" type="text\/markdown" href=")[^"]*(")/,
        `$1${ORIGIN}${path}.md$2`,
      )
      .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${ORIGIN}${path}$2`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title(page)}$2`)
      .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${description}$2`)
      .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${title(page)}$2`)
      .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, `$1${description}$2`)
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => {
        const data = structuredData(page);
        return data ? `<script type="application/ld+json">${data}</script>` : '';
      });
  }
  // A page that asks not to be indexed names no canonical address, no
  // Markdown alternate and no social card, and carries no structured data.
  if (!index) {
    doc = doc
      .replace(/\s*<link rel="canonical"[^>]*\/>/, '')
      .replace(/\s*<link rel="alternate" type="text\/markdown"[^>]*\/>/, '')
      .replace(/\s*<meta\s+(property="og:|name="twitter:)[^>]*\/>/g, '')
      .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')
      .replace(
        '<meta name="viewport"',
        '<meta name="robots" content="noindex" />\n    <meta name="viewport"',
      );
  }
  writeFileSync(new URL(`${file}.html`, dist), doc);
  writeFileSync(new URL(`${file}.md`, dist), markdown(html, path));
}

const missing = shell
  .replace(mount, `<div id="root" data-page="not-found">${render('not-found')}</div>`)
  .replace(/<title>[^<]*<\/title>/, `<title>${title('not-found')}</title>`)
  .replace(/\s*<link rel="canonical"[^>]*\/>/, '')
  .replace(/\s*<link rel="alternate" type="text\/markdown"[^>]*\/>/, '')
  .replace(/\s*<meta\s+(property="og:|name="twitter:)[^>]*\/>/g, '')
  .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')
  .replace(
    '<meta name="viewport"',
    '<meta name="robots" content="noindex" />\n    <meta name="viewport"',
  );
writeFileSync(new URL('404.html', dist), missing);

const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  new URL('sitemap.xml', dist),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.filter(({ index = true }) => index)
  .map(
    ({ path }) =>
      `  <url>\n    <loc>${ORIGIN}${path}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`,
  )
  .join('\n')}
</urlset>
`,
);

console.log(`prerendered ${PAGES.map((p) => p.file).join(', ')}, 404 and sitemap.xml`);

/** The page's headings, questions, paragraphs, list items, commands and
 *  standalone links, in order, as Markdown. A link inside a paragraph keeps
 *  its address; a link drawn as a button is a line of its own. */
function markdown(html, path) {
  const absolute = (href) => (href.startsWith('/') ? ORIGIN + href : href);
  const text = (fragment) =>
    fragment
      .replace(/<br\s*\/?>/g, '\n')
      .replace(
        /<a\b[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs,
        (_, href, inner) => `[${inner.replace(/<[^>]+>/g, '').trim()}](${absolute(href)})`,
      )
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .trim();
  const lines = [`Hearthscale, ${ORIGIN}${path}`, ''];
  let inList = false;
  for (const match of html.matchAll(/<(h1|h2|h3|summary|p|li|pre|a)\b([^>]*)>(.*?)<\/\1>/gs)) {
    const [, tag, attributes, inner] = match;
    if (tag === 'a' && !/class="[^"]*(?:hs-button|site-glass-link)/.test(attributes)) continue;
    if (tag === 'a' && /href="#"/.test(attributes)) continue;
    const body =
      tag === 'a' ? text(match[0]) : tag === 'pre' ? `\`\`\`\n${text(inner)}\n\`\`\`` : text(inner);
    if (!body) continue;
    if (inList && tag !== 'li') lines.push('');
    inList = tag === 'li';
    const mark = {
      h1: '# ',
      h2: '## ',
      h3: '### ',
      summary: '### ',
      p: '',
      li: '- ',
      pre: '',
      a: '',
    }[tag];
    lines.push(mark + (tag === 'p' || tag === 'pre' ? body : body.replace(/\n/g, ' ')));
    if (!inList) lines.push('');
  }
  if (inList) lines.push('');
  return lines.join('\n');
}
