/**
 * The documentation as a module: `virtual:hearthscale-docs` holds every
 * root under `docs/` with its pages — front matter, body, headings, search
 * sections, last commit date — and the sidebar tree its `meta.json` files
 * lay out. Read again whenever a file under `docs/` changes, so an edit
 * shows at once.
 *
 * The layout follows Fumadocs' content conventions. A Markdown file is a
 * page and a folder is a group. The top `meta.json` names the roots in
 * order; a root is a folder whose `meta.json` sets `root: true` with a
 * `title`, a `description` and an `icon`, and the sidebar's picker moves
 * between roots. A folder's `meta.json` names its `title`, an `icon`,
 * `defaultOpen`, and the order of its `pages`, where an entry may be a page
 * or folder name, `---Label---` for a separator, `...` for every page not
 * named, sorted by title, `[Text](url)` for a link, or `!name` to leave one
 * out. A folder's `index.md` is the folder's own page. A page's front
 * matter names its `title` and `description`, and may name an `icon`.
 * Dates come from
 * `docs/last-updated.json`, which `scripts/docs-dates.mjs` writes.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { markdownTwin, outline, parseFrontMatter } from '@hearthscale/ui/docs';
import type { DocsNode, DocsPage, DocsRoot } from './src/docs/model.ts';

const ID = 'virtual:hearthscale-docs';
const RESOLVED = '\0' + ID;
const ROOT = fileURLToPath(new URL('./docs/', import.meta.url));
const ORIGIN = 'https://hearthscale.com';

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
  const { data, body } = parseFrontMatter(readFileSync(file, 'utf8'));
  const key = relative(ROOT, file).split(sep).join('/');
  if (!data.title || !data.description)
    throw new Error(`docs: ${key} names no title or no description in its front matter`);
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
export function readDocs(): DocsRoot[] {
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

/** The Vite plugin that serves the roots as a module and reloads on change. */
export function docsPlugin(): Plugin {
  return {
    name: 'hearthscale-docs',
    resolveId(id) {
      return id === ID ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const roots = readDocs();
      return `export const roots = ${JSON.stringify(roots)};\nexport const pages = roots.flatMap((root) => root.pages);`;
    },
    configureServer(server) {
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
        if (!file.startsWith(ROOT.replace(/[\\/]+$/, '') + sep)) return;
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
