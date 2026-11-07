/**
 * The documentation as a module: `virtual:hearthscale-docs` holds every
 * root under `docs/` with its pages and the sidebar tree its `meta.json`
 * files lay out, in Fumadocs' content conventions. Read again whenever a
 * file under `docs/` or a file a page includes changes. A page's
 * `::include{file="…" section="…"}` line takes a section of a Markdown
 * file of the repository, named by its path from the repository's root.
 * Dates come from `docs/last-updated.json`, which `scripts/docs-dates.mjs`
 * writes. `virtual:hearthscale-picture-sizes` holds the width and height of
 * every picture under `public/docs/images`, apart, for a page that shows such
 * a picture to load none of the documentation.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import type { Plugin, ViteDevServer } from 'vite';
import {
  includedFiles,
  markdownTwin,
  outline,
  parseFrontMatter,
  withIncludes,
} from '@hearthscale/ui/docs';
import type { DocsNode, DocsPage, DocsRoot } from './src/docs/model.ts';

const ID = 'virtual:hearthscale-docs';
const RESOLVED = '\0' + ID;
const SIZES_ID = 'virtual:hearthscale-picture-sizes';
const RESOLVED_SIZES = '\0' + SIZES_ID;
const ROOT = fileURLToPath(new URL('./docs/', import.meta.url));
const PICTURES = fileURLToPath(new URL('./public/docs/images/', import.meta.url));
const REPO = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://hearthscale.com';

/** Every file a page has included, by its full path. */
const included = new Set<string>();

interface Meta {
  title?: string;
  description?: string;
  icon?: string;
  root?: boolean;
  defaultOpen?: boolean;
  pages?: string[];
}

const readMeta = (dir: string): Meta => {
  const file = join(dir, 'meta.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Meta) : {};
};

const pathOf = (slug: string): string => `/docs/${slug}`;

function readPage(
  file: string,
  slug: string,
  root: string,
  crumbs: string[],
  dates: Record<string, string>,
): DocsPage {
  const { data, body: source } = parseFrontMatter(readFileSync(file, 'utf8'));
  const key = relative(ROOT, file).split(sep).join('/');
  if (!data.title || !data.description)
    throw new Error(`docs: ${key} names no title or no description in its front matter`);
  for (const name of includedFiles(source)) included.add(join(REPO, name));
  const body = withIncludes(source, (name) => readFileSync(join(REPO, name), 'utf8'));
  const { headings, sections } = outline(body, data.title);
  const lastModified = dates[key];
  if (!lastModified) throw new Error(`docs: last-updated.json has no date for ${key}`);
  return {
    slug,
    path: pathOf(slug),
    root,
    title: data.title,
    description: data.description,
    icon: data.icon || null,
    body,
    headings,
    sections,
    crumbs,
    lastModified,
  };
}

/** One folder: its pages and subfolders in the order its `meta.json` sets. */
function readFolder(
  dir: string,
  slug: string,
  root: string,
  crumbs: string[],
  pages: DocsPage[],
  dates: Record<string, string>,
): DocsNode[] {
  const meta = readMeta(dir);
  const entries = readdirSync(dir).filter((name) => name !== 'meta.json' && name !== 'index.md');
  const available = new Map<string, () => DocsNode>();
  for (const name of entries) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      const childSlug = `${slug}/${name}`;
      const childMeta = readMeta(full);
      const title = childMeta.title ?? name;
      available.set(name, () => {
        const index = join(full, 'index.md');
        if (existsSync(index))
          pages.push(readPage(index, childSlug, root, [...crumbs, title], dates));
        return {
          kind: 'folder',
          slug: childSlug,
          title,
          icon: childMeta.icon ?? null,
          defaultOpen: childMeta.defaultOpen ?? false,
          index: existsSync(index),
          children: readFolder(full, childSlug, root, [...crumbs, title], pages, dates),
        };
      });
    } else if (name.endsWith('.md')) {
      const base = name.slice(0, -3);
      available.set(base, () => {
        const page = readPage(full, `${slug}/${base}`, root, crumbs, dates);
        pages.push(page);
        return { kind: 'page', slug: page.slug, title: page.title, icon: page.icon };
      });
    }
  }
  const order = meta.pages ?? ['...'];
  const excluded = new Set(order.filter((e) => e.startsWith('!')).map((e) => e.slice(1)));
  const named = new Set(order.filter((e) => !e.startsWith('!') && available.has(e)));
  const nodes: DocsNode[] = [];
  for (const entry of order) {
    if (entry.startsWith('!')) continue;
    const separator = /^---(.*)---$/.exec(entry);
    if (separator) {
      nodes.push({ kind: 'separator', title: (separator[1] ?? '').trim() });
      continue;
    }
    const link = /^\[(.*)\]\((.*)\)$/.exec(entry);
    if (link) {
      nodes.push({ kind: 'link', title: link[1] ?? '', href: link[2] ?? '' });
      continue;
    }
    if (entry === '...') {
      const rest = [...available.keys()]
        .filter((name) => !named.has(name) && !excluded.has(name))
        .map((name) => available.get(name)!())
        .sort((a, b) => a.title.localeCompare(b.title));
      nodes.push(...rest);
      continue;
    }
    const make = available.get(entry);
    if (!make)
      throw new Error(
        `docs: ${relative(ROOT, join(dir, 'meta.json'))} names "${entry}", which is not in ${relative(ROOT, dir) || '.'}`,
      );
    nodes.push(make());
  }
  return nodes;
}

/** Every root, read fresh from disk, in the order the top `meta.json` sets. */
function readDocs(): DocsRoot[] {
  const datesFile = join(ROOT, 'last-updated.json');
  if (!existsSync(datesFile))
    throw new Error('docs: last-updated.json is missing; run scripts/docs-dates.mjs');
  const dates = JSON.parse(readFileSync(datesFile, 'utf8')) as Record<string, string>;
  const top = readMeta(ROOT);
  if (!top.pages) throw new Error('docs: the top meta.json names no roots');
  return top.pages.map((name) => {
    const dir = join(ROOT, name);
    const meta = readMeta(dir);
    if (!meta.root || !meta.title || !meta.description || !meta.icon)
      throw new Error(`docs: ${name}/meta.json must set root, title, description and icon`);
    const index = join(dir, 'index.md');
    if (!existsSync(index)) throw new Error(`docs: ${name}/index.md is missing`);
    const pages: DocsPage[] = [readPage(index, name, name, [meta.title], dates)];
    const tree = readFolder(dir, name, name, [meta.title], pages, dates);
    return {
      slug: name,
      title: meta.title,
      description: meta.description,
      icon: meta.icon,
      tree,
      pages,
    };
  });
}

/** The width and height of every picture the pages may show, by its
 *  address, so a page keeps the room of each before it loads. */
async function readPictures(): Promise<Record<string, [number, number]>> {
  const names = readdirSync(PICTURES).filter((name) => /\.(jpe?g|png|webp)$/.test(name));
  const sizes = await Promise.all(
    names.map(async (name) => {
      const { width, height } = await sharp(join(PICTURES, name)).metadata();
      return [`/docs/images/${name}`, [width, height]] as const;
    }),
  );
  return Object.fromEntries(sizes);
}

/** The Vite plugin that serves the roots as a module and reloads on change. */
export function docsPlugin(): Plugin {
  let dev: ViteDevServer | null = null;
  return {
    name: 'hearthscale-docs',
    resolveId(id) {
      if (id === SIZES_ID) return RESOLVED_SIZES;
      return id === ID ? RESOLVED : null;
    },
    async load(id) {
      if (id === RESOLVED_SIZES) {
        return `export const pictures = ${JSON.stringify(await readPictures())};`;
      }
      if (id !== RESOLVED) return null;
      const roots = readDocs();
      dev?.watcher.add([...included]);
      return `export const roots = ${JSON.stringify(roots)};\nexport const pages = roots.flatMap((root) => root.pages);`;
    },
    configureServer(server) {
      dev = server;
      // The Markdown twin of each page, at its address with `.md`
      // appended, as the built site serves it.
      server.middlewares.use((req, res, next) => {
        const match = /^\/docs\/(.+)\.md$/.exec(req.url ?? '');
        if (!match) return next();
        const page = readDocs()
          .flatMap((root) => root.pages)
          .find((entry) => entry.slug === match[1]);
        if (!page) return next();
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.end(markdownTwin(page, ORIGIN));
      });
      server.watcher.add(ROOT);
      const changed = (file: string) => {
        if (!file.startsWith(ROOT.replace(/[\\/]+$/, '') + sep) && !included.has(file)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('change', changed);
      server.watcher.on('add', changed);
      server.watcher.on('unlink', changed);
    },
  };
}
