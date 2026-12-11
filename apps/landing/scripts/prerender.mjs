/**
 * The last build step. Renders every page to HTML, in each locale it is
 * written in, and writes each into its own file, cut from the built
 * `index.html` with the head rewritten for the page, so a fetch without
 * JavaScript reads the whole page; writes each page as Markdown beside it,
 * for readers that ask for text; writes each locale's missing-page as
 * `404.html`, with no canonical address and no indexing, and the English one
 * as `404.md`; writes `pages.json`, the pages the api serves by address;
 * writes each picture under `shots/` and `docs/images/` at the smaller
 * widths the pages name; writes the sitemap, a post dated the day it was
 * published or last updated, a docs page the day it was last committed, and
 * the blog and the changelog the day of their newest entry; and writes the
 * files agents read: the `llms.txt` of the site and of the documentation,
 * `llms-full.txt` and the agent skills index. Then it checks every link it
 * wrote, and every target of the desktop client's Help map, and fails the
 * build on any that resolves to nothing. Runs after `vite build` has
 * produced `dist/` and the build-time render bundle in the temp folder of
 * `ssr-dir.mjs`.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { markdownTwin } from '@hearthscale/ui/docs';
import { SSR_DIR } from './ssr-dir.mjs';

const ORIGIN = 'https://hearthscale.com';
const dist = new URL('../dist/', import.meta.url);

const {
  render,
  renderFont,
  structuredData,
  title,
  headOf,
  localPath,
  messages,
  docs,
  posts,
  releases,
  LOCALES,
  pageAt,
  PAGES,
  PICTURE_WIDTHS,
} = await import(pathToFileURL(join(SSR_DIR, 'entry-server.js')).href);
const locales = Object.keys(LOCALES);
const en = await messages('en');

// Every picture under `shots/` and `docs/images/` at each smaller width the
// pages name, as WebP under `pictures/` at the picture's own path, for a
// screen to load no more of it than it shows. The desktop client's copy of
// the documentation, `docs/`, takes none of them.
await Promise.all(
  ['shots/', 'docs/images/'].flatMap((folder) => {
    const dir = fileURLToPath(new URL(folder, dist));
    const out = fileURLToPath(new URL(`pictures/${folder}`, dist));
    mkdirSync(out, { recursive: true });
    return readdirSync(dir)
      .filter((file) => /\.(jpe?g|png|webp)$/.test(file))
      .map(async (file) => {
        const source = join(dir, file);
        const { width } = await sharp(source).metadata();
        await Promise.all(
          PICTURE_WIDTHS.filter((w) => w < width).map((w) =>
            sharp(source)
              .resize({ width: w })
              .webp({ quality: 85 })
              .toFile(join(out, file.replace(/\.\w+$/, `-${w}.webp`))),
          ),
        );
      });
  }),
);
// Every page loads the interface font's Latin file at once, beside the
// stylesheet that names it, so the text is drawn in it from the first
// frames rather than moving when it arrives.
const font = readdirSync(new URL('assets/', dist)).find((file) =>
  /^InterVariable-latin-[\w-]+\.woff2$/.test(file),
);
if (!font) throw new Error('the build holds no Latin file of the interface font');
const shell = readFileSync(new URL('index.html', dist), 'utf8').replace(
  '</head>',
  `  <link rel="preload" href="/assets/${font}" as="font" type="font/woff2" crossorigin />\n  </head>`,
);
const mount = '<div id="root"></div>';
if (!shell.includes(mount)) throw new Error('index.html has no empty root to fill');

/** The ids a link's `#` can land on, by page address: every id of a site
 *  page, and the headings of a docs page. */
const anchors = new Map();
const addAnchors = (path, html, pattern) =>
  anchors.set(path, new Set([...(anchors.get(path) ?? []), ...idsIn(html, pattern)]));
/** Every Markdown file written, by the address it is read at. */
const twins = [];
/** The pages the api serves at an address of their own, with the file of
 *  each, and the ones among them a search engine may list. */
const served = [];
const listed = [];

// Every page in English, and every page whose words are a locale's in that
// locale too, under the locale's folder. Such a page names each of its
// languages, itself among them, and the English one for any other reader.
for (const locale of locales) {
  const m = await messages(locale);
  const { lang } = LOCALES[locale];
  const folder = locale === 'en' ? '' : `${locale}/`;
  mkdirSync(new URL(folder, dist), { recursive: true });
  for (const { page, file, path, index = true, frame = false } of PAGES) {
    const at = localPath(locale, path);
    const written = page in en.pages ? locales : ['en'];
    if (!written.includes(locale)) continue;
    const alternate = (hreflang, to) =>
      `<link rel="alternate" hreflang="${hreflang}" href="${ORIGIN}${to}" />\n    `;
    const html = await render(page, at, locale);
    addAnchors(at, html, /\sid="([^"]+)"/g);
    const head = { ...headOf(page, m), path: at };
    const doc = documentOf({
      ...head,
      page,
      html,
      lang,
      index,
      languages:
        written.length > 1
          ? written.map((code) => alternate(LOCALES[code].lang, localPath(code, path))).join('') +
            alternate('x-default', path)
          : '',
    });
    writeFileSync(
      new URL(`${folder}${file}.html`, dist),
      index ? withStructuredData(doc, structuredData(page, at, locale, m)) : doc,
    );
    if (frame) continue;
    const text = markdown(html, head);
    writeFileSync(new URL(`${folder}${file}.md`, dist), text);
    twins.push({ source: `${folder}${file}.md`, path: at, text });
    served.push({ path: at, file: `${folder}${file}` });
    if (index) listed.push({ page, path: at, locale });
  }
  writeFileSync(
    new URL(`${folder}404.html`, dist),
    documentOf({
      ...headOf('not-found', m),
      page: 'not-found',
      html: await render('not-found', `/${folder}404`, locale),
      lang,
      path: '/404',
      index: false,
    }),
  );
}
// The api serves each page at its address from this list, and the missing
// page of a locale under that locale's folder.
writeFileSync(
  new URL('pages.json', dist),
  JSON.stringify({ locales: locales.filter((code) => code !== 'en'), pages: served }),
);

/** Writes a page that has a file of its own under a folder of the build: the
 *  page's HTML with its head and structured data, and its Markdown beside it. */
async function writeFilePage(kind, file, { path, title: name, description }, text) {
  mkdirSync(new URL(`${file}/..`, dist), { recursive: true });
  const html = await render(kind, path, 'en');
  addAnchors(path, html, /<h[1-6]\b[^>]*?\sid="([^"]+)"/g);
  const doc = documentOf({ page: kind, html, title: name, description, path });
  writeFileSync(
    new URL(`${file}.html`, dist),
    withStructuredData(doc, structuredData(kind, path, 'en', en)),
  );
  writeFileSync(new URL(`${file}.md`, dist), text);
  twins.push({ source: `${file}.md`, path, text });
}

// The blog: a page per file under `blog/`, with its Markdown beside it.
for (const post of posts) {
  await writeFilePage(
    'blog',
    `blog/${post.slug}`,
    { ...post, title: title('blog', post.path) },
    markdownTwin(
      {
        ...post,
        description: `${post.description}\n\n${post.date}${post.updated ? `, updated ${post.updated}` : ''}`,
      },
      ORIGIN,
    ),
  );
}

// The documentation: a page per file under `docs/`, with its Markdown
// beside it, and the manifest the desktop client reads the roots from.
const roots = docs();
const docsPages = roots.flatMap((root) => root.pages);
for (const page of docsPages) {
  await writeFilePage(
    'docs',
    `docs/${page.slug}`,
    { ...page, title: title('docs', page.path) },
    markdownTwin(page, ORIGIN),
  );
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

// The missing page in Markdown, for a reader that asks for it: where to
// start again.
writeFileSync(
  new URL('404.md', dist),
  `# Page not found

There is no page at this address on hearthscale.com. Start again from one of these:

- [Every page of the site and the documentation](${ORIGIN}/llms.txt)
- [The documentation alone](${ORIGIN}/docs/llms.txt)
- [The sitemap](${ORIGIN}/sitemap.xml)
- [The Marketplace](${ORIGIN}/marketplace.md)
- [The Marketplace api](${ORIGIN}/openapi.json)

Every page is also Markdown at its address with \`.md\` appended.
`,
);

// The sitemap dates a post the day it was published or last updated, a docs
// page the day it was last committed, and the blog and the changelog the day
// of their newest entry. Any other site page carries no date: the words of
// every page in a locale share one messages file, so no commit dates a single
// page.
const newest = { '/blog': posts[0]?.date, '/changelog': releases[0]?.date };
writeFileSync(
  new URL('sitemap.xml', dist),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[
  ...listed.map(({ path }) => [path, newest[path]]),
  ...posts.map((post) => [post.path, post.updated ?? post.date]),
  ...docsPages.map((page) => [page.path, page.lastModified.slice(0, 10)]),
]
  .map(
    ([path, date]) =>
      `  <url>\n    <loc>${ORIGIN}${path}</loc>\n${date ? `    <lastmod>${date}</lastmod>\n` : ''}  </url>`,
  )
  .join('\n')}
</urlset>
`,
);

// llms.txt: the site's pages, the blog's posts, then the documentation, each
// with its Markdown mirror; llms-full.txt: the same pages' whole Markdown in
// one file.
const intro = `# Hearthscale

> ${en.pages.home.description}

Hearthscale is a desktop app for Windows and Linux for running AI models on your own device, and the platform for the apps and agents that use them. Apps are installed from the Marketplace, each runs in a sandbox at the permission level you set, and with Hearthscale Server, a model runs on one machine for every device you own.
`;
const english = listed.filter(({ locale }) => locale === 'en');
const documentation = roots
  .map(
    (root) =>
      `\n### ${root.title}\n\n${root.pages
        .map((page) => `- [${page.title}](${ORIGIN}${page.path}): ${page.description}`)
        .join('\n')}`,
  )
  .join('\n');
const llms = `${intro}
## When to use this site

Read it when a person asks about Hearthscale: what it is, how to install it, which devices and models it supports, what it costs, how the permission levels and the sandbox work, or how to share the models of one device with others. Read the developer documentation to build, test and publish an app, a connector, a skill or a theme for Hearthscale, and the Marketplace api to list what the Marketplace offers.

## For agents

- Every page is plain Markdown at its address with \`.md\` appended, and at its own address when the request asks for \`text/markdown\`.
- [Hearthscale agent skill](${ORIGIN}/.well-known/agent-skills/hearthscale/SKILL.md): how to help a person with Hearthscale, listed in the [agent skills index](${ORIGIN}/.well-known/agent-skills/index.json).
- [The documentation alone](${ORIGIN}/docs/llms.txt), and [every page in one file](${ORIGIN}/llms-full.txt).

## Pages

${english
  .map(({ page, path }) => {
    const head = headOf(page, en);
    return `- [${head.title}](${ORIGIN}${path}): ${head.description}`;
  })
  .join('\n')}

## Blog

${posts.map((post) => `- [${post.title}](${ORIGIN}${post.path}): ${post.description}`).join('\n')}

## Documentation

Every page below is also plain Markdown at its address with \`.md\` appended; \`${ORIGIN}/docs/manifest.json\` lists the pages and their headings, and \`${ORIGIN}/llms-full.txt\` holds the site's pages, the blog's posts and every documentation page in one file.
${documentation}
`;
writeFileSync(new URL('llms.txt', dist), llms);
writeFileSync(
  new URL('docs/llms.txt', dist),
  `# Hearthscale documentation

> How to use Hearthscale, its Server and its command line, and how to build and publish an app for it.

Every page below is plain Markdown at its address with \`.md\` appended. [Everything on hearthscale.com](${ORIGIN}/llms.txt).
${documentation}
`,
);
const whole = new Set([
  ...english.map(({ path }) => path),
  ...posts.map(({ path }) => path),
  ...docsPages.map(({ path }) => path),
]);
writeFileSync(
  new URL('llms-full.txt', dist),
  [
    intro,
    ...twins
      .filter(({ path }) => whole.has(path))
      .map(
        ({ path, text }) =>
          `---\n\nSource: ${ORIGIN}${path}\n\n${text.replace(/^---\n[\s\S]*?\n---\n/, '').trim()}\n`,
      ),
  ].join('\n'),
);

// The agent skills index: the skill that `public/.well-known` holds, by the
// digest of the file the build copied.
const skillPath = '.well-known/agent-skills/hearthscale/SKILL.md';
const skill = readFileSync(new URL(skillPath, dist));
writeFileSync(
  new URL('.well-known/agent-skills/index.json', dist),
  JSON.stringify(
    {
      $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
      skills: [
        {
          name: 'hearthscale',
          type: 'skill-md',
          description: skill.toString('utf8').match(/^description: (.*)$/m)[1],
          url: `${ORIGIN}/${skillPath}`,
          digest: `sha256:${createHash('sha256').update(skill).digest('hex')}`,
        },
      ],
    },
    null,
    2,
  ),
);

// The specimen of Hearthscale Rebellion, which the api serves at a host of
// its own. It loads the Regular weight at once, which the painted words wait
// for.
const brush = readdirSync(new URL('assets/', dist)).find((file) =>
  /^hearthscale-rebellion-regular-[\w-]+\.woff2$/.test(file),
);
if (!brush) throw new Error('the build holds no Regular file of Hearthscale Rebellion');
const specimen = readFileSync(new URL('font.html', dist), 'utf8');
if (!specimen.includes(mount)) throw new Error('font.html has no empty root to fill');
writeFileSync(
  new URL('font.html', dist),
  specimen
    .replace(
      '</head>',
      `  <link rel="preload" href="/assets/${brush}" as="font" type="font/woff2" crossorigin />\n  </head>`,
    )
    .replace(mount, `<div id="root">${await renderFont()}</div>`),
);

console.log(
  `prerendered ${served.length} pages in ${locales.length} locales, ${docsPages.length} docs pages, 404, sitemap.xml, llms.txt, llms-full.txt, the agent skills index and the typeface's specimen`,
);

// The link check: every link and picture of the Markdown files and of
// llms.txt, the dark twin of every `-light` picture, every link of the
// documentation's sidebars, and every page and row anchor of the desktop
// client's Help map must land on a page and, with a `#`, on an id of it, or
// on a file of the built site. An address on another site is not followed.
const helpMap = JSON.parse(
  readFileSync(
    new URL('../../desktop/src/renderer/src/shell/docs/map.json', import.meta.url),
    'utf8',
  ),
);
const targets = [
  ...twins.flatMap(({ source, path, text }) =>
    linksIn(text)
      .flatMap((href) => {
        const dark = href.replace(/-light(\.\w+)$/, '-dark$1');
        return dark === href ? [href] : [href, dark];
      })
      .map((href) => ({ source, href, base: `${ORIGIN}${path}` })),
  ),
  ...linksIn(llms).map((href) => ({ source: 'llms.txt', href, base: ORIGIN })),
  ...roots.flatMap((root) =>
    sidebarLinks(root.tree).map((href) => ({
      source: `the ${root.title} sidebar`,
      href,
      base: ORIGIN,
    })),
  ),
  ...[
    ...Object.values(helpMap.pages).flatMap(({ path, rows }) => [
      `/docs/${path}`,
      ...rows.map((row) => `/docs/${path}#${row}`),
    ]),
    ...Object.values(helpMap.concepts).map(({ path }) => `/docs/${path}`),
  ].map((href) => ({ source: 'the desktop Help map', href, base: ORIGIN })),
];
const broken = [
  ...new Set(targets.filter(isBroken).map(({ source, href }) => `${source}: ${href}`)),
];
if (broken.length > 0) {
  console.error(
    `${broken.length} links resolve to no page, anchor or file:\n${broken.map((line) => `  ${line}`).join('\n')}`,
  );
  process.exitCode = 1;
} else {
  console.log(`checked ${targets.length} links`);
}

/** A page with its structured data, if it has any, at the end of its head,
 *  where no `<` of its text can close the script. */
function withStructuredData(doc, data) {
  return data
    ? doc.replace(
        '</head>',
        () => `<script type="application/ld+json">${data.replace(/</g, '\\u003c')}</script></head>`,
      )
    : doc;
}

/**
 * The shell with a page in its root and its head written for the page: the
 * language, the title, the description, the page's own address as the
 * canonical one and its Markdown twin's, and the page's other languages.
 * A page that asks not to be indexed names no canonical address, no
 * Markdown alternate and no social card.
 */
function documentOf({
  page,
  html,
  lang = 'en',
  title: name,
  description,
  path,
  index = true,
  languages = '',
}) {
  const url = ORIGIN + path;
  const attr = (value) => (_match, open, close) => open + escape(value) + close;
  const doc = shell
    .replace('<html lang="en">', `<html lang="${lang}">`)
    .replace(mount, () => `<div id="root" data-page="${page}">${html}</div>`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(name)}</title>`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, attr(url))
    .replace(
      /(<link rel="alternate" type="text\/markdown" href=")[^"]*(")/,
      attr(`${path === '/' ? `${ORIGIN}/index` : url}.md`),
    )
    .replace(/(<meta property="og:url" content=")[^"]*(")/, attr(url))
    .replace(/(<meta property="og:title" content=")[^"]*(")/, attr(name))
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, attr(name))
    .replace('</head>', () => `  ${languages}</head>`);
  const described = description
    ? doc.replace(
        /(<meta\s+(?:name|property)="(?:og:|twitter:)?description"\s+content=")[^"]*(")/g,
        attr(description),
      )
    : doc.replace(/\s*<meta\s+name="description"[^>]*\/>/, '');
  return index
    ? described
    : described
        .replace(/\s*<link rel="canonical"[^>]*\/>/, '')
        .replace(/\s*<link rel="alternate" type="text\/markdown"[^>]*\/>/, '')
        .replace(/\s*<meta\s+(property="og:|name="twitter:)[^>]*\/>/g, '')
        .replace(
          '<meta name="viewport"',
          '<meta name="robots" content="noindex" />\n    <meta name="viewport"',
        );
}

/** Text as it may stand inside an attribute or a title. */
function escape(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The page as Markdown: a front matter of its title, description and
 *  address, then its headings, questions, paragraphs, list items, tables,
 *  commands and standalone links, in order. A link inside a paragraph keeps
 *  its address, code and bold keep their marks, a link drawn as a button is
 *  a line of its own, and parts that only the stylesheet sets apart get a
 *  space between them. */
function markdown(html, { title, description, path }) {
  const absolute = (href) => (href.startsWith('/') ? ORIGIN + href : href);
  const text = (fragment) =>
    fragment
      .replace(/<br\s*\/?>/g, '\n')
      .replace(/<\/(a|span)>(?=<(?:a|span)\b)/g, '</$1> ')
      .replace(/<small\b/g, ' <small')
      .replace(
        /<a\b[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs,
        (_, href, inner) => `[${inner.replace(/<[^>]+>/g, '').trim()}](${absolute(href)})`,
      )
      .replace(/<code\b[^>]*>(.*?)<\/code>/gs, '`$1`')
      .replace(/<strong\b[^>]*>(.*?)<\/strong>/gs, '**$1**')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .trim();
  const code = (inner) => `\`\`\`\n${text(inner.replace(/<\/?code\b[^>]*>/g, ''))}\n\`\`\``;
  const table = (inner) => {
    const [head, ...rows] = [...inner.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)].map(([, row]) =>
      [...row.matchAll(/<(th|td)\b[^>]*>(.*?)<\/\1>/gs)].map(([, , cell]) =>
        text(cell).replace(/\n/g, ' ').replace(/\|/g, '\\|'),
      ),
    );
    return [head, head.map(() => '---'), ...rows]
      .map((cells) => `| ${cells.join(' | ')} |`)
      .join('\n');
  };
  const item = (inner) =>
    text(
      inner
        .replace(/<span\b[^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, '')
        .replace(/<h3\b[^>]*>(.*?)<\/h3>/gs, '<strong>$1</strong> '),
    );
  const read = { pre: code, table, li: item };
  const lines = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `canonical: ${ORIGIN}${path}`,
    '---',
    '',
  ];
  let inList = false;
  for (const match of html.matchAll(
    /<(h1|h2|h3|summary|p|li|pre|table|a)\b([^>]*)>(.*?)<\/\1>/gs,
  )) {
    const [, tag, attributes, inner] = match;
    if (tag === 'a' && !/class="[^"]*(?:hs-button|site-glass-link)/.test(attributes)) continue;
    if (tag === 'a' && /href="#"/.test(attributes)) continue;
    const body = (read[tag] ?? text)(tag === 'a' ? match[0] : inner);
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
      table: '',
      a: '',
    }[tag];
    lines.push(mark + (['p', 'pre', 'table'].includes(tag) ? body : body.replace(/\n/g, ' ')));
    if (!inList) lines.push('');
  }
  if (inList) lines.push('');
  return lines.join('\n');
}

/** The ids a pattern's first group finds in a page's HTML. */
function idsIn(html, pattern) {
  return [...html.matchAll(pattern)].map((match) => match[1]);
}

/** Every link and picture address of a Markdown text, its directives'
 *  `href`s among them, outside code blocks and code spans. */
function linksIn(text) {
  const prose = text
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, '')
    .replace(/`[^`\n]*`/g, '');
  return [
    ...[...prose.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((match) => match[1]),
    ...[...prose.matchAll(/\bhref="([^"]+)"/g)].map((match) => match[1]),
  ];
}

/** The addresses a sidebar tree links to, its folders included. */
function sidebarLinks(tree) {
  return tree.flatMap((node) =>
    node.kind === 'link' ? [node.href] : node.kind === 'folder' ? sidebarLinks(node.children) : [],
  );
}

/** Whether an address on this site lands nowhere: no page at its path, or
 *  no id for its `#`, and no file of the built site either. */
function isBroken({ href, base }) {
  const url = new URL(href, base);
  if (url.origin !== ORIGIN) return false;
  const path = decodeURIComponent(url.pathname).replace(/(.)\/$/, '$1');
  // A Marketplace entry's page comes from the live catalogue, so only the
  // shape of its address can be checked here.
  if (pageAt(path) === 'marketplace-entry') return url.hash !== '';
  const ids = anchors.get(path);
  if (ids) return url.hash !== '' && !ids.has(decodeURIComponent(url.hash.slice(1)));
  const file = new URL(`.${path}`, dist);
  return url.hash !== '' || !existsSync(file) || !statSync(file).isFile();
}
