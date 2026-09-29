/**
 * The right panel: an in-window overlay dock, per session. A spacer of the
 * same width pushes the main view aside while the frosted overlay sits
 * above it, so expanding to full width never moves the main view; where
 * the window cannot hold the main view's least width beside the panel,
 * the spacer gives way and the panel lies over the main view. Tabs mix
 * pages, files, diffs, terminals and apps' panels in one strip; the
 * launcher is the empty state. The host holds the state and fills the
 * source.
 */
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { Kbd } from '../Kbd.js';
import { useFloatingTips } from '../ShellMenu.js';
import {
  BranchGlyph,
  CloseGlyph,
  ExpandGlyph,
  FolderGlyph,
  GlobeGlyph,
  PlusGlyph,
  TerminalGlyph,
  type GlyphProps,
} from '../shell-icons.js';
import { BrowserTab } from './BrowserTab.js';
import { DiffTab } from './DiffTab.js';
import { FilesTab, FilesTabIcon } from './FilesTab.js';
import { RegisterHistory, type PanelHistory } from './history.js';
import { TerminalTab } from './TerminalTab.js';
import {
  instanceTab,
  newTabId,
  type AppPanel,
  type CorePanel,
  type DiffSource,
  type PanelChange,
  type PanelSource,
  type PanelState,
  type PanelTab,
} from './types.js';
import type { ReviewComment } from './review.js';

/** How much of the content area the panel may take by dragging; the
 *  main view keeps the rest, and the maximise button is the way past it.
 *  Below `least` pixels a tab's rows would wrap their labels, and the
 *  main view keeps `mainLeast` pixels where the window has room for both. */
const PANEL_WIDTH = { min: 24, max: 65, least: 420, mainLeast: 592 };
const clampWidth = (w: number) => Math.max(PANEL_WIDTH.min, Math.min(PANEL_WIDTH.max, w));
const panelWidth = (pct: number) =>
  `max(min(${pct}%, calc(100% - ${PANEL_WIDTH.mainLeast}px)), ${PANEL_WIDTH.least}px)`;
/** The spacer is the panel's width while the main view keeps its least
 *  width beside it, and only what the main view leaves over otherwise. */
const spacerWidth = (pct: number) =>
  `max(0px, min(${panelWidth(pct)}, calc(100% - ${PANEL_WIDTH.mainLeast}px)))`;

/** How the launcher draws each core panel: its mark, its row's label, the
 *  title of the tab it opens, and the command whose keys its row shows. */
const CORE_PANELS: Record<
  CorePanel,
  { label: string; tab: string; mark: ComponentType<GlyphProps>; command?: string }
> = {
  browser: { label: 'Browser', tab: 'New tab', mark: GlobeGlyph, command: 'tab.new' },
  files: { label: 'Files', tab: 'Files', mark: FolderGlyph, command: 'files.open' },
  diff: { label: 'Diff', tab: 'Diff', mark: BranchGlyph },
  terminal: { label: 'Terminal', tab: 'Terminal', mark: TerminalGlyph, command: 'terminal.open' },
};

const DRIVEN_TIP = 'An agent is driving this tab';

export function StripButton({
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

function LauncherRow({
  icon,
  label,
  keys,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  keys?: string | undefined;
  onClick: () => void;
}) {
  return (
    <div className="hs-glassbtn hs-panel-open" onClick={onClick}>
      {icon}
      <span>{label}</span>
      <span className="hs-flex-spacer" />
      {keys && <Kbd>{keys}</Kbd>}
    </div>
  );
}

/** The mark on a tab an agent drives, with its tip. */
function DrivenDot() {
  const { hover, tip } = useFloatingTips()('driven', DRIVEN_TIP);
  return (
    <span className="hs-tab-dot" aria-label={DRIVEN_TIP} {...hover}>
      {tip}
    </span>
  );
}

export interface PanelProps {
  state: PanelState;
  onChange: (change: PanelChange) => void;
  /** A drag of the panel's edge started or ended. */
  onResizing: (active: boolean) => void;
  source: PanelSource;
  /** Hands a file to the composer as an attachment of the next message. */
  onAttach: (path: string) => void;
  /** A file row of the Files tab was pressed with the secondary button;
   *  the host opens its menu at the row. */
  onFileMenu: (path: string, e: ReactMouseEvent<HTMLElement>) => void;
  /** Hands a terminal selection to the composer, under the shell's name. */
  onQuote: (shell: string, text: string) => void;
  /** Hands rows of a diff the person commented on to the composer. */
  onComment: (comment: ReviewComment) => void;
  /** A diff was read again; comments whose rows moved are let go. */
  onPatchRead: (source: DiffSource, patch: string) => void;
}

/** @category Shell */
export function Panel({
  state,
  onChange,
  onResizing,
  source,
  onAttach,
  onFileMenu,
  onQuote,
  onComment,
  onPatchRead,
}: PanelProps) {
  const [tabFade, setTabFade] = useState<'none' | 'l' | 'r' | 'lr'>('none');
  /** The width a drag in progress holds; the host hears it on release. */
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  /** Favicons that failed to load; their tabs show the globe. */
  const [deadIcons, setDeadIcons] = useState<ReadonlySet<string>>(new Set());
  const stripRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  // A tab's body reports from its own events, several in one moment, so
  // each report changes the tabs as they stand when it applies.
  const patchTab = (id: string, patch: Partial<PanelTab>) =>
    onChange((panel) => ({
      tabs: panel.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));

  // Each tab body registers its history under the tab's id, and a back or
  // forward press goes to the tab on screen. The registrar is held per id,
  // so a body's effect sees one identity for its whole life.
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
  const shownRef = useRef({ open: state.open, active: state.active });
  shownRef.current = { open: state.open, active: state.active };
  const step = useCallback((direction: 'back' | 'forward') => {
    const { open, active } = shownRef.current;
    const history = open && active ? histories.current.get(active) : undefined;
    (direction === 'back' ? history?.back : history?.forward)?.();
  }, []);

  // A press over the panel's own elements arrives here; one over a guest
  // page never reaches this document, and the host forwards it.
  const onStep = source.onStep;
  useEffect(() => onStep(step), [onStep, step]);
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
  // The tab on screen stays in sight in the strip, whoever brought it
  // forward (the person, an app's page or an agent), and as the strip
  // changes width.
  const showActive = () => {
    const strip = stripRef.current;
    const tab = strip?.querySelector<HTMLElement>('[data-sel="true"]');
    if (strip && tab) {
      const box = strip.getBoundingClientRect();
      const at = tab.getBoundingClientRect();
      if (at.left < box.left) strip.scrollLeft -= box.left - at.left;
      else if (at.right > box.right) strip.scrollLeft += at.right - box.right;
    }
    syncFade();
  };
  useEffect(showActive, [state.active, state.tabs.length, state.open]);
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const sizes = new ResizeObserver(() => showActive());
    sizes.observe(strip);
    return () => sizes.disconnect();
  }, []);

  const openTab = (tab: PanelTab) => onChange({ tabs: [...state.tabs, tab], active: tab.id });

  /** An app panel from the launcher: a one-instance panel's open tab is
   *  brought forward, and anything else opens a new tab. */
  const openPanel = (panel: AppPanel) => {
    const open = instanceTab(state.tabs, panel, undefined);
    if (open) onChange({ active: open.id });
    else {
      openTab({
        id: newTabId(),
        kind: 'app',
        title: panel.title,
        app: { app: panel.app, panel: panel.id },
      });
    }
  };

  const closeTab = (id: string) => {
    histories.current.delete(id);
    registrars.current.delete(id);
    // A terminal's tab is the only way back to its shell, so closing the
    // tab ends the shell.
    if (state.tabs.find((t) => t.id === id)?.kind === 'terminal') {
      void source.terminalClose(id).catch(() => {});
    }
    const tabs = state.tabs.filter((t) => t.id !== id);
    onChange({
      tabs,
      active: state.active === id ? (tabs.length ? tabs[tabs.length - 1]!.id : null) : state.active,
    });
  };

  const startResize = (e: ReactMouseEvent<HTMLElement>) => {
    e.preventDefault();
    const cont = panelRef.current?.parentElement;
    if (!cont) return;
    const rect = cont.getBoundingClientRect();
    let width: number | null = null;
    onResizing(true);
    const move = (ev: MouseEvent) => {
      width = Math.round(clampWidth(((rect.right - ev.clientX) / rect.width) * 100) * 10) / 10;
      setDragWidth(width);
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      onResizing(false);
      setDragWidth(null);
      if (width !== null) onChange({ w: width, full: false });
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  const tabIcon = (tab: PanelTab): ReactNode =>
    tab.kind === 'browser' ? (
      tab.icon && !deadIcons.has(tab.icon) ? (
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
      )
    ) : tab.kind === 'diff' ? (
      <BranchGlyph size={13} />
    ) : tab.kind === 'terminal' ? (
      <TerminalGlyph size={13} />
    ) : tab.kind === 'app' && tab.app ? (
      source.panelMark({ app: tab.app.app, id: tab.app.panel }, 13)
    ) : tab.kind === 'view' && tab.view ? (
      source.appMark(tab.view.app, 13)
    ) : (
      <FilesTabIcon tab={tab} source={source} />
    );

  const active = state.tabs.find((t) => t.id === state.active) ?? null;
  /** An app tab draws while the window still offers its panel. */
  const placed = (tab: PanelTab) =>
    tab.kind === 'app' &&
    !!tab.app &&
    source.appPanels.some((p) => p.app === tab.app!.app && p.id === tab.app!.panel);
  const activeRealm = active && placed(active) ? active.app!.app : null;

  // One realm per app draws every tab of the app's panels. A guest moved
  // to another parent loads again, so each app's realm stays in one place,
  // in the order of the app ids, and is handed the tab on screen; out of
  // sight it keeps the tab it drew last.
  const drawn = useRef(new Map<string, NonNullable<PanelTab['app']>>());
  if (activeRealm) drawn.current.set(activeRealm, active!.app!);
  const realms = new Map<string, NonNullable<PanelTab['app']>>();
  for (const tab of state.tabs) {
    if (!placed(tab) || realms.has(tab.app!.app)) continue;
    realms.set(tab.app!.app, drawn.current.get(tab.app!.app) ?? tab.app!);
  }
  drawn.current = new Map(realms);
  const realmApps = [...realms.keys()].sort();

  const ownPanels = source.appPanels.filter((p) => !p.plugin);
  const pluginPanels = source.appPanels.filter((p) => p.plugin);
  const width = clampWidth(dragWidth ?? state.w);
  const boxWidth = state.open ? (state.full && dragWidth === null ? '100%' : panelWidth(width)) : 0;

  return (
    <>
      <div
        className="hs-rpanel hs-panel-spacer"
        style={{ width: state.open ? spacerWidth(width) : 0 }}
      />
      <div ref={panelRef} className="hs-rpanel hs-panel-position" style={{ width: boxWidth }}>
        <div className="hs-panel-surface">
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
                  {tab.driven && <DrivenDot />}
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
              {source.corePanels.length === 0 && source.appPanels.length === 0 && (
                <span className="hs-panel-empty-sub">This app offers no panels.</span>
              )}
              {source.corePanels.map((kind) => {
                const core = CORE_PANELS[kind];
                const Mark = core.mark;
                return (
                  <LauncherRow
                    key={kind}
                    icon={<Mark className="hs-panel-muted-icon" size={16} />}
                    label={core.label}
                    keys={core.command && source.shortcut(core.command)}
                    onClick={() => openTab({ id: newTabId(), kind, title: core.tab })}
                  />
                );
              })}
              {ownPanels.map((panel) => (
                <LauncherRow
                  key={`${panel.app}/${panel.id}`}
                  icon={source.panelMark(panel, 16)}
                  label={panel.title}
                  onClick={() => openPanel(panel)}
                />
              ))}
              {pluginPanels.length > 0 && (
                <span className="hs-panel-start-heading">From other apps</span>
              )}
              {pluginPanels.map((panel) => (
                <LauncherRow
                  key={`${panel.app}/${panel.id}`}
                  icon={source.panelMark(panel, 16)}
                  label={panel.title}
                  onClick={() => openPanel(panel)}
                />
              ))}
            </div>
          )}

          {realmApps.length > 0 && (
            <div className="hs-rview hs-panel-app" data-shown={activeRealm ? 'true' : 'false'}>
              {realmApps.map((app) => (
                <Fragment key={app}>
                  {source.renderApp(realms.get(app)!, app === activeRealm)}
                </Fragment>
              ))}
            </div>
          )}
          {state.tabs.map((tab) =>
            placed(tab) ? null : (
              <div
                className="hs-panel-view-slot"
                key={tab.id}
                data-shown={tab.id === state.active ? 'true' : 'false'}
              >
                <RegisterHistory.Provider value={registrarFor(tab.id)}>
                  {tab.kind === 'browser' ? (
                    <BrowserTab
                      tab={tab}
                      shown={state.open && tab.id === state.active}
                      source={source}
                      onPatch={(patch) => patchTab(tab.id, patch)}
                      onNewTab={() =>
                        openTab({ id: newTabId(), kind: 'browser', title: CORE_PANELS.browser.tab })
                      }
                    />
                  ) : tab.kind === 'files' ? (
                    <FilesTab
                      tab={tab}
                      source={source}
                      onPatch={(patch) => patchTab(tab.id, patch)}
                      onAttach={onAttach}
                      onFileMenu={onFileMenu}
                    />
                  ) : tab.kind === 'diff' ? (
                    <DiffTab
                      tab={tab}
                      source={source}
                      onPatch={(patch) => patchTab(tab.id, patch)}
                      onComment={onComment}
                      onPatchRead={onPatchRead}
                    />
                  ) : tab.kind === 'terminal' ? (
                    <TerminalTab
                      tab={tab}
                      source={source}
                      onQuote={onQuote}
                      onPatch={(patch) => patchTab(tab.id, patch)}
                    />
                  ) : tab.kind === 'view' ? (
                    <div className="hs-rview hs-panel-app">{source.renderView(tab)}</div>
                  ) : (
                    <div className="hs-rview hs-panel-unavailable">
                      This panel is no longer placed here.
                    </div>
                  )}
                </RegisterHistory.Provider>
              </div>
            ),
          )}
        </div>
      </div>
      {/* The edge's grip lies over the browser pages, which lie over the
          panel. */}
      <div className="hs-rpanel hs-panel-edge" style={{ width: boxWidth }}>
        <span className="hs-panel-resize" onMouseDown={startResize} />
      </div>
    </>
  );
}
