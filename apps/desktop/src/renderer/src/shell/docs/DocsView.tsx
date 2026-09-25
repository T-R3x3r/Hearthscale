/**
 * The inner window in documentation mode: "Docs" and the page's crumbs in
 * the header slot the chat header uses, then one centred column holding
 * the page read from the site, the date it was last changed, and the
 * pages either side of it. A link to another page opens it here, a
 * heading link scrolls to it, and any other link goes to the machine's
 * browser. Escape leaves the mode.
 */
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  anchorFrom,
  Button,
  DocsIcon,
  DocsMarkdown,
  DocsPager,
  DocsUpdated,
  MenuSurface,
  MItem,
  SideNarrowGlyph,
  SideWideGlyph,
  Tip,
  type MenuAnchor,
} from '@hearthscale/ui';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { DOCS_ORIGIN, fetchPage, pageOf, rootOf, type DocsManifest } from './manifest.ts';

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
  /** The installed apps a page can be asked about: those with an agent
   *  and a chat as their main view. One draws a press with its name, two
   *  or more a menu, none nothing. */
  askIn: { id: string; name: string }[];
  /** Starts a session in the app with the page as its opening message. */
  onAsk: (app: string, prompt: string) => void;
  onClose: () => void;
}) {
  const [askMenu, setAskMenu] = useState<MenuAnchor | null>(null);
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
    const slug = url.pathname.slice('/docs/'.length);
    if (
      url.origin === DOCS_ORIGIN &&
      url.pathname.startsWith('/docs/') &&
      manifest &&
      pageOf(manifest, slug)
    ) {
      props.onPage(slug, url.hash ? url.hash.slice(1) : null);
      return;
    }
    props.onExternal(url.href);
  };

  /** Opens a session in the app with the page's Markdown as the message. */
  const ask = (app: string) => {
    if (!page) return;
    void fetchPage(page).then((text) =>
      props.onAsk(
        app,
        `Read ${DOCS_ORIGIN}${page.path}, I want to ask questions about it. Every page of the documentation is listed at ${DOCS_ORIGIN}/llms.txt, and each one is Markdown at its address with .md appended.\n\n---\n\n${text}`,
      ),
    );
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
        <div style={{ marginTop: 32, paddingTop: 16, borderTop: 'var(--bw) solid var(--tipline)' }}>
          <DocsUpdated date={page.lastModified} />
        </div>
        <DocsPager {...(previous && { previous })} {...(next && { next })} onNavigate={navigate} />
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
          onClick={() => root && props.onPage(root.slug, null)}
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
        {page && props.askIn.length > 0 && (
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
            onClick={(e: ReactMouseEvent<HTMLElement>) => {
              if (props.askIn.length === 1) ask(props.askIn[0]!.id);
              else setAskMenu(anchorFrom('ask', e));
            }}
          >
            <DocsIcon name="chat-3-line" size={13} />
            {props.askIn.length === 1 ? `Ask in ${props.askIn[0]!.name}` : 'Ask in…'}
          </span>
        )}
        {askMenu && (
          <MenuSurface anchor={askMenu} align="right" onDismiss={() => setAskMenu(null)}>
            {props.askIn.map((app) => (
              <MItem
                key={app.id}
                label={app.name}
                onClick={() => {
                  setAskMenu(null);
                  ask(app.id);
                }}
              />
            ))}
          </MenuSurface>
        )}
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
