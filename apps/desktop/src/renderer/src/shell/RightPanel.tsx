/**
 * The right panel: an in-window overlay dock, per-session. A spacer of the
 * same width pushes the chat aside while the frosted overlay sits above
 * it, so expanding to full width never moves the chat column. Tabs mix
 * browser pages, file views and app panels in one strip; the
 * launcher is the empty state. The browser is Electron's own Chromium
 * through <webview> — real pages, real navigation.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AttachPlusGlyph,
  BackGlyph,
  BranchGlyph,
  Chart,
  ChevronDownGlyph,
  CloseGlyph,
  Diagram,
  DiffView,
  DocGlyph,
  ExpandGlyph,
  EyeGlyph,
  FolderGlyph,
  ForwardGlyph,
  GlobeGlyph,
  GoGlyph,
  GoldActionButton,
  KebabGlyph,
  LockClosedGlyph,
  LockOpenGlyph,
  MDivider,
  MItem,
  Notice,
  parsePatch,
  PlusGlyph,
  ReloadGlyph,
  SettingsSearch,
  Terminal,
  Tip,
  TerminalGlyph,
  TreeChevronGlyph,
  TuneGlyph,
  type GlyphProps,
  type TerminalHandle,
} from '@hearthscale/ui';
import type { AppContributes, Schemed } from '@hearthscale/contract';
import {
  closeTerminal,
  getDiff,
  getRefs,
  openTerminal,
  resizeTerminal,
  subscribeTerminal,
  writeTerminal,
} from '../api.ts';
import { useRepos } from '../repos.ts';
import { anchored, commentOn, type ReviewComment } from '../review.ts';
import { useAppearance } from '../appearance.tsx';
import { usePlatformEvent } from '../events.ts';
import { AppIcon } from '../appIcons.tsx';
import { previewKind } from '../artifacts.ts';
import { baseName, primeIcons, SystemIcon } from '../fileIcons.tsx';
import { MARKDOWN_COMPONENTS } from '../markdown.tsx';
import { registerDrivenWebview, type DrivenWebview } from '../browserDriver.tsx';
import { RegisterHistory, usePanelHistory, type PanelHistory } from '../panelHistory.ts';
import { RealmSlot } from './AppMainView.tsx';
import { bindingOf, displayCombo, useKeybindingOverrides } from './keybindings.ts';

export interface PanelTab {
  id: string;
  /** 'browser' | 'files' | 'preview' | an app panel tab id. */
  kind: string;
  title: string;
  url?: string;
  /** The page's own favicon, once it reports one. */
  icon?: string;
  /** The file a files or preview tab has open, which is what names it and
   *  what the strip draws its icon from. Anything that opens a file into
   *  the panel — the tree, a turn's output, an app — sets this. */
  path?: string;
  /** The tab is agent-driven: the strip marks it, so navigation
   *  the user did not do is never anonymous. */
  driven?: boolean;
  /** The repository and the scope a `diff` tab reads its patch from. */
  source?: DiffSource;
  /** The folder a `terminal` tab's shell started in, written on the first
   *  attach so the tab keeps naming the folder it opened. */
  term?: { cwd: string };
  /** The instance of a many-instance app panel, named by the app's page. */
  key?: string;
}

/** What a diff tab reads: a repository the user attached, one of the three
 *  scopes `git` answers, the base a `branch` scope compares against, and the
 *  files the view is narrowed to. */
export interface DiffSource {
  root: string;
  scope: 'working' | 'staged' | 'branch';
  base?: string;
  paths?: string[];
}

export interface PanelState {
  open: boolean;
  /** Width as a percentage of the content area. */
  w: number;
  full: boolean;
  tabs: PanelTab[];
  active: string | null;
}

export const PANEL_DEFAULT: PanelState = {
  open: false,
  w: 60,
  full: false,
  tabs: [],
  active: null,
};

/** How much of the content area the panel may take by dragging; the
 *  main view keeps the rest, and the maximise button is the way past it.
 *  Below `least` pixels an app panel's rows would wrap their labels, so
 *  the panel never draws narrower whatever the drag or the window; and
 *  the main view keeps `mainLeast` pixels, the column an app's list needs
 *  for its top line, where the window has room for both. */
const PANEL_WIDTH = { min: 24, max: 65, least: 420, mainLeast: 592 };
const clampWidth = (w: number) => Math.max(PANEL_WIDTH.min, Math.min(PANEL_WIDTH.max, w));
/** The panel's width as CSS: the dragged share, kept off the main view's
 *  least column, and never under the panel's own least width. */
const panelWidth = (pct: number) =>
  `max(min(${pct}%, calc(100% - ${PANEL_WIDTH.mainLeast}px)), ${PANEL_WIDTH.least}px)`;

export const newTabId = () => crypto.randomUUID().slice(0, 8);

/** A host-drawn panel kind, named by the manifest field that offers it. */
export type CorePanel = NonNullable<AppContributes['corePanels']>[number];

/** A panel an app contributes: `icon` is a drawing in the app's own
 *  folder, or one per colour scheme, which the platform serves beside its
 *  `ui.js`. */
export interface AppPanel {
  app: string;
  id: string;
  title: string;
  icon?: Schemed;
  /** Whether the panel opens once, or once per key its page names. */
  instances: 'one' | 'many';
}

/** How the launcher draws each core kind: its mark, its row's label, the
 *  title of the tab it opens, and the command whose chip the row shows. */
const CORE_PANELS: Record<
  CorePanel,
  { label: string; tab: string; mark: ComponentType<GlyphProps>; command?: string }
> = {
  browser: { label: 'Browser', tab: 'New tab', mark: GlobeGlyph, command: 'tab.new' },
  files: { label: 'Files', tab: 'Files', mark: FolderGlyph, command: 'files.open' },
  diff: { label: 'Diff', tab: 'Diff', mark: BranchGlyph },
  terminal: { label: 'Terminal', tab: 'Terminal', mark: TerminalGlyph, command: 'terminal.open' },
};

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
const ZOOM_STEPS = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5,
];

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
      className={`hs-hovbox-ink hs-tipwrap hs-inkdim hs-panel-button${boxed ? ' hs-boxsel' : ''}`}
    >
      {children}
    </span>
  );
}

export function RightPanel({
  state,
  onChange,
  onResizing,
  onAttach,
  onQuote,
  onFileMenu,
  comments,
  onComments,
  corePanels,
  appPanels,
  appId,
}: {
  state: PanelState;
  onChange: (patch: Partial<PanelState>) => void;
  onResizing: (dragging: boolean) => void;
  /** Hands a file to the composer as context for the next message. */
  onAttach: (path: string) => void;
  /** Hands a terminal selection to the composer, under the name of the
   *  shell that printed it. */
  onQuote: (shell: string, text: string) => void;
  /** The shell roots the menu: its anchor is measured against the shell,
   *  and this panel is positioned, so a menu drawn here would be offset. */
  onFileMenu: (path: string, e: ReactMouseEvent<HTMLElement>) => void;
  /** The review comments riding the session's next message: a diff tab
   *  adds one from a selection, and a re-read drops the ones its patch no
   *  longer holds. */
  comments: ReviewComment[];
  onComments: (comments: ReviewComment[]) => void;
  /** Core panels the selected app declares, in manifest order: the rows
   *  the launcher offers and the only kinds it opens. */
  corePanels: CorePanel[];
  /** Panels the selected app contributes, drawn as tabs whose bodies run
   *  in the app's own realm. */
  appPanels: AppPanel[];
  /** The app whose window this panel belongs to. A terminal is allowed per
   *  app and folder, and this app is the one its grant names. */
  appId: string;
}) {
  const [tabFade, setTabFade] = useState<'none' | 'l' | 'r' | 'lr'>('none');
  const [deadIcons, setDeadIcons] = useState<Set<string>>(new Set());
  const keyOverrides = useKeybindingOverrides();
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

  // Each tab body registers under its own id; the press goes to whichever
  // tab is showing. The registrar is held per id so the body's effect sees
  // one identity for its whole life and registers once.
  const histories = useRef(new Map<string, PanelHistory>());
  const registrars = useRef(new Map<string, (history: PanelHistory | null) => void>());
  const registrarFor = (id: string) => {
    let register = registrars.current.get(id);
    if (!register) {
      register = (history) => {
        if (history) histories.current.set(id, history);
        else histories.current.delete(id);
      };
      registrars.current.set(id, register);
    }
    return register;
  };

  const activeRef = useRef(state.active);
  activeRef.current = state.active;
  const step = useCallback((direction: 'back' | 'forward') => {
    const history = activeRef.current ? histories.current.get(activeRef.current) : undefined;
    (direction === 'back' ? history?.back : history?.forward)?.();
  }, []);

  // Two ways in, because a press over a page never reaches this document:
  // the panel's own elements answer here, and the main process forwards
  // what the pages swallow.
  useEffect(() => window.hearthscale.onPanelStep(step), [step]);
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const onDown = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      step(e.button === 3 ? 'back' : 'forward');
    };
    el.addEventListener('mousedown', onDown);
    return () => el.removeEventListener('mousedown', onDown);
  }, [step]);

  const syncFade = () => {
    const el = stripRef.current;
    if (!el) return;
    const f =
      (el.scrollLeft > 2 ? 'l' : '') +
        (el.scrollLeft < el.scrollWidth - el.clientWidth - 2 ? 'r' : '') || 'none';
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
    histories.current.delete(id);
    registrars.current.delete(id);
    // A terminal's tab is the only way back to its shell — nothing lists
    // the running ones — so closing the tab ends the shell. A tab whose
    // shell never started has none to end.
    if (state.tabs.find((t) => t.id === id)?.kind === 'terminal') {
      void closeTerminal(id).catch(() => {});
    }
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
      const pct = clampWidth(((rect.right - ev.clientX) / rect.width) * 100);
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
          className="hs-panel-favicon"
          src={tab.icon}
          alt=""
          width={13}
          height={13}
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
    if (tab.kind === 'diff') return <BranchGlyph size={13} />;
    if (tab.kind === 'terminal') return <TerminalGlyph size={13} />;
    if (tab.kind === 'preview') return <EyeGlyph size={13} />;
    const panel = appPanels.find((p) => tab.kind === `app:${p.app}/${p.id}`);
    if (panel)
      return (
        <AppIcon
          manifest={{ id: panel.app, ...(panel.icon && { icon: panel.icon }) }}
          size={13}
          mark={<DocGlyph size={13} />}
        />
      );
    return <DocGlyph size={13} />;
  };

  const activeTab = state.tabs.find((t) => t.id === state.active);
  const activePanel = activeTab && appPanels.find((p) => activeTab.kind === `app:${p.app}/${p.id}`);
  const activeAppPanel =
    activePanel && activeTab ? { panel: activePanel, key: activeTab.key, tab: activeTab.id } : null;

  return (
    <>
      <div
        className="hs-rpanel hs-panel-spacer"
        style={{ width: state.open ? panelWidth(clampWidth(state.w)) : 0 }}
      />
      <div
        ref={panelRef}
        className="hs-rpanel hs-panel-position"
        style={{
          width: state.open ? (state.full ? '100%' : panelWidth(clampWidth(state.w))) : 0,
        }}
      >
        <div className="hs-panel-surface">
          <span className="hs-panel-resize" onMouseDown={startResize} />
          <div className="hs-panel-toolbar">
            <div
              ref={stripRef}
              className="hs-tabscroll hs-panel-tabs"
              data-fade={tabFade}
              onScroll={syncFade}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
              }}
            >
              {state.tabs.map((tab) => (
                <div
                  key={tab.id}
                  className="hs-mitem hs-ptab hs-hovbox-ink hs-inkmut hs-panel-tab"
                  data-sel={tab.id === state.active ? 'true' : 'false'}
                  onClick={() => onChange({ active: tab.id })}
                >
                  {tabIcon(tab)}
                  {tab.driven && <span className="hs-tab-dot" title="Agent-driven" />}
                  <span className="hs-tab-label">{tab.title}</span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="hs-hovbox-ink hs-tab-close"
                  >
                    <CloseGlyph size={9} />
                  </span>
                </div>
              ))}
            </div>
            <StripButton onClick={() => onChange({ active: null })}>
              <PlusGlyph size={15} />
            </StripButton>
            <span className="hs-flex-spacer" />
            <StripButton onClick={() => onChange({ full: !state.full })}>
              <ExpandGlyph size={14} />
            </StripButton>
          </div>

          {!active && (
            <div className="hs-rview hs-panel-start">
              {corePanels.length === 0 && appPanels.length === 0 && (
                <span className="hs-panel-empty-caption">This app offers no panels.</span>
              )}
              {corePanels.map((kind) => {
                const core = CORE_PANELS[kind];
                const Mark = core.mark;
                const combo = core.command ? bindingOf(core.command, keyOverrides) : null;
                return (
                  <LauncherRow
                    key={kind}
                    icon={<Mark className="hs-panel-muted-icon" size={16} />}
                    label={core.label}
                    {...(combo && { chip: displayCombo(combo) })}
                    onClick={() => openTab({ id: newTabId(), kind, title: core.tab })}
                  />
                );
              })}
              {appPanels.map((panel) => (
                <LauncherRow
                  key={`${panel.app}/${panel.id}`}
                  icon={
                    <AppIcon
                      manifest={{ id: panel.app, ...(panel.icon && { icon: panel.icon }) }}
                      size={15}
                      mark={<DocGlyph className="hs-panel-muted-icon" size={15} />}
                    />
                  }
                  label={panel.title}
                  onClick={() =>
                    openTab({
                      id: newTabId(),
                      kind: `app:${panel.app}/${panel.id}`,
                      title: panel.title,
                    })
                  }
                />
              ))}
            </div>
          )}

          {activeAppPanel && (
            // One guest per app draws every instance of its panels, so a
            // switch between two of its tabs changes the slot, not the page.
            <div className="hs-panel-view-slot" style={{ display: 'flex' }}>
              <div className="hs-rview hs-panel-realm">
                <RealmSlot
                  key={activeAppPanel.panel.app}
                  app={activeAppPanel.panel.app}
                  slot={{
                    kind: 'panel',
                    id: activeAppPanel.panel.id,
                    ...(activeAppPanel.key !== undefined && { key: activeAppPanel.key }),
                  }}
                />
              </div>
            </div>
          )}
          {state.tabs.map((tab) => (
            <div
              className="hs-panel-view-slot"
              key={tab.id}
              style={{
                display:
                  tab.id === state.active && tab.id !== activeAppPanel?.tab ? 'flex' : 'none',
              }}
            >
              <RegisterHistory.Provider value={registrarFor(tab.id)}>
                {tab.kind === 'browser' ? (
                  <BrowserTab
                    tab={tab}
                    onPatch={(patch) => patchTab(tab.id, patch)}
                    onNewTab={() => openTab({ id: newTabId(), kind: 'browser', title: 'New tab' })}
                  />
                ) : tab.kind === 'files' ? (
                  <FilesTab
                    tab={tab}
                    onPatch={(patch) => patchTab(tab.id, patch)}
                    onAttach={onAttach}
                    onFileMenu={onFileMenu}
                  />
                ) : tab.kind === 'diff' ? (
                  <DiffTab
                    tab={tab}
                    onPatch={(patch) => patchTab(tab.id, patch)}
                    comments={comments}
                    onComments={onComments}
                  />
                ) : tab.kind === 'terminal' ? (
                  <TerminalTab
                    tab={tab}
                    app={appId}
                    onQuote={onQuote}
                    onPatch={(patch) => patchTab(tab.id, patch)}
                  />
                ) : tab.kind === 'preview' ? (
                  <PreviewTab tab={tab} />
                ) : // An app's panel draws in the one guest below, while the
                // window still offers it: a placement the user revoked
                // leaves the tab behind and nothing draws in it.
                appPanels.some((p) => tab.kind === `app:${p.app}/${p.id}`) ? null : (
                  <div className="hs-rview hs-panel-unavailable">
                    This panel is no longer placed here.
                  </div>
                )}
              </RegisterHistory.Provider>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function ZoomStep({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <span className="hs-hovbox-ink hs-panel-small-button" onClick={onClick}>
      {label}
    </span>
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
    <div className="hs-glassbtn hs-panel-open" onClick={onClick}>
      {icon}
      <span>{label}</span>
      <span className="hs-flex-spacer" />
      {chip && <span className="hs-panel-shortcut">{chip}</span>}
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

  usePanelHistory({
    back: () => webviewRef.current?.goBack(),
    forward: () => webviewRef.current?.goForward(),
  });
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
    // The agent's commands run against whichever element holds the page;
    // registering makes this tab drivable, opened by the user or not.
    registerDrivenWebview(tab.id, el as unknown as DrivenWebview);
    return () => {
      registerDrivenWebview(tab.id, null);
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
    applyZoom(ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, at + dir))]);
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
      <div className="hs-browser-toolbar">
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
                // The padding bridges the gap to the button, so crossing
                // into the panel does not read as leaving it.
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
              onClick={() => void window.hearthscale.openExternal(tab.url ?? '')}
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
                    if (tab.url) void window.hearthscale.openExternal(tab.url);
                  }}
                />
                <MItem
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
};

function fileColor(name: string): string {
  return FILE_COLORS[fileExt(name)] ?? '#8f96a3';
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
  onMenu,
}: {
  dir: boolean;
  parent: string;
  name: string;
  onClick: () => void;
  onMenu?: (e: ReactMouseEvent<HTMLElement>) => void;
}) {
  return (
    <TreeRow
      icon={
        <SystemIcon
          path={joinPath(parent, name)}
          isDir={dir}
          size={15}
          fallback={
            dir ? (
              <FolderGlyph className="hs-panel-dim-icon" size={13} />
            ) : (
              <DocGlyph size={13} style={{ color: fileColor(name) }} />
            )
          }
        />
      }
      name={name}
      onClick={onClick}
      onMenu={onMenu}
    />
  );
}

/** Joins a segment onto a path without doubling the separator at a drive
 *  root, where the path already ends in one. */
function joinPath(base: string, name: string): string {
  const sep = base.includes('\\') ? '\\' : '/';
  return `${base.replace(/[\\/]+$/, '')}${sep}${name}`;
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
  ppt: 'PowerPoint presentation',
  pptx: 'PowerPoint presentation',
  key: 'Keynote presentation',
  doc: 'Word document',
  docx: 'Word document',
  rtf: 'Rich text document',
  odt: 'OpenDocument text',
  xls: 'Excel workbook',
  xlsx: 'Excel workbook',
  ods: 'OpenDocument spreadsheet',
  zip: 'ZIP archive',
  rar: 'RAR archive',
  '7z': '7-Zip archive',
  tar: 'TAR archive',
  gz: 'Gzip archive',
  xz: 'XZ archive',
  bz2: 'Bzip2 archive',
  exe: 'Application',
  msi: 'Windows installer',
  dll: 'Dynamic link library',
  app: 'Application',
  deb: 'Debian package',
  rpm: 'RPM package',
  appimage: 'AppImage',
  iso: 'Disc image',
  dmg: 'Disk image',
  psd: 'Photoshop document',
  ai: 'Illustrator artwork',
  sketch: 'Sketch document',
  xcf: 'GIMP image',
  tif: 'TIFF image',
  tiff: 'TIFF image',
  heic: 'HEIF image',
  raw: 'Camera raw image',
  ttf: 'TrueType font',
  otf: 'OpenType font',
  woff: 'Web font',
  woff2: 'Web font',
  db: 'Database',
  sqlite: 'SQLite database',
  sqlite3: 'SQLite database',
  blend: 'Blender scene',
  obj: '3D model',
  fbx: '3D model',
  gltf: '3D model',
  glb: '3D model',
  stl: '3D model',
  mkv: 'Matroska video',
  mov: 'QuickTime video',
  avi: 'AVI video',
  wmv: 'Windows Media video',
  safetensors: 'Model weights',
  gguf: 'Model weights',
  onnx: 'Model weights',
  pt: 'Model weights',
  bin: 'Binary',
  dat: 'Data file',
  pyc: 'Compiled Python',
  class: 'Compiled Java',
  wasm: 'WebAssembly module',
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
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'avif',
  'bmp',
  'ico',
  'svg',
  'mp4',
  'webm',
  'ogv',
  'mp3',
  'wav',
  'flac',
  'm4a',
  'aac',
  'ogg',
  'opus',
  'html',
  'htm',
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

const ROW_MARGIN = 12;

/** The span of rows worth mounting, with a margin either side so a scroll
 *  lands on rows that already exist. Changing `at` returns to the top. */
function useRowWindow(at: string) {
  const box = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState({ from: 0, to: 60 });
  const metric = useRef<HTMLDivElement>(null);
  const [rowHeight, setRowHeight] = useState(0);

  useLayoutEffect(() => {
    const el = box.current;
    const sample = metric.current;
    if (!el || !sample) return;
    el.scrollTop = 0;
    // A scroll fires far faster than the window moves, so an unchanged span
    // hands back the same object and React drops the render.
    const measure = () => {
      const height = sample.getBoundingClientRect().height;
      if (height <= 0) return;
      setRowHeight(height);
      const from = Math.max(0, Math.floor(el.scrollTop / height) - ROW_MARGIN);
      const to = from + Math.ceil(el.clientHeight / height) + ROW_MARGIN * 2;
      setSpan((span) => (span.from === from && span.to === to ? span : { from, to }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    sizes.observe(sample);
    return () => {
      el.removeEventListener('scroll', measure);
      sizes.disconnect();
    };
  }, [at]);

  return [box, span, metric, rowHeight] as const;
}

/** Why `GET /fs/read` refused, in the words the panel shows. Both refusals
 *  raise a card in the session, so approving one lets a retry read. */
function refusedBecause(error: string | undefined): string {
  return error === 'deny-read'
    ? 'This path holds credentials or another program’s secrets.'
    : 'This file is outside every folder you have granted.';
}

/** How each scope names itself: on the toolbar, and as the `section` of a
 *  review comment made while it is showing. */
const SCOPE_LABEL: Record<DiffSource['scope'], string> = {
  working: 'Working tree',
  staged: 'Staged',
  branch: 'Compared with',
};

function scopeLabel(source: DiffSource): string {
  return source.scope === 'branch'
    ? `${SCOPE_LABEL.branch} ${source.base}`
    : SCOPE_LABEL[source.scope];
}

/** A sentence in the middle of the panel: an empty state, or why there is
 *  nothing to read. */
function DiffNote({ text }: { text: string }) {
  return (
    <div className="hs-rview hs-panel-refusal">
      <div className="hs-panel-refusal-content">
        <BranchGlyph className="hs-panel-muted-icon" size={20} />
        <span className="hs-panel-refusal-text">{text}</span>
      </div>
    </div>
  );
}

/** One of the diff toolbar's two choosers: what it stands on, and the mark
 *  that says a menu opens under it. */
function BarChoice({
  label,
  open,
  onClick,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <span
      onClick={onClick}
      className={`hs-hovbox-ink hs-inkmut hs-panel-picker${open ? ' hs-boxsel' : ''}`}
    >
      <span className="hs-panel-branch-name">{label}</span>
      <ChevronDownGlyph className="hs-panel-fixed-icon" size={10} />
    </span>
  );
}

/** The diff panel. A patch is read out of a repository the user attached; a
 *  session workspace the platform minted is not one, so the picker offers
 *  the granted folders `git` answers for and nothing else. */
function DiffTab({
  tab,
  onPatch,
  comments,
  onComments,
}: {
  tab: PanelTab;
  onPatch: (patch: Partial<PanelTab>) => void;
  /** The session's review comments; a reading that no longer holds one
   *  drops it. */
  comments: ReviewComment[];
  onComments: (comments: ReviewComment[]) => void;
}) {
  const { repos, error: repoError, refresh } = useRepos();
  const [read, setRead] = useState<
    { patch: string; truncated: boolean } | { error: string } | null
  >(null);
  const [refs, setRefs] = useState<{ current: string; branches: string[] } | null>(null);
  const [menu, setMenu] = useState<'repo' | 'scope' | null>(null);
  const [asked, setAsked] = useState(0);
  const source = tab.source;
  // The comments are read when a patch lands, which is long after the read
  // was started; the ref is what keeps that reading from dropping one made
  // while it was in flight.
  const held = useRef(comments);
  held.current = comments;

  // A tab the launcher opened names no repository, and reads the first one
  // the picker offers until the user picks another.
  useEffect(() => {
    if (!source && repos.length > 0) {
      onPatch({ source: { root: repos[0].root, scope: 'working' } });
    }
  }, [source, repos]);

  const key = source
    ? [source.root, source.scope, source.base ?? '', (source.paths ?? []).join('\n')].join('\0')
    : '';
  useEffect(() => {
    if (!source) return;
    let live = true;
    setRead(null);
    void getDiff(source).then(
      (answer) => {
        if (!live) return;
        setRead(answer);
        const kept = anchored(answer.patch, source, held.current);
        if (kept.length !== held.current.length) onComments(kept);
      },
      (e: unknown) => {
        if (live) setRead({ error: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => {
      live = false;
    };
  }, [key, asked]);

  useEffect(() => {
    if (!source) return;
    let live = true;
    void getRefs(source.root).then(
      (answer) => live && setRefs(answer),
      () => live && setRefs(null),
    );
    return () => {
      live = false;
    };
  }, [source?.root, asked]);

  /** An unmodified run's text, through the same silent read the file panel
   *  uses. The run is the same on both sides of the patch, so the working
   *  tree's file fills both gutters and a rename's old path is never
   *  opened. */
  const loadFile = async (path: string): Promise<string> => {
    const full = joinPath(source!.root, path);
    const res = await fetch(
      `${window.hearthscale.harnessUrl}/fs/read?path=${encodeURIComponent(full)}`,
      { headers: { authorization: `Bearer ${window.hearthscale.token}` } },
    );
    const body = (await res.json()) as { text?: string; binary?: boolean; error?: string };
    if (!res.ok) throw new Error(refusedBecause(body.error));
    if (body.binary || body.text === undefined) throw new Error('This file is not text.');
    return body.text;
  };

  const patch = read && 'patch' in read ? read : null;
  const parsed = patch ? parsePatch(patch.patch) : null;
  const shown = parsed?.kind === 'files' ? parsed.files.length : 0;

  return (
    <div className="hs-rview hs-changes-view">
      {source && (
        <div className="hs-changes-toolbar">
          <span className="hs-browser-menu-anchor">
            <BarChoice
              label={baseName(source.root)}
              open={menu === 'repo'}
              onClick={() => setMenu(menu === 'repo' ? null : 'repo')}
            />
            {menu === 'repo' && (
              <div className="hs-panel-picker-popover" onMouseLeave={() => setMenu(null)}>
                <div className="hs-menu hs-panel-menu hs-panel-action-menu">
                  {repos.map((repo) => (
                    <MItem
                      key={repo.root}
                      label={baseName(repo.root)}
                      sub={repo.branch || repo.root}
                      selected={repo.root === source.root}
                      onClick={() => {
                        setMenu(null);
                        onPatch({ source: { root: repo.root, scope: source.scope } });
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </span>
          <span className="hs-browser-menu-anchor">
            <BarChoice
              label={scopeLabel(source)}
              open={menu === 'scope'}
              onClick={() => setMenu(menu === 'scope' ? null : 'scope')}
            />
            {menu === 'scope' && (
              <div className="hs-panel-picker-popover" onMouseLeave={() => setMenu(null)}>
                <div className="hs-menu hs-panel-menu hs-panel-action-menu">
                  <MItem
                    label={SCOPE_LABEL.working}
                    selected={source.scope === 'working'}
                    onClick={() => {
                      setMenu(null);
                      onPatch({ source: { root: source.root, scope: 'working' } });
                    }}
                  />
                  <MItem
                    label={SCOPE_LABEL.staged}
                    selected={source.scope === 'staged'}
                    onClick={() => {
                      setMenu(null);
                      onPatch({ source: { root: source.root, scope: 'staged' } });
                    }}
                  />
                  <MDivider />
                  {(refs?.branches ?? []).map((branch) => (
                    <MItem
                      key={branch}
                      label={`${SCOPE_LABEL.branch} ${branch}`}
                      selected={source.scope === 'branch' && source.base === branch}
                      disabled={branch === refs?.current}
                      onClick={() => {
                        setMenu(null);
                        onPatch({ source: { root: source.root, scope: 'branch', base: branch } });
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </span>
          {source.paths && source.paths.length > 0 && (
            <span
              className="hs-hovbox-ink hs-inkdim hs-panel-action"
              onClick={() => onPatch({ source: { root: source.root, scope: source.scope } })}
              title={source.paths.join('\n')}
            >
              {source.paths.length} {source.paths.length === 1 ? 'file' : 'files'}
              <CloseGlyph size={9} />
            </span>
          )}
          <span className="hs-flex-spacer" />
          <StripButton
            onClick={() => {
              refresh();
              setAsked((n) => n + 1);
            }}
          >
            <ReloadGlyph size={13} />
          </StripButton>
        </div>
      )}
      {!source ? (
        <DiffNote
          text={
            repoError ??
            'No repository here yet. Attach a folder that is a git repository to read its changes.'
          }
        />
      ) : read === null ? null : 'error' in read ? (
        <DiffNote text={read.error} />
      ) : read.patch.trim() === '' ? (
        <DiffNote text="Nothing has changed here yet." />
      ) : (
        <>
          {read.truncated && (
            <span className="hs-panel-warning">
              This patch is larger than the viewer reads. Showing the first {shown}{' '}
              {shown === 1 ? 'file' : 'files'}.
            </span>
          )}
          <DiffView
            patch={read.patch}
            loadFile={loadFile}
            onComment={(selection) =>
              onComments([...comments, commentOn(source.root, scopeLabel(source), selection)])
            }
          />
        </>
      )}
    </div>
  );
}

/** A file the harness would not read, and the way to open it. */
function RefusedRead({ path, reason }: { path: string; reason: string }) {
  return (
    <div className="hs-document-refusal">
      <div className="hs-document-refusal-content">
        <LockClosedGlyph className="hs-panel-muted-icon" size={20} />
        <span className="hs-document-refusal-title">{baseName(path)}</span>
        <span className="hs-panel-refusal-text">
          {reason} Approve the card in the chat to open it.
        </span>
      </div>
    </div>
  );
}

/** A CSV's rows, with quoted fields kept whole and the doubled quote inside
 *  one read as a single character. */
function csvRows(text: string): string[][] {
  const rows: string[][] = [[]];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      rows[rows.length - 1].push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      rows[rows.length - 1].push(field);
      field = '';
      rows.push([]);
    } else field += ch;
  }
  rows[rows.length - 1].push(field);
  return rows.filter((row) => row.some((cell) => cell !== ''));
}

/** A CSV as the table it is: the first row is the header. */
function CsvTable({ text }: { text: string }) {
  const rows = csvRows(text);
  const [head, ...body] = rows;
  if (!head) return null;
  return (
    <table className="hs-document-table">
      <thead>
        <tr>
          {head.map((name, i) => (
            <th className="hs-document-table-heading" key={i}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {body.map((row, r) => (
          <tr key={r}>
            {head.map((_, c) => (
              <td key={c}>{row[c] ?? ''}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The preview view: what the files panel cannot draw — markdown through the
 *  transcript's own component map, a CSV as a table, and Mermaid and
 *  Vega-Lite through the two renderers a fence uses. The bytes come from the
 *  silent-read route, so the panel sees exactly what the tree would. */
function PreviewTab({ tab }: { tab: PanelTab }) {
  const path = tab.path;
  const [read, setRead] = useState<{ text?: string; denied?: string } | null>(null);

  useEffect(() => {
    if (!path) return;
    let live = true;
    setRead(null);
    void (async () => {
      const res = await fetch(
        `${window.hearthscale.harnessUrl}/fs/read?path=${encodeURIComponent(path)}`,
        { headers: { authorization: `Bearer ${window.hearthscale.token}` } },
      );
      const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!live) return;
      setRead(res.ok ? { text: body.text ?? '' } : { denied: refusedBecause(body.error) });
    })();
    return () => {
      live = false;
    };
  }, [path]);

  if (!path) return null;
  if (read?.denied) return <RefusedRead path={path} reason={read.denied} />;
  const kind = previewKind(path);
  const text = read?.text;
  return (
    <div className="hs-rview hs-scroll hs-document-view">
      {text === undefined ? null : kind === 'doc' ? (
        <div className="hs-md hs-document-text">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
            {text}
          </ReactMarkdown>
        </div>
      ) : kind === 'table' ? (
        <CsvTable text={text} />
      ) : kind === 'diagram' ? (
        <Diagram source={text} />
      ) : kind === 'chart' ? (
        <Chart spec={text} />
      ) : null}
    </div>
  );
}

/** The Files view: the workspace tree on the right, a preview on the left,
 *  served by the harness's silent-read routes. */
function FilesTab({
  tab,
  onPatch,
  onAttach,
  onFileMenu,
}: {
  tab: PanelTab;
  onPatch: (patch: Partial<PanelTab>) => void;
  onAttach: (path: string) => void;
  onFileMenu: (path: string, e: ReactMouseEvent<HTMLElement>) => void;
}) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [preview, setPreview] = useState<{
    path: string;
    text?: string;
    binary?: boolean;
    native?: boolean;
    /** The read was refused (deny-read or outside every granted root); a
     *  consent card is open in the session and approving it lets a retry
     *  read. */
    denied?: string;
    size: number;
  } | null>(null);

  // Nothing stops a second click while a read is in flight, and a big
  // folder takes long enough that the answers can land out of order. Only
  // the newest request of each kind is allowed to say what the panel shows.
  const listingAsk = useRef(0);
  const previewAsk = useRef(0);

  // The folders walked through, and where in them the tree is standing.
  // Opening a folder from anywhere but a step drops whatever lay ahead,
  // the way a browser drops the pages it had gone forward to.
  const walked = useRef<string[]>([]);
  const stood = useRef(-1);

  // The icons land before the listing does, so a folder opens fully drawn
  // instead of filling its rows in one by one. A search belongs to the
  // folder it was typed in and goes when that folder does.
  const load = async (path?: string, remember = true) => {
    const mine = ++listingAsk.current;
    const res = await fetch(
      `${window.hearthscale.harnessUrl}/fs/list${path ? `?path=${encodeURIComponent(path)}` : ''}`,
      { headers: { authorization: `Bearer ${window.hearthscale.token}` } },
    );
    if (!res.ok) return;
    const next = (await res.json()) as Listing;
    await primeIcons(next.files.map((name) => joinPath(next.path, name)));
    if (mine !== listingAsk.current) return;
    if (remember && walked.current[stood.current] !== next.path) {
      walked.current = [...walked.current.slice(0, stood.current + 1), next.path];
      stood.current = walked.current.length - 1;
    }
    setFilter('');
    setListing(next);
  };

  const walk = (by: number) => {
    const to = stood.current + by;
    if (to < 0 || to >= walked.current.length) return;
    stood.current = to;
    void load(walked.current[to], false);
  };

  usePanelHistory({ back: () => walk(-1), forward: () => walk(1) });

  useEffect(() => {
    if (tab.path) {
      void load(joinPath(tab.path, '..'));
      void show(tab.path);
    } else void load();
  }, []);

  const show = async (path: string) => {
    const mine = ++previewAsk.current;
    onPatch({ title: baseName(path), path });
    if (NATIVE_VIEW_EXTS.has(fileExt(path))) {
      setPreview({ path, native: true, size: 0 });
      return;
    }
    const res = await fetch(
      `${window.hearthscale.harnessUrl}/fs/read?path=${encodeURIComponent(path)}`,
      {
        headers: { authorization: `Bearer ${window.hearthscale.token}` },
      },
    );
    if (mine !== previewAsk.current) return;
    if (res.ok) {
      setPreview((await res.json()) as typeof preview);
    } else if (res.status === 403) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setPreview({ path, size: 0, denied: refusedBecause(body.error) });
    }
  };

  // The breadcrumb already knows the way back, so the row above the tree
  // names the folder it returns to. At the root there is nowhere to go.
  const trail = listing ? crumbs(listing.path, listing.root) : [];
  const parent = trail.length > 1 ? trail[trail.length - 2] : null;

  const entries = useMemo(() => {
    const match = (name: string) => name.toLowerCase().includes(filter.toLowerCase());
    if (!listing) return [];
    return [
      ...listing.dirs.filter(match).map((name) => ({ name, dir: true })),
      ...listing.files.filter(match).map((name) => ({ name, dir: false })),
    ];
  }, [listing, filter]);
  const [treeBox, span, rowMetric, rowHeight] = useRowWindow(`${listing?.path ?? ''}\0${filter}`);

  return (
    <>
      <div className="hs-files-toolbar">
        {typing !== null ? (
          <input
            className="hs-in hs-panel-field hs-panel-path"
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
          />
        ) : (
          // Every segment walks back to itself; the gap after them opens
          // the path for typing or pasting.
          <div
            className="hs-tabscroll hs-file-breadcrumbs"
            onClick={() => setTyping(listing?.path ?? '')}
          >
            {trail.map((crumb, i) => (
              <span className="hs-file-breadcrumb" key={crumb.path}>
                {i > 0 && <span className="hs-file-path-separator">›</span>}
                <span
                  className="hs-hovbox-ink hs-path-segment"
                  onClick={(e) => {
                    e.stopPropagation();
                    void load(crumb.path);
                  }}
                >
                  {crumb.label}
                </span>
              </span>
            ))}
            <span className="hs-file-path-tail" />
          </div>
        )}
        {preview && (
          // The same mark the address bar uses for handing a page outward,
          // in the column the expand button holds one row above.
          <StripButton onClick={() => onAttach(preview.path)}>
            <AttachPlusGlyph size={14} />
            <Tip style={{ top: 32, right: 0 }} title="Add to chat" />
          </StripButton>
        )}
        {preview && (
          <StripButton onClick={() => void window.hearthscale.openPath(preview.path)}>
            <GoGlyph size={13} />
            <Tip style={{ top: 32, right: 0 }} title="Open with the system app" />
          </StripButton>
        )}
      </div>
      <div className="hs-rview hs-file-view">
        <div className="hs-file-preview">
          {preview ? (
            preview.denied ? (
              <RefusedRead path={preview.path} reason={preview.denied} />
            ) : preview.native ? (
              // Keyed by path so a new file mounts a fresh guest; a changed
              // src on a live webview restarts navigation mid-load. The
              // presence of `plugins` enables Chromium's built-in PDF viewer
              // in the guest; React writes a string attribute and drops a
              // boolean one, whatever the attribute's declared type.
              <webview
                className="hs-browser-webview"
                key={preview.path}
                src={fileUrl(preview.path)}
                plugins={'' as unknown as boolean}
              />
            ) : preview.binary ? (
              <div className="hs-file-preview-message">
                <div className="hs-file-preview-content">
                  <span className="hs-panel-empty-sub">
                    {fileKind(preview.path)}, {fileSize(preview.size)}
                  </span>
                  <button
                    className="hs-glassbtn hs-preview-open"
                    onClick={() => void window.hearthscale.openPath(preview.path)}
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
              <pre className="hs-scroll hs-file-source">{preview.text}</pre>
            )
          ) : (
            <div className="hs-file-preview-message">
              <div className="hs-panel-empty-content">
                <FolderGlyph className="hs-panel-dim-icon" size={36} />
                <span className="hs-panel-empty-title">Open file</span>
                <span className="hs-panel-empty-sub">Select a file from the workspace tree</span>
              </div>
            </div>
          )}
        </div>
        <div className="hs-file-tree">
          <div className="hs-file-search-wrap">
            <SettingsSearch value={filter} placeholder="Filter files…" onChange={setFilter} />
          </div>
          <div ref={treeBox} className="hs-scroll hs-file-tree-scroll">
            <div ref={rowMetric} className="hs-file-row hs-file-row-metric" aria-hidden="true" />
            {parent && (
              <TreeRow
                icon={<TreeChevronGlyph className="hs-file-parent-icon" size={11} />}
                name={parent.label}
                onClick={() => void load(parent.path)}
              />
            )}
            <div className="hs-file-list-spacer" style={{ height: span.from * rowHeight }} />
            {entries.slice(span.from, span.to).map((entry) => (
              <EntryRow
                key={entry.name}
                dir={entry.dir}
                parent={listing!.path}
                name={entry.name}
                onClick={() => {
                  const path = joinPath(listing!.path, entry.name);
                  if (entry.dir) void load(path);
                  else void show(path);
                }}
                onMenu={
                  entry.dir
                    ? undefined
                    : (e) => {
                        e.preventDefault();
                        onFileMenu(joinPath(listing!.path, entry.name), e);
                      }
                }
              />
            ))}
            <div
              className="hs-file-list-spacer"
              style={{ height: Math.max(0, entries.length - span.to) * rowHeight }}
            />
          </div>
        </div>
      </div>
    </>
  );
}

function TreeRow({
  icon,
  name,
  onClick,
  onMenu,
}: {
  icon: ReactNode;
  name: string;
  onClick: () => void;
  onMenu?: (e: ReactMouseEvent<HTMLElement>) => void;
}) {
  return (
    <div className="hs-hovbox-ink hs-file-row" onClick={onClick} onContextMenu={onMenu}>
      {icon}
      <span className="hs-file-entry-name">{name}</span>
    </div>
  );
}

/** Why the platform would not open a shell here, in the words the panel
 *  shows. Both refusals raise a card, so both name it. */
function refusedTerminal(error: string): string {
  if (error === 'terminal-grant') return 'Approve the card to run a shell in this folder.';
  if (error === 'outside-roots') {
    return 'This folder is outside every folder you have granted. Approve the card to grant it.';
  }
  return error;
}

/** What the panel says about a shell that has ended: the code it ended
 *  with, or, for one the platform no longer holds, when it went. */
function exitedTerminal(code: number | null): string {
  return code === null
    ? 'This shell exited when Hearthscale last closed.'
    : `This shell exited (code ${code}).`;
}

/**
 * A terminal tab: the grid, and the routes that carry it. The shell behind
 * it is the platform's own child, with the user's own permissions and
 * outside every sandbox, which is what the card that allowed it said. The
 * pty's id is the tab's, so re-attaching needs nothing to correlate: the
 * stream opens with the scrollback and continues live.
 */
function TerminalTab({
  tab,
  app,
  onQuote,
  onPatch,
}: {
  tab: PanelTab;
  app: string;
  onQuote: (shell: string, text: string) => void;
  onPatch: (patch: Partial<PanelTab>) => void;
}) {
  const { prefs } = useAppearance();
  const grid = useRef<TerminalHandle | null>(null);
  const size = useRef({ cols: 80, rows: 24 });
  const running = useRef(true);
  // The shell the pty actually started, which is what a selection sent to
  // the composer is quoted under. It is empty until the snapshot names it,
  // and a grid with no snapshot has nothing to select.
  const shell = useRef('');
  const [refusal, setRefusal] = useState<string | null>(null);
  /** The shell behind the tab has ended: the code it ended with, or none
   *  for one the platform no longer holds. */
  const [exit, setExit] = useState<{ code: number | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** Where the pointer asked for the menu, and what was selected then. */
  const [menu, setMenu] = useState<{ x: number; y: number; selection: string } | null>(null);
  const patch = useRef(onPatch);
  patch.current = onPatch;
  // A tab the launcher opened names no folder, and the user's own is the
  // one folder every install has been shown. `cd` leaves it on the first
  // command, which the card says in those words.
  const cwd = tab.term?.cwd ?? window.hearthscale.home;
  // A tab whose record names a folder has run a shell before, so it looks
  // for that shell rather than starting one: a pty dies with the platform
  // that held it, and a tab that came back from a stored record shows that
  // rather than opening another under the same id on its own. A restart is
  // the user asking for the new shell.
  const reattach = useRef(tab.term !== undefined);

  // The card the refusal raised is answered outside this panel; the grant
  // it mints is what makes the retry succeed.
  usePlatformEvent('grant/changed', () => setAttempt((n) => n + 1));

  useEffect(() => {
    let live = true;
    let stop: (() => void) | null = null;
    void (async () => {
      if (!reattach.current) {
        const opened = await openTerminal({
          id: tab.id,
          app,
          cwd,
          cols: size.current.cols,
          rows: size.current.rows,
        });
        if (!live) return;
        if (!opened.ok) {
          setRefusal(opened.error);
          return;
        }
        setRefusal(null);
        reattach.current = true;
      }
      // The scrollback, the shell's name and its status all ride the
      // stream's own first frame, so output between the open and the attach
      // is neither lost nor written twice; the stream answers at all only
      // for an id the platform still holds.
      stop = subscribeTerminal(
        tab.id,
        (frame) => {
          if (frame.type === 'snapshot') {
            running.current = frame.snapshot.status === 'running';
            shell.current = frame.snapshot.shell;
            // The title names the binary that is running and the folder it
            // started in, read from the shell itself on every attach.
            patch.current({
              title: `${frame.snapshot.shell} · ${baseName(frame.snapshot.cwd)}`,
              term: { cwd: frame.snapshot.cwd },
            });
            grid.current?.write(frame.snapshot.history);
            if (frame.snapshot.status === 'exited') setExit({ code: frame.snapshot.exitCode });
          } else if (frame.type === 'output') grid.current?.write(frame.data);
          else {
            running.current = false;
            setExit({ code: frame.exitCode });
          }
        },
        () => {
          running.current = false;
          setExit({ code: null });
        },
      );
      grid.current?.focus();
    })();
    return () => {
      live = false;
      stop?.();
    };
  }, [tab.id, app, cwd, attempt]);

  // A shell that ended is still held under its id with its scrollback, and
  // opening that id would answer the same ended snapshot: the tab drops it
  // first so the same id can start a new shell in the same folder. The
  // platform holds nothing under the id of a shell that died with it.
  const restart = async () => {
    await closeTerminal(tab.id).catch(() => {});
    reattach.current = false;
    setExit(null);
    setAttempt((n) => n + 1);
  };

  const send = (data: string) => {
    if (!running.current) return;
    void writeTerminal(tab.id, data).catch(() => {
      running.current = false;
    });
  };

  const fitTo = (cols: number, rows: number) => {
    size.current = { cols, rows };
    if (!running.current) return;
    void resizeTerminal(tab.id, cols, rows).catch(() => {
      running.current = false;
    });
  };

  return (
    <div
      className="hs-rview hs-terminal-view"
      onContextMenu={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        e.preventDefault();
        setMenu({
          x: e.clientX - box.left,
          y: e.clientY - box.top,
          selection: grid.current?.selection() ?? '',
        });
      }}
    >
      <div className="hs-terminal-grid">
        <Terminal
          ref={grid}
          paint={`${prefs.scheme}/${prefs.light ?? ''}/${prefs.dark ?? ''}`}
          onData={send}
          onResize={fitTo}
          onLink={(url) => void window.hearthscale.openExternal(url)}
        />
      </div>
      {menu && (
        <div
          className="hs-terminal-menu-backdrop"
          onClick={() => setMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu(null);
          }}
        >
          <div
            className="hs-menu hs-panel-menu hs-terminal-context-menu"
            style={{ left: menu.x, top: menu.y }}
          >
            <MItem
              label="Copy"
              chip={displayCombo('Control+Shift+C')}
              disabled={!menu.selection}
              onClick={() => grid.current?.copy()}
            />
            <MItem
              label="Paste"
              chip={displayCombo('Control+V')}
              onClick={() => grid.current?.paste()}
            />
            <MDivider />
            <MItem
              label="Send selection to the composer"
              disabled={!menu.selection}
              onClick={() => onQuote(shell.current, menu.selection)}
            />
          </div>
        </div>
      )}
      {exit && (
        <div className="hs-terminal-status">
          <div className="hs-terminal-paste">
            <Notice>
              {exitedTerminal(exit.code)}
              <GoldActionButton onClick={() => void restart()}>Restart</GoldActionButton>
            </Notice>
          </div>
        </div>
      )}
      {refusal && (
        <div className="hs-terminal-overlay">
          <div className="hs-terminal-refusal">
            <TerminalGlyph className="hs-panel-muted-icon" size={20} />
            <span className="hs-panel-refusal-text">{refusedTerminal(refusal)}</span>
            <span
              className="hs-hovink hs-inkmut hs-terminal-retry"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Try again
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
