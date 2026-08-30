/**
 * The right panel: an in-window overlay dock, per-session. A spacer of the
 * same width pushes the chat aside while the frosted overlay sits above
 * it, so expanding to full width never moves the chat column. Tabs mix
 * browser pages, file views and plugin-docked views in one strip; the
 * launcher is the empty state. The browser is Electron's own Chromium
 * through <webview> — real pages, real navigation.
 */
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  BackGlyph,
  ChevronDownGlyph,
  CloseGlyph,
  DocGlyph,
  ExpandGlyph,
  FolderGlyph,
  ForwardGlyph,
  GlobeGlyph,
  GoGlyph,
  KebabGlyph,
  LockClosedGlyph,
  LockOpenGlyph,
  PlusGlyph,
  ReloadGlyph,
  SearchGlyph,
  Tip,
  TreeChevronGlyph,
  TuneGlyph,
} from '@hearthscale/ui';
import { primeIcons, SystemIcon, useFileIcon } from '../fileIcons.tsx';
import { getPanelViews, subscribePanelViews, type PanelView } from '../plugins.tsx';

export interface PanelTab {
  id: string;
  /** 'browser' | 'files' | a plugin panel-view id. */
  kind: string;
  title: string;
  url?: string;
  /** The page's own favicon, once it reports one. */
  icon?: string;
  /** The file a files tab has open, which is what names it and what the
   *  strip draws its icon from. Anything that opens a file into the panel
   *  — the tree, a turn's output, a plugin — sets this. */
  path?: string;
}

export interface PanelState {
  open: boolean;
  /** Width as a percentage of the content area. */
  w: number;
  full: boolean;
  tabs: PanelTab[];
  active: string | null;
}

export const PANEL_DEFAULT: PanelState = { open: false, w: 60, full: false, tabs: [], active: null };

export const newTabId = () => crypto.randomUUID().slice(0, 8);

interface WebviewElement extends HTMLElement {
  loadURL(url: string): Promise<void>;
  goBack(): void;
  goForward(): void;
  reload(): void;
  canGoBack(): boolean;
  canGoForward(): boolean;
  getURL(): string;
  getTitle(): string;
  print(): void;
  setZoomFactor(factor: number): void;
  findInPage(text: string, options?: { forward?: boolean; findNext?: boolean }): number;
  stopFindInPage(action: 'clearSelection' | 'keepSelection' | 'activateSelection'): void;
}

/** The zoom ladder a browser offers, so the steps land on round numbers
 *  rather than on powers of the zoom level. */
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

function StripButton({
  onClick,
  children,
  boxed,
}: {
  onClick: (e: ReactMouseEvent<HTMLElement>) => void;
  children: ReactNode;
  boxed?: boolean;
}) {
  return (
    <span
      onClick={onClick}
      className={`hs-hovbox-ink${boxed ? ' hs-boxsel' : ''}`}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 28,
        height: 28,
        borderRadius: 6,
        color: 'var(--dim)',
        cursor: 'pointer',
        flex: 'none',
      }}
    >
      {children}
    </span>
  );
}

export function RightPanel({
  state,
  onChange,
  onResizing,
}: {
  state: PanelState;
  onChange: (patch: Partial<PanelState>) => void;
  onResizing: (dragging: boolean) => void;
}) {
  const pluginViews = useSyncExternalStore(subscribePanelViews, getPanelViews);
  const [tabFade, setTabFade] = useState<'none' | 'l' | 'r' | 'lr'>('none');
  const [deadIcons, setDeadIcons] = useState<Set<string>>(new Set());
  const stripRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const active = state.tabs.find((t) => t.id === state.active) ?? null;

  // A page reports its title, address and icon from listeners that outlive
  // the render they were attached in. Composing a patch on the tabs that
  // render captured would undo whatever landed since — the title arriving
  // after the address put the tab back to "New tab".
  const tabsRef = useRef(state.tabs);
  tabsRef.current = state.tabs;
  const patchTab = (id: string, patch: Partial<PanelTab>) =>
    onChange({ tabs: tabsRef.current.map((t) => (t.id === id ? { ...t, ...patch } : t)) });

  const syncFade = () => {
    const el = stripRef.current;
    if (!el) return;
    const f =
      ((el.scrollLeft > 2 ? 'l' : '') +
        (el.scrollLeft < el.scrollWidth - el.clientWidth - 2 ? 'r' : '')) || 'none';
    setTabFade(f as typeof tabFade);
  };
  useEffect(syncFade, [state.tabs.length]);

  const openTab = (tab: PanelTab) => {
    onChange({ tabs: [...state.tabs, tab], active: tab.id });
    setTimeout(() => {
      const el = stripRef.current;
      if (el) el.scrollLeft = el.scrollWidth;
      syncFade();
    }, 60);
  };

  const closeTab = (id: string) => {
    const tabs = state.tabs.filter((t) => t.id !== id);
    onChange({
      tabs,
      active: state.active === id ? (tabs.length ? tabs[tabs.length - 1].id : null) : state.active,
    });
    setTimeout(syncFade, 60);
  };

  const startResize = (e: ReactMouseEvent<HTMLElement>) => {
    e.preventDefault();
    const cont = panelRef.current?.parentElement;
    if (!cont) return;
    const rect = cont.getBoundingClientRect();
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'ew-resize';
    onResizing(true);
    const move = (ev: MouseEvent) => {
      const pct = Math.max(28, Math.min(82, ((rect.right - ev.clientX) / rect.width) * 100));
      onChange({ w: Math.round(pct * 10) / 10, full: false });
    };
    const up = () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      onResizing(false);
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  const tabIcon = (tab: PanelTab): ReactNode => {
    if (tab.kind === 'browser')
      return tab.icon && !deadIcons.has(tab.icon) ? (
        // Plenty of pages name an icon they do not serve; the glyph takes
        // the place of one that fails rather than a broken image.
        <img
          src={tab.icon}
          alt=""
          width={13}
          height={13}
          style={{ flex: 'none', borderRadius: 2 }}
          onError={() => setDeadIcons((dead) => new Set(dead).add(tab.icon!))}
        />
      ) : (
        <GlobeGlyph size={13} />
      );
    if (tab.kind === 'files')
      return tab.path ? (
        <SystemIcon path={tab.path} isDir={false} size={14} fallback={<DocGlyph size={13} />} />
      ) : (
        <DocGlyph size={13} />
      );
    const view = pluginViews.find((v) => v.id === tab.kind);
    return view ? (
      <span style={{ display: 'grid', placeItems: 'center', width: 13, height: 13 }}>{view.icon}</span>
    ) : (
      <DocGlyph size={13} />
    );
  };

  const width = state.open ? (state.full ? 100 : state.w) : 0;

  return (
    <>
      <div className="hs-rpanel" style={{ width: `${state.open ? state.w : 0}%`, flex: 'none' }} />
      <div
        ref={panelRef}
        className="hs-rpanel"
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          bottom: 0,
          width: `${width}%`,
          overflow: 'hidden',
          display: 'flex',
          zIndex: 15,
        }}
      >
        <div
          style={{
            position: 'relative',
            flex: 1,
            minWidth: 300,
            background: 'var(--hov)',
            backdropFilter: 'blur(14px) saturate(1.35)',
            WebkitBackdropFilter: 'blur(14px) saturate(1.35)',
            borderLeft: '1px solid var(--tipline)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <span
            onMouseDown={startResize}
            style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 7, cursor: 'ew-resize', zIndex: 5 }}
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              height: 44,
              flex: 'none',
              padding: '0 13px 0 8px',
              borderBottom: '1px solid var(--tipline)',
            }}
          >
            <div
              ref={stripRef}
              className="hs-tabscroll"
              data-fade={tabFade}
              onScroll={syncFade}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
              }}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 5,
                minWidth: 0,
                flex: '0 1 auto',
                overflowX: 'auto',
                overflowY: 'hidden',
                alignSelf: 'stretch',
                paddingTop: 6,
                boxSizing: 'border-box',
              }}
            >
              {state.tabs.map((tab) => (
                <div
                  key={tab.id}
                  className="hs-mitem hs-ptab hs-hovbox-ink"
                  data-sel={tab.id === state.active ? 'true' : 'false'}
                  onClick={() => onChange({ active: tab.id })}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    height: 30,
                    padding: '0 5px 0 10px',
                    borderRadius: 8,
                    fontSize: 12,
                    color: 'var(--mut)',
                    cursor: 'pointer',
                    maxWidth: 260,
                    userSelect: 'none',
                    flex: 'none',
                  }}
                >
                  {tabIcon(tab)}
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden' }}>{tab.title}</span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="hs-hovbox-ink"
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 20,
                      height: 20,
                      borderRadius: 6,
                      color: 'var(--dim)',
                      cursor: 'pointer',
                      flex: 'none',
                    }}
                  >
                    <CloseGlyph size={9} />
                  </span>
                </div>
              ))}
            </div>
            <StripButton onClick={() => onChange({ active: null })}>
              <PlusGlyph size={15} />
            </StripButton>
            <span style={{ flex: 1 }} />
            <StripButton onClick={() => onChange({ full: !state.full })}>
              <ExpandGlyph size={14} />
            </StripButton>
          </div>

          {!active && (
            <div
              className="hs-rview"
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '0 16px 40px',
              }}
            >
              <LauncherRow
                icon={<GlobeGlyph size={16} style={{ color: 'var(--mut)' }} />}
                label="Browser"
                chip="Ctrl+T"
                onClick={() => openTab({ id: newTabId(), kind: 'browser', title: 'New tab' })}
              />
              <LauncherRow
                icon={<FolderGlyph size={16} style={{ color: 'var(--mut)' }} />}
                label="Files"
                chip="Ctrl+P"
                onClick={() => openTab({ id: newTabId(), kind: 'files', title: 'Files' })}
              />
              {pluginViews.map((view) => (
                <LauncherRow
                  key={view.id}
                  icon={<span style={{ display: 'grid', placeItems: 'center', width: 16, height: 16, color: 'var(--mut)' }}>{view.icon}</span>}
                  label={view.title}
                  onClick={() => openTab({ id: newTabId(), kind: view.id, title: view.title })}
                />
              ))}
            </div>
          )}

          {state.tabs.map((tab) => (
            <div
              key={tab.id}
              style={{
                flex: 1,
                minHeight: 0,
                display: tab.id === state.active ? 'flex' : 'none',
                flexDirection: 'column',
              }}
            >
              {tab.kind === 'browser' ? (
                <BrowserTab
                  tab={tab}
                  onPatch={(patch) => patchTab(tab.id, patch)}
                  onNewTab={() => openTab({ id: newTabId(), kind: 'browser', title: 'New tab' })}
                />
              ) : tab.kind === 'files' ? (
                <FilesTab tab={tab} onPatch={(patch) => patchTab(tab.id, patch)} />
              ) : (
                (() => {
                  const view = pluginViews.find((v) => v.id === tab.kind);
                  const Body = view?.component;
                  return Body ? (
                    <div className="hs-rview" style={{ flex: 1, minHeight: 0, overflow: 'hidden auto' }}>
                      <Body />
                    </div>
                  ) : null;
                })()
              )}
            </div>
          ))}

        </div>
      </div>
    </>
  );
}

function MenuRule() {
  return <div style={{ height: 1, background: 'var(--tipline)', margin: '4px 6px' }} />;
}

function ZoomStep({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <span
      className="hs-hovbox-ink"
      onClick={onClick}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 22,
        height: 22,
        borderRadius: 6,
        fontSize: 13,
        color: 'var(--text)',
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      {label}
    </span>
  );
}

function BrowserMenuItem({ label, chip, onClick }: { label: string; chip?: string; onClick: () => void }) {
  return (
    <div
      className="hs-hovbox-ink"
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '7px 10px',
        borderRadius: 6,
        fontSize: 12,
        color: 'var(--mut)',
        cursor: 'pointer',
      }}
    >
      <span style={{ flex: 1 }}>{label}</span>
      {chip && (
        <span style={{ padding: '2px 6px', borderRadius: 6, background: 'var(--hov)', fontSize: 10.5, color: 'var(--mut)', flex: 'none' }}>
          {chip}
        </span>
      )}
    </div>
  );
}

function LauncherRow({
  icon,
  label,
  chip,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  chip?: string;
  onClick: () => void;
}) {
  return (
    <div
      className="hs-glassbtn"
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 11,
        height: 46,
        width: '100%',
        maxWidth: 400,
        boxSizing: 'border-box',
        padding: '0 14px',
        borderRadius: 8,
        fontSize: 13,
        color: 'var(--text)',
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      {icon}
      <span>{label}</span>
      <span style={{ flex: 1 }} />
      {chip && (
        <span style={{ padding: '2px 7px', borderRadius: 6, background: 'var(--hov)', fontSize: 10.5, color: 'var(--mut)', flex: 'none' }}>
          {chip}
        </span>
      )}
    </div>
  );
}

/** The address as a page is known by: the host alone, which is what a
 *  person reads an address bar for. */
function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** One browser tab: Electron's Chromium in a <webview>, with the glass
 *  nav row above it. The webview stays mounted per tab so navigation
 *  history survives tab switches. */
function BrowserTab({
  tab,
  onPatch,
  onNewTab,
}: {
  tab: PanelTab;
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

  useEffect(() => {
    const el = webviewRef.current;
    if (!el) return;
    const onTitle = (e: Event) => {
      const title = (e as unknown as { title: string }).title;
      if (title) onPatch({ title });
    };
    const onFavicon = (e: Event) => {
      const icons = (e as unknown as { favicons?: string[] }).favicons;
      if (icons?.length) onPatch({ icon: icons[0] });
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
      const result = (e as unknown as { result: { activeMatchOrdinal: number; matches: number } }).result;
      setFound({ active: result.activeMatchOrdinal, total: result.matches });
    };
    el.addEventListener('page-title-updated', onTitle);
    el.addEventListener('page-favicon-updated', onFavicon);
    el.addEventListener('did-stop-loading', onSettled);
    el.addEventListener('found-in-page', onFound);
    el.addEventListener('did-navigate', onNavigate);
    el.addEventListener('did-navigate-in-page', onNavigate);
    return () => {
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
    const from = at === -1 ? ZOOM_STEPS.indexOf(1) : at;
    applyZoom(ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, from + dir))]);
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
    const url = /^[a-z]+:\/\//i.test(raw)
      ? raw
      : raw.includes('.') && !raw.includes(' ')
        ? `https://${raw}`
        : `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
    if (webviewRef.current) {
      void webviewRef.current.loadURL(url).catch(() => {});
    } else {
      srcRef.current = url;
      onPatch({ url });
    }
  };

  return (
    <>
      <div
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '7px 10px',
          borderBottom: '1px solid var(--tipline)',
        }}
      >
        <StripButton onClick={() => webviewRef.current?.goBack()}>
          <BackGlyph size={17} style={{ opacity: canBack ? 1 : 0.5 }} />
        </StripButton>
        <StripButton onClick={() => webviewRef.current?.goForward()}>
          <ForwardGlyph size={17} style={{ opacity: canForward ? 1 : 0.5 }} />
        </StripButton>
        <StripButton onClick={() => webviewRef.current?.reload()}>
          <ReloadGlyph size={16} />
        </StripButton>
        {/* A page's address is furniture until it is reached for: it rests
            bare and centered, and becomes a field with the site's own
            controls only under the pointer. A blank tab is always a field. */}
        <span
          onMouseEnter={() => setReaching(true)}
          onMouseLeave={() => setReaching(false)}
          className={bare ? undefined : 'hs-url'}
          style={{
            position: 'relative',
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            height: 30,
            borderRadius: 8,
            border: `1px solid ${bare ? 'transparent' : 'var(--tipline)'}`,
            padding: loaded ? '0 4px' : '0 5px 0 12px',
            margin: '0 2px',
          }}
        >
          {loaded && !bare && (
            <span
              style={{ position: 'relative', flex: 'none', display: 'grid' }}
              onMouseLeave={() => setSiteInfo(false)}
            >
              <span
                className={`hs-hovbox-ink${siteInfo ? ' hs-boxsel' : ''}`}
                onClick={() => setSiteInfo((open) => !open)}
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  color: 'var(--mut)',
                  cursor: 'pointer',
                }}
              >
                <TuneGlyph size={15} />
              </span>
              {siteInfo && (
                // The padding bridges the gap to the button, so crossing
                // into the panel does not read as leaving it.
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{ position: 'absolute', left: -4, top: 24, zIndex: 40, paddingTop: 10 }}
                >
                  <div
                    className="hs-menu"
                    style={{
                      minWidth: 224,
                      padding: '11px 13px',
                      borderRadius: 12,
                      background: 'var(--tipbg)',
                      backdropFilter: 'blur(14px) saturate(1.35)',
                      WebkitBackdropFilter: 'blur(14px) saturate(1.35)',
                      border: '1px solid var(--tipline)',
                      boxShadow: 'inset 0 1px 0 var(--glossline),0 5px 16px rgba(0,0,0,.07)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 620, color: 'var(--text)' }}>
                      {hostOf(tab.url ?? '')}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--mut)' }}>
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
              style={{
                flex: 1,
                minWidth: 0,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                fontFamily: 'var(--font-app)',
                fontSize: 12,
                color: 'var(--text)',
              }}
            />
          ) : (
            <span
              onClick={() => setEditing(true)}
              style={{
                flex: 1,
                minWidth: 0,
                textAlign: 'center',
                fontSize: 12,
                color: 'var(--mut)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                cursor: 'text',
              }}
            >
              {hostOf(tab.url ?? '')}
            </span>
          )}
          {!loaded && <span className="hs-urlph">Enter a URL</span>}
          {!loaded && (
            <span className="hs-urlgo" style={{ display: 'grid', placeItems: 'center', width: 24, height: 24, color: 'var(--dim)', flex: 'none' }}>
              <GoGlyph size={12} />
            </span>
          )}
          {loaded && !bare && (
            <span
              className="hs-hovbox-ink hs-tipwrap"
              onClick={() => void window.hearthscale.openExternal(tab.url ?? '')}
              style={{
                position: 'relative',
                display: 'grid',
                placeItems: 'center',
                width: 24,
                height: 24,
                borderRadius: 6,
                color: 'var(--mut)',
                cursor: 'pointer',
                flex: 'none',
              }}
            >
              <GoGlyph size={13} />
              <Tip style={{ top: 30, right: 0 }} title="Open in your browser" />
            </span>
          )}
        </span>
        <span style={{ position: 'relative', flex: 'none' }}>
          <StripButton onClick={() => setMenu((open) => !open)} boxed={menu}>
            <KebabGlyph size={14} />
          </StripButton>
          {menu && (
            <div
              onMouseLeave={() => setMenu(false)}
              style={{ position: 'absolute', right: 0, top: 32, zIndex: 40, padding: 10, margin: -10 }}
            >
              <div
                className="hs-menu"
                style={{
                  minWidth: 224,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  padding: 6,
                  borderRadius: 12,
                  background: 'var(--tipbg)',
                  backdropFilter: 'blur(14px) saturate(1.35)',
                  WebkitBackdropFilter: 'blur(14px) saturate(1.35)',
                  border: '1px solid var(--tipline)',
                  boxShadow: 'inset 0 1px 0 var(--glossline),0 5px 16px rgba(0,0,0,.07)',
                }}
              >
                <BrowserMenuItem
                  label="Find in page"
                  onClick={() => {
                    setMenu(false);
                    setFinding(true);
                  }}
                />
                <BrowserMenuItem label="Print…" onClick={() => { setMenu(false); webviewRef.current?.print(); }} />
                <MenuRule />
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px', fontSize: 12, color: 'var(--mut)' }}>
                  <span style={{ flex: 1 }}>Zoom</span>
                  <ZoomStep label="−" onClick={() => stepZoom(-1)} />
                  <span style={{ minWidth: 40, textAlign: 'center', fontVariantNumeric: 'tabular-nums', color: 'var(--text)' }}>
                    {Math.round(zoom * 100)}%
                  </span>
                  <ZoomStep label="+" onClick={() => stepZoom(1)} />
                  <span
                    className="hs-hovbox-ink"
                    onClick={() => applyZoom(1)}
                    style={{ display: 'grid', placeItems: 'center', width: 22, height: 22, borderRadius: 6, cursor: 'pointer', color: 'var(--dim)' }}
                  >
                    <ReloadGlyph size={12} />
                  </span>
                </div>
                <MenuRule />
                <BrowserMenuItem
                  label="Open in your browser"
                  onClick={() => {
                    setMenu(false);
                    if (tab.url) void window.hearthscale.openExternal(tab.url);
                  }}
                />
                <BrowserMenuItem
                  label="New tab"
                  chip="Ctrl+T"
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
        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 10px',
            borderBottom: '1px solid var(--tipline)',
          }}
        >
          <input
            className="hs-in"
            autoFocus
            placeholder="Find in page"
            value={findText}
            onChange={(e) => find(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') step(!e.shiftKey);
              else if (e.key === 'Escape') closeFind();
            }}
            style={{
              flex: 1,
              minWidth: 0,
              height: 26,
              borderRadius: 6,
              border: '1px solid var(--tipline)',
              background: 'var(--hov)',
              outline: 'none',
              padding: '0 9px',
              fontFamily: 'var(--font-app)',
              fontSize: 12,
              color: 'var(--text)',
            }}
          />
          <span style={{ fontSize: 11.5, color: 'var(--dim)', minWidth: 46, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            {findText ? `${found.active}/${found.total}` : ''}
          </span>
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
        <webview
          ref={webviewRef as never}
          src={srcRef.current}
          style={{ flex: 1, minHeight: 0, background: '#fff' } as CSSProperties}
        />
      ) : (
        <div className="hs-rview" style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, transform: 'translateY(-24px)' }}>
            <GlobeGlyph size={40} style={{ color: 'var(--dim)' }} />
            <span style={{ fontSize: 15, fontWeight: 620, color: 'var(--text)', marginTop: 4 }}>Start browsing</span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>Enter a URL to open a page</span>
          </div>
        </div>
      )}
    </>
  );
}

const FILE_COLORS: Record<string, string> = {
  md: '#63ad3e',
  json: '#c3a469',
  js: '#c3a469',
  ts: '#5e96c4',
  tsx: '#5e96c4',
  rs: '#d5573f',
  py: '#5e96c4',
  png: '#e06c9f',
  jpg: '#e06c9f',
  svg: '#ff9d2e',
  css: '#8c6edc',
  html: '#d5573f',
  gitignore: '#d5573f',
};

function fileColor(name: string): string {
  const ext = name.replace(/^\./, '').split('.').pop()?.toLowerCase() ?? '';
  return FILE_COLORS[ext] ?? '#8f96a3';
}

interface Listing {
  path: string;
  /** The drive or volume the path sits on, which is where walking up ends. */
  root: string;
  dirs: string[];
  files: string[];
}

/** One row of the tree, wearing the icon the machine gives its kind. */
function EntryRow({
  dir,
  parent,
  name,
  onClick,
}: {
  dir: boolean;
  parent: string;
  name: string;
  onClick: () => void;
}) {
  const icon = useFileIcon(joinPath(parent, name), dir);
  return (
    <TreeRow
      icon={
        icon ? (
          <img src={icon} alt="" width={15} height={15} style={{ flex: 'none' }} />
        ) : dir ? (
          <FolderGlyph size={13} style={{ color: 'var(--dim)' }} />
        ) : (
          <DocGlyph size={13} style={{ color: fileColor(name) }} />
        )
      }
      name={name}
      onClick={onClick}
    />
  );
}

/** Joins a segment onto a path without doubling the separator at a drive
 *  root, where the path already ends in one. */
function joinPath(base: string, name: string): string {
  const sep = base.includes('\\') ? '\\' : '/';
  return `${base.replace(/[\\/]+$/, '')}${sep}${name}`;
}

/** The last segment of a path — the file's or folder's own name. */
function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** The path broken into the pieces a breadcrumb can walk back through:
 *  the root, then each segment with the path that reaches it. */
function crumbs(path: string, root: string): { label: string; path: string }[] {
  const rest = path.slice(root.length).split(/[\\/]/).filter(Boolean);
  const out = [{ label: root.replace(/[\\/]+$/, '') || root, path: root }];
  let at = root;
  for (const segment of rest) {
    at = joinPath(at, segment);
    out.push({ label: segment, path: at });
  }
  return out;
}

/** The extension alone, lowercased. A name that only starts with a dot has
 *  none, and neither does one whose dots all sit in the folders above it. */
function fileExt(path: string): string {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** What a file is, in the words a person uses for it. Anything unlisted is
 *  named by its own extension. */
const FILE_KINDS: Record<string, string> = {
  ppt: 'PowerPoint presentation', pptx: 'PowerPoint presentation', key: 'Keynote presentation',
  doc: 'Word document', docx: 'Word document', rtf: 'Rich text document', odt: 'OpenDocument text',
  xls: 'Excel workbook', xlsx: 'Excel workbook', ods: 'OpenDocument spreadsheet',
  zip: 'ZIP archive', rar: 'RAR archive', '7z': '7-Zip archive', tar: 'TAR archive',
  gz: 'Gzip archive', xz: 'XZ archive', bz2: 'Bzip2 archive',
  exe: 'Application', msi: 'Windows installer', dll: 'Dynamic link library',
  app: 'Application', deb: 'Debian package', rpm: 'RPM package', appimage: 'AppImage',
  iso: 'Disc image', dmg: 'Disk image',
  psd: 'Photoshop document', ai: 'Illustrator artwork', sketch: 'Sketch document',
  xcf: 'GIMP image', tif: 'TIFF image', tiff: 'TIFF image', heic: 'HEIF image', raw: 'Camera raw image',
  ttf: 'TrueType font', otf: 'OpenType font', woff: 'Web font', woff2: 'Web font',
  db: 'Database', sqlite: 'SQLite database', sqlite3: 'SQLite database',
  blend: 'Blender scene', obj: '3D model', fbx: '3D model', gltf: '3D model', glb: '3D model', stl: '3D model',
  mkv: 'Matroska video', mov: 'QuickTime video', avi: 'AVI video', wmv: 'Windows Media video',
  safetensors: 'Model weights', gguf: 'Model weights', onnx: 'Model weights', pt: 'Model weights',
  bin: 'Binary', dat: 'Data file', pyc: 'Compiled Python', class: 'Compiled Java', wasm: 'WebAssembly module',
};

function fileKind(path: string): string {
  const ext = fileExt(path);
  return FILE_KINDS[ext] ?? (ext ? `${ext.toUpperCase()} file` : 'File');
}

/** A size at the largest unit that still leaves a number worth reading. */
function fileSize(bytes: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let n = bytes;
  let unit = 0;
  while (n >= 1024 && unit < units.length - 1) {
    n /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? n : n.toFixed(n < 10 ? 1 : 0)} ${units[unit]}`;
}

/** Formats Chromium renders natively when a webview navigates to the file:
 *  the built-in PDF viewer, the image viewer (incl. SVG), the media player
 *  and plain HTML. Everything else falls back to text or the system app. */
const NATIVE_VIEW_EXTS = new Set([
  'pdf',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg',
  'mp4', 'webm', 'ogv', 'mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus',
  'html', 'htm',
]);

/** file:// URL for a local path, each segment percent-encoded. The drive
 *  colon stays literal — Windows filenames cannot contain one elsewhere. */
function fileUrl(path: string): string {
  return (
    'file:///' +
    path
      .replace(/\\/g, '/')
      .split('/')
      .map((s) => encodeURIComponent(s).replace(/%3A/gi, ':'))
      .join('/')
  );
}

/** The Files view: the workspace tree on the right, a preview on the left,
 *  served by the harness's silent-read routes. */
function FilesTab({ tab, onPatch }: { tab: PanelTab; onPatch: (patch: Partial<PanelTab>) => void }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [preview, setPreview] = useState<{
    path: string;
    text?: string;
    binary?: boolean;
    native?: boolean;
    size: number;
  } | null>(null);

  // The icons land before the listing does, so a folder opens fully drawn
  // instead of filling its rows in one by one. A search belongs to the
  // folder it was typed in and goes when that folder does.
  const load = async (path?: string) => {
    const res = await fetch(
      `${window.hearthscale.harnessUrl}/fs/list${path ? `?path=${encodeURIComponent(path)}` : ''}`,
      { headers: { authorization: `Bearer ${window.hearthscale.token}` } },
    );
    if (!res.ok) return;
    const next = (await res.json()) as Listing;
    await primeIcons([
      ...next.dirs.map((name) => ({ path: joinPath(next.path, name), isDir: true })),
      ...next.files.map((name) => ({ path: joinPath(next.path, name), isDir: false })),
    ]);
    setFilter('');
    setListing(next);
  };

  useEffect(() => {
    if (tab.path) {
      void load(joinPath(tab.path, '..'));
      void show(tab.path);
    } else void load();
  }, []);

  const openFile = async (name: string) => {
    if (!listing) return;
    const path = joinPath(listing.path, name);
    await show(path);
  };

  const show = async (path: string) => {
    onPatch({ title: baseName(path), path });
    if (NATIVE_VIEW_EXTS.has(fileExt(path))) {
      setPreview({ path, native: true, size: 0 });
      return;
    }
    const res = await fetch(`${window.hearthscale.harnessUrl}/fs/read?path=${encodeURIComponent(path)}`, {
      headers: { authorization: `Bearer ${window.hearthscale.token}` },
    });
    if (res.ok) setPreview((await res.json()) as typeof preview);
  };

  const enter = (dir: string) => {
    if (!listing) return;
    void load(joinPath(listing.path, dir));
  };

  const match = (name: string) => name.toLowerCase().includes(filter.toLowerCase());

  // The breadcrumb already knows the way back, so the row above the tree
  // names the folder it returns to. At the root there is nowhere to go.
  const trail = listing ? crumbs(listing.path, listing.root) : [];
  const parent = trail.length > 1 ? trail[trail.length - 2] : null;

  return (
    <>
      <div
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          height: 38,
          padding: '0 13px 0 14px',
          borderBottom: '1px solid var(--tipline)',
        }}
      >
        {typing !== null ? (
          <input
            className="hs-in"
            autoFocus
            value={typing}
            onChange={(e) => setTyping(e.target.value)}
            onBlur={() => setTyping(null)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void load(typing.trim());
                setTyping(null);
              } else if (e.key === 'Escape') setTyping(null);
            }}
            style={{
              flex: 1,
              minWidth: 0,
              height: 24,
              borderRadius: 6,
              border: '1px solid var(--tipline)',
              background: 'var(--hov)',
              outline: 'none',
              padding: '0 8px',
              fontFamily: 'var(--font-app)',
              fontSize: 12,
              color: 'var(--text)',
            }}
          />
        ) : (
          // Every segment walks back to itself; the gap after them opens
          // the path for typing or pasting.
          <div
            className="hs-tabscroll"
            onClick={() => setTyping(listing?.path ?? '')}
            style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', overflow: 'hidden auto', cursor: 'text' }}
          >
            {listing &&
              crumbs(listing.path, listing.root).map((crumb, i) => (
                <span key={crumb.path} style={{ display: 'flex', alignItems: 'center', flex: 'none' }}>
                  {i > 0 && <span style={{ color: 'var(--dim)', fontSize: 11, padding: '0 1px' }}>›</span>}
                  <span
                    className="hs-hovbox-ink"
                    onClick={(e) => {
                      e.stopPropagation();
                      void load(crumb.path);
                    }}
                    style={{
                      padding: '3px 6px',
                      borderRadius: 5,
                      fontSize: 12,
                      color: 'var(--mut)',
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    {crumb.label}
                  </span>
                </span>
              ))}
            <span style={{ flex: 1, minWidth: 24, alignSelf: 'stretch' }} />
          </div>
        )}
        {preview && (
          // The same mark the address bar uses for handing a page outward,
          // in the column the expand button holds one row above.
          <span
            className="hs-hovbox-ink hs-tipwrap"
            onClick={() => void window.hearthscale.openPath(preview.path)}
            style={{
              position: 'relative',
              display: 'grid',
              placeItems: 'center',
              width: 28,
              height: 28,
              borderRadius: 6,
              color: 'var(--dim)',
              cursor: 'pointer',
              flex: 'none',
            }}
          >
            <GoGlyph size={13} />
            <Tip style={{ top: 32, right: 0 }} title="Open with the system app" />
          </span>
        )}
      </div>
      <div className="hs-rview" style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', borderRight: '1px solid var(--tipline)' }}>
          {preview ? (
            preview.native ? (
              // Keyed by path so a new file mounts a fresh guest; a changed
              // src on a live webview restarts navigation mid-load.
              <webview
                key={preview.path}
                src={fileUrl(preview.path)}
                plugins=""
                style={{ flex: 1, minHeight: 0, background: '#fff' } as CSSProperties}
              />
            ) : preview.binary ? (
              <div style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--mut)' }}>
                    {fileKind(preview.path)} · {fileSize(preview.size)}
                  </span>
                  <button
                    className="hs-glassbtn"
                    onClick={() => void window.hearthscale.openPath(preview.path)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      height: 30,
                      padding: '0 13px 0 10px',
                      borderRadius: 8,
                      fontSize: 12,
                      fontFamily: 'var(--font-app)',
                      color: 'var(--text)',
                      cursor: 'pointer',
                    }}
                  >
                    <SystemIcon
                      path={preview.path}
                      isDir={false}
                      size={16}
                      fallback={<DocGlyph size={13} style={{ color: fileColor(preview.path) }} />}
                    />
                    Open with the system app
                  </button>
                </div>
              </div>
            ) : (
              <pre
                className="hs-scroll"
                style={{
                  flex: 1,
                  margin: 0,
                  padding: '12px 14px',
                  overflow: 'auto',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  lineHeight: 1.6,
                  color: 'var(--mut)',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {preview.text}
              </pre>
            )
          ) : (
            <div style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, transform: 'translateY(-24px)' }}>
                <FolderGlyph size={36} style={{ color: 'var(--dim)' }} />
                <span style={{ fontSize: 15, fontWeight: 620, color: 'var(--text)', marginTop: 4 }}>Open file</span>
                <span style={{ fontSize: 12, color: 'var(--mut)' }}>Select a file from the workspace tree</span>
              </div>
            </div>
          )}
        </div>
        <div style={{ width: '44%', minWidth: 190, maxWidth: 340, flex: 'none', display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 'none', padding: '10px 10px 6px' }}>
            <span
              className="hs-url"
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                height: 30,
                padding: '0 10px',
                borderRadius: 8,
                border: '1px solid var(--tipline)',
              }}
            >
              <SearchGlyph size={12} style={{ color: 'var(--dim)' }} />
              <input
                className="hs-in hs-urlin"
                placeholder="Filter files…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  fontFamily: 'var(--font-app)',
                  fontSize: 12,
                  color: 'var(--text)',
                }}
              />
              <span className="hs-urlph hs-ph-icon">Filter files…</span>
            </span>
          </div>
          <div className="hs-scroll" style={{ flex: 1, minHeight: 0, overflow: 'hidden auto', padding: '2px 8px 10px', display: 'flex', flexDirection: 'column' }}>
            {parent && (
              <TreeRow
                icon={<TreeChevronGlyph size={11} style={{ color: 'var(--dim)', transform: 'rotate(180deg)' }} />}
                name={parent.label}
                onClick={() => void load(parent.path)}
              />
            )}
            {(listing?.dirs ?? []).filter(match).map((d) => (
              <EntryRow key={d} dir parent={listing!.path} name={d} onClick={() => enter(d)} />
            ))}
            {(listing?.files ?? []).filter(match).map((f) => (
              <EntryRow key={f} dir={false} parent={listing!.path} name={f} onClick={() => void openFile(f)} />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function TreeRow({ icon, name, onClick }: { icon: ReactNode; name: string; onClick: () => void }) {
  return (
    <div
      className="hs-hovbox-ink"
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        height: 27,
        padding: '0 8px',
        borderRadius: 6,
        fontSize: 12,
        color: 'var(--mut)',
        cursor: 'pointer',
        userSelect: 'none',
        flex: 'none',
      }}
    >
      {icon}
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden' }}>{name}</span>
    </div>
  );
}

export type { PanelView };
