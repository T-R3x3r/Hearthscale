/**
 * The documentation as the site publishes it: `docs/manifest.json` lays out
 * the sidebar tree and names every page with its headings, and each page's
 * Markdown twin stands beside it. Both are read live from the site; the
 * manifest once per run, a page once per run, and a read that fails is
 * forgotten so the next try reads again.
 */

export const DOCS_ORIGIN = 'https://hearthscale.com';

export type DocsNode =
  | { kind: 'page'; slug: string; title: string }
  | { kind: 'folder'; slug: string; title: string; defaultOpen: boolean; children: DocsNode[] }
  | { kind: 'separator'; title: string }
  | { kind: 'link'; title: string; href: string };

export interface DocsHeading {
  id: string;
  text: string;
  depth: number;
}

export interface DocsPageEntry {
  /** '' for the index. */
  slug: string;
  /** The page's address on the site, without the origin. */
  path: string;
  title: string;
  description: string;
  headings: DocsHeading[];
  /** The titles of the folders above the page, outermost first. */
  crumbs: string[];
}

export interface DocsManifest {
  tree: DocsNode[];
  /** Every page, in the order the sidebar shows them. */
  pages: DocsPageEntry[];
}

let manifest: Promise<DocsManifest> | null = null;
const bodies = new Map<string, Promise<string>>();

async function read(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
}

export function fetchManifest(): Promise<DocsManifest> {
  manifest ??= read(`${DOCS_ORIGIN}/docs/manifest.json`)
    .then((response) => response.json() as Promise<DocsManifest>)
    .catch((error: unknown) => {
      manifest = null;
      throw error;
    });
  return manifest;
}

export function fetchPage(entry: DocsPageEntry): Promise<string> {
  let body = bodies.get(entry.slug);
  if (!body) {
    body = read(`${DOCS_ORIGIN}${entry.path}.md`)
      .then((response) => response.text())
      .catch((error: unknown) => {
        bodies.delete(entry.slug);
        throw error;
      });
    bodies.set(entry.slug, body);
  }
  return body;
}
