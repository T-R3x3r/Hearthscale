/**
 * The inner window in documentation mode: "Docs" and the page's crumbs in
 * the header slot the chat header uses, then one centred column holding
 * the page, read from the site. A link to another page opens it here, a
 * heading link scrolls to it, and any other link goes to the machine's
 * browser. Escape leaves the mode.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Button,
  DocGlyph,
  DocsMarkdown,
  SideNarrowGlyph,
  SideWideGlyph,
  Tip,
} from '@hearthscale/ui';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { DOCS_ORIGIN, fetchPage, type DocsManifest, type DocsPageEntry } from './manifest.ts';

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
  const page = manifest?.pages.find((entry) => entry.slug === props.slug);
  const index = page && manifest ? manifest.pages.indexOf(page) : -1;
  const previous = index > 0 ? manifest?.pages[index - 1] : undefined;
  const next = manifest && index >= 0 ? manifest.pages[index + 1] : undefined;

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
    if (
      url.origin === DOCS_ORIGIN &&
      (url.pathname === '/docs' || url.pathname.startsWith('/docs/'))
    ) {
      props.onPage(url.pathname.replace(/^\/docs\/?/, ''), url.hash ? url.hash.slice(1) : null);
      return;
    }
    props.onExternal(url.href);
  };

  const trail = page ? [...page.crumbs, page.slug ? page.title : null].filter(Boolean) : [];
  const pager = (entry: DocsPageEntry, label: string) => (
    <Button variant="outline" onClick={() => props.onPage(entry.slug, null)}>
      {label}: {entry.title}
    </Button>
  );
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
        {(previous || next) && (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 24 }}>
            <span>{previous && pager(previous, 'Previous')}</span>
            <span>{next && pager(next, 'Next')}</span>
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
        <span className="hs-hovbox hs-settings-home" onClick={() => props.onPage('', null)}>
          <span className="hs-settings-home-mark">
            <DocGlyph size={17} />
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
      </div>
      <div ref={scrollRef} className="hs-scroll hs-settings-scroll">
        <div className="hs-settings-content">{content}</div>
      </div>
    </>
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
