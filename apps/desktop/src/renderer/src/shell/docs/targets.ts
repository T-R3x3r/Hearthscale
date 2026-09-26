/**
 * Every documentation page the client can open. The table is `map.json`,
 * and the `satisfies` clause below is what fails the typecheck when a
 * settings page has no documentation page. An unknown page or an unknown
 * anchor throws by name: a link to the index instead would hide the
 * mistake.
 */
import map from './map.json';
import { appOfPage, connectorOfPage, type CorePageId } from '../settings/corePages.tsx';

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

/** The documentation of one row of a settings page, or null for a row
 *  its page does not document. */
export function rowDocs(page: string, row: string): DocsTarget | null {
  const entry = PAGES[page];
  return entry?.rows.includes(row) ? { slug: entry.path, hash: row } : null;
}

/** What the Help button opens over the Marketplace mode. */
export function marketHelp(): DocsTarget {
  return targetOf(CONCEPTS, 'marketplace');
}

/**
 * What the Help button opens over what is on screen: the index with the
 * settings mode closed, a settings page's own documentation otherwise; an
 * app's page opens the apps page, a connector's the connectors page.
 */
export function helpTarget(page: string | null): DocsTarget {
  if (page === null) return { slug: 'app', hash: null };
  if (appOfPage(page) !== null) return targetOf(CONCEPTS, 'app');
  if (connectorOfPage(page) !== null) return docsTarget('connectors');
  return docsTarget(page);
}
