/**
 * One browser tab: Electron's Chromium in a <webview>, with the glass
 * nav row above it. The webview stays mounted per tab so navigation
 * history survives tab switches, and the element is registered with the
 * host under the tab's id so an agent's commands can drive the page.
 */
import { useEffect, useRef, useState } from 'react';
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
import { MDivider, MItem, Tip } from '../ShellMenu.js';
import { usePanelHistory } from './history.js';
import { StripButton } from './Panel.js';
import type { DrivableWebview, PanelSource, PanelTab } from './types.js';

/** The webview element's own methods the tab drives. */
interface WebviewElement extends DrivableWebview {
  goBack(): void;
  goForward(): void;
  canGoBack(): boolean;
  canGoForward(): boolean;
  reload(): void;
  setZoomFactor(factor: number): void;
  findInPage(text: string, options?: { forward?: boolean; findNext?: boolean }): number;
  stopFindInPage(action: 'clearSelection' | 'keepSelection' | 'activateSelection'): void;
  print(): void;
}

/** The zoom ladder a browser offers, so the steps land on round numbers
 *  rather than on powers of the zoom level. */
const ZOOM_STEPS = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5,
];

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
function addressOf(typed: string): string {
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
  source,
  onPatch,
  onNewTab,
}: {
  tab: PanelTab;
  source: PanelSource;
  onPatch: (patch: Partial<PanelTab>) => void;
  onNewTab: () => void;
}) {
  const webviewRef = useRef<WebviewElement | null>(null);
  // The src attribute is written exactly once; every later navigation is
  // imperative, because a changed src prop restarts navigation and aborts
  // the in-flight load.
  const srcRef = useRef<string | undefined>(tab.url);
  const [input, setInput] = useState(tab.url ?? '');
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [reaching, setReaching] = useState(false);
  const [editing, setEditing] = useState(false);
  const [siteInfo, setSiteInfo] = useState(false);
  const [menu, setMenu] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [finding, setFinding] = useState(false);
  const [findText, setFindText] = useState('');
  const [found, setFound] = useState({ active: 0, total: 0 });
  const newTabKeys = source.shortcut('tab.new');

  usePanelHistory({
    back: () => {
      if (canBack) webviewRef.current?.goBack();
    },
    forward: () => {
      if (canForward) webviewRef.current?.goForward();
    },
  });

  useEffect(() => {
    const el = webviewRef.current;
    if (!el) return;
    const onTitle = (e: Event) => {
      const title = (e as unknown as { title: string }).title;
      if (title) onPatch({ title });
    };
    const onFavicon = (e: Event) => {
      const icon = (e as unknown as { favicons?: string[] }).favicons?.[0];
      if (icon) onPatch({ icon });
    };
    const onNavigate = () => {
      setCanBack(el.canGoBack());
      setCanForward(el.canGoForward());
      const url = el.getURL();
      if (url && url !== 'about:blank') {
        setInput(url);
        onPatch({ url });
      }
    };
    // A page announces its title as it parses, which can be before this
    // listener exists; the settled load is asked directly.
    const onSettled = () => {
      const title = el.getTitle();
      if (title) onPatch({ title });
    };
    const onFound = (e: Event) => {
      const result = (e as unknown as { result: { activeMatchOrdinal: number; matches: number } })
        .result;
      setFound({ active: result.activeMatchOrdinal, total: result.matches });
    };
    el.addEventListener('page-title-updated', onTitle);
    el.addEventListener('page-favicon-updated', onFavicon);
    el.addEventListener('did-stop-loading', onSettled);
    el.addEventListener('found-in-page', onFound);
    el.addEventListener('did-navigate', onNavigate);
    el.addEventListener('did-navigate-in-page', onNavigate);
    source.registerWebview(tab.id, el);
    return () => {
      source.registerWebview(tab.id, null);
      el.removeEventListener('page-title-updated', onTitle);
      el.removeEventListener('page-favicon-updated', onFavicon);
      el.removeEventListener('did-stop-loading', onSettled);
      el.removeEventListener('found-in-page', onFound);
      el.removeEventListener('did-navigate', onNavigate);
      el.removeEventListener('did-navigate-in-page', onNavigate);
    };
  }, [tab.url === undefined]);

  const loaded = !!tab.url;
  const bare = loaded && !reaching && !editing && !siteInfo;
  const secure = (tab.url ?? '').startsWith('https://');

  const applyZoom = (factor: number) => {
    webviewRef.current?.setZoomFactor(factor);
    setZoom(factor);
  };
  const stepZoom = (dir: 1 | -1) => {
    const at = ZOOM_STEPS.findIndex((f) => Math.abs(f - zoom) < 0.001);
    applyZoom(ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, at + dir))]!);
  };

  // A search with no text is a stop: the page keeps a highlight otherwise.
  const find = (text: string) => {
    setFindText(text);
    if (text) webviewRef.current?.findInPage(text);
    else {
      webviewRef.current?.stopFindInPage('clearSelection');
      setFound({ active: 0, total: 0 });
    }
  };
  const step = (forward: boolean) => {
    if (findText) webviewRef.current?.findInPage(findText, { forward, findNext: true });
  };
  const closeFind = () => {
    webviewRef.current?.stopFindInPage('clearSelection');
    setFinding(false);
    setFindText('');
    setFound({ active: 0, total: 0 });
  };

  const go = () => {
    const raw = input.trim();
    if (!raw) return;
    const url = addressOf(raw);
    if (webviewRef.current) {
      void webviewRef.current.loadURL(url).catch(() => {});
    } else {
      srcRef.current = url;
      onPatch({ url });
    }
  };

  return (
    <>
      <div className="hs-browser-toolbar">
        <StripButton onClick={() => webviewRef.current?.goBack()}>
          <BackGlyph size={17} className={canBack ? undefined : 'hs-browser-step-off'} />
        </StripButton>
        <StripButton onClick={() => webviewRef.current?.goForward()}>
          <ForwardGlyph size={17} className={canForward ? undefined : 'hs-browser-step-off'} />
        </StripButton>
        <StripButton onClick={() => webviewRef.current?.reload()}>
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
            <span className="hs-browser-site-anchor" onMouseLeave={() => setSiteInfo(false)}>
              <span
                className={`hs-hovbox-ink hs-inkmut hs-site-button${siteInfo ? ' hs-boxsel' : ''}`}
                onClick={() => setSiteInfo((open) => !open)}
              >
                <TuneGlyph size={15} />
              </span>
              {siteInfo && (
                <div className="hs-browser-site-popover" onClick={(e) => e.stopPropagation()}>
                  <div className="hs-menu hs-panel-menu hs-browser-site-menu">
                    <span className="hs-browser-site-title">{hostOf(tab.url ?? '')}</span>
                    <span className="hs-browser-site-detail">
                      {secure ? <LockClosedGlyph size={13} /> : <LockOpenGlyph size={13} />}
                      {secure ? 'The connection is encrypted' : 'The connection is not encrypted'}
                    </span>
                  </div>
                </div>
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
            <span className="hs-browser-page-title" onClick={() => setEditing(true)}>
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
              className="hs-hovbox-ink hs-tipwrap hs-browser-menu-button"
              onClick={() => source.openExternal(tab.url ?? '')}
            >
              <GoGlyph size={13} />
              <Tip style={{ top: 30, right: 0 }} title="Open in your browser" />
            </span>
          )}
        </span>
        <span className="hs-browser-menu-anchor">
          <StripButton onClick={() => setMenu((open) => !open)} boxed={menu}>
            <KebabGlyph size={14} />
          </StripButton>
          {menu && (
            <div className="hs-browser-menu-popover" onMouseLeave={() => setMenu(false)}>
              <div className="hs-menu hs-panel-menu hs-panel-action-menu">
                <MItem
                  label="Find in page"
                  onClick={() => {
                    setMenu(false);
                    setFinding(true);
                  }}
                />
                <MItem
                  label="Print…"
                  onClick={() => {
                    setMenu(false);
                    webviewRef.current?.print();
                  }}
                />
                <MDivider />
                <div className="hs-browser-zoom-row">
                  <span className="hs-flex-spacer">Zoom</span>
                  <ZoomStep label="−" onClick={() => stepZoom(-1)} />
                  <span className="hs-browser-zoom-value">{Math.round(zoom * 100)}%</span>
                  <ZoomStep label="+" onClick={() => stepZoom(1)} />
                  <span
                    className="hs-hovbox-ink hs-browser-zoom-reset"
                    onClick={() => applyZoom(1)}
                  >
                    <ReloadGlyph size={12} />
                  </span>
                </div>
                <MDivider />
                <MItem
                  label="Open in your browser"
                  onClick={() => {
                    setMenu(false);
                    if (tab.url) source.openExternal(tab.url);
                  }}
                />
                <MItem
                  label="New tab"
                  {...(newTabKeys && { chip: newTabKeys })}
                  onClick={() => {
                    setMenu(false);
                    onNewTab();
                  }}
                />
              </div>
            </div>
          )}
        </span>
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
      {srcRef.current ? (
        <webview className="hs-browser-webview" ref={webviewRef as never} src={srcRef.current} />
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
