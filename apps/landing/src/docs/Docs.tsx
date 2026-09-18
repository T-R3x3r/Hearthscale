import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import MiniSearch from 'minisearch';
import {
  BrandMark,
  ChevronDownGlyph,
  ChevronRightGlyph,
  CloseGlyph,
  CopyGlyph,
  DocsMarkdown,
  DocGlyph,
  IconButton,
  Lockup,
  Mark,
  MenuSurface,
  MItem,
  MoonGlyph,
  SearchGlyph,
  SunGlyph,
  anchorFrom,
  type MenuAnchor,
} from '@hearthscale/ui';
import { pages, tree } from 'virtual:hearthscale-docs';
import type { DocsNode, DocsPage } from './model.ts';

type Scheme = 'light' | 'dark';

/** The page at an address under `/docs`, or the index. */
export function docsPageAt(pathname: string): DocsPage | undefined {
  const slug = pathname.replace(/^\/docs\/?/, '').replace(/\/+$/, '');
  return pages.find((page) => page.slug === slug);
}

/** The title a docs address shows on the tab. */
export function docsTitle(pathname: string): string {
  const page = docsPageAt(pathname);
  return page && page.slug ? `${page.title} - Hearthscale Docs` : 'Docs - Hearthscale';
}

const PROMPT = (url: string) => `Read ${url}, I want to ask questions about it.`;

/** Where "Open" hands the page: each target takes the prompt in its own
 *  address. Hearthscale's own scheme is the desktop app's. */
const OPEN_IN = [
  { name: 'ChatGPT', brand: 'openai', url: (p: string) => `https://chatgpt.com/?q=${p}` },
  { name: 'Claude', brand: 'claude', url: (p: string) => `https://claude.ai/new?q=${p}` },
  {
    name: 'Cursor',
    brand: 'cursor',
    url: (p: string) => `cursor://anysphere.cursor-deeplink/prompt?text=${p}`,
  },
  { name: 'Hearthscale', brand: null, url: (p: string) => `hearthscale://prompt?text=${p}` },
] as const;

/**
 * The documentation: a sidebar of chapters with search, the page with its
 * breadcrumb, actions and body, and the contents column. Moving between
 * pages stays on this screen; the address, the title and the scroll
 * position follow.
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
  const [current, setCurrent] = useState<DocsPage>(() => docsPageAt(path) ?? pages[0]!);
  const [searching, setSearching] = useState(false);
  const [drawer, setDrawer] = useState(false);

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
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const index = pages.findIndex((page) => page.slug === current.slug);
  const previous = index > 0 ? pages[index - 1] : undefined;
  const next = index >= 0 && index < pages.length - 1 ? pages[index + 1] : undefined;

  return (
    <div className="docs" data-drawer={drawer}>
      <div className="docs-topbar">
        <IconButton size="sm" aria-label="Open the chapters" onClick={() => setDrawer(true)}>
          <DocGlyph size={15} />
        </IconButton>
        <a href="/" className="docs-brand" aria-label="Hearthscale">
          <Lockup />
        </a>
        <IconButton size="sm" aria-label="Search" onClick={() => setSearching(true)}>
          <SearchGlyph size={15} />
        </IconButton>
      </div>
      {drawer && <div className="docs-scrim" onClick={() => setDrawer(false)} />}
      <aside className="docs-sidebar">
        <div className="docs-sidebar-top">
          <a href="/" className="docs-brand" aria-label="Hearthscale">
            <Lockup />
          </a>
          <IconButton size="sm" aria-label="Close the chapters" onClick={() => setDrawer(false)}>
            <CloseGlyph size={14} />
          </IconButton>
        </div>
        <button type="button" className="docs-search-button" onClick={() => setSearching(true)}>
          <SearchGlyph size={14} />
          <span>Search</span>
          <kbd>Ctrl</kbd>
          <kbd>K</kbd>
        </button>
        <nav className="docs-tree" aria-label="Chapters">
          <Tree nodes={tree} current={current.slug} go={go} />
        </nav>
        <div className="docs-sidebar-foot">
          <a
            href="https://github.com/T-R3x3r/hearthscale-releases"
            className="docs-foot-link"
            aria-label="GitHub"
          >
            <BrandMark brand="github" size={16} />
          </a>
          <IconButton
            size="sm"
            aria-label="Switch between light and dark"
            onClick={() => onScheme(scheme === 'dark' ? 'light' : 'dark')}
          >
            {scheme === 'dark' ? <SunGlyph size={14} /> : <MoonGlyph size={14} />}
          </IconButton>
        </div>
      </aside>
      <main className="docs-main">
        <article className="docs-article">
          {current.crumbs.length > 0 && (
            <div className="docs-crumbs">
              {current.crumbs.map((crumb) => (
                <span key={crumb}>
                  {crumb}
                  <ChevronRightGlyph size={12} />
                </span>
              ))}
              <span>{current.title}</span>
            </div>
          )}
          <h1 className="docs-title">{current.title}</h1>
          {current.description && <p className="docs-description">{current.description}</p>}
          <Actions page={current} />
          <DocsMarkdown key={current.slug} source={current.body} onNavigate={go} />
          <div className="docs-pager">
            {previous ? (
              <a
                href={previous.path}
                className="docs-pager-link"
                onClick={(e) => {
                  e.preventDefault();
                  go(previous.path);
                }}
              >
                <span>Previous</span>
                <strong>{previous.title}</strong>
              </a>
            ) : (
              <span />
            )}
            {next && (
              <a
                href={next.path}
                className="docs-pager-link docs-pager-next"
                onClick={(e) => {
                  e.preventDefault();
                  go(next.path);
                }}
              >
                <span>Next</span>
                <strong>{next.title}</strong>
              </a>
            )}
          </div>
        </article>
        <Contents key={current.slug} page={current} />
      </main>
      {searching && <Search onClose={() => setSearching(false)} go={go} />}
    </div>
  );
}

function Tree({
  nodes,
  current,
  go,
}: {
  nodes: DocsNode[];
  current: string;
  go: (href: string) => void;
}) {
  return (
    <>
      {nodes.map((node, index) => {
        switch (node.kind) {
          case 'separator':
            return (
              <div key={index} className="docs-tree-label">
                {node.title}
              </div>
            );
          case 'link':
            return (
              <a key={index} href={node.href} className="docs-tree-link">
                {node.title}
              </a>
            );
          case 'page':
            return (
              <a
                key={index}
                href={node.slug ? `/docs/${node.slug}` : '/docs'}
                className="docs-tree-link"
                data-current={node.slug === current}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey) return;
                  event.preventDefault();
                  go(node.slug ? `/docs/${node.slug}` : '/docs');
                }}
              >
                {node.title}
              </a>
            );
          case 'folder':
            return <Folder key={index} node={node} current={current} go={go} />;
        }
      })}
    </>
  );
}

function Folder({
  node,
  current,
  go,
}: {
  node: Extract<DocsNode, { kind: 'folder' }>;
  current: string;
  go: (href: string) => void;
}) {
  const inside = current === node.slug || current.startsWith(`${node.slug}/`);
  const [open, setOpen] = useState(node.defaultOpen || inside);
  return (
    <div className="docs-tree-folder" data-open={open}>
      <button
        type="button"
        className="docs-tree-link docs-tree-toggle"
        onClick={() => setOpen(!open)}
      >
        <span>{node.title}</span>
        <ChevronDownGlyph size={13} />
      </button>
      {open && (
        <div className="docs-tree-children">
          <Tree nodes={node.children} current={current} go={go} />
        </div>
      )}
    </div>
  );
}

/** Copy the page as Markdown, and hand it to another tool with a prompt. */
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
        <MenuSurface anchor={menu} align="left" onDismiss={() => setMenu(null)} minWidth={200}>
          {OPEN_IN.map((target) => (
            <MItem
              key={target.name}
              icon={
                target.brand ? (
                  <BrandMark brand={target.brand} size={14} />
                ) : (
                  <Mark width={15} height={12} />
                )
              }
              label={`Open in ${target.name}`}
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

/** The headings of the page, the one on screen marked. */
function Contents({ page }: { page: DocsPage }) {
  const [active, setActive] = useState('');
  useEffect(() => {
    const targets = page.headings
      .map((heading) => document.getElementById(heading.id))
      .filter((el): el is HTMLElement => el !== null);
    if (targets.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (visible.length > 0) setActive(visible[0]!.target.id);
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [page]);
  const headings = page.headings.filter((heading) => heading.depth <= 3);
  if (headings.length === 0) return <div className="docs-contents" />;
  return (
    <aside className="docs-contents">
      <div className="docs-contents-title">
        <DocGlyph size={14} />
        On this page
      </div>
      {headings.map((heading) => (
        <a
          key={heading.id}
          href={`#${heading.id}`}
          className="docs-contents-link"
          data-depth={heading.depth}
          data-active={heading.id === active}
        >
          {heading.text}
        </a>
      ))}
    </aside>
  );
}

interface Hit {
  id: string;
  slug: string;
  title: string;
  heading: string;
  text: string;
  path: string;
}

/** Search across every page, by heading and by text, from a dialog. */
function Search({ onClose, go }: { onClose: () => void; go: (href: string) => void }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const engine = useMemo(() => {
    const search = new MiniSearch<Hit>({
      fields: ['title', 'heading', 'text'],
      storeFields: ['slug', 'title', 'heading', 'text', 'path'],
      searchOptions: { boost: { title: 3, heading: 2 }, prefix: true, fuzzy: 0.2 },
    });
    search.addAll(
      pages.flatMap((page) =>
        page.sections.map((section) => ({
          id: `${page.slug}#${section.id}`,
          slug: page.slug,
          title: page.title,
          heading: section.heading,
          text: section.text,
          path: section.id ? `${page.path}#${section.id}` : page.path,
        })),
      ),
    );
    return search;
  }, []);
  const hits = useMemo(
    () => (query.trim() ? (engine.search(query).slice(0, 12) as unknown as Hit[]) : []),
    [engine, query],
  );
  useEffect(() => input.current?.focus(), []);
  useEffect(() => setSelected(0), [query]);
  const open = (hit: Hit) => {
    onClose();
    go(hit.path);
  };
  return (
    <div className="docs-search" onClick={onClose}>
      <div
        className="docs-search-panel site-glass"
        role="dialog"
        aria-label="Search the documentation"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setSelected((s) => Math.min(s + 1, hits.length - 1));
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSelected((s) => Math.max(s - 1, 0));
          }
          if (event.key === 'Enter' && hits[selected]) open(hits[selected]);
        }}
      >
        <div className="docs-search-field">
          <SearchGlyph size={15} />
          <input
            ref={input}
            type="search"
            placeholder="Search the docs"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="docs-search-results">
          {query.trim() && hits.length === 0 && (
            <div className="docs-search-empty">Nothing found for “{query}”.</div>
          )}
          {hits.map((hit, i) => (
            <button
              key={hit.id}
              type="button"
              className="docs-search-hit"
              data-selected={i === selected}
              onMouseEnter={() => setSelected(i)}
              onClick={() => open(hit)}
            >
              <span className="docs-search-hit-title">
                {hit.title}
                {hit.heading !== hit.title && (
                  <>
                    <ChevronRightGlyph size={12} />
                    {hit.heading}
                  </>
                )}
              </span>
              {hit.text && <span className="docs-search-hit-text">{snippet(hit.text, query)}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A short run of the text around the first word of the query. */
function snippet(text: string, query: string): ReactNode {
  const word = query.trim().split(/\s+/)[0] ?? '';
  const at = word ? text.toLowerCase().indexOf(word.toLowerCase()) : -1;
  const start = Math.max(0, at - 60);
  const piece = text.slice(start, start + 160);
  return `${start > 0 ? '…' : ''}${piece}${start + 160 < text.length ? '…' : ''}`;
}
