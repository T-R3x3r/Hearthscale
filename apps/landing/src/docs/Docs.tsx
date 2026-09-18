import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import MiniSearch from 'minisearch';
import {
  BrandMark,
  CloseGlyph,
  CopyGlyph,
  DocsIcon,
  DocsMarkdown,
  ChevronDownGlyph,
  IconButton,
  Lockup,
  Mark,
  MenuSurface,
  MItem,
  MoonGlyph,
  SearchGlyph,
  SettingsSearch,
  SideNarrowGlyph,
  SideWideGlyph,
  SunGlyph,
  anchorFrom,
  type MenuAnchor,
} from '@hearthscale/ui';
import { pages, roots } from 'virtual:hearthscale-docs';
import type { DocsNode, DocsPage, DocsRoot } from './model.ts';

type Scheme = 'light' | 'dark';

/** The page at an address under `/docs`; `/docs` itself is the first
 *  root's index. */
export function docsPageAt(pathname: string): DocsPage | undefined {
  const slug = pathname.replace(/^\/docs\/?/, '').replace(/\/+$/, '');
  if (!slug) return roots[0]?.pages[0];
  return pages.find((page) => page.slug === slug);
}

/** The title a docs address shows on the tab. */
export function docsTitle(pathname: string): string {
  const page = docsPageAt(pathname);
  return page ? `${page.title} - Hearthscale Docs` : 'Docs - Hearthscale';
}

const PROMPT = (url: string) => `Read ${url}, I want to ask questions about it.`;

/** Where "Open" hands the page. Each tool takes the prompt in its own
 *  address and opens in a new tab; Hearthscale's own scheme asks the
 *  browser to hand the prompt to the desktop app, so it opens in place. */
const OPEN_IN = [
  { name: 'ChatGPT', brand: 'openai', url: (p: string) => `https://chatgpt.com/?q=${p}` },
  { name: 'Claude', brand: 'claude', url: (p: string) => `https://claude.ai/new?q=${p}` },
  {
    name: 'Cursor',
    brand: 'cursor',
    url: (p: string) => `cursor://anysphere.cursor-deeplink/prompt?text=${p}`,
  },
] as const;

const leaves = <DocsIcon name="external-link-line" size={13} />;

/** The key under which this browser remembers a folded sidebar. */
const FOLDED = 'docs-sidebar-folded';

const SIDEBAR = 268;
const CONTENT = 1016;

/** Where the open sidebar's left edge rests: after the gutter the grid
 *  leaves when the window is wider than the sidebar, the page column and
 *  the contents column together. */
function openSidebarLeft(el: HTMLElement): number {
  const width = el.closest('.docs')?.clientWidth ?? window.innerWidth;
  return Math.max(0, (width - SIDEBAR - CONTENT - SIDEBAR) / 2);
}

const rootOf = (page: DocsPage): DocsRoot => roots.find((root) => root.slug === page.root)!;

/**
 * The documentation, in the shape of Fumadocs: a sidebar with the search,
 * the picker between the roots and the chapters, which folds away to a
 * small panel and swings back in while the pointer rests at the left
 * edge; the page with its title, actions, body, last-updated date,
 * feedback and the pages either side; and the contents column with the
 * line that follows the reading. Moving between pages stays on this
 * screen; the address, the title and the scroll position follow.
 */
export function Docs({
  path,
  scheme,
  onScheme,
}: {
  path: string;
  scheme: Scheme;
  onScheme: (scheme: Scheme) => void;
}) {
  const [current, setCurrent] = useState<DocsPage>(() => docsPageAt(path) ?? roots[0]!.pages[0]!);
  const [query, setQuery] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [folded, setFolded] = useState(false);
  const [searching, setSearching] = useState(false);
  const root = rootOf(current);
  const aside = useRef<HTMLElement>(null);
  /** Where the sidebar's left edge is meant to be, or null before it has
   *  stood anywhere. */
  const rested = useRef<number | null>(null);
  /** Where the sidebar's left edge is on screen, mid-slide included. */
  const visual = useRef(0);
  const slide = useRef<{ target: number; frame: number } | null>(null);
  const hover = useEdgeHover(folded, () => slide.current !== null);

  // A sidebar this browser folded before opens folded, with no slide:
  // the fold is where it starts, not a change from somewhere.
  useEffect(() => {
    if (localStorage.getItem(FOLDED) === 'true') {
      rested.current = null;
      setFolded(true);
    }
  }, []);

  // Open, the sidebar stands in its column; folded, it waits off the left
  // edge; hovered, it rests 8px in. A change between two of them is one
  // slide from where the sidebar was to where it will rest, drawn frame
  // by frame against wherever the grid has put it meanwhile, since the
  // column opens under it at the same time.
  useLayoutEffect(() => {
    const el = aside.current;
    if (!el) return;
    const target = folded ? (hover.hovered ? 8 : -SIDEBAR) : openSidebarLeft(el);
    const prev = rested.current;
    rested.current = target;
    if (slide.current?.target === target) return;
    if (slide.current) cancelAnimationFrame(slide.current.frame);
    slide.current = null;
    if (prev === null || Math.abs(visual.current - target) < 0.5) {
      visual.current = target;
      el.style.transform = '';
      return;
    }
    const from = visual.current;
    const start = performance.now();
    const paint = (now: number) => {
      const t = Math.min(1, (now - start) / 280);
      const eased = 1 - Math.pow(1 - t, 3);
      const wanted = from + (target - from) * eased;
      el.style.transform = 'none';
      const standing = el.getBoundingClientRect().left;
      visual.current = wanted;
      if (t < 1) {
        el.style.transform = `translateX(${wanted - standing}px)`;
        slide.current = { target, frame: requestAnimationFrame(paint) };
      } else {
        el.style.transform = '';
        slide.current = null;
      }
    };
    paint(start);
  }, [folded, hover.hovered]);

  const fold = (next: boolean) => {
    setFolded(next);
    localStorage.setItem(FOLDED, String(next));
  };

  const go = (href: string) => {
    const [pathname, hash] = href.split('#');
    const page = docsPageAt(pathname ?? '');
    if (!page) {
      location.href = href;
      return;
    }
    history.pushState(null, '', href);
    setCurrent(page);
    setDrawer(false);
    setQuery('');
    requestAnimationFrame(() => {
      const target = hash ? document.getElementById(hash) : null;
      if (target) target.scrollIntoView();
      else window.scrollTo(0, 0);
    });
  };

  useEffect(() => {
    const back = () => {
      const page = docsPageAt(location.pathname);
      if (page) setCurrent(page);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    document.title = docsTitle(current.path);
  }, [current]);

  const index = root.pages.indexOf(current);
  const previous = index > 0 ? root.pages[index - 1] : undefined;
  const next = root.pages[index + 1];
  const home = root.pages[0]!;

  return (
    <div
      className="docs"
      data-drawer={drawer}
      data-folded={folded}
      data-hovered={folded && hover.hovered}
    >
      <div className="docs-topbar">
        <IconButton size="sm" aria-label="Open the chapters" onClick={() => setDrawer(true)}>
          <DocsIcon name="align-left" size={15} />
        </IconButton>
        <a href="/" className="docs-brand" aria-label="Hearthscale">
          <Lockup />
        </a>
        <IconButton size="sm" aria-label="Search" onClick={() => setSearching(true)}>
          <SearchGlyph size={15} />
        </IconButton>
      </div>
      {drawer && <div className="docs-scrim" onClick={() => setDrawer(false)} />}
      <div className="docs-side" aria-hidden="true">
        <div className="site-field docs-field">
          <div className="site-tint" />
        </div>
      </div>
      <div className="docs-sidebar-slot">
        {folded && <div className="docs-edge" {...hover.handlers} />}
        <aside ref={aside} className="docs-sidebar" {...hover.handlers}>
          <div className="docs-sidebar-head">
            <div className="docs-sidebar-brand">
              <a href="/" className="docs-brand" aria-label="Hearthscale">
                <Lockup />
              </a>
              <IconButton
                size="lg"
                className="docs-fold"
                aria-label={folded ? 'Keep the chapters open' : 'Fold the chapters away'}
                onClick={() => fold(!folded)}
              >
                {folded ? <SideWideGlyph size={22} /> : <SideNarrowGlyph size={22} />}
              </IconButton>
              <IconButton
                size="sm"
                className="docs-drawer-close"
                aria-label="Close the chapters"
                onClick={() => setDrawer(false)}
              >
                <CloseGlyph size={14} />
              </IconButton>
            </div>
            <SettingsSearch value={query} placeholder="Search" onChange={setQuery} />
            <RootPicker current={root} page={current} go={go} />
          </div>
          <nav className="docs-tree" aria-label="Chapters">
            {query.trim() ? (
              <Hits query={query} rootSlug={null} go={go} />
            ) : (
              <>
                <a
                  href={home.path}
                  className="docs-item"
                  data-depth={0}
                  data-active={home.slug === current.slug}
                  onClick={(e) => {
                    e.preventDefault();
                    go(home.path);
                  }}
                >
                  <DocsIcon name="book-open-line" size={16} />
                  {home.title}
                </a>
                <Tree nodes={root.tree} depth={0} current={current} go={go} />
              </>
            )}
          </nav>
          <div className="docs-sidebar-foot">
            <IconButton
              size="sm"
              aria-label="Switch between light and dark"
              onClick={() => onScheme(scheme === 'dark' ? 'light' : 'dark')}
            >
              {scheme === 'dark' ? <SunGlyph size={14} /> : <MoonGlyph size={14} />}
            </IconButton>
          </div>
        </aside>
      </div>
      <div className="docs-rail" data-shown={folded && !hover.hovered}>
        <IconButton size="lg" aria-label="Keep the chapters open" onClick={() => fold(false)}>
          <SideWideGlyph size={22} />
        </IconButton>
        <IconButton size="lg" aria-label="Search" onClick={() => setSearching(true)}>
          <SearchGlyph size={21} />
        </IconButton>
      </div>
      <main className="docs-main">
        <article className="docs-article">
          <h1 className="docs-title">{current.title}</h1>
          {current.description && <p className="docs-description">{current.description}</p>}
          <Actions page={current} />
          <DocsMarkdown key={current.slug} source={current.body} onNavigate={go} />
          <div className="docs-foot">
            <LastUpdated date={current.lastModified} />
            <Feedback key={current.slug} path={current.path} />
          </div>
          <div className="docs-pager" data-both={Boolean(previous && next)}>
            {previous && <PagerCard page={previous} side="previous" go={go} />}
            {next && <PagerCard page={next} side="next" go={go} />}
          </div>
        </article>
      </main>
      <Contents key={current.slug} page={current} />
      {searching && <SearchDialog go={go} onClose={() => setSearching(false)} />}
    </div>
  );
}

/**
 * Whether the pointer rests at the left edge while the sidebar is folded,
 * the way Fumadocs swings it back in: a rest on the edge or on the
 * sidebar itself counts, a touch never does, nothing counts while the
 * sidebar is mid-slide — folding puts it under a pointer that has not
 * moved — and leaving towards the window's edge waits half a second
 * before letting go.
 */
function useEdgeHover(folded: boolean, sliding: () => boolean) {
  const [hovered, setHovered] = useState(false);
  const timer = useRef(0);
  useEffect(() => {
    if (!folded) setHovered(false);
  }, [folded]);
  const handlers = {
    onPointerEnter: (e: ReactPointerEvent) => {
      if (!folded || e.pointerType === 'touch' || sliding()) return;
      window.clearTimeout(timer.current);
      setHovered(true);
    },
    onPointerLeave: (e: ReactPointerEvent) => {
      if (!folded || e.pointerType === 'touch' || sliding()) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(
        () => setHovered(false),
        Math.min(e.clientX, document.body.clientWidth - e.clientX) > 100 ? 0 : 500,
      );
    },
  };
  return { hovered, handlers };
}

/** A root's icon at full ink, whatever the row around it draws in. */
function RootIcon({ root, size }: { root: DocsRoot; size: number }) {
  return (
    <span className="docs-root-icon">
      <DocsIcon name={root.icon} size={size} />
    </span>
  );
}

/** The picker between the roots: the one on screen, and a menu of the
 *  rest. Switching lands on the same page in the other root when it has
 *  one, and on its index otherwise. */
function RootPicker({
  current,
  page,
  go,
}: {
  current: DocsRoot;
  page: DocsPage;
  go: (href: string) => void;
}) {
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const relative = page.slug.slice(current.slug.length);
  return (
    <>
      <button
        type="button"
        className="docs-root"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onClick={(event) => setMenu(anchorFrom('root', event))}
      >
        <RootIcon root={current} size={16} />
        <span className="docs-root-title">{current.title}</span>
        <DocsIcon name="expand-up-down-line" size={14} />
      </button>
      {menu && (
        <MenuSurface anchor={menu} align="left" onDismiss={() => setMenu(null)} minWidth={236}>
          {roots.map((root) => (
            <MItem
              key={root.slug}
              icon={<RootIcon root={root} size={14} />}
              label={root.title}
              onClick={() => {
                setMenu(null);
                const same = root.pages.find((p) => p.slug === root.slug + relative);
                go((same ?? root.pages[0]!).path);
              }}
            />
          ))}
        </MenuSurface>
      )}
    </>
  );
}

/** The chapters of a root: folders that open and close, pages, the
 *  separators and links a folder's order names. */
function Tree({
  nodes,
  depth,
  current,
  go,
}: {
  nodes: DocsNode[];
  depth: number;
  current: DocsPage;
  go: (href: string) => void;
}) {
  return (
    <>
      {nodes.map((node, i) => {
        switch (node.kind) {
          case 'separator':
            return (
              <div key={`sep-${i}`} className="docs-separator" data-first={i === 0}>
                {node.title}
              </div>
            );
          case 'link':
            return (
              <a key={`link-${i}`} href={node.href} className="docs-item" data-depth={depth}>
                <DocsIcon name="link" size={16} />
                {node.title}
              </a>
            );
          case 'page':
            return (
              <a
                key={node.slug}
                href={`/docs/${node.slug}`}
                className="docs-item"
                data-depth={depth}
                data-active={node.slug === current.slug}
                onClick={(e) => {
                  e.preventDefault();
                  go(`/docs/${node.slug}`);
                }}
              >
                {node.icon && <DocsIcon name={node.icon} size={16} />}
                {node.title}
              </a>
            );
          case 'folder':
            return <Folder key={node.slug} node={node} depth={depth} current={current} go={go} />;
        }
      })}
    </>
  );
}

function Folder({
  node,
  depth,
  current,
  go,
}: {
  node: DocsNode & { kind: 'folder' };
  depth: number;
  current: DocsPage;
  go: (href: string) => void;
}) {
  const inside = current.slug === node.slug || current.slug.startsWith(`${node.slug}/`);
  const [open, setOpen] = useState(node.defaultOpen || inside);
  useEffect(() => {
    if (inside) setOpen(true);
  }, [inside]);
  const label = (
    <>
      {node.icon && <DocsIcon name={node.icon} size={16} />}
      <span className="docs-item-text">{node.title}</span>
      <ChevronDownGlyph size={14} className="docs-chevron" />
    </>
  );
  return (
    <div className="docs-folder" data-open={open}>
      {node.index ? (
        <a
          href={`/docs/${node.slug}`}
          className="docs-item"
          data-depth={depth}
          data-active={current.slug === node.slug}
          onClick={(e) => {
            e.preventDefault();
            if ((e.target as HTMLElement).closest('.docs-chevron')) {
              setOpen((o) => !o);
              return;
            }
            setOpen(true);
            go(`/docs/${node.slug}`);
          }}
        >
          {label}
        </a>
      ) : (
        <button
          type="button"
          className="docs-item"
          data-depth={depth}
          onClick={() => setOpen((o) => !o)}
        >
          {label}
        </button>
      )}
      {open && (
        <div className="docs-folder-children" data-depth={depth + 1}>
          <Tree nodes={node.children} depth={depth + 1} current={current} go={go} />
        </div>
      )}
    </div>
  );
}

interface Hit {
  id: string;
  slug: string;
  root: string;
  title: string;
  heading: string;
  text: string;
  path: string;
}

let engine: MiniSearch<Hit> | null = null;

/** The index over every page's sections, built on the first search. */
function searchIndex(): MiniSearch<Hit> {
  if (engine) return engine;
  engine = new MiniSearch<Hit>({
    fields: ['title', 'heading', 'text'],
    storeFields: ['slug', 'root', 'title', 'heading', 'text', 'path'],
    searchOptions: { boost: { title: 3, heading: 2 }, prefix: true, fuzzy: 0.2 },
  });
  engine.addAll(
    pages.flatMap((page) =>
      page.sections.map((section) => ({
        id: `${page.slug}#${section.id}`,
        slug: page.slug,
        root: page.root,
        title: page.title,
        heading: section.heading,
        text: section.text,
        path: section.id ? `${page.path}#${section.id}` : page.path,
      })),
    ),
  );
  return engine;
}

interface Group {
  page: DocsPage;
  headings: Hit[];
}

/** The pages that match a query, each with the headings on it that did,
 *  within one root or across all of them. */
function search(query: string, rootSlug: string | null): Group[] {
  const hits = searchIndex()
    .search(query, rootSlug ? { filter: (hit) => hit.root === rootSlug } : {})
    .slice(0, 16) as unknown as Hit[];
  const byPage = new Map<string, Hit[]>();
  for (const hit of hits) {
    const list = byPage.get(hit.slug) ?? [];
    list.push(hit);
    byPage.set(hit.slug, list);
  }
  return [...byPage.entries()].map(([slug, list]) => ({
    page: pages.find((p) => p.slug === slug)!,
    headings: list.filter((hit) => hit.path.includes('#')),
  }));
}

/** The pages and headings that match the search, in the sidebar's own
 *  rows: a page, then the headings on it that matched. */
function Hits({
  query,
  rootSlug,
  go,
}: {
  query: string;
  rootSlug: string | null;
  go: (href: string) => void;
}) {
  const groups = useMemo(() => search(query, rootSlug), [query, rootSlug]);
  if (groups.length === 0) return <div className="docs-empty">Nothing found for “{query}”.</div>;
  return (
    <>
      {groups.map(({ page, headings }) => (
        <div key={page.slug} className="docs-hit-group">
          <a
            href={page.path}
            className="docs-item docs-hit-page"
            onClick={(e) => {
              e.preventDefault();
              go(page.path);
            }}
          >
            <span className="docs-hit-crumbs">{page.crumbs.join(' › ')}</span>
            <span>{page.title}</span>
          </a>
          {headings.map((hit) => (
            <a
              key={hit.id}
              href={hit.path}
              className="docs-item docs-hit-heading"
              onClick={(e) => {
                e.preventDefault();
                go(hit.path);
              }}
            >
              <DocsIcon name="hashtag" size={14} />
              {hit.heading}
            </a>
          ))}
        </div>
      ))}
    </>
  );
}

/**
 * Search in the middle of the window, for a folded sidebar and a narrow
 * screen: the field, a filter that narrows the search from every root to
 * one, and the matching pages with their headings. Escape closes it.
 */
function SearchDialog({ go, onClose }: { go: (href: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<DocsRoot | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  // The page behind the dialog holds still; the gutter it kept for its
  // scrollbar stays, so nothing shifts.
  useEffect(() => {
    const { overflow, scrollbarGutter } = document.documentElement.style;
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.scrollbarGutter = 'stable';
    return () => {
      document.documentElement.style.overflow = overflow;
      document.documentElement.style.scrollbarGutter = scrollbarGutter;
    };
  }, []);
  const open = (href: string) => {
    onClose();
    go(href);
  };
  return (
    <div className="docs-search" onClick={onClose}>
      <div
        className="docs-search-panel site-glass"
        role="dialog"
        aria-label="Search the documentation"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="docs-search-field">
          <SearchGlyph size={18} />
          <input
            ref={input}
            type="search"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="docs-search-esc" onClick={onClose}>
            Esc
          </button>
        </div>
        <div className="docs-search-filter">
          <span>Filter</span>
          <button
            type="button"
            className="docs-search-scope"
            aria-haspopup="menu"
            onClick={(e) => setMenu(anchorFrom('scope', e))}
          >
            {scope && <RootIcon root={scope} size={14} />}
            {scope ? scope.title : 'All'}
            <ChevronDownGlyph size={12} />
          </button>
          {menu && (
            <MenuSurface anchor={menu} align="left" onDismiss={() => setMenu(null)} minWidth={300}>
              <MItem
                label="All"
                checked={scope === null}
                onClick={() => {
                  setScope(null);
                  setMenu(null);
                }}
              />
              {roots.map((root) => (
                <MItem
                  key={root.slug}
                  icon={<RootIcon root={root} size={14} />}
                  label={root.title}
                  checked={scope?.slug === root.slug}
                  onClick={() => {
                    setScope(root);
                    setMenu(null);
                  }}
                />
              ))}
            </MenuSurface>
          )}
        </div>
        {query.trim() && (
          <div className="docs-search-results">
            <Hits query={query} rootSlug={scope?.slug ?? null} go={open} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Copy Markdown, and Open in a tool that reads the page. */
function Actions({ page }: { page: DocsPage }) {
  const [copied, setCopied] = useState(false);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const url = `https://hearthscale.com${page.path}`;
  const prompt = encodeURIComponent(PROMPT(url));
  return (
    <div className="docs-actions">
      <button
        type="button"
        className="docs-action"
        onClick={() => {
          void navigator.clipboard.writeText(
            `# ${page.title}\n\n${page.description ? `${page.description}\n\n` : ''}${page.body}`,
          );
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        <CopyGlyph size={13} />
        {copied ? 'Copied' : 'Copy Markdown'}
      </button>
      <button
        type="button"
        className="docs-action"
        onClick={(event) => setMenu(anchorFrom('open', event))}
      >
        Open
        <ChevronDownGlyph size={13} />
      </button>
      {menu && (
        <MenuSurface anchor={menu} align="left" onDismiss={() => setMenu(null)} minWidth={220}>
          <MItem
            icon={<DocsIcon name="file-text-line" size={14} />}
            label="View as Markdown"
            trailing={leaves}
            onClick={() => {
              setMenu(null);
              window.open(`${page.path}.md`, '_blank', 'noopener');
            }}
          />
          <MItem
            icon={<Mark width={15} height={12} />}
            label="Open in Hearthscale"
            trailing={<DocsIcon name="computer-line" size={13} />}
            onClick={() => {
              setMenu(null);
              location.href = `hearthscale://prompt?text=${prompt}`;
            }}
          />
          {OPEN_IN.map((target) => (
            <MItem
              key={target.name}
              icon={<BrandMark brand={target.brand} size={14} />}
              label={`Open in ${target.name}`}
              trailing={leaves}
              onClick={() => {
                setMenu(null);
                window.open(target.url(prompt), '_blank', 'noopener');
              }}
            />
          ))}
        </MenuSurface>
      )}
    </div>
  );
}

/** When the page was last committed, in the reader's own locale — set
 *  after mount, so the built page and the browser never disagree. */
function LastUpdated({ date }: { date: string }) {
  const [text, setText] = useState('');
  useEffect(() => {
    setText(new Date(date).toLocaleDateString(undefined, { dateStyle: 'long' }));
  }, [date]);
  return <p className="docs-updated">Last updated on {text}</p>;
}

/**
 * How is this guide? Good or bad, then a message, sent to the api and
 * remembered in this browser so the page shows the thanks on the next
 * visit.
 */
function Feedback({ path }: { path: string }) {
  const key = `docs-feedback-${path}`;
  const [opinion, setOpinion] = useState<'good' | 'bad' | null>(null);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  useEffect(() => {
    if (localStorage.getItem(key)) setState('sent');
  }, [key]);
  const submit = async () => {
    if (!opinion) return;
    setState('sending');
    try {
      const response = await fetch('/api/docs/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path, opinion, message }),
      });
      if (!response.ok) throw new Error(String(response.status));
      localStorage.setItem(key, JSON.stringify({ opinion, message }));
      setState('sent');
    } catch {
      setState('failed');
    }
  };
  if (state === 'sent') {
    return (
      <div className="docs-feedback docs-feedback-thanks">
        <span>Thank you for your feedback.</span>
        <button
          type="button"
          className="docs-action"
          onClick={() => {
            localStorage.removeItem(key);
            setOpinion(null);
            setMessage('');
            setState('idle');
          }}
        >
          Submit again
        </button>
      </div>
    );
  }
  return (
    <div className="docs-feedback">
      <div className="docs-feedback-row">
        <span>How is this guide?</span>
        {(['good', 'bad'] as const).map((choice) => (
          <button
            key={choice}
            type="button"
            className="docs-feedback-choice"
            data-active={opinion === choice}
            onClick={() => setOpinion(choice)}
          >
            <DocsIcon name={choice === 'good' ? 'thumb-up-line' : 'thumb-down-line'} size={15} />
            {choice === 'good' ? 'Good' : 'Bad'}
          </button>
        ))}
      </div>
      {opinion && (
        <form
          className="docs-feedback-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea
            className="docs-feedback-text"
            placeholder="Leave your feedback…"
            value={message}
            rows={3}
            autoFocus
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <div className="docs-feedback-send">
            <button type="submit" className="docs-action" disabled={state === 'sending'}>
              Submit
            </button>
            {state === 'failed' && (
              <span className="docs-feedback-failed">Not sent. Try again.</span>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

function PagerCard({
  page,
  side,
  go,
}: {
  page: DocsPage;
  side: 'previous' | 'next';
  go: (href: string) => void;
}) {
  return (
    <a
      href={page.path}
      className="docs-pager-card"
      data-side={side}
      onClick={(e) => {
        e.preventDefault();
        go(page.path);
      }}
    >
      <span className="docs-pager-name">
        <DocsIcon name={side === 'previous' ? 'arrow-left-line' : 'arrow-right-line'} size={15} />
        {page.title}
      </span>
      <span className="docs-pager-description">
        {page.description || (side === 'previous' ? 'Previous page' : 'Next page')}
      </span>
    </a>
  );
}

const LINE_OFFSET = [8, 20, 32];

/**
 * The headings of the page down the right, with a line beside them: the
 * part of it beside the headings on screen is lit, and slides as the
 * reading moves. The line is one path through every heading, drawn once
 * in the border colour and once in the accent, the second cut to the
 * lit part.
 */
function Contents({ page }: { page: DocsPage }) {
  const headings = page.headings.filter((heading) => heading.depth <= 3);
  const active = useActiveHeadings(headings.map((heading) => heading.id));
  const list = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState('');
  const [track, setTrack] = useState<[number, number]>([0, 0]);
  useLayoutEffect(() => {
    const container = list.current;
    if (!container) return;
    const measure = () => {
      const items = [...container.querySelectorAll<HTMLElement>('.docs-contents-link')];
      let d = '';
      const positions: [number, number][] = [];
      let upperX = 0;
      let upperBottom = 0;
      items.forEach((item, i) => {
        const depth = Number(item.dataset.depth ?? 2) - 2;
        const x = (LINE_OFFSET[depth] ?? 8) + 0.5;
        const styles = getComputedStyle(item);
        const top = item.offsetTop + parseFloat(styles.paddingTop);
        const bottom = item.offsetTop + item.clientHeight - parseFloat(styles.paddingBottom);
        d +=
          i === 0
            ? `M${x} ${top} L${x} ${bottom}`
            : ` L${upperX} ${upperBottom} ${x} ${top} L${x} ${bottom}`;
        positions.push([top, bottom]);
        upperX = x;
        upperBottom = bottom;
      });
      setPath(d);
      const ids = items.map((item) => item.dataset.id ?? '');
      const first = ids.findIndex((id) => active.has(id));
      const last = ids.length - 1 - [...ids].reverse().findIndex((id) => active.has(id));
      if (first === -1) setTrack([0, 0]);
      else setTrack([positions[first]![0], positions[last]![1]]);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [active, headings.length]);
  if (headings.length === 0) return <aside className="docs-contents" />;
  const clip = `polygon(0 ${track[0]}px, 100% ${track[0]}px, 100% ${track[1]}px, 0 ${track[1]}px)`;
  return (
    <aside className="docs-contents">
      <div className="docs-contents-title">
        <DocsIcon name="align-left" size={15} />
        On this page
      </div>
      <div ref={list} className="docs-contents-list">
        <svg className="docs-contents-track" aria-hidden="true">
          <path d={path} />
        </svg>
        <svg
          className="docs-contents-thumb"
          aria-hidden="true"
          style={{ clipPath: clip } as CSSProperties}
        >
          <path d={path} />
        </svg>
        {headings.map((heading) => (
          <a
            key={heading.id}
            href={`#${heading.id}`}
            className="docs-contents-link"
            data-id={heading.id}
            data-depth={heading.depth}
            data-active={active.has(heading.id)}
          >
            {heading.text}
          </a>
        ))}
      </div>
    </aside>
  );
}

/**
 * The ids of the headings the reader is at: every heading the window
 * shows in full; when it shows none, the last heading above its top
 * edge, whose section is being read; and above the first heading, that
 * first heading. Nothing is remembered between
 * looks: each scroll, resize and change of the page's layout measures
 * the headings as they stand in the document at that moment.
 */
function useActiveHeadings(ids: string[]): Set<string> {
  const [active, setActive] = useState<Set<string>>(() => new Set());
  const key = ids.join('|');
  useEffect(() => {
    const measure = () => {
      const height = window.innerHeight;
      const placed = ids.flatMap((id) => {
        const rect = document.getElementById(id)?.getBoundingClientRect();
        return rect && rect.height > 0 ? [{ id, top: rect.top, bottom: rect.bottom }] : [];
      });
      const shown = placed.filter((h) => h.top >= 0 && h.bottom <= height);
      const above = placed.filter((h) => h.top < 0);
      const chosen =
        shown.length > 0 ? shown : above.length > 0 ? above.slice(-1) : placed.slice(0, 1);
      const next = new Set(chosen.map((h) => h.id));
      setActive((current) =>
        current.size === next.size && [...next].every((id) => current.has(id)) ? current : next,
      );
    };
    measure();
    const frame = requestAnimationFrame(measure);
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const article = document.querySelector('.docs-article');
    const resized = new ResizeObserver(measure);
    if (article) resized.observe(article);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      resized.disconnect();
    };
  }, [key]);
  return active;
}
