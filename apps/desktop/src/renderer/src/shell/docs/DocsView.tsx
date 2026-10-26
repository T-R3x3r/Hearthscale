/**
 * The documentation in a tab: the navigation at the tile's left, a
 * hairline, then one centred column holding the page read from the site,
 * the date it was last changed, and the pages either side of it, with
 * the press that asks an app about the page at the top right. A narrow
 * tile shows the page alone. A link to another page opens it here, a
 * heading link scrolls to it, and any other link goes to the machine's
 * browser. The tab is named after the page.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  anchorFrom,
  Button,
  DocsIcon,
  DocsMarkdown,
  DocsPager,
  DocsUpdated,
  MenuSurface,
  MItem,
  useNarrow,
  type MenuAnchor,
} from '@hearthscale/ui';
import { NARROW_PAGE } from '../pages.ts';
import { DocsNav } from './DocsNav.tsx';
import { SITE, fetchPage, pageOf, pictureOf, rootOf, type DocsManifest } from './manifest.ts';

export function DocsView(props: {
  /** The site's manifest, `failed` while it could not be read, null while
   *  it is being read. */
  manifest: DocsManifest | 'failed' | null;
  onRetry: () => void;
  slug: string;
  hash: string | null;
  onPage: (slug: string, hash: string | null) => void;
  /** Names the page on screen in the tab. */
  onTitle: (title: string) => void;
  onExternal: (url: string) => void;
  /** The installed apps a page can be asked about: those with an agent
   *  and a chat as their main view. One draws a press with its name, two
   *  or more a menu, none nothing. */
  askIn: { id: string; name: string }[];
  /** Starts a session in the app with the page as its opening message. */
  onAsk: (app: string, prompt: string) => void;
}) {
  const [askMenu, setAskMenu] = useState<MenuAnchor | null>(null);
  const [query, setQuery] = useState('');
  const [box, narrow] = useNarrow(NARROW_PAGE);

  const manifest = typeof props.manifest === 'object' ? props.manifest : null;
  const page = manifest ? pageOf(manifest, props.slug) : undefined;
  const title = page?.title ?? 'Docs';
  useEffect(() => props.onTitle(title), [title]);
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

  // Where the page's column reaches under the Ask press, the page starts
  // below the press.
  const mainRef = useRef<HTMLDivElement | null>(null);
  const columnRef = useRef<HTMLDivElement | null>(null);
  const askRef = useRef<HTMLSpanElement | null>(null);
  const [crowded, setCrowded] = useState(false);
  const asking = page !== undefined && props.askIn.length > 0;
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main || !asking) return;
    const measure = () => {
      const press = askRef.current?.getBoundingClientRect();
      const column = columnRef.current?.getBoundingClientRect();
      setCrowded(press !== undefined && column !== undefined && press.left < column.right);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(main);
    return () => sizes.disconnect();
  }, [asking]);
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
    const url = new URL(href, SITE);
    const slug = url.pathname.slice('/docs/'.length);
    if (
      url.origin === SITE &&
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
        `Read ${SITE}${page.path}, I want to ask questions about it. Every page of the documentation is listed at ${SITE}/llms.txt, and each one is Markdown at its address with .md appended.\n\n---\n\n${text}`,
      ),
    );
  };

  const content =
    props.manifest === 'failed' ? (
      <Unreachable what="The documentation" onRetry={props.onRetry} />
    ) : !manifest ? null : !page ? (
      <span className="hs-search-summary">There is no page at /docs/{props.slug}.</span>
    ) : body === 'failed' ? (
      <Unreachable what="The page" onRetry={() => setTries((n) => n + 1)} />
    ) : body?.slug !== page.slug ? null : (
      <>
        <DocsMarkdown
          source={body.text}
          onNavigate={navigate}
          onExternal={navigate}
          pictureOf={pictureOf}
        />
        <div className="hs-docs-page-foot">
          <DocsUpdated date={page.lastModified} />
        </div>
        <DocsPager {...(previous && { previous })} {...(next && { next })} onNavigate={navigate} />
      </>
    );

  return (
    <div ref={box} className="hs-page">
      {!narrow && (
        <DocsNav
          manifest={manifest}
          slug={props.slug}
          query={query}
          onQuery={setQuery}
          onPage={props.onPage}
          onLink={navigate}
        />
      )}
      <div ref={mainRef} className="hs-page-main" data-crowded={crowded ? 'true' : undefined}>
        <div ref={scrollRef} className="hs-scroll hs-settings-scroll">
          <div ref={columnRef} className="hs-settings-content">
            {content}
          </div>
        </div>
        {asking && (
          <span
            ref={askRef}
            className="hs-glassbtn hs-hovink hs-inktext hs-docs-ask"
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
    </div>
  );
}

/** What stands in for a page the site did not hand over. */
function Unreachable({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="hs-docs-unreachable">
      <span className="hs-search-summary">
        {what} could not be read from this copy of Hearthscale.
      </span>
      <Button onClick={onRetry}>Try again</Button>
    </div>
  );
}
