/**
 * The right panel: an in-window overlay dock, per session. A spacer of the
 * same width pushes the chat aside while the frosted overlay sits above
 * it, so expanding to full width never moves the chat column. Tabs mix
 * file views, diffs and terminals in one strip; the launcher is the empty
 * state. The host holds the state and fills the source.
 */
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  BranchGlyph,
  CloseGlyph,
  DocGlyph,
  ExpandGlyph,
  FolderGlyph,
  GlobeGlyph,
  PlusGlyph,
  TerminalGlyph,
} from '../shell-icons.js';
import { BrowserTab } from './BrowserTab.js';
import { DiffTab } from './DiffTab.js';
import { FilesTab } from './FilesTab.js';
import { TerminalTab } from './TerminalTab.js';
import {
  newTabId,
  type DiffSource,
  type PanelKind,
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

const KINDS: { kind: Exclude<PanelKind, 'app'>; label: string; tab: string; mark: ReactNode }[] = [
  {
    kind: 'browser',
    label: 'Browser',
    tab: 'New tab',
    mark: <GlobeGlyph className="hs-panel-muted-icon" size={16} />,
  },
  {
    kind: 'files',
    label: 'Files',
    tab: 'Files',
    mark: <FolderGlyph className="hs-panel-muted-icon" size={16} />,
  },
  {
    kind: 'diff',
    label: 'Diff',
    tab: 'Diff',
    mark: <BranchGlyph className="hs-panel-muted-icon" size={16} />,
  },
  {
    kind: 'terminal',
    label: 'Terminal',
    tab: 'Terminal',
    mark: <TerminalGlyph className="hs-panel-muted-icon" size={16} />,
  },
];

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

export interface PanelProps {
  state: PanelState;
  onChange: (patch: Partial<PanelState>) => void;
  source: PanelSource;
  /** Hands a file to the composer as an attachment of the next message. */
  onAttach: (path: string) => void;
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
  source,
  onAttach,
  onQuote,
  onComment,
  onPatchRead,
}: PanelProps) {
  const [tabFade, setTabFade] = useState<'none' | 'l' | 'r' | 'lr'>('none');
  const stripRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const tabsRef = useRef(state.tabs);
  tabsRef.current = state.tabs;

  const patchTab = (id: string, patch: Partial<PanelTab>) =>
    onChange({ tabs: tabsRef.current.map((t) => (t.id === id ? { ...t, ...patch } : t)) });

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
    setTimeout(syncFade, 60);
  };

  const startResize = (e: ReactMouseEvent<HTMLElement>) => {
    e.preventDefault();
    const cont = panelRef.current?.parentElement;
    if (!cont) return;
    const rect = cont.getBoundingClientRect();
    // The frame knows a drag is on: the panel follows the pointer without
    // easing, and no guest page takes the pointer on its way.
    const frame = cont.closest<HTMLElement>('.hs-shell-frame');
    if (frame) frame.dataset.rdrag = 'true';
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'ew-resize';
    const move = (ev: MouseEvent) => {
      const pct = clampWidth(((rect.right - ev.clientX) / rect.width) * 100);
      onChange({ w: Math.round(pct * 10) / 10, full: false });
    };
    const up = () => {
      if (frame) delete frame.dataset.rdrag;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  const tabIcon = (tab: PanelTab): ReactNode =>
    tab.kind === 'browser' ? (
      tab.icon ? (
        <img src={tab.icon} alt="" width={13} height={13} style={{ borderRadius: 2 }} />
      ) : (
        <GlobeGlyph size={13} />
      )
    ) : tab.kind === 'diff' ? (
      <BranchGlyph size={13} />
    ) : tab.kind === 'terminal' ? (
      <TerminalGlyph size={13} />
    ) : tab.kind === 'app' && tab.app ? (
      source.appMark(tab.app.app, 13)
    ) : tab.kind === 'view' && tab.view ? (
      source.appMark(tab.view.app, 13)
    ) : tab.path ? (
      <DocGlyph size={13} />
    ) : (
      <FolderGlyph size={13} />
    );

  const active = state.tabs.find((t) => t.id === state.active) ?? null;

  return (
    <>
      <div
        className="hs-rpanel hs-panel-spacer"
        style={{ width: state.open ? panelWidth(clampWidth(state.w)) : 0 }}
      />
      <div
        ref={panelRef}
        className="hs-rpanel hs-panel-position"
        style={{ width: state.open ? (state.full ? '100%' : panelWidth(clampWidth(state.w))) : 0 }}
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
              {KINDS.map((k) => (
                <div
                  key={k.kind}
                  className="hs-glassbtn hs-panel-open"
                  onClick={() => openTab({ id: newTabId(), kind: k.kind, title: k.tab })}
                >
                  {k.mark}
                  <span>{k.label}</span>
                  <span className="hs-flex-spacer" />
                </div>
              ))}
              {source.appPanels.map((panel) => (
                <div
                  key={`${panel.app}/${panel.id}`}
                  className="hs-glassbtn hs-panel-open"
                  onClick={() =>
                    openTab({
                      id: newTabId(),
                      kind: 'app',
                      title: panel.title,
                      app: { app: panel.app, panel: panel.id },
                    })
                  }
                >
                  <span className="hs-panel-muted-icon" style={{ display: 'flex' }}>
                    {source.appMark(panel.app, 16)}
                  </span>
                  <span>{panel.title}</span>
                  <span className="hs-flex-spacer" />
                </div>
              ))}
            </div>
          )}

          {state.tabs.map((tab) => (
            <div
              className="hs-panel-view-slot"
              key={tab.id}
              style={{ display: tab.id === state.active ? 'flex' : 'none' }}
            >
              {tab.kind === 'browser' ? (
                <BrowserTab
                  tab={tab}
                  source={source}
                  onPatch={(patch) => patchTab(tab.id, patch)}
                  onNewTab={() => openTab({ id: newTabId(), kind: 'browser', title: 'New tab' })}
                />
              ) : tab.kind === 'files' ? (
                <FilesTab
                  tab={tab}
                  source={source}
                  onPatch={(patch) => patchTab(tab.id, patch)}
                  onAttach={onAttach}
                />
              ) : tab.kind === 'diff' ? (
                <DiffTab
                  tab={tab}
                  source={source}
                  onPatch={(patch) => patchTab(tab.id, patch)}
                  onComment={onComment}
                  onPatchRead={onPatchRead}
                />
              ) : tab.kind === 'app' ? (
                <div className="hs-rview hs-panel-app">{source.renderApp(tab)}</div>
              ) : tab.kind === 'view' ? (
                <div className="hs-rview hs-panel-app">{source.renderView(tab)}</div>
              ) : (
                <TerminalTab
                  tab={tab}
                  source={source}
                  onQuote={onQuote}
                  onPatch={(patch) => patchTab(tab.id, patch)}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
