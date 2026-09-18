/** The shape of the documentation: a page, and a node of the sidebar tree. */
import type { Heading, Section } from '@hearthscale/ui/docs';

export interface DocsPage {
  /** '' for the index, `install`, `advanced/import` and so on. */
  slug: string;
  /** The page's address on the site. */
  path: string;
  title: string;
  description: string;
  body: string;
  headings: Heading[];
  sections: Section[];
  /** The titles of the folders above the page, outermost first. */
  crumbs: string[];
}

export type DocsNode =
  | { kind: 'page'; slug: string; title: string }
  | { kind: 'folder'; slug: string; title: string; defaultOpen: boolean; children: DocsNode[] }
  | { kind: 'separator'; title: string }
  | { kind: 'link'; title: string; href: string };
