/**
 * The documentation as a module: `virtual:hearthscale-docs` holds every
 * page under `docs/` with its front matter, body, headings and search
 * sections, and the sidebar tree that `meta.json` files lay out. Read
 * again whenever a file under `docs/` changes, so an edit shows at once.
 *
 * The layout follows Fumadocs' content conventions: a Markdown file is a
 * page, a folder is a group, and a folder's `meta.json` names its title
 * and the order of its pages, where an entry may be a page or folder name,
 * `---Label---` for a separator, `...` for every page not named, sorted
 * by title, `[Text](url)` for a link, or `!name` to leave one out.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { outline, parseFrontMatter } from '@hearthscale/ui/docs';
import type { DocsNode, DocsPage } from './src/docs/model.ts';

const ID = 'virtual:hearthscale-docs';
const RESOLVED = '\0' + ID;
const ROOT = fileURLToPath(new URL('./docs/', import.meta.url));

export interface Docs {
  tree: DocsNode[];
  /** Every page, in the order the sidebar shows them. */
  pages: DocsPage[];
}

interface Meta {
  title?: string;
  description?: string;
  defaultOpen?: boolean;
  pages?: string[];
}

const pathOf = (slug: string): string => (slug ? `/docs/${slug}` : '/docs');

function readPage(file: string, slug: string, crumbs: string[]): DocsPage {
  const { data, body } = parseFrontMatter(readFileSync(file, 'utf8'));
  const title = data.title || slug.split('/').pop() || 'Documentation';
  const { headings, sections } = outline(body, title);
  return {
    slug,
    path: pathOf(slug),
    title,
    description: data.description,
    body,
    headings,
    sections,
    crumbs,
  };
}

/** One folder: its pages and subfolders in the order its `meta.json` sets. */
function readFolder(dir: string, slug: string, crumbs: string[], pages: DocsPage[]): DocsNode[] {
  const metaFile = join(dir, 'meta.json');
  const meta: Meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};
  const entries = readdirSync(dir).filter((name) => name !== 'meta.json' && name !== 'index.md');
  const available = new Map<string, () => DocsNode>();
  for (const name of entries) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      const childSlug = slug ? `${slug}/${name}` : name;
      const childMeta: Meta = existsSync(join(full, 'meta.json'))
        ? JSON.parse(readFileSync(join(full, 'meta.json'), 'utf8'))
        : {};
      const title = childMeta.title ?? name;
      available.set(name, () => {
        const index = join(full, 'index.md');
        if (existsSync(index)) pages.push(readPage(index, childSlug, [...crumbs, title]));
        return {
          kind: 'folder',
          slug: childSlug,
          title,
          defaultOpen: childMeta.defaultOpen ?? false,
          children: readFolder(full, childSlug, [...crumbs, title], pages),
        };
      });
    } else if (name.endsWith('.md')) {
      const base = name.slice(0, -3);
      available.set(base, () => {
        const page = readPage(full, slug ? `${slug}/${base}` : base, crumbs);
        pages.push(page);
        return { kind: 'page', slug: page.slug, title: page.title };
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
        `docs: ${relative(ROOT, metaFile)} names "${entry}", which is not in ${relative(ROOT, dir) || '.'}`,
      );
    nodes.push(make());
  }
  return nodes;
}

/** The whole tree, read fresh from disk. The index page comes first. */
export function readDocs(): Docs {
  const pages: DocsPage[] = [];
  const index = join(ROOT, 'index.md');
  if (existsSync(index)) pages.push(readPage(index, '', []));
  const tree = readFolder(ROOT, '', [], pages);
  return { tree, pages };
}

/** The Vite plugin that serves the tree as a module and reloads on change. */
export function docsPlugin(): Plugin {
  return {
    name: 'hearthscale-docs',
    resolveId(id) {
      return id === ID ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const docs = readDocs();
      return `export const tree = ${JSON.stringify(docs.tree)};\nexport const pages = ${JSON.stringify(docs.pages)};`;
    },
    configureServer(server) {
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
