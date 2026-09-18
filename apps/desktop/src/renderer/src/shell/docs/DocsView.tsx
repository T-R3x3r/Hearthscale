/**
 * The inner window in documentation mode: "Docs" and the page's crumbs in
 * the header slot the chat header uses, then one centred column holding
 * the page read from the site, the date it was last changed, and the
 * pages either side of it. A link to another page opens it here, a
 * heading link scrolls to it, and any other link goes to the machine's
 * browser. Escape leaves the mode.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Button,
  DocsIcon,
  DocsMarkdown,
  SideNarrowGlyph,
  SideWideGlyph,
  Tip,
} from '@hearthscale/ui';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import {
  DOCS_ORIGIN,
  fetchPage,
  pageOf,
  rootOf,
  type DocsManifest,
  type DocsPageEntry,
} from './manifest.ts';

export function DocsView(props: {
  /** The site's manifest, `failed` while it could not be read, null while
   *  it is being read. */
  manifest: DocsManifest | 'failed' | null;
  onRetry: () => void;
  slug: string;
  hash: string | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onPage: (slug: string, hash: string | null) => void;
  onExternal: (url: string) => void;
  /** Starts a session with the page as its opening message. */
  onAsk: (prompt: string) => void;
  onClose: () => void;
}) {
  const keyOverrides = useKeybindingOverrides();
  const sidebarCombo = bindingOf('sidebar.toggle', keyOverrides);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') latest.current.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const manifest = typeof props.manifest === 'object' ? props.manifest : null;
  const page = manifest ? pageOf(manifest, props.slug) : undefined;
  const root = manifest ? rootOf(manifest, props.slug) : undefined;
  const index = page && root ? root.pages.indexOf(page) : -1;
  const previous = index > 0 ? root?.pages[index - 1] : undefined;
  const next = root && index >= 0 ? root.pages[index + 1] : undefined;

  const [body, setBody] = useState<{ slug: string; text: string } | 'failed' | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!page) return;
    let live = true;
    setBody(null);
    fetchPage(page).then(
      (text) => live && setBody({ slug: page.slug, text }),
      () => live && setBody('failed'),
    );
    return () => {
      live = false;
    };
  }, [page, tries]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTo = (hash: string | null) => {
    const column = scrollRef.current;
    if (!column) return;
    const target = hash ? column.querySelector(`#${CSS.escape(hash)}`) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else column.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (typeof body === 'object' && body?.slug === props.slug) scrollTo(props.hash);
  }, [body, props.slug, props.hash]);

  /** A link on the page: a heading here, another page here, or the site
   *  and the rest of the web in the machine's browser. */
  const navigate = (href: string) => {
    if (href.startsWith('#')) {
      scrollTo(href.slice(1));
      return;
    }
    const url = new URL(href, DOCS_ORIGIN);
    if (url.origin === DOCS_ORIGIN && url.pathname.startsWith('/docs/')) {
      props.onPage(url.pathname.slice('/docs/'.length), url.hash ? url.hash.slice(1) : null);
      return;
    }
    props.onExternal(url.href);
  };

  /** The folders above the page and the page itself; a root's own index
   *  is named once. */
  const trail = page
    ? page.crumbs[page.crumbs.length - 1] === page.title
      ? page.crumbs
      : [...page.crumbs, page.title]
    : [];
  const content =
    props.manifest === 'failed' ? (
      <Unreachable what="The documentation" onRetry={props.onRetry} />
    ) : !manifest ? null : !page ? (
      <span className="hs-search-summary">There is no page at /docs/{props.slug}.</span>
    ) : body === 'failed' ? (
      <Unreachable what="The page" onRetry={() => setTries((n) => n + 1)} />
    ) : body?.slug !== page.slug ? null : (
      <>
        <DocsMarkdown source={body.text} onNavigate={navigate} onExternal={navigate} />
        <span
          className="hs-search-summary"
          style={{ marginTop: 32, paddingTop: 16, borderTop: 'var(--bw) solid var(--tipline)' }}
        >
          Last updated on{' '}
          {new Date(page.lastModified).toLocaleDateString(undefined, { dateStyle: 'long' })}
        </span>
        {(previous || next) && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                previous && next ? 'minmax(0, 1fr) minmax(0, 1fr)' : 'minmax(0, 1fr)',
              gap: 12,
              marginTop: 16,
            }}
          >
            {previous && <PagerCard page={previous} side="previous" onPage={props.onPage} />}
            {next && <PagerCard page={next} side="next" onPage={props.onPage} />}
          </div>
        )}
      </>
    );

  return (
    <>
      <div className="hs-toolbar">
        <span className="hs-tipwrap hs-hovmut hs-toolbar-button" onClick={props.onToggleCollapsed}>
          {props.collapsed ? <SideNarrowGlyph size={16} /> : <SideWideGlyph size={16} />}
          <Tip
            style={{ top: 34, left: 0 }}
            title="Toggle sidebar"
            chip={sidebarCombo ? displayCombo(sidebarCombo) : undefined}
          />
        </span>
        <span
          className="hs-hovbox hs-settings-home"
          onClick={() => props.onPage(root?.slug ?? 'app', null)}
        >
          <span className="hs-settings-home-mark">
            <DocsIcon name="book-open-line" size={17} />
          </span>
          <span className="hs-toolbar-label">Docs</span>
        </span>
        {trail.map((crumb, i) => (
          <span key={crumb} style={{ display: 'contents' }}>
            <span className="hs-breadcrumb-separator">/</span>
            <span
              className="hs-settings-crumb"
              style={{ color: i === trail.length - 1 ? 'var(--text)' : 'var(--mut)' }}
            >
              {crumb}
            </span>
          </span>
        ))}
        {page && (
          <span
            className="hs-glassbtn hs-hovink hs-inktext"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: 26,
              margin: '0 8px 0 auto',
              padding: '0 10px',
              fontSize: 'var(--fs-sm)',
              cursor: 'pointer',
            }}
            onClick={() =>
              void fetchPage(page).then((text) =>
                props.onAsk(
                  `Read ${DOCS_ORIGIN}${page.path}, I want to ask questions about it. Every page of the documentation is listed at ${DOCS_ORIGIN}/llms.txt, and each one is Markdown at its address with .md appended.\n\n---\n\n${text}`,
                ),
              )
            }
          >
            <DocsIcon name="chat-3-line" size={13} />
            Ask Ash
          </span>
        )}
      </div>
      <div ref={scrollRef} className="hs-scroll hs-settings-scroll">
        <div className="hs-settings-content">{content}</div>
      </div>
    </>
  );
}

/** The page before or after this one, as a card that names it. */
function PagerCard({
  page,
  side,
  onPage,
}: {
  page: DocsPageEntry;
  side: 'previous' | 'next';
  onPage: (slug: string, hash: string | null) => void;
}) {
  return (
    <div
      className="hs-hovbox"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        minWidth: 0,
        padding: 14,
        border: 'var(--bw) solid var(--tipline)',
        borderRadius: 'var(--r-card)',
        background: 'var(--card)',
        textAlign: side === 'next' ? 'right' : 'left',
        cursor: 'pointer',
      }}
      onClick={() => onPage(page.slug, null)}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          flexDirection: side === 'next' ? 'row-reverse' : 'row',
          fontWeight: 'var(--fw-med)',
        }}
      >
        <DocsIcon name={side === 'previous' ? 'arrow-left-line' : 'arrow-right-line'} size={14} />
        {page.title}
      </span>
      <span
        className="hs-search-summary"
        style={{
          display: 'block',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {page.description || (side === 'previous' ? 'Previous page' : 'Next page')}
      </span>
    </div>
  );
}

/** What stands in for a page the site did not hand over. */
function Unreachable({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}>
      <span className="hs-search-summary">
        {what} could not be read from {DOCS_ORIGIN}. Check the connection and try again.
      </span>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
