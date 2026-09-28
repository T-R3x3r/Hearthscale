/**
 * The sidebar: the apps, each opening its projects and sessions behind the
 * app row as one flat list of rows: the projects (each open one followed
 * by its sessions), then the loose sessions, and under the open session's
 * family its helpers. Rows select and drag onto a project, the app row, or
 * between two rows of one list; an app row drags to re-rank the app. The
 * drag is hand-rolled on mouse events, so a row that leaves the rendered
 * window mid-drag changes nothing.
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
import type { ProjectRecord, Session } from '@hearthscale/contract';
import {
  Button,
  DotsGlyph,
  LevelBypassGlyph,
  MarketGlyph,
  PinGlyph,
  PlusGlyph,
  ProjectGlyph,
  RobotGlyph,
  SessionStatusGlyph,
  SidebarAction,
  SidebarRowMetrics,
  Tip,
  useFloatingTips,
} from '@hearthscale/ui';

export interface ShellApp {
  id: string;
  name: string;
  logo: ReactNode;
  /** Whether the app lists sessions: it declares an agent. */
  sessions: boolean;
  /** Whether the app files sessions into projects. */
  projects: boolean;
  /** Whether the app is at Bypass all permissions, which its row warns of. */
  bypass: boolean;
}

/** Where a drag lands: a project files the rows, the app row un-files
 *  them, a slot between two rows of one list re-ranks them there. */
export type DropTarget =
  | { kind: 'project'; id: string }
  | { kind: 'app' }
  | { kind: 'between'; project: string | null; above: string | null; below: string | null };

interface SidebarProps {
  collapsed: boolean;
  /** Opens the Marketplace mode. */
  onMarketplace: () => void;
  apps: ShellApp[];
  sessions: Session[];
  /** The helpers of the open session's family, drawn under the session
   *  that started them. */
  helpers: Session[];
  selectedSession: string | null;
  /** The selected rows; the open session is among them. */
  selected: Set<string>;
  selectedApp: string | null;
  openLists: Record<string, boolean>;
  menuApp: string | null;
  menuSession: string | null;
  onToggleList: (appId: string) => void;
  onOpenApp: (appId: string) => void;
  onAppMenu: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  /** A click on a session row with its modifiers and the app's visible
   *  session order, which a Shift range spans. */
  onSessionClick: (id: string, mods: { shift: boolean; ctrl: boolean }, order: string[]) => void;
  /** Makes one row the whole selection without opening it. */
  onSelectRow: (id: string) => void;
  onNewSession: (appId: string, project: string | null) => void;
  /** The app row's `+` for an app with projects: a conversation or a project. */
  onNewChoice: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onSessionMenu: (id: string, e: ReactMouseEvent<HTMLElement>) => void;
  projects: ProjectRecord[];
  /** The projects open in the selected app. */
  openProjects: Record<string, boolean>;
  onProjectClick: (id: string) => void;
  /** Opens a closed project without anything else, as a drag hovering it
   *  does. */
  onOpenProject: (id: string) => void;
  menuProject: string | null;
  onProjectMenu: (id: string, e: ReactMouseEvent<HTMLElement>) => void;
  /** The project whose name is being edited in place. */
  renamingProject: string | null;
  onRenameProject: (id: string, name: string) => void;
  onRenameProjectCancel: () => void;
  /** The app a new project is being named for. */
  creatingProject: string | null;
  onCreateProject: (appId: string, name: string) => void;
  onCreateProjectCancel: () => void;
  onDragging: (active: boolean) => void;
  /** The dragged rows in their visible order, and where they landed. */
  onDrop: (ids: string[], target: DropTarget) => void;
  /** Every app's id in the order a drag left them. */
  onReorderApps: (ids: string[]) => void;
  onSelectionMove: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onSelectionArchive: () => void;
  onSelectionDelete: () => void;
  /** Sessions with a turn running; sessions whose turn finished unseen;
   *  sessions a request waits in. */
  running: Set<string>;
  unread: Set<string>;
  waiting: Set<string>;
  /** The session whose title is being edited in place. */
  renaming: string | null;
  onRename: (id: string, title: string) => void;
  onRenameCancel: () => void;
  onPin: (id: string, pinned: boolean) => void;
}

const DRAG_ARM_PX = 4;
/** How long a drag hovers a closed project before it springs open. */
const SPRING_MS = 600;
const EDGE_SCROLL_PX = 24;
/** How long a released app row takes to reach its slot: `--dur-fast`. */
const SETTLE_MS = 100;
/** Blocks longer than this render only the rows the scroll shows. */
const WINDOWED = 60;
const OVERSCAN = 15;

type Row =
  | { kind: 'new-project' }
  | { kind: 'project'; project: ProjectRecord; open: boolean; count: number }
  | { kind: 'session'; session: Session; list: string | null }
  | { kind: 'helper'; session: Session; list: string | null };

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
      className="hs-rowact hs-hovink hs-inkmut hs-sidebar-rowact"
      data-open={open ? 'true' : 'false'}
      data-tight={tight ? 'true' : undefined}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
    >
      {children}
    </span>
  );
}

/** An in-place name field: Enter commits, Escape discards, blur commits a
 *  non-empty value and discards an empty one. A project's name is bold. */
function NameField({
  initial,
  placeholder,
  bold,
  onCommit,
  onCancel,
}: {
  initial: string;
  placeholder?: string;
  bold?: boolean;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  return (
    <input
      className="hs-in hs-sidebar-name"
      data-bold={bold ? 'true' : undefined}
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
    />
  );
}

const byRank = (a: { pinned: boolean; rank: number }, b: { pinned: boolean; rank: number }) =>
  Number(b.pinned) - Number(a.pinned) || b.rank - a.rank;

export function Sidebar(props: SidebarProps) {
  const [rowHeights, setRowHeights] = useState({ session: 0, subagent: 0, project: 0 });

  /** One app's block as flat rows. */
  const rowsOf = (app: ShellApp): Row[] => {
    if (!app.sessions) return [];
    const rows: Row[] = [];
    if (props.creatingProject === app.id) rows.push({ kind: 'new-project' });
    const sessions = props.sessions.filter((s) => s.app === app.id && !s.spawnedBy);
    const push = (session: Session, list: string | null) => {
      rows.push({ kind: 'session', session, list });
      for (const helper of props.helpers.filter((h) => h.spawnedBy === session.id).sort(byRank)) {
        rows.push({ kind: 'helper', session: helper, list });
      }
    };
    if (app.projects) {
      for (const project of props.projects.filter((p) => p.app === app.id)) {
        const members = sessions.filter((s) => s.project === project.id).sort(byRank);
        const open = props.selectedApp === app.id && (props.openProjects[project.id] ?? false);
        rows.push({ kind: 'project', project, open, count: members.length });
        if (open) for (const session of members) push(session, project.id);
      }
    }
    for (const session of sessions.filter((s) => !(app.projects && s.project)).sort(byRank)) {
      push(session, null);
    }
    return rows;
  };
  const heightOf = (row: Row) =>
    row.kind === 'session'
      ? rowHeights.session
      : row.kind === 'helper'
        ? rowHeights.subagent
        : rowHeights.project;
  const sessionOrder = (rows: Row[]) =>
    rows.flatMap((r) => (r.kind === 'session' ? [r.session.id] : []));

  // The DOM is the first thing to break at about 5,000 rows, so a long
  // block renders only the window the scroll position shows, with spacers
  // holding the scrollbar honest. Row heights differ, so the window comes
  // from a prefix sum over the block.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef(new Map<string, HTMLDivElement>());
  const [scrollY, setScrollY] = useState(0);
  const scrollFrame = useRef<number | null>(null);
  const onListScroll = () => {
    if (scrollFrame.current !== null) return;
    // A block short enough to render whole draws the same rows at any
    // scroll position.
    if (![...rowsRef.current.values()].some((rows) => rows.length > WINDOWED)) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      setScrollY(scrollRef.current?.scrollTop ?? 0);
    });
  };
  const windowOf = (appId: string, rows: Row[]) => {
    const tops: number[] = [0];
    for (const row of rows) tops.push(tops[tops.length - 1]! + heightOf(row));
    const total = tops[tops.length - 1]!;
    const container = scrollRef.current;
    const block = blockRefs.current.get(appId);
    if (!container || !block || rows.length <= WINDOWED)
      return { start: 0, end: rows.length, tops, total };
    const offset =
      block.getBoundingClientRect().top - container.getBoundingClientRect().top + scrollY;
    const from = scrollY - offset;
    const to = from + container.clientHeight;
    let start = 0;
    while (start < rows.length && tops[start + 1]! < from) start++;
    let end = start;
    while (end < rows.length && tops[end]! < to) end++;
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
      return { key: drop, target: { kind: 'project', id: drop.slice('project:'.length) } };
    }
    if (drop.startsWith('app:')) return { key: drop, target: { kind: 'app' } };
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
          if (!(propsRef.current.openProjects[id] ?? false)) propsRef.current.onOpenProject(id);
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

  const tips = useFloatingTips();
  const railTips = useFloatingTips('right');

  if (props.collapsed) {
    const market = railTips('market', 'Marketplace');
    return (
      <div className="hs-sidebar-rail">
        <div className="hs-scroll hs-sidebar-rail-scroll">
          {props.apps.map((p) => {
            const { hover, tip } = railTips(p.id, p.name);
            return (
              <span
                key={p.id}
                onClick={() => props.onOpenApp(p.id)}
                className={`${props.selectedApp === p.id ? 'hs-boxact' : 'hs-hovbox'} hs-sidebar-rail-item`}
                data-active={props.selectedApp === p.id ? 'true' : undefined}
                {...hover}
              >
                <span className="hs-sidebar-rail-mark">{p.logo}</span>
                {tip}
              </span>
            );
          })}
        </div>
        <span
          className="hs-glassbtn hs-sidebar-rail-market"
          onClick={props.onMarketplace}
          {...market.hover}
        >
          <MarketGlyph size={18} />
          {market.tip}
        </span>
      </div>
    );
  }

  const overKey = drag?.over?.key ?? null;
  const statusOf = (id: string) =>
    props.waiting.has(id)
      ? 'waiting'
      : props.running.has(id)
        ? 'working'
        : props.unread.has(id)
          ? 'unread'
          : 'rest';

  const renderSession = (s: Session, list: string | null, appId: string, order: string[]) => {
    const open = props.selectedSession === s.id;
    const picked = props.selected.size > 1 && props.selected.has(s.id);
    const sMenuOpen = props.menuSession === s.id;
    const ins = drag?.over?.rowId === s.id ? drag.over.ins : undefined;
    const pin = tips(`pin:${s.id}`, s.pinned ? 'Unpin' : 'Pin');
    return (
      <div key={s.id} className="hs-session-slot">
        <div
          className={`hs-sessrow hs-hovbox-ink hs-inkmut hs-session-row${open || picked || sMenuOpen ? ' hs-boxsel' : ''}`}
          data-drop={`row:${s.id}`}
          data-drop-app={appId}
          data-ins={ins}
          data-filed={list ? 'true' : undefined}
          data-dragged={drag?.ids.includes(s.id) ? 'true' : undefined}
          onMouseDown={(e) => pressRow(e, 'session', s.id, appId)}
          onClick={(e) =>
            props.onSessionClick(s.id, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey }, order)
          }
        >
          <span className="hs-session-mark">
            <SessionStatusGlyph state={statusOf(s.id)} />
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
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                props.onPin(s.id, !s.pinned);
              }}
              {...pin.hover}
            >
              <PinGlyph size={15} />
              {pin.tip}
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

  /** A helper of the open family: its status, its title and the helper
   *  mark. It opens like any other session, because it is one. */
  const renderHelper = (s: Session, list: string | null) => {
    const agent = tips(`helper:${s.id}`, s.agentName);
    return (
      <div key={s.id} className="hs-subagent-slot">
        <div
          className={`hs-sessrow hs-hovbox-ink hs-inkmut hs-session-row${props.selectedSession === s.id ? ' hs-boxsel' : ''}`}
          data-child="true"
          data-filed={list ? 'true' : undefined}
          onClick={() => props.onSessionClick(s.id, { shift: false, ctrl: false }, [s.id])}
        >
          <span className="hs-session-mark">
            <SessionStatusGlyph state={statusOf(s.id)} />
          </span>
          <span className="hs-stitle hs-session-label">{s.title}</span>
          <span className="hs-helper-mark" {...agent.hover}>
            <RobotGlyph size={14} />
            {agent.tip}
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
          data-over={over ? 'true' : undefined}
          onClick={() => props.onProjectClick(project.id)}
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
              <span className="hs-sidebar-plus">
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
        {props.apps.length === 0 && (
          <div className="hs-sidebar-empty">
            <span>Install your first app from the Marketplace.</span>
            <Button size="sm" icon={<MarketGlyph size={14} />} onClick={props.onMarketplace}>
              Marketplace
            </Button>
          </div>
        )}
        {props.apps.map((p, i) => {
          const rows = rowsOf(p);
          rowsRef.current.set(p.id, rows);
          const order = sessionOrder(rows);
          const picked = order.filter((id) => props.selected.has(id)).length;
          const open = (props.openLists[p.id] ?? false) && !appDrag;
          const menuOpen = props.menuApp === p.id;
          const over = overKey === `app:${p.id}`;
          const lifted = appDrag?.id === p.id;
          const { start, end, tops, total } = windowOf(p.id, rows);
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
                data-over={over ? 'true' : undefined}
                onMouseDown={(e) => pressRow(e, 'app', p.id, p.id)}
                onClick={() =>
                  p.sessions && props.selectedApp === p.id
                    ? props.onToggleList(p.id)
                    : props.onOpenApp(p.id)
                }
              >
                <span className="hs-sidebar-mark">{p.logo}</span>
                {p.name}
                {p.bypass && (
                  <span className="hs-tipwrap hs-app-bypass">
                    <LevelBypassGlyph size={14} />
                    <Tip title="Bypass all permissions" sub="No sandbox and no checks" />
                  </span>
                )}
                <span className="hs-flex-spacer" />
                <RowAction open={menuOpen} onClick={(e) => props.onAppMenu(p.id, e)}>
                  <DotsGlyph size={16} />
                </RowAction>
                {p.sessions && (
                  <RowAction
                    tight
                    onClick={(e) =>
                      p.projects ? props.onNewChoice(p.id, e) : props.onNewSession(p.id, null)
                    }
                  >
                    <span className="hs-sidebar-plus">
                      <PlusGlyph size={16} />
                    </span>
                  </RowAction>
                )}
              </div>
              {p.sessions && (
                <div className="hs-sess" data-open={open ? 'true' : 'false'}>
                  <div>
                    <div
                      className="hs-session-block"
                      ref={(el) => {
                        if (el) blockRefs.current.set(p.id, el);
                        else blockRefs.current.delete(p.id);
                      }}
                    >
                      {start > 0 && (
                        <div className="hs-sidebar-spacer" style={{ height: tops[start] }} />
                      )}
                      {rows
                        .slice(start, end)
                        .map((row) =>
                          row.kind === 'session'
                            ? renderSession(row.session, row.list, p.id, order)
                            : row.kind === 'helper'
                              ? renderHelper(row.session, row.list)
                              : row.kind === 'project'
                                ? renderProject(row, p.id)
                                : renderNewProject(p.id),
                        )}
                      {end < rows.length && (
                        <div className="hs-sidebar-spacer" style={{ height: total - tops[end]! }} />
                      )}
                      {picked > 1 && renderBar(p, picked)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="hs-sidebar-footer">
        <SidebarAction icon={<MarketGlyph size={18} />} onClick={props.onMarketplace}>
          Marketplace
        </SidebarAction>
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
