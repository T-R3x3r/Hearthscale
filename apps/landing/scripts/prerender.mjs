/**
 * The last build step. Renders every page to HTML and writes each into its
 * own file, cut from the built `index.html` with the head rewritten for the
 * page, so a fetch without JavaScript reads the whole page; writes each page
 * as Markdown beside it, for readers that ask for text; writes the
 * missing-page as `404.html`, with no canonical address and no indexing, and
 * as `404.md`; writes each picture under `shots/` and `docs/images/` at the
 * smaller widths the pages name; writes the sitemap, a site page dated today and a docs page
 * the day it was last committed; and writes the files agents read: the
 * `llms.txt` of the site and of the documentation, `llms-full.txt` and the
 * agent skills index. Then it checks every link it wrote, and every target of
 * the desktop client's Help map, and fails the build on any that resolves
 * to nothing. Runs after `vite build` has produced
 * `dist/` and the build-time render bundle in the temp folder of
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

/** The pages with an address, with the description each one carries. The
 *  front page's head is the one written in `index.html`; the others rewrite
 *  it, with the title the page names for itself. A page marked `index:
 *  false` asks not to be indexed, names no canonical address, and is left
 *  out of the sitemap. A page marked `frame: true` gets its content when it
 *  is read, so it has no Markdown twin and no date. */
const PAGES = [
  { page: 'home', file: 'index', path: '/' },
  {
    page: 'pricing',
    file: 'pricing',
    path: '/pricing',
    description:
      'Hearthscale and its own apps are free, with no account and nothing that runs out. Early access is free for everyone; the Supporter plan and the Enterprise licence come later.',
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
    description: 'List an app, a connector or a theme on the Hearthscale Marketplace.',
    index: false,
  },
  // A device link's approval: one file for every `/link/<id>`, whose page
  // reads the link from the api in the browser.
  {
    page: 'link',
    file: 'link',
    path: '/link',
    description: 'Approve a computer for your Hearthscale account.',
    index: false,
    frame: true,
  },
  // The two frames the api fills on every request from the live catalogue:
  // their head and their slot are written then, so neither is dated here.
  {
    page: 'marketplace',
    file: 'marketplace',
    path: '/marketplace',
    description: 'Apps, connectors and themes for Hearthscale.',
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
    page: 'changelog',
    file: 'changelog',
    path: '/changelog',
    description: 'What changed in each release of Hearthscale.',
  },
  {
    page: 'blog',
    file: 'blog',
    path: '/blog',
    description: 'News from Hearthscale.',
  },
  {
    page: 'privacy',
    file: 'legal-privacy',
    path: '/legal/privacy',
    description:
      'What Hearthscale processes and what it never sees: the usage data the app and the Server send by default and how to turn it off, the website’s analytics, and every third party involved.',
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
      'Hearthscale for organisations: local AI on every desk, the Enterprise licence at 20 USD per user a month or 200 USD per user a year, and a form for what your organisation needs.',
  },
];

const { render, structuredData, title, docs, posts, PICTURE_WIDTHS } = await import(
  pathToFileURL(join(SSR_DIR, 'entry-server.js')).href
);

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
/** The front page's description, the one written in `index.html`. */
const HOME_DESCRIPTION = shell.match(/<meta\s+name="description"\s+content="([^"]*)"/)[1];
/** The day of the build, which dates every site page. */
const today = new Date().toISOString().slice(0, 10);

/** The ids a link's `#` can land on, by page address: every id of a site
 *  page, and the headings of a docs page. */
const anchors = new Map();
const addAnchors = (path, html, pattern) =>
  anchors.set(path, new Set([...(anchors.get(path) ?? []), ...idsIn(html, pattern)]));
/** Every Markdown file written, by the address it is read at. */
const twins = [];

for (const { page, file, path, description, index = true, frame = false } of PAGES) {
  const html = await render(page, path);
  addAnchors(path, html, /\sid="([^"]+)"/g);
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
      .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, `$1${description}$2`);
  }
  // A page that asks not to be indexed names no canonical address, no
  // Markdown alternate and no social card, and carries no structured data.
  if (index) {
    doc = withStructuredData(doc, structuredData(page));
  } else {
    doc = doc
      .replace(/\s*<link rel="canonical"[^>]*\/>/, '')
      .replace(/\s*<link rel="alternate" type="text\/markdown"[^>]*\/>/, '')
      .replace(/\s*<meta\s+(property="og:|name="twitter:)[^>]*\/>/g, '')
      .replace(
        '<meta name="viewport"',
        '<meta name="robots" content="noindex" />\n    <meta name="viewport"',
      );
  }
  writeFileSync(new URL(`${file}.html`, dist), doc);
  if (!frame) {
    const text = markdown(html, {
      title: title(page),
      description: description ?? HOME_DESCRIPTION,
      path,
      date: today,
    });
    writeFileSync(new URL(`${file}.md`, dist), text);
    twins.push({ source: `${file}.md`, path, text });
  }
}

/** Writes a page that has a file of its own under a folder of the build: the
 *  page's HTML with its head and structured data, and its Markdown beside it. */
async function writeFilePage(kind, file, { path, title: name, description }, text) {
  mkdirSync(new URL(`${file}/..`, dist), { recursive: true });
  const words = escape(description);
  const heading = escape(name);
  const html = await render(kind, path);
  addAnchors(path, html, /<h[1-6]\b[^>]*?\sid="([^"]+)"/g);
  const doc = shell
    .replace(mount, `<div id="root" data-page="${kind}">${html}</div>`)
    .replace(/<title>[^<]*<\/title>/, `<title>${heading}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${words}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${ORIGIN}${path}$2`)
    .replace(
      /(<link rel="alternate" type="text\/markdown" href=")[^"]*(")/,
      `$1${ORIGIN}${path}.md$2`,
    )
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${ORIGIN}${path}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${heading}$2`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${words}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${heading}$2`)
    .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, `$1${words}$2`);
  writeFileSync(new URL(`${file}.html`, dist), withStructuredData(doc, structuredData(kind, path)));
  writeFileSync(new URL(`${file}.md`, dist), text);
  twins.push({ source: `${file}.md`, path, text });
}

// The blog: a page per file under `blog/`, with its Markdown beside it.
for (const post of posts) {
  await writeFilePage(
    'blog',
    `blog/${post.slug}`,
    { ...post, title: title('blog', post.path) },
    markdownTwin({ ...post, description: `${post.description}\n\n${post.date}` }, ORIGIN),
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

const missing = shell
  .replace(mount, `<div id="root" data-page="not-found">${await render('not-found', '/404')}</div>`)
  .replace(/<title>[^<]*<\/title>/, `<title>${title('not-found')}</title>`)
  .replace(/\s*<link rel="canonical"[^>]*\/>/, '')
  .replace(/\s*<link rel="alternate" type="text\/markdown"[^>]*\/>/, '')
  .replace(/\s*<meta\s+(property="og:|name="twitter:)[^>]*\/>/g, '')
  .replace(
    '<meta name="viewport"',
    '<meta name="robots" content="noindex" />\n    <meta name="viewport"',
  );
writeFileSync(new URL('404.html', dist), missing);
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

// The sitemap dates a site page today, the day it was built, a post the day
// it was published, and a docs page the day it was last committed.
writeFileSync(
  new URL('sitemap.xml', dist),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[
  ...PAGES.filter(({ index = true, frame = false }) => index && !frame).map(({ path }) => [
    path,
    today,
  ]),
  ...posts.map((post) => [post.path, post.date]),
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
// Markdown mirror; llms-full.txt: the same pages' whole Markdown in one
// file.
const intro = `# Hearthscale

> The local AI platform, built for everyone, not just developers. Text, voice, image and music models. Free, private, no setup needed.

Hearthscale is a desktop app for Windows and Linux that runs AI models on your own computer, and the platform for the apps and agents that use them. Apps are installed from its Marketplace, each runs in a sandbox at the permission level you set, and Hearthscale Server runs a model on one machine so every computer you own can use it.
`;
const listed = PAGES.filter(({ index = true, frame = false }) => index && !frame);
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

Read it when a person asks about Hearthscale: what it is, how to install it, which computers and models it runs, what it costs, how its permission levels and its sandbox work, or how to share one computer's models with others. Read the developer documentation to build, test and publish an app, a connector, a skill or a theme for Hearthscale, and the Marketplace api to list what its Marketplace offers.

## For agents

- Every page is plain Markdown at its address with \`.md\` appended, and at its own address when the request asks for \`text/markdown\`.
- [Hearthscale agent skill](${ORIGIN}/.well-known/agent-skills/hearthscale/SKILL.md): how to help a person with Hearthscale, listed in the [agent skills index](${ORIGIN}/.well-known/agent-skills/index.json).
- [The documentation alone](${ORIGIN}/docs/llms.txt), and [every page in one file](${ORIGIN}/llms-full.txt).

## Pages

${listed
  .map(
    ({ path, description }) =>
      `- [${title(pageOf(path), path)}](${ORIGIN}${path}): ${description ?? HOME_DESCRIPTION}`,
  )
  .join('\n')}

## Documentation

Every page below is also plain Markdown at its address with \`.md\` appended; \`${ORIGIN}/docs/manifest.json\` lists the pages and their headings, and \`${ORIGIN}/llms-full.txt\` holds the site's pages and every documentation page in one file.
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
const whole = new Set([...listed.map(({ path }) => path), ...docsPages.map(({ path }) => path)]);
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

console.log(
  `prerendered ${PAGES.map((p) => p.file).join(', ')}, ${docsPages.length} docs pages, 404, sitemap.xml, llms.txt, llms-full.txt and the agent skills index`,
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

/** A page with its structured data, if it has any, at the end of its head. */
function withStructuredData(doc, data) {
  return data
    ? doc.replace('</head>', () => `<script type="application/ld+json">${data}</script></head>`)
    : doc;
}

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

/** The page as Markdown: a front matter of its title, description,
 *  address and date, then its headings, questions, paragraphs, list items,
 *  commands and standalone links, in order. A link inside a paragraph keeps
 *  its address, code and bold keep their marks, and a link drawn as a button
 *  is a line of its own. */
function markdown(html, { title, description, path, date }) {
  const absolute = (href) => (href.startsWith('/') ? ORIGIN + href : href);
  const text = (fragment) =>
    fragment
      .replace(/<br\s*\/?>/g, '\n')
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
  const lines = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `canonical: ${ORIGIN}${path}`,
    `last-updated: ${date}`,
    '---',
    '',
  ];
  let inList = false;
  for (const match of html.matchAll(/<(h1|h2|h3|summary|p|li|pre|a)\b([^>]*)>(.*?)<\/\1>/gs)) {
    const [, tag, attributes, inner] = match;
    if (tag === 'a' && !/class="[^"]*(?:hs-button|site-glass-link)/.test(attributes)) continue;
    if (tag === 'a' && /href="#"/.test(attributes)) continue;
    const body =
      tag === 'a'
        ? text(match[0])
        : tag === 'pre'
          ? `\`\`\`\n${text(inner.replace(/<\/?code\b[^>]*>/g, ''))}\n\`\`\``
          : text(inner);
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
  const ids = anchors.get(path);
  if (ids) return url.hash !== '' && !ids.has(decodeURIComponent(url.hash.slice(1)));
  const file = new URL(`.${path}`, dist);
  return url.hash !== '' || !existsSync(file) || !statSync(file).isFile();
}
