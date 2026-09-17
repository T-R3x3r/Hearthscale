/**
 * The last build step. Renders the front page to HTML and writes it into the
 * built `index.html`, so a fetch without JavaScript reads the whole page;
 * writes the same page as Markdown beside it, for readers that ask for text;
 * writes the missing-page as `404.html`, with no canonical address and no
 * indexing; and writes the sitemap with today's date. Runs after `vite build`
 * has produced `dist/` and the build-time render bundle in the temp folder
 * named in `vite.config.ts`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://hearthscale.com';
const dist = new URL('../dist/', import.meta.url);

const { render } = await import(
  pathToFileURL(join(tmpdir(), 'hearthscale-landing-ssr', 'entry-server.js')).href
);
const shell = readFileSync(new URL('index.html', dist), 'utf8');
const mount = '<div id="root"></div>';
if (!shell.includes(mount)) throw new Error('index.html has no empty root to fill');

const home = render('home');
writeFileSync(new URL('index.html', dist), shell.replace(mount, `<div id="root">${home}</div>`));
writeFileSync(new URL('index.md', dist), markdown(home));

const missing = shell
  .replace(mount, `<div id="root" data-page="not-found">${render('not-found')}</div>`)
  .replace(/<title>[^<]*<\/title>/, '<title>Page not found - Hearthscale</title>')
  .replace(/\s*<link rel="canonical"[^>]*\/>/, '')
  .replace(/\s*<link rel="alternate" type="text\/markdown"[^>]*\/>/, '')
  .replace(/\s*<meta (property="og:|name="twitter:)[^>]*\/>/g, '')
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
  <url>
    <loc>${ORIGIN}/</loc>
    <lastmod>${today}</lastmod>
  </url>
</urlset>
`,
);

console.log('prerendered index.html, index.md and sitemap.xml');

/** The page's headings and paragraphs, in order, as Markdown. */
function markdown(page) {
  const text = (fragment) =>
    fragment
      .replace(/<br\s*\/?>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .trim();
  const lines = [`Hearthscale, ${ORIGIN}/`, ''];
  for (const match of page.matchAll(/<(h1|h2|h3|p)\b[^>]*>(.*?)<\/\1>/gs)) {
    const [, tag, inner] = match;
    const body = text(inner);
    if (!body) continue;
    const mark = { h1: '# ', h2: '## ', h3: '### ', p: '' }[tag];
    lines.push(mark + body.replace(/\n/g, tag === 'p' ? '\n' : ' '), '');
  }
  return lines.join('\n');
}
