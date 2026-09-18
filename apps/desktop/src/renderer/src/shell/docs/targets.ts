/**
 * Every documentation page the client can open. The table is `map.json`,
 * and the `satisfies` clause below is what fails the typecheck when a
 * settings page has no documentation page. An unknown page or an unknown
 * anchor throws by name: a link to the index instead would hide the
 * mistake.
 */
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry } from '@hearthscale/contract';
import map from './map.json';
import { appOfPage, type CorePageId } from '../settings/corePages.tsx';

/** A place in the documentation: a page by its slug, and a heading on it. */
export interface DocsTarget {
  /** `app` for the desktop app's index, `app/start/install` and so on. */
  slug: string;
  hash: string | null;
}

type DocsEntry = { path: string; rows: string[] };

const PAGES: Record<string, DocsEntry> = map.pages satisfies Record<CorePageId, DocsEntry>;

/** The targets the client names that are not settings pages. */
const CONCEPTS: Record<string, DocsEntry> = map.concepts;

function targetOf(table: Record<string, DocsEntry>, name: string, row?: string): DocsTarget {
  const entry = table[name];
  if (!entry) throw new Error(`docs: no page for ${name}`);
  if (row === undefined) return { slug: entry.path, hash: null };
  if (!entry.rows.includes(row)) throw new Error(`docs: no anchor for ${name}/${row}`);
  return { slug: entry.path, hash: row };
}

/** The page a settings page documents, and the anchor of one of its rows. */
export function docsTarget(page: string, row?: string): DocsTarget {
  return targetOf(PAGES, page, row);
}

/** What the Help button opens over the Marketplace mode. */
export function marketHelp(): DocsTarget {
  return targetOf(CONCEPTS, 'marketplace');
}

/**
 * What the Help button opens over what is on screen: the index with the
 * settings mode closed, a settings page's own documentation otherwise. An
 * app documents itself; a plugin is a connector with a manifest, so it is
 * documented as one. A page id with a detail after it — `connectors/<id>` —
 * carries the same page as its root.
 */
export function helpTarget(page: string | null, apps: AppCatalogEntry[]): DocsTarget {
  if (page === null) return { slug: 'app', hash: null };
  const app = appOfPage(page, apps);
  if (app)
    return isPlugin(app.manifest) ? docsTarget('connectors', 'plugins') : targetOf(CONCEPTS, 'app');
  const slash = page.indexOf('/');
  return docsTarget(slash === -1 ? page : page.slice(0, slash));
}
