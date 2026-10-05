/**
 * One browser tab: the glass nav row over the slot its page lies on. The
 * page itself lives in the window's page layer (`BrowserPages`), which
 * lays it over the slot while the tab is on screen; the tab drives it
 * through the host. Every popover of the tab is drawn in the popup root,
 * because the page lies over the panel.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BackGlyph,
  ChevronDownGlyph,
  CloseGlyph,
  ForwardGlyph,
  GlobeGlyph,
  GoGlyph,
  KebabGlyph,
  LockClosedGlyph,
  LockOpenGlyph,
  ReloadGlyph,
  TuneGlyph,
} from '../shell-icons.js';
import {
  anchorFrom,
  MDivider,
  MenuSurface,
  MItem,
  useFloatingTips,
  type MenuAnchor,
} from '../ShellMenu.js';
import { usePanelHistory } from './history.js';
import { StripButton } from './StripButton.js';
import type { BrowserPage, PanelSource, PanelTab } from './types.js';

/** The zoom ladder a browser offers, so the steps land on round numbers
 *  rather than on powers of the zoom level. */
const ZOOM_STEPS = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5,
];

/** How long a typed address waits for the tab's page to come up. */
const PAGE_WAIT_MS = 20_000;

/** The address as a page is known by: the host alone, which is what a
 *  person reads an address bar for. */
function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** This machine by name or address, with an optional port and path. */
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?([/?#]|$)/i;
/** A host with a port, with an optional path. */
const HOST_PORT = /^[^/?#]+:\d+([/?#]|$)/;

/** The page a typed line opens: an address with a scheme as typed, this
 *  machine over `http:`, another host over `https:`, and any other text
 *  as a search. */
export function addressOf(typed: string): string {
  if (/^[a-z]+:\/\//i.test(typed)) return typed;
  if (!typed.includes(' ')) {
    if (LOOPBACK.test(typed)) return `http://${typed}`;
    if (typed.includes('.') || HOST_PORT.test(typed)) return `https://${typed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(typed)}`;
}

function ZoomStep({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <span className="hs-hovbox-ink hs-panel-small-button" onClick={onClick}>
      {label}
    </span>
  );
}

export function BrowserTab({
  tab,
  shown,
  source,
  onPatch,
  onNewTab,
}: {
  tab: PanelTab;
  /** The tab is in front in the open panel, where its page lies. */
  shown: boolean;
  source: PanelSource;
  onPatch: (patch: Partial<PanelTab>) => void;
  onNewTab: () => void;
}) {
  const pages = source.pages;
  const slot = useRef<HTMLDivElement | null>(null);
  const [page, setPage] = useState<BrowserPage | null>(null);
  const [input, setInput] = useState(tab.url ?? '');
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [reaching, setReaching] = useState(false);
  const [editing, setEditing] = useState(false);
  const [site, setSite] = useState<MenuAnchor | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [zoom, setZoom] = useState(1);
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  const [found, setFound] = useState({ active: 0, total: 0 });
  const findOpen = useRef(finding);
  findOpen.current = finding;
  const newTabKeys = source.shortcut('tab.new');
  const openTip = useFloatingTips()('open', 'Open in your browser');

  const loaded = !!tab.url;
  const bare = loaded && !reaching && !editing && !site;
  const secure = (tab.url ?? '').startsWith('https://');

  usePanelHistory({
    back: () => {
      if (canBack) page?.goBack();
    },
    forward: () => {
      if (canForward) page?.goForward();
    },
  });

  useEffect(() => pages.watch(tab.id, setPage), [pages, tab.id]);

  useLayoutEffect(() => {
    if (!shown || !loaded) return;
    pages.place(tab.id, slot.current);
    return () => pages.place(tab.id, null);
  }, [pages, tab.id, shown, loaded]);

  // The popovers float in the popup root, so a tab out of sight closes its
  // own.
  useEffect(() => {
    if (shown) return;
    setMenu(null);
    setSite(null);
  }, [shown]);

  useEffect(() => {
    if (!page) return;
    const steps = () => {
      setCanBack(page.canGoBack());
      setCanForward(page.canGoForward());
    };
    const onFound = (e: Event) => {
      const result = (e as unknown as { result: { activeMatchOrdinal: number; matches: number } })
        .result;
      setFound({ active: result.activeMatchOrdinal, total: result.matches });
    };
    steps();
    setZoom(page.getZoomFactor());
    page.addEventListener('did-navigate', steps);
    page.addEventListener('did-navigate-in-page', steps);
    page.addEventListener('found-in-page', onFound);
    return () => {
      page.removeEventListener('did-navigate', steps);
      page.removeEventListener('did-navigate-in-page', steps);
      page.removeEventListener('found-in-page', onFound);
      // The page outlives these controls; a find they leave open clears
      // its marks.
      if (findOpen.current && page.isConnected) page.stopFindInPage('clearSelection');
    };
  }, [page]);

  const applyZoom = (factor: number) => {
    page?.setZoomFactor(factor);
    setZoom(factor);
  };
  const stepZoom = (dir: 1 | -1) => {
    const at = ZOOM_STEPS.findIndex((f) => Math.abs(f - zoom) < 0.001);
    applyZoom(ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, at + dir))]!);
  };

  // A search with no text is a stop: the page keeps a highlight otherwise.
  const find = (text: string) => {
    setFindText(text);
    if (text) page?.findInPage(text);
    else {
      page?.stopFindInPage('clearSelection');
      setFound({ active: 0, total: 0 });
    }
  };
  const step = (forward: boolean) => {
    if (findText) page?.findInPage(findText, { forward, findNext: true });
  };
  const closeFind = () => {
    page?.stopFindInPage('clearSelection');
    setFinding(false);
    setFindText('');
    setFound({ active: 0, total: 0 });
  };

  // A blank tab's first address opens its page; a later one waits for the
  // page to be up.
  const go = () => {
    const raw = input.trim();
    if (!raw) return;
    const url = addressOf(raw);
    if (!loaded) onPatch({ url });
    else {
      void pages.ready(tab.id, PAGE_WAIT_MS).then((up) => up?.loadURL(url).catch(() => {}));
    }
  };

  return (
    <>
      <div className="hs-browser-toolbar">
        <StripButton onClick={() => page?.goBack()}>
          <BackGlyph size={17} className={canBack ? undefined : 'hs-browser-step-off'} />
        </StripButton>
        <StripButton onClick={() => page?.goForward()}>
          <ForwardGlyph size={17} className={canForward ? undefined : 'hs-browser-step-off'} />
        </StripButton>
        <StripButton onClick={() => page?.reload()}>
          <ReloadGlyph size={16} />
        </StripButton>
        {/* A page's address is furniture until it is reached for: it rests
            bare and centred, and becomes a field with the site's own
            controls only under the pointer. A blank tab is always a field. */}
        <span
          onMouseEnter={() => setReaching(true)}
          onMouseLeave={() => setReaching(false)}
          className={[bare ? undefined : 'hs-url', 'hs-browser-address'].filter(Boolean).join(' ')}
          data-bare={bare}
          data-loaded={loaded}
        >
          {loaded && !bare && (
            <span className="hs-browser-site-anchor" onMouseLeave={() => setSite(null)}>
              <span
                className={`hs-hovbox-ink hs-inkmut hs-site-button${site ? ' hs-boxsel' : ''}`}
                onClick={(e) => setSite(site ? null : anchorFrom('site', e))}
              >
                <TuneGlyph size={15} />
              </span>
              {site && (
                <MenuSurface
                  anchor={site}
                  align="left"
                  minWidth={224}
                  onDismiss={() => setSite(null)}
                >
                  <div className="hs-browser-site-menu">
                    <span className="hs-browser-site-title">{hostOf(tab.url ?? '')}</span>
                    <span className="hs-browser-site-detail">
                      {secure ? <LockClosedGlyph size={13} /> : <LockOpenGlyph size={13} />}
                      {secure ? 'The connection is encrypted' : 'The connection is not encrypted'}
                    </span>
                  </div>
                </MenuSurface>
              )}
            </span>
          )}
          {editing || !loaded ? (
            <input
              className="hs-in hs-urlin"
              placeholder="Enter a URL"
              value={input}
              autoFocus={editing}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={() => setEditing(false)}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  go();
                  setEditing(false);
                } else if (e.key === 'Escape') {
                  setInput(tab.url ?? '');
                  setEditing(false);
                }
              }}
            />
          ) : (
            <span
              className="hs-browser-page-title"
              onClick={() => {
                setInput(tab.url ?? '');
                setEditing(true);
              }}
            >
              {hostOf(tab.url ?? '')}
            </span>
          )}
          {!loaded && <span className="hs-urlph">Enter a URL</span>}
          {!loaded && (
            <span className="hs-urlgo hs-address-go">
              <GoGlyph size={12} />
            </span>
          )}
          {loaded && !bare && (
            <span
              className="hs-hovbox-ink hs-browser-menu-button"
              onClick={() => source.openExternal(tab.url ?? '')}
              {...openTip.hover}
            >
              <GoGlyph size={13} />
              {openTip.tip}
            </span>
          )}
        </span>
        <StripButton
          onClick={(e) => setMenu(menu ? null : anchorFrom('browser', e))}
          boxed={menu !== null}
        >
          <KebabGlyph size={14} />
        </StripButton>
        {menu && (
          <MenuSurface anchor={menu} align="right" minWidth={224} onDismiss={() => setMenu(null)}>
            <MItem
              label="Find in page"
              onClick={() => {
                setMenu(null);
                setFinding(true);
              }}
            />
            <MItem
              label="Print…"
              onClick={() => {
                setMenu(null);
                page?.print();
              }}
            />
            <MDivider />
            <div className="hs-browser-zoom-row">
              <span className="hs-flex-spacer">Zoom</span>
              <ZoomStep label="−" onClick={() => stepZoom(-1)} />
              <span className="hs-browser-zoom-value">{Math.round(zoom * 100)}%</span>
              <ZoomStep label="+" onClick={() => stepZoom(1)} />
              <span className="hs-hovbox-ink hs-browser-zoom-reset" onClick={() => applyZoom(1)}>
                <ReloadGlyph size={12} />
              </span>
            </div>
            <MDivider />
            <MItem
              label="Open in your browser"
              onClick={() => {
                setMenu(null);
                if (tab.url) source.openExternal(tab.url);
              }}
            />
            <MItem
              label="New tab"
              {...(newTabKeys && { chip: newTabKeys })}
              onClick={() => {
                setMenu(null);
                onNewTab();
              }}
            />
          </MenuSurface>
        )}
      </div>
      {finding && (
        <div className="hs-find-bar">
          <input
            className="hs-in hs-panel-field hs-panel-find"
            autoFocus
            placeholder="Find in page"
            value={findText}
            onChange={(e) => find(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') step(!e.shiftKey);
              else if (e.key === 'Escape') closeFind();
            }}
          />
          <span className="hs-find-count">{findText ? `${found.active}/${found.total}` : ''}</span>
          <StripButton onClick={() => step(false)}>
            <ChevronDownGlyph size={12} style={{ transform: 'rotate(180deg)' }} />
          </StripButton>
          <StripButton onClick={() => step(true)}>
            <ChevronDownGlyph size={12} />
          </StripButton>
          <StripButton onClick={closeFind}>
            <CloseGlyph size={10} />
          </StripButton>
        </div>
      )}
      {loaded ? (
        <div
          ref={slot}
          className="hs-browser-page-slot"
          tabIndex={0}
          onFocus={() => page?.focus()}
        />
      ) : (
        <div className="hs-rview hs-panel-empty-view">
          <div className="hs-panel-empty-content">
            <GlobeGlyph className="hs-panel-dim-icon" size={40} />
            <span className="hs-panel-empty-title">Start browsing</span>
            <span className="hs-panel-empty-sub">Enter a URL to open a page</span>
          </div>
        </div>
      )}
    </>
  );
}
