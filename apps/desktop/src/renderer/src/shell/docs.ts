/**
 * Every documentation URL the client can produce. The table is
 * `docs-map.json`, which the landing's build reads too, and the `satisfies`
 * clause below is what fails the typecheck when a settings page has no
 * documentation page. An unknown page or an unknown anchor throws by name:
 * a link to the index instead would hide the mistake.
 */
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry } from '@hearthscale/contract';
import map from './docs-map.json';
import { appOfPage, type CorePageId } from './settings/corePages.tsx';

const DOCS_ROOT = 'https://hearthscale.com/docs/';

type DocsEntry = { path: string; rows: string[] };

const PAGES: Record<string, DocsEntry> = map.pages satisfies Record<CorePageId, DocsEntry>;

/** The targets the client names that are not settings pages. */
const CONCEPTS: Record<string, DocsEntry> = map.concepts;

function urlOf(table: Record<string, DocsEntry>, name: string, row?: string): string {
  const entry = table[name];
  if (!entry) throw new Error(`docs: no page for ${name}`);
  if (row === undefined) return `${DOCS_ROOT}${entry.path}/`;
  if (!entry.rows.includes(row)) throw new Error(`docs: no anchor for ${name}/${row}`);
  return `${DOCS_ROOT}${entry.path}/#${row}`;
}

/** The page a settings page documents, and the anchor of one of its rows. */
export function docsUrl(page: string, row?: string): string {
  return urlOf(PAGES, page, row);
}

/**
 * What the Help button opens over what is on screen: the index with the
 * settings mode closed, a settings page's own documentation otherwise. An
 * app documents itself; a plugin is a connector with a manifest, so it is
 * documented as one. A page id with a detail after it — `connectors/<id>` —
 * carries the same page as its root.
 */
export function helpUrl(page: string | null, apps: AppCatalogEntry[]): string {
  if (page === null) return DOCS_ROOT;
  const app = appOfPage(page, apps);
  if (app)
    return isPlugin(app.manifest) ? docsUrl('connectors', 'plugins') : urlOf(CONCEPTS, 'app');
  const slash = page.indexOf('/');
  return docsUrl(slash === -1 ? page : page.slice(0, slash));
}
