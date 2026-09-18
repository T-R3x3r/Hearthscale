/**
 * The sidebar: the enabled apps, each opening its projects and sessions
 * behind the app row. A project is a folder that holds sessions; loose
 * sessions follow the projects. Wide 236px ↔ rail 60px; the shell root's
 * data-collapsed drives the width transition. App rows never navigate —
 * sessions do; rail icons navigate directly.
 *
 * Rows select: a plain click opens one, Shift extends, Ctrl toggles. A
 * selection drags — hand-rolled on mouse events, so a row that leaves the
 * rendered window mid-drag changes nothing — onto a project, the app row,
 * or between two rows. An app row drags too, to re-rank the app: every
 * session block closes for the while, the dragged row keeps its place and
 * the others gather around it, then slide aside as it passes; on release
 * it settles into its slot and the blocks reopen.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import type { ProjectRecord, SessionSummary } from '@hearthscale/contract';
import {
  DotsGlyph,
  MarketGlyph,
  PinGlyph,
  PlusGlyph,
  ProjectGlyph,
  SessionStatusGlyph,
  SidebarRowMetrics,
} from '@hearthscale/ui';

export interface ShellApp {
  id: string;
  name: string;
  logo: ReactNode;
  /** A session list, exactly one session, or none — a view-only app
   *  navigates directly. */
  sessions: 'many' | 'one' | null;
  projects: boolean;
}

/** Where a drag lands: a project files the rows, the app row un-files
 *  them, a slot between two rows of one list re-ranks them there. */
export type DropTarget =
  | { kind: 'project'; id: string }
  | { kind: 'app'; id: string }
  | { kind: 'between'; project: string | null; above: string | null; below: string | null };

export interface SidebarProps {
  collapsed: boolean;
  apps: ShellApp[];
  sessions: SessionSummary[];
  projects: ProjectRecord[];
  selectedSession: string | null;
  /** The selected rows; the open session is among them. */
  selected: Set<string>;
  selectedApp: string | null;
  openLists: Record<string, boolean>;
  openProjects: Record<string, boolean>;
  menuApp: string | null;
  menuSession: string | null;
  menuProject: string | null;
  onToggleList: (appId: string) => void;
  onToggleProject: (id: string) => void;
  onOpenApp: (appId: string) => void;
  /** A click on a session row with its modifiers and the app's visible
   *  session order, which a Shift range spans. */
  onSessionClick: (id: string, mods: { shift: boolean; ctrl: boolean }, order: string[]) => void;
  /** Makes one row the whole selection without opening it. */
  onSelectRow: (id: string) => void;
  onNewSession: (appId: string, project: string | null) => void;
  /** The app row's `+` for an app with projects: opens the choice. */
  onAppPlus: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onAppMenu: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onSessionMenu: (id: string, e: ReactMouseEvent<HTMLElement>) => void;
  onProjectMenu: (id: string, e: ReactMouseEvent<HTMLElement>) => void;
  onDragging: (active: boolean) => void;
  /** The dragged rows in their visible order, and where they landed. */
  onDrop: (ids: string[], target: DropTarget) => void;
  /** Every app's id in the order a drag left them. */
  onReorderApps: (ids: string[]) => void;
  onSelectionMove: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onSelectionArchive: () => void;
  onSelectionDelete: () => void;
  /** One app's own mark, drawn on the subagent rows of that app. */
  markOf: (appId: string) => ReactNode;
  /** Sessions with a turn running; sessions whose turn finished unseen. */
  running: Set<string>;
  unread: Set<string>;
  /** The session whose title is being edited in place. */
  renaming: string | null;
  onRename: (id: string, title: string) => void;
  onRenameCancel: () => void;
  onPin: (id: string, pinned: boolean) => void;
  /** The project whose name is being edited in place. */
  renamingProject: string | null;
  onRenameProject: (id: string, name: string) => void;
  onRenameProjectCancel: () => void;
  /** Opens the Marketplace mode, or closes it while it is open. */
  onMarketplace: () => void;
  marketOpen: boolean;
  /** The app a new project is being named for. */
  creatingProject: string | null;
  onCreateProject: (appId: string, name: string) => void;
  onCreateProjectCancel: () => void;
}

const DRAG_ARM_PX = 4;
const SPRING_MS = 600;
const EDGE_SCROLL_PX = 24;
/** How long a released app row takes to reach its slot: `--dur-fast`. */
const SETTLE_MS = 100;

type Row =
  | { kind: 'new-project'; app: string }
  | { kind: 'project'; project: ProjectRecord; open: boolean; count: number }
  | { kind: 'session'; session: SessionSummary; list: string | null }
  | { kind: 'subagent'; session: SessionSummary; list: string | null };

interface DragOver {
  key: string;
  target: DropTarget;
  /** The row an insertion line sits on, and which edge. */
  rowId?: string;
  ins?: 'before' | 'after';
}

interface DragState {
  app: string;
  ids: string[];
  label: string;
  x: number;
  y: number;
  over: DragOver | null;
}

/** A pressed row, remembered until the pointer arms a drag or lets go. */
interface Press {
  kind: 'session' | 'app';
  id: string;
  app: string;
  x: number;
  y: number;
  scrollTop: number;
}

interface AppDragState {
  id: string;
  index: number;
  /** One slot: an app row and the gap after it. */
  step: number;
  /** How far the row sits from its slot, in the list's own coordinates. */
  dy: number;
  target: number;
  /** The height the open blocks above the row and from it down gave up. */
  top: number;
  bottom: number;
  /** Released: the row slides into its slot before the order changes. */
  settling: boolean;
}

function RowAction({
  tight,
  open,
  onClick,
  children,
}: {
  tight?: boolean;
  open?: boolean;
  onClick: (e: ReactMouseEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <span
      className="hs-rowact hs-hovink hs-inkmut hs-sidebar-action"
      data-open={open ? 'true' : 'false'}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      style={{ marginLeft: tight ? -8 : undefined }}
    >
      {children}
    </span>
  );
}

/** An in-place name field: Enter commits, Escape discards, blur commits a
 *  non-empty value and discards an empty one. */
function NameField({
  initial,
  placeholder,
  onCommit,
  onCancel,
  bold,
}: {
  initial: string;
  placeholder?: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
  bold?: boolean;
}) {
  return (
    <input
      className="hs-in hs-sidebar-name"
      autoFocus
      defaultValue={initial}
      placeholder={placeholder}
      onFocus={(e) => e.currentTarget.select()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          const value = e.currentTarget.value.trim();
          if (value) onCommit(value);
          else onCancel();
        } else if (e.key === 'Escape') onCancel();
      }}
      onBlur={(e) => {
        const value = e.currentTarget.value.trim();
        if (value) onCommit(value);
        else onCancel();
      }}
      style={{
        fontSize: bold ? 'var(--fs-body)' : 'var(--fs-sm)',
        fontWeight: bold ? 'var(--fw-semi)' : undefined,
      }}
    />
  );
}

export function Sidebar(props: SidebarProps) {
  const [rowHeights, setRowHeights] = useState({
    session: 0,
    subagent: 0,
    project: 0,
  });
  const byRank = (a: { pinned?: boolean; rank: number }, b: { pinned?: boolean; rank: number }) =>
    Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.rank - a.rank;

  /** One app's block as flat rows: projects (each open one followed by its
   *  sessions), then the loose sessions. */
  const rowsOf = (app: ShellApp): Row[] => {
    if (app.sessions !== 'many') return [];
    const rows: Row[] = [];
    if (props.creatingProject === app.id) rows.push({ kind: 'new-project', app: app.id });
    // A spawned session is drawn under its parent, never in the list.
    const sessions = props.sessions.filter((s) => s.app === app.id && !s.spawnedBy);
    const push = (session: SessionSummary, list: string | null) => {
      rows.push({ kind: 'session', session, list });
      if (props.selectedSession !== session.id) return;
      for (const child of props.sessions.filter((s) => s.spawnedBy === session.id).sort(byRank)) {
        rows.push({ kind: 'subagent', session: child, list });
      }
    };
    if (app.projects) {
      for (const project of props.projects.filter((p) => p.app === app.id).sort(byRank)) {
        const members = sessions.filter((s) => s.project === project.id).sort(byRank);
        const open = props.openProjects[project.id] ?? false;
        rows.push({ kind: 'project', project, open, count: members.length });
        if (open) for (const session of members) push(session, project.id);
      }
    }
    for (const session of sessions.filter((s) => !s.project).sort(byRank)) {
      push(session, null);
    }
    return rows;
  };
  const heightOf = (row: Row) =>
    row.kind === 'session'
      ? rowHeights.session
      : row.kind === 'subagent'
        ? rowHeights.subagent
        : rowHeights.project;
  const sessionOrder = (rows: Row[]) =>
    rows.flatMap((r) => (r.kind === 'session' ? [r.session.id] : []));

  // The DOM is the first thing to break at about 5,000 rows, so a long
  // block renders only the window the scroll position shows, with spacers
  // holding the scrollbar honest. Row heights differ, so the window comes
  // from a prefix sum over the block.
  const OVERSCAN = 15;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef(new Map<string, HTMLDivElement>());
  const [scrollY, setScrollY] = useState(0);
  const scrollFrame = useRef<number | null>(null);
  const onListScroll = () => {
    if (scrollFrame.current !== null) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      setScrollY(scrollRef.current?.scrollTop ?? 0);
    });
  };
  const windowOf = (appId: string, rows: Row[]) => {
    const tops: number[] = [0];
    for (const row of rows) tops.push(tops[tops.length - 1] + heightOf(row));
    const total = tops[tops.length - 1];
    const container = scrollRef.current;
    const block = blockRefs.current.get(appId);
    if (!container || !block || rows.length <= 60)
      return { start: 0, end: rows.length, tops, total };
    const offset =
      block.getBoundingClientRect().top - container.getBoundingClientRect().top + scrollY;
    const from = scrollY - offset;
    const to = from + container.clientHeight;
    let start = 0;
    while (start < rows.length && tops[start + 1] < from) start++;
    let end = start;
    while (end < rows.length && tops[end] < to) end++;
    return {
      start: Math.max(0, start - OVERSCAN),
      end: Math.min(rows.length, end + OVERSCAN),
      tops,
      total,
    };
  };

  // ---- Drag. The press is remembered; a move past the arming distance
  // starts the drag, so an unarmed release is an ordinary click. Every
  // listener sits on the document, and the pointer leaving the document,
  // the window losing focus, or Escape cancels the gesture. A session
  // press carries the selection to a target; an app press lifts the row.
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [appDrag, setAppDrag] = useState<AppDragState | null>(null);
  const appDragRef = useRef<AppDragState | null>(null);
  const pressRef = useRef<Press | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const dropped = useRef(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const rowsRef = useRef(new Map<string, Row[]>());
  const appRefs = useRef(new Map<string, HTMLDivElement>());
  const springTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollDir = useRef(0);
  const scrollLoop = useRef<number | null>(null);

  const updateDrag = (next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
  };
  const updateAppDrag = (next: AppDragState | null) => {
    appDragRef.current = next;
    setAppDrag(next);
  };

  const targetAt = (x: number, y: number, state: DragState): DragOver | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
    if (!el || el.dataset.dropApp !== state.app) return null;
    const drop = el.dataset.drop ?? '';
    if (drop.startsWith('project:')) {
      const id = drop.slice('project:'.length);
      return { key: drop, target: { kind: 'project', id } };
    }
    if (drop.startsWith('app:')) {
      return { key: drop, target: { kind: 'app', id: state.app } };
    }
    const rowId = drop.slice('row:'.length);
    if (state.ids.includes(rowId)) return null;
    const rows = rowsRef.current.get(state.app) ?? [];
    const row = rows.find((r) => r.kind === 'session' && r.session.id === rowId);
    if (!row || row.kind !== 'session') return null;
    const list = rows.flatMap((r) =>
      r.kind === 'session' && r.list === row.list && !state.ids.includes(r.session.id)
        ? [r.session.id]
        : [],
    );
    const rect = el.getBoundingClientRect();
    const ins: 'before' | 'after' = y < rect.top + rect.height / 2 ? 'before' : 'after';
    const idx = list.indexOf(rowId);
    const above = ins === 'before' ? (list[idx - 1] ?? null) : rowId;
    const below = ins === 'before' ? rowId : (list[idx + 1] ?? null);
    return {
      key: `${drop}:${ins}`,
      target: { kind: 'between', project: row.list, above, below },
      rowId,
      ins,
    };
  };

  /** The lifted row slides into a slot; once there the apps take their
   *  new order and every block reopens. */
  const settleApp = (lifted: AppDragState, slot: number) => {
    updateAppDrag({
      ...lifted,
      settling: true,
      target: slot,
      dy: (slot - lifted.index) * lifted.step,
    });
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      if (slot !== lifted.index) {
        const ids = propsRef.current.apps.map((a) => a.id);
        ids.splice(lifted.index, 1);
        ids.splice(slot, 0, lifted.id);
        propsRef.current.onReorderApps(ids);
      }
      updateAppDrag(null);
    }, SETTLE_MS);
  };

  const endDrag = (drop: boolean) => {
    const state = dragRef.current;
    const lifted = appDragRef.current;
    document.removeEventListener('mousemove', onDragMove);
    document.removeEventListener('mouseup', onDragUp);
    document.removeEventListener('keydown', onDragKey);
    document.documentElement.removeEventListener('mouseleave', onDragCancel);
    window.removeEventListener('blur', onDragCancel);
    pressRef.current = null;
    if (springTimer.current) clearTimeout(springTimer.current);
    springTimer.current = null;
    if (scrollLoop.current !== null) cancelAnimationFrame(scrollLoop.current);
    scrollLoop.current = null;
    scrollDir.current = 0;
    if (!state && !lifted) return;
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    propsRef.current.onDragging(false);
    // The click the release fires on the pressed row is swallowed.
    dropped.current = true;
    if (state) {
      updateDrag(null);
      if (drop && state.over) propsRef.current.onDrop(state.ids, state.over.target);
    }
    if (lifted && !lifted.settling) settleApp(lifted, drop ? lifted.target : lifted.index);
  };

  const onDragCancel = () => endDrag(false);
  const onDragUp = () => endDrag(true);
  const onDragKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') endDrag(false);
  };

  /** The pressed session and, when it is selected, the whole selection
   *  come along under a label. */
  const liftRows = (press: Press, x: number, y: number) => {
    const p = propsRef.current;
    const order = sessionOrder(rowsRef.current.get(press.app) ?? []);
    const carried = p.selected.has(press.id)
      ? order.filter((id) => p.selected.has(id))
      : [press.id];
    if (!p.selected.has(press.id)) p.onSelectRow(press.id);
    const title = p.sessions.find((s) => s.id === press.id)?.title ?? '';
    updateDrag({
      app: press.app,
      ids: carried,
      label: carried.length > 1 ? `${carried.length} sessions` : title,
      x,
      y,
      over: null,
    });
  };

  const trackRows = (x: number, y: number) => {
    const state = dragRef.current;
    if (!state) return;
    const over = targetAt(x, y, state);
    if (over?.key !== state.over?.key) {
      if (springTimer.current) clearTimeout(springTimer.current);
      springTimer.current = null;
      if (over?.target.kind === 'project') {
        const id = over.target.id;
        springTimer.current = setTimeout(() => {
          const p = propsRef.current;
          if (!(p.openProjects[id] ?? false)) p.onToggleProject(id);
        }, SPRING_MS);
      }
    }
    updateDrag({ ...state, x, y, over });
  };

  /** The pressed app row lifts where it is: the blocks' heights above it
   *  and from it down become the scroll's paddings, so the closing blocks
   *  move no row but the ones gathering around it. */
  const liftApp = (press: Press) => {
    const container = scrollRef.current!;
    const ids = propsRef.current.apps.map((a) => a.id);
    const index = ids.indexOf(press.id);
    let top = 0;
    let bottom = 0;
    ids.forEach((id, i) => {
      const held =
        appRefs.current.get(id)?.querySelector<HTMLElement>('.hs-sess')?.offsetHeight ?? 0;
      if (i < index) top += held;
      else bottom += held;
    });
    const row = appRefs.current.get(press.id)!.firstElementChild as HTMLElement;
    const step = row.offsetHeight + parseFloat(getComputedStyle(container).rowGap);
    updateAppDrag({
      id: press.id,
      index,
      step,
      dy: 0,
      target: index,
      top,
      bottom,
      settling: false,
    });
  };

  /** The lifted row follows the pointer within the list, and the nearest
   *  slot is where it would land. */
  const trackApp = (y: number) => {
    const lifted = appDragRef.current;
    const press = pressRef.current;
    const container = scrollRef.current;
    if (!lifted || !press || !container) return;
    const last = propsRef.current.apps.length - 1;
    const dy = Math.min(
      (last - lifted.index) * lifted.step,
      Math.max(-lifted.index * lifted.step, y - press.y + container.scrollTop - press.scrollTop),
    );
    updateAppDrag({ ...lifted, dy, target: lifted.index + Math.round(dy / lifted.step) });
  };

  const moveTo = (x: number, y: number) => {
    const press = pressRef.current;
    if (!press) return;
    pointer.current = { x, y };
    if (!dragRef.current && !appDragRef.current) {
      if (Math.hypot(x - press.x, y - press.y) < DRAG_ARM_PX) return;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';
      propsRef.current.onDragging(true);
      // Near the list's edges the list scrolls and the drag tracks under
      // the still pointer.
      const tick = () => {
        const container = scrollRef.current;
        if (container && scrollDir.current) {
          container.scrollTop += scrollDir.current * 6;
          moveTo(pointer.current.x, pointer.current.y);
        }
        scrollLoop.current = requestAnimationFrame(tick);
      };
      scrollLoop.current = requestAnimationFrame(tick);
      if (press.kind === 'app') liftApp(press);
      else liftRows(press, x, y);
    }
    const container = scrollRef.current;
    if (container) {
      const rect = container.getBoundingClientRect();
      scrollDir.current =
        y < rect.top + EDGE_SCROLL_PX ? -1 : y > rect.bottom - EDGE_SCROLL_PX ? 1 : 0;
    }
    if (press.kind === 'app') trackApp(y);
    else trackRows(x, y);
  };

  const onDragMove = (e: MouseEvent) => moveTo(e.clientX, e.clientY);

  const pressRow = (
    e: ReactMouseEvent<HTMLElement>,
    kind: Press['kind'],
    id: string,
    app: string,
  ) => {
    if (e.button !== 0 || props.renaming === id || dragRef.current || appDragRef.current) return;
    pressRef.current = {
      kind,
      id,
      app,
      x: e.clientX,
      y: e.clientY,
      scrollTop: scrollRef.current?.scrollTop ?? 0,
    };
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragUp);
    document.addEventListener('keydown', onDragKey);
    document.documentElement.addEventListener('mouseleave', onDragCancel);
    window.addEventListener('blur', onDragCancel);
  };

  useEffect(
    () => () => {
      endDrag(false);
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  if (props.collapsed) {
    return (
      <div className="hs-sidebar-rail">
        <div className="hs-scroll hs-sidebar-rail-scroll">
          {props.apps.map((p) => {
            const active = props.selectedApp === p.id;
            return (
              <span
                key={p.id}
                title={p.name}
                onClick={() => props.onOpenApp(p.id)}
                className={`${active ? 'hs-boxact' : 'hs-hovbox'} hs-sidebar-rail-item`}
                style={{ cursor: active ? undefined : 'pointer' }}
              >
                <span
                  style={{ display: 'grid', placeItems: 'center', transform: 'translateY(-1px)' }}
                >
                  {p.logo}
                </span>
              </span>
            );
          })}
        </div>
        <span
          title="Marketplace"
          className="hs-glassbtn hs-sidebar-rail-market"
          data-on={props.marketOpen || undefined}
          onClick={props.onMarketplace}
        >
          <MarketGlyph size={18} />
        </span>
      </div>
    );
  }

  const overKey = drag?.over?.key ?? null;
  const dropOutline = { boxShadow: 'inset 0 0 0 1px var(--mut)' };

  const renderSession = (
    s: SessionSummary,
    list: string | null,
    appId: string,
    order: string[],
  ) => {
    const open = props.selectedSession === s.id;
    const picked = props.selected.size > 1 && props.selected.has(s.id);
    const sMenuOpen = props.menuSession === s.id;
    const dragged = drag?.ids.includes(s.id) ?? false;
    const ins = drag?.over?.rowId === s.id ? drag.over.ins : undefined;
    return (
      <div key={s.id} className="hs-session-slot">
        <div
          className={`hs-sessrow hs-hovbox-ink hs-inkmut hs-session-row${open || picked || sMenuOpen ? ' hs-boxsel' : ''}`}
          data-drop={`row:${s.id}`}
          data-drop-app={appId}
          data-ins={ins}
          onMouseDown={(e) => pressRow(e, 'session', s.id, appId)}
          onClick={(e) =>
            props.onSessionClick(s.id, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey }, order)
          }
          style={{ marginLeft: list ? 14 : 0, opacity: dragged ? 0.45 : undefined }}
        >
          <span className="hs-session-mark">
            <SessionStatusGlyph
              state={
                props.running.has(s.id) ? 'working' : props.unread.has(s.id) ? 'unread' : 'rest'
              }
            />
          </span>
          {props.renaming === s.id ? (
            <NameField
              initial={s.title}
              onCommit={(value) => props.onRename(s.id, value)}
              onCancel={props.onRenameCancel}
            />
          ) : (
            <span className="hs-stitle hs-session-label">{s.title}</span>
          )}
          {s.pinned && props.renaming !== s.id && (
            <span className="hs-pinned hs-sidebar-pin">
              <PinGlyph size={12} />
            </span>
          )}
          <span className="hs-rowact hs-session-actions" data-open={sMenuOpen ? 'true' : 'false'}>
            <span
              className={`hs-hovink ${s.pinned ? 'hs-inktext' : 'hs-inkmut'} hs-session-pin-action`}
              title={s.pinned ? 'Unpin' : 'Pin'}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                props.onPin(s.id, !s.pinned);
              }}
            >
              <PinGlyph size={15} />
            </span>
            <span
              className="hs-hovink hs-inkmut hs-session-menu-action"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                props.onSessionMenu(s.id, e);
              }}
            >
              <DotsGlyph size={16} />
            </span>
          </span>
        </div>
      </div>
    );
  };

  /** A child of the open session: its status, its title and the mark of
   *  the app it runs under. It selects like any other session, because it
   *  is one. */
  const renderSubagent = (s: SessionSummary, list: string | null) => {
    const open = props.selectedSession === s.id;
    return (
      <div key={s.id} className="hs-subagent-slot">
        <div
          className={`hs-sessrow hs-hovbox-ink hs-inkmut hs-subagent-row${open ? ' hs-boxsel' : ''}`}
          onClick={() => props.onSessionClick(s.id, { shift: false, ctrl: false }, [s.id])}
          style={{ marginLeft: (list ? 14 : 0) + 16 }}
        >
          <span className="hs-subagent-mark">
            <SessionStatusGlyph
              state={
                props.running.has(s.id) ? 'working' : props.unread.has(s.id) ? 'unread' : 'rest'
              }
            />
          </span>
          <span className="hs-stitle hs-session-label">{s.title}</span>
          <span className="hs-subagent-status" title={s.app}>
            {props.markOf(s.app)}
          </span>
        </div>
      </div>
    );
  };

  const renderProject = (row: Extract<Row, { kind: 'project' }>, appId: string) => {
    const { project, open, count } = row;
    const pMenuOpen = props.menuProject === project.id;
    const over = overKey === `project:${project.id}`;
    return (
      <div key={project.id} className="hs-project-slot">
        <div
          className={`hs-projrow hs-hovbox-ink hs-inkmut hs-project-row${pMenuOpen || over ? ' hs-boxsel' : ''}`}
          data-drop={`project:${project.id}`}
          data-drop-app={appId}
          onClick={() => props.onToggleProject(project.id)}
          style={over ? dropOutline : undefined}
        >
          <span className="hs-project-mark">
            <ProjectGlyph open={open} empty={count === 0} size={16} />
          </span>
          {props.renamingProject === project.id ? (
            <NameField
              bold
              initial={project.name}
              onCommit={(value) => props.onRenameProject(project.id, value)}
              onCancel={props.onRenameProjectCancel}
            />
          ) : (
            <span className="hs-stitle hs-session-label">
              {project.name}
              {!open && count > 0 && <span className="hs-project-count">{count}</span>}
            </span>
          )}
          <span className="hs-rowact hs-session-actions" data-open={pMenuOpen ? 'true' : 'false'}>
            <RowAction onClick={(e) => props.onProjectMenu(project.id, e)}>
              <DotsGlyph size={16} />
            </RowAction>
            <RowAction tight onClick={() => props.onNewSession(appId, project.id)}>
              <span style={{ marginRight: -6, display: 'grid', placeItems: 'center' }}>
                <PlusGlyph size={16} />
              </span>
            </RowAction>
          </span>
        </div>
      </div>
    );
  };

  const renderNewProject = (appId: string) => (
    <div key="new-project" className="hs-project-slot">
      <div className="hs-projrow hs-project-create">
        <span className="hs-project-create-mark">
          <ProjectGlyph open={false} empty size={16} />
        </span>
        <NameField
          bold
          initial=""
          placeholder="Project name"
          onCommit={(value) => props.onCreateProject(appId, value)}
          onCancel={props.onCreateProjectCancel}
        />
      </div>
    </div>
  );

  /** The bar under an app's block while more than one of its rows is
   *  selected: the count and what the selection can do. */
  const renderBar = (app: ShellApp, count: number) => {
    const action = (
      label: string,
      onClick: (e: ReactMouseEvent<HTMLElement>) => void,
      danger?: boolean,
    ) => (
      <span
        className={`hs-hovink ${danger ? 'hs-inkbad' : 'hs-inkmut'} hs-selection-action`}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
      >
        {label}
      </span>
    );
    return (
      <div className="hs-selection-bar" key="bar">
        <span className="hs-selection-count">{count} selected</span>
        {app.projects && action('Move to', (e) => props.onSelectionMove(app.id, e))}
        {action('Archive', () => props.onSelectionArchive())}
        {action('Delete', () => props.onSelectionDelete(), true)}
      </div>
    );
  };

  /** Where an app's block stands while one is dragged: the lifted one
   *  under the pointer, the ones it passed a slot aside. */
  const shiftOf = (i: number) => {
    if (!appDrag) return undefined;
    if (i === appDrag.index) return `translateY(${appDrag.dy}px)`;
    if (i > appDrag.index && i <= appDrag.target) return `translateY(${-appDrag.step}px)`;
    if (i < appDrag.index && i >= appDrag.target) return `translateY(${appDrag.step}px)`;
    return undefined;
  };
  const hold = {
    '--sidebar-hold-top': `${appDrag?.top ?? 0}px`,
    '--sidebar-hold-bottom': `${appDrag?.bottom ?? 0}px`,
  } as CSSProperties;

  // The lifted row's shadow is a fixed plate outside the scroll box, which
  // clips and masks what it paints. The plate follows the row's screen
  // rectangle every frame, through the slide, the list's scroll and the
  // settle, and goes with the lift.
  const plateRef = useRef<HTMLDivElement | null>(null);
  const liftedId = appDrag?.id ?? null;
  useLayoutEffect(() => {
    if (!liftedId) return;
    let frame = 0;
    const follow = () => {
      const row = appRefs.current.get(liftedId)?.firstElementChild;
      const plate = plateRef.current;
      if (row && plate) {
        const r = row.getBoundingClientRect();
        plate.style.transform = `translate(${r.left}px, ${r.top}px)`;
        plate.style.width = `${r.width}px`;
        plate.style.height = `${r.height}px`;
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [liftedId]);

  return (
    <div className="hs-sidebar-column">
      <SidebarRowMetrics onChange={setRowHeights} />
      <div
        ref={scrollRef}
        onScroll={onListScroll}
        onMouseDownCapture={() => {
          dropped.current = false;
        }}
        onClickCapture={(e) => {
          if (dropped.current) e.stopPropagation();
        }}
        className="hs-scroll hs-sidebar-scroll"
        style={hold}
      >
        {props.apps.map((p, i) => {
          const listed = p.sessions === 'many';
          const rows = rowsOf(p);
          rowsRef.current.set(p.id, rows);
          const order = sessionOrder(rows);
          const picked = order.filter((id) => props.selected.has(id)).length;
          const open = (props.openLists[p.id] ?? false) && !appDrag;
          const menuOpen = props.menuApp === p.id;
          const over = overKey === `app:${p.id}`;
          const lifted = appDrag?.id === p.id;
          return (
            <div
              key={p.id}
              className="hs-app-block"
              data-slide={appDrag && (!lifted || appDrag.settling) ? 'true' : 'false'}
              data-lifted={lifted ? 'true' : 'false'}
              ref={(el) => {
                if (el) appRefs.current.set(p.id, el);
                else appRefs.current.delete(p.id);
              }}
              style={{ transform: shiftOf(i) }}
            >
              <div
                className={`hs-plugrow hs-hovbox hs-inktext hs-app-row${menuOpen || over ? ' hs-boxsel' : ''}`}
                data-drop={`app:${p.id}`}
                data-drop-app={p.id}
                onMouseDown={(e) => pressRow(e, 'app', p.id, p.id)}
                onClick={() => (listed ? props.onToggleList(p.id) : props.onOpenApp(p.id))}
                style={over ? dropOutline : undefined}
              >
                <span className="hs-sidebar-mark">{p.logo}</span>
                {p.name}
                <span style={{ flex: 1 }} />
                <RowAction open={menuOpen} onClick={(e) => props.onAppMenu(p.id, e)}>
                  <DotsGlyph size={16} />
                </RowAction>
                {listed && (
                  <RowAction
                    tight
                    onClick={(e) =>
                      p.projects ? props.onAppPlus(p.id, e) : props.onNewSession(p.id, null)
                    }
                  >
                    <span style={{ marginRight: -6, display: 'grid', placeItems: 'center' }}>
                      <PlusGlyph size={16} />
                    </span>
                  </RowAction>
                )}
              </div>
              {listed && (
                <div className="hs-sess" data-open={open ? 'true' : 'false'}>
                  <div style={{ minHeight: 0, overflow: 'hidden' }}>
                    <div
                      className="hs-session-block"
                      ref={(el) => {
                        if (el) blockRefs.current.set(p.id, el);
                        else blockRefs.current.delete(p.id);
                      }}
                    >
                      {(() => {
                        const { start, end, tops, total } = windowOf(p.id, rows);
                        return (
                          <>
                            {start > 0 && <div style={{ height: tops[start], flex: 'none' }} />}
                            {rows
                              .slice(start, end)
                              .map((row) =>
                                row.kind === 'session'
                                  ? renderSession(row.session, row.list, p.id, order)
                                  : row.kind === 'subagent'
                                    ? renderSubagent(row.session, row.list)
                                    : row.kind === 'project'
                                      ? renderProject(row, p.id)
                                      : renderNewProject(row.app),
                              )}
                            {end < rows.length && (
                              <div style={{ height: total - tops[end], flex: 'none' }} />
                            )}
                            {picked > 1 && renderBar(p, picked)}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="hs-sidebar-footer">
        <div
          className="hs-glassbtn hs-sidebar-market"
          data-on={props.marketOpen || undefined}
          onClick={props.onMarketplace}
        >
          <span className="hs-sidebar-market-mark">
            <MarketGlyph size={18} />
          </span>
          Marketplace
        </div>
      </div>
      {appDrag && <div ref={plateRef} className="hs-sidebar-lift" />}
      {drag && (
        <div className="hs-sidebar-drag" style={{ left: drag.x + 12, top: drag.y + 12 }}>
          {drag.label}
        </div>
      )}
    </div>
  );
}
