// Writes the documentation tree into `dist/`: for every source under `docs/`,
// `docs/<path>/index.html` with the head the site fixes, and `index.md`
// beside it — the source with its front matter replaced by the title and
// the description it carried. The stylesheets are the client build's, read
// from its manifest; no client build, no page.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
const stylesheets = entry.css.map((file) => `<link rel="stylesheet" href="/${file}" />`).join('\n    ');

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

const { pages, render } = await import(pathToFileURL(join(root, 'dist-ssr', 'prerender.js')).href);
const all = await pages();
for (const page of all) {
  const dir = join(dist, 'docs', page.path);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'index.html'), `${head(page)}${render(page, all)}</body>\n</html>\n`);
  await writeFile(join(dir, 'index.md'), `# ${page.title}\n\n> ${page.description}\n\n${page.body}`);
}
console.log(`docs: ${all.length} pages written to ${join(dist, 'docs')}`);
