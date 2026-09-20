/**
 * The last build step. Renders every page to HTML and writes each into its
 * own file, cut from the built `index.html` with the head rewritten for the
 * page, so a fetch without JavaScript reads the whole page; writes each page
 * as Markdown beside it, for readers that ask for text; writes the
 * missing-page as `404.html`, with no canonical address and no indexing; and
 * writes the sitemap, a site page dated today and a docs page the day it was
 * last committed. Runs after `vite build` has produced
 * `dist/` and the build-time render bundle in the temp folder named in
 * `vite.config.ts`.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { markdownTwin } from '@hearthscale/ui/docs';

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
    page: 'publishing',
    file: 'account-publishing',
    path: '/account/publishing',
    description: 'List an app, a plugin or a theme on the Hearthscale Marketplace.',
    index: false,
  },
  // The two frames the api fills on every request from the live catalogue:
  // their head and their slot are written then, so neither is dated here.
  {
    page: 'marketplace',
    file: 'marketplace',
    path: '/marketplace',
    description: 'Apps, plugins, connectors and themes for Hearthscale.',
    frame: true,
  },
  {
    page: 'marketplace-entry',
    file: 'marketplace-entry',
    path: '/marketplace',
    description: 'One entry of the Hearthscale Marketplace.',
    frame: true,
  },
  {
    page: 'about',
    file: 'about',
    path: '/about',
    description:
      'What Hearthscale is: a free desktop app that runs AI models on your own computer, and the platform for the apps and agents that use them.',
  },
  {
    page: 'contact',
    file: 'contact',
    path: '/contact',
    description: 'How to reach Hearthscale.',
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

const { render, structuredData, title, docs } = await import(
  pathToFileURL(join(tmpdir(), 'hearthscale-landing-ssr', 'entry-server.js')).href
);
const shell = readFileSync(new URL('index.html', dist), 'utf8');
const mount = '<div id="root"></div>';
if (!shell.includes(mount)) throw new Error('index.html has no empty root to fill');

for (const { page, file, path, description, index = true, frame = false } of PAGES) {
  const html = render(page, path);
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
  if (!frame) writeFileSync(new URL(`${file}.md`, dist), markdown(html, path));
}

// The documentation: a page per file under `docs/`, with its Markdown
// beside it, and the manifest the desktop client reads the roots from.
const roots = docs();
const docsPages = roots.flatMap((root) => root.pages);
mkdirSync(new URL('docs/', dist), { recursive: true });
for (const page of docsPages) {
  const file = `docs/${page.slug}`;
  mkdirSync(new URL(`${file}/..`, dist), { recursive: true });
  const description = escape(page.description);
  const doc = shell
    .replace(mount, `<div id="root" data-page="docs">${render('docs', page.path)}</div>`)
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(title('docs', page.path))}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${ORIGIN}${page.path}$2`)
    .replace(
      /(<link rel="alternate" type="text\/markdown" href=")[^"]*(")/,
      `$1${ORIGIN}${page.path}.md$2`,
    )
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${ORIGIN}${page.path}$2`)
    .replace(
      /(<meta property="og:title" content=")[^"]*(")/,
      `$1${escape(title('docs', page.path))}$2`,
    )
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${description}$2`)
    .replace(
      /(<meta name="twitter:title" content=")[^"]*(")/,
      `$1${escape(title('docs', page.path))}$2`,
    )
    .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, `$1${description}$2`)
    .replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      () => `<script type="application/ld+json">${structuredData('docs', page.path)}</script>`,
    );
  writeFileSync(new URL(`${file}.html`, dist), doc);
  writeFileSync(new URL(`${file}.md`, dist), markdownTwin(page, ORIGIN));
}
writeFileSync(
  new URL('docs/manifest.json', dist),
  JSON.stringify(
    {
      roots: roots.map(({ slug, title, description, icon, tree, pages }) => ({
        slug,
        title,
        description,
        icon,
        tree,
        pages: pages.map((page) => ({
          slug: page.slug,
          path: page.path,
          title: page.title,
          description: page.description,
          headings: page.headings,
          crumbs: page.crumbs,
          lastModified: page.lastModified,
        })),
      })),
    },
    null,
    2,
  ),
);

const missing = shell
  .replace(mount, `<div id="root" data-page="not-found">${render('not-found', '/404')}</div>`)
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

// The sitemap dates a site page today, the day it was built, and a docs
// page the day it was last committed.
const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  new URL('sitemap.xml', dist),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[
  ...PAGES.filter(({ index = true, frame = false }) => index && !frame).map(({ path }) => [
    path,
    today,
  ]),
  ...docsPages.map((page) => [page.path, page.lastModified.slice(0, 10)]),
]
  .map(
    ([path, date]) =>
      `  <url>\n    <loc>${ORIGIN}${path}</loc>\n    <lastmod>${date}</lastmod>\n  </url>`,
  )
  .join('\n')}
</urlset>
`,
);

// llms.txt: the site's pages, then the documentation, each with its
// Markdown mirror.
writeFileSync(
  new URL('llms.txt', dist),
  `# Hearthscale

> The local AI platform, built for everyone, not just developers. Free, private, secure, with no setup needed.

Hearthscale is a desktop app for Windows, macOS and Linux that runs AI models on your own computer, and the platform for the apps and agents that use them. Apps are installed from its Marketplace, each runs in a sandbox and asks before it acts, and Hearthscale Server runs a model on one machine so every computer you own can use it.

## Pages

${PAGES.filter(({ index = true, frame = false }) => index && !frame)
  .map(
    ({ path, description }) =>
      `- [${title(pageOf(path), path)}](${ORIGIN}${path}): ${description ?? 'what Hearthscale is, and the download'}`,
  )
  .join('\n')}

## Documentation

Every page below is also plain Markdown at its address with \`.md\` appended; \`${ORIGIN}/docs/manifest.json\` lists the pages and their headings.

${roots
  .map(
    (root) =>
      `\n### ${root.title}\n\n${root.pages
        .map((page) => `- [${page.title}](${ORIGIN}${page.path}): ${page.description}`)
        .join('\n')}`,
  )
  .join('\n')}
`,
);

console.log(
  `prerendered ${PAGES.map((p) => p.file).join(', ')}, ${docsPages.length} docs pages, 404, sitemap.xml and llms.txt`,
);

/** The page name of a site address in PAGES. */
function pageOf(path) {
  return PAGES.find((entry) => entry.path === path).page;
}

/** Text as it may stand inside an attribute or a title. */
function escape(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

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
