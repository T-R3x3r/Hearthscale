// Writes the documentation tree into `dist/`: for every source under `docs/`,
// `docs/<path>/index.html` with the head the site fixes, and `index.md`
// beside it — the source with its front matter replaced by the title and
// the description it carried. Then the machine-readable surface at the site
// root: the sitemap, robots.txt, the two `llms` files and the app manifest
// schema at the `$id` every scaffolded manifest points at. The stylesheets
// are the client build's, read from its manifest; no client build, no page.
// Last, the tree is checked against the URLs the client ships and the
// build fails rather than emit one they cannot reach.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const manifestPath = join(dist, '.vite', 'manifest.json');

let manifest;
try {
  manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
} catch {
  throw new Error(`no client build: ${manifestPath} is missing`);
}
const entry = manifest['index.html'];
if (!entry) throw new Error(`${manifestPath} has no entry for index.html`);
if (!Array.isArray(entry.css) || entry.css.length === 0) {
  throw new Error(`${manifestPath}: the index.html entry links no stylesheet`);
}
const stylesheets = entry.css
  .map((file) => `<link rel="stylesheet" href="/${file}" />`)
  .join('\n    ');

const escape = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const head = (page) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(page.title)} — Hearthscale</title>
    <meta name="description" content="${escape(page.description)}" />
    <link rel="canonical" href="https://hearthscale.com/docs/${page.path ? `${page.path}/` : ''}" />
    <link rel="alternate" type="text/markdown" href="/docs/${page.path ? `${page.path}/` : ''}index.md" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png" />
    <link rel="apple-touch-icon" href="/icon-180.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <meta name="theme-color" content="#050a13" />
    ${stylesheets}
  </head>
  <body>`;

const SITE = 'https://hearthscale.com';

/** A page's own URL: the one a human reads, and the canonical of both
 *  representations. */
const pageUrl = (page) => `${SITE}/docs/${page.path ? `${page.path}/` : ''}`;

/** The page as markdown: the source, with the front matter replaced by the
 *  two things it carried. */
const twin = (page) => `# ${page.title}\n\n> ${page.description}\n\n${page.body}`;

const { pages, render } = await import(pathToFileURL(join(root, 'dist-ssr', 'prerender.js')).href);
const all = await pages();
for (const page of all) {
  const dir = join(dist, 'docs', page.path);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'index.html'), `${head(page)}${render(page, all)}</body>\n</html>\n`);
  await writeFile(join(dir, 'index.md'), twin(page));
}

await writeFile(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all
    .map((page) => `  <url><loc>${pageUrl(page)}</loc></url>`)
    .join('\n')}\n</urlset>\n`,
);

await writeFile(
  join(dist, 'robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`,
);

// The index page's own description summarises the set, and a section sits
// where its first page sits, so `order` is the only sequence in the file.
const index = all.find((page) => page.path === '');
if (!index) throw new Error('docs: no index page to summarise the set');
const sections = new Map();
for (const page of all) {
  const listed = sections.get(page.section);
  if (listed) listed.push(page);
  else sections.set(page.section, [page]);
}
const listing = [...sections]
  .map(
    ([section, listed]) =>
      `## ${section}\n\n${listed
        .map((page) => `- [${page.title}](${pageUrl(page)}index.md): ${page.description}`)
        .join('\n')}\n`,
  )
  .join('\n');
await writeFile(join(dist, 'llms.txt'), `# Hearthscale\n\n> ${index.description}\n\n${listing}`);

// Every twin, its heading made a link, so each section of the corpus carries
// the URL of the page a human can read.
const corpus = all
  .map((page) =>
    twin(page)
      .replace(`# ${page.title}\n`, `# [${page.title}](${pageUrl(page)})\n`)
      .trimEnd(),
  )
  .join('\n\n---\n\n');
await writeFile(join(dist, 'llms-full.txt'), `${corpus}\n`);

// The schema sits at the `$id` every scaffolded manifest points at.
await copyFile(join(root, '../../packages/app-sdk/app.schema.json'), join(dist, 'app.schema.json'));

// A shipped client's links cannot be patched, so the build refuses to
// produce a tree that breaks one. Every failure below names what is
// missing and where the name came from; they are collected so one build
// reports all of them.
const broken = [];

const map = JSON.parse(
  await readFile(
    new URL('../../desktop/src/renderer/src/shell/docs-map.json', import.meta.url),
    'utf8',
  ),
);
for (const [group, entries] of Object.entries(map)) {
  for (const [id, entry] of Object.entries(entries)) {
    const url = `/docs/${entry.path}/`;
    let html;
    try {
      html = await readFile(join(dist, 'docs', entry.path, 'index.html'), 'utf8');
    } catch {
      broken.push(`${group}.${id} names ${url}, which the documentation does not emit`);
      continue;
    }
    for (const row of entry.rows) {
      if (!html.includes(`id="${row}"`)) {
        broken.push(`${group}.${id} names ${url}#${row}, which that page does not carry`);
      }
    }
  }
}

// A page and its markdown twin ship together, so a directory that holds
// one and not the other is a link the `Markdown` header advertises and
// the host answers with a 404.
const walk = async (dir) => {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    if (item.isDirectory()) await walk(join(dir, item.name));
    else if (item.name === 'index.html' && !existsSync(join(dir, 'index.md'))) {
      broken.push(`${join(dir, 'index.html')} has no index.md beside it`);
    }
  }
};
await walk(join(dist, 'docs'));

for (const link of (await readFile(join(dist, 'llms.txt'), 'utf8')).matchAll(/\]\((\S+?)\)/g)) {
  const target = link[1];
  if (!target.startsWith(SITE)) broken.push(`llms.txt links ${target}, which is not on ${SITE}`);
  else if (!existsSync(join(dist, target.slice(SITE.length)))) {
    broken.push(`llms.txt links ${target}, which was not emitted`);
  }
}

// A relative path resolves against whichever URL the reader arrived on,
// and both representations of a page sit at a different depth, so every
// path in a source is absolute from the site root.
for (const page of all) {
  for (const link of page.body.matchAll(/!?\[[^\]]*\]\(([^)\s]+)/g)) {
    const target = link[1];
    if (!/^(\/|#|[a-z][a-z0-9+.-]*:)/i.test(target)) {
      broken.push(`docs/${page.path || 'index'}.md carries the relative path ${target}`);
    }
  }
}

try {
  JSON.parse(await readFile(join(dist, 'app.schema.json'), 'utf8'));
} catch (e) {
  broken.push(`dist/app.schema.json does not parse: ${e.message}`);
}

if (broken.length > 0) throw new Error(`docs:\n  ${broken.join('\n  ')}`);

console.log(`docs: ${all.length} pages written to ${join(dist, 'docs')}`);
