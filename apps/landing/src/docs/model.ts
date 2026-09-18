/** The shape of the documentation: its roots, their pages, and the sidebar
 *  tree of each. */
import type { Heading, Section } from '@hearthscale/ui/docs';

export interface DocsPage {
  /** `app`, `app/start/install`, `cli` and so on; the root's own index
   *  carries the root's slug. */
  slug: string;
  /** The page's address on the site. */
  path: string;
  /** The slug of the root the page belongs to. */
  root: string;
  title: string;
  description: string;
  /** A Remix Icon name, when the page names one in its front matter. */
  icon: string | null;
  body: string;
  headings: Heading[];
  sections: Section[];
  /** The titles of the folders above the page, outermost first, the root
   *  included. */
  crumbs: string[];
  /** When the page was last committed, as an ISO date. */
  lastModified: string;
}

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

/** One documentation, chosen from the sidebar's picker: the desktop app,
 *  the server, the command line, the marketplace. */
export interface DocsRoot {
  slug: string;
  title: string;
  description: string;
  icon: string;
  tree: DocsNode[];
  /** Every page of the root, in the order the sidebar shows them, the
   *  index first. */
  pages: DocsPage[];
}
