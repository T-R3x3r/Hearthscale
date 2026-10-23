/**
 * The documentation of this version of Hearthscale, as the site's build
 * writes it and this build carries it: `docs/manifest.json` names every
 * root — the desktop app, the server, the command line, the marketplace —
 * with its sidebar tree and its pages and their headings, and each page's
 * Markdown twin stands beside it. Both are read from the copy once per
 * run: the manifest when the documentation opens, and every page straight
 * after it. A read that fails is forgotten, so the next try reads again.
 */

/** The copy of the documentation this build carries. */
const COPY = 'hs-docs://copy';

/** The published site, which the documentation's links name. */
export const SITE = 'https://hearthscale.com';

export type DocsNode =
  | { kind: 'page'; slug: string; title: string; icon: string | null }
  | {
      kind: 'folder';
      slug: string;
      title: string;
      icon: string | null;
      defaultOpen: boolean;
      /** True when the folder has an index page of its own at its slug. */
      index: boolean;
      children: DocsNode[];
    }
  | { kind: 'separator'; title: string }
  | { kind: 'link'; title: string; href: string };

interface DocsHeading {
  id: string;
  text: string;
  depth: number;
}

interface DocsPageEntry {
  /** `app`, `app/start/install`, `cli` and so on. */
  slug: string;
  /** The page's address on the site, without the origin. */
  path: string;
  title: string;
  description: string;
  headings: DocsHeading[];
  /** The titles of the folders above the page, outermost first, the root
   *  included. */
  crumbs: string[];
  /** When the page was last committed, as an ISO date. */
  lastModified: string;
}

export interface DocsRoot {
  slug: string;
  title: string;
  description: string;
  /** A documentation icon name, `hearthscale` for the mark. */
  icon: string;
  tree: DocsNode[];
  /** Every page of the root, in sidebar order, the index first. */
  pages: DocsPageEntry[];
}

export interface DocsManifest {
  roots: DocsRoot[];
}

/** The page at a slug, across every root. */
export function pageOf(manifest: DocsManifest, slug: string): DocsPageEntry | undefined {
  for (const root of manifest.roots) {
    const page = root.pages.find((entry) => entry.slug === slug);
    if (page) return page;
  }
  return undefined;
}

/** The root a slug belongs to: the one whose slug the page's starts with. */
export function rootOf(manifest: DocsManifest, slug: string): DocsRoot | undefined {
  return manifest.roots.find((root) => slug === root.slug || slug.startsWith(`${root.slug}/`));
}

let manifest: Promise<DocsManifest> | null = null;
const bodies = new Map<string, Promise<string>>();

async function read(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
}

export function fetchManifest(): Promise<DocsManifest> {
  manifest ??= read(`${COPY}/docs/manifest.json`)
    .then((response) => response.json() as Promise<DocsManifest>)
    .then((read) => {
      for (const root of read.roots) for (const page of root.pages) fetchPage(page).catch(() => {});
      return read;
    })
    .catch((error: unknown) => {
      manifest = null;
      throw error;
    });
  return manifest;
}

/** A twin names its pictures on the site; they are read from the copy. */
const picturesFromDocs = (text: string) =>
  text.replace(/!\[([^\]]*)\]\(https?:\/\/[^/)\s]+\/docs\//g, `![$1](${COPY}/docs/`);

export function fetchPage(entry: DocsPageEntry): Promise<string> {
  let body = bodies.get(entry.slug);
  if (!body) {
    body = read(`${COPY}${entry.path}.md`)
      .then((response) => response.text())
      .then(picturesFromDocs)
      .catch((error: unknown) => {
        bodies.delete(entry.slug);
        throw error;
      });
    bodies.set(entry.slug, body);
  }
  return body;
}
