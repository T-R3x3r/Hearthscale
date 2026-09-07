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
 * or between two rows.
 */
import {
  useEffect,
  useRef,
  useState,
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
  /** Opens the Marketplace, the settings page the catalogue is browsed on. */
  onMarketplace: () => void;
  /** The app a new project is being named for. */
  creatingProject: string | null;
  onCreateProject: (appId: string, name: string) => void;
  onCreateProjectCancel: () => void;
}

const SESSION_ROW = 29;
const SUBAGENT_ROW = 27;
const PROJECT_ROW = 31;
const BAR_ROW = 28;
const DRAG_ARM_PX = 4;
const SPRING_MS = 600;
const EDGE_SCROLL_PX = 24;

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
      className="hs-rowact hs-hovink hs-inkmut"
      data-open={open ? 'true' : 'false'}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 24,
        height: 26,
        cursor: 'pointer',
        flex: 'none',
        marginLeft: tight ? -8 : undefined,
      }}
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
      className="hs-in"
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
        flex: 1,
        minWidth: 0,
        height: 28,
        padding: '0 4px',
        fontSize: bold ? 'var(--fs-body)' : 'var(--fs-sm)',
        fontWeight: bold ? 'var(--fw-semi)' : undefined,
        color: 'var(--text)',
        background: 'transparent',
        border: 'none',
        outline: 'none',
      }}
    />
  );
}

export function Sidebar(props: SidebarProps) {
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
    row.kind === 'session' ? SESSION_ROW : row.kind === 'subagent' ? SUBAGENT_ROW : PROJECT_ROW;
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
  // the window losing focus, or Escape cancels the gesture.
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pressRef = useRef<{ x: number; y: number; id: string; app: string } | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const rowsRef = useRef(new Map<string, Row[]>());
  const springTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollDir = useRef(0);
  const scrollLoop = useRef<number | null>(null);

  const updateDrag = (next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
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

  const endDrag = (drop: boolean) => {
    const state = dragRef.current;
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
    if (!state) return;
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    propsRef.current.onDragging(false);
    updateDrag(null);
    if (drop && state.over) propsRef.current.onDrop(state.ids, state.over.target);
  };

  const onDragCancel = () => endDrag(false);
  const onDragUp = () => endDrag(true);
  const onDragKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') endDrag(false);
  };

  const onDragMove = (e: MouseEvent) => {
    const press = pressRef.current;
    if (!press) return;
    let state = dragRef.current;
    if (!state) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_ARM_PX) return;
      const p = propsRef.current;
      const order = sessionOrder(rowsRef.current.get(press.app) ?? []);
      const carried = p.selected.has(press.id)
        ? order.filter((id) => p.selected.has(id))
        : [press.id];
      if (!p.selected.has(press.id)) p.onSelectRow(press.id);
      const title = p.sessions.find((s) => s.id === press.id)?.title ?? '';
      state = {
        app: press.app,
        ids: carried,
        label: carried.length > 1 ? `${carried.length} sessions` : title,
        x: e.clientX,
        y: e.clientY,
        over: null,
      };
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';
      p.onDragging(true);
      const tick = () => {
        const container = scrollRef.current;
        if (container && scrollDir.current) container.scrollTop += scrollDir.current * 6;
        scrollLoop.current = requestAnimationFrame(tick);
      };
      scrollLoop.current = requestAnimationFrame(tick);
    }
    const over = targetAt(e.clientX, e.clientY, state);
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
    const container = scrollRef.current;
    if (container) {
      const rect = container.getBoundingClientRect();
      scrollDir.current =
        e.clientY < rect.top + EDGE_SCROLL_PX
          ? -1
          : e.clientY > rect.bottom - EDGE_SCROLL_PX
            ? 1
            : 0;
    }
    updateDrag({ ...state, x: e.clientX, y: e.clientY, over });
  };

  const pressRow = (e: ReactMouseEvent<HTMLElement>, id: string, app: string) => {
    if (e.button !== 0 || props.renaming === id) return;
    pressRef.current = { x: e.clientX, y: e.clientY, id, app };
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragUp);
    document.addEventListener('keydown', onDragKey);
    document.documentElement.addEventListener('mouseleave', onDragCancel);
    window.addEventListener('blur', onDragCancel);
  };

  useEffect(() => () => endDrag(false), []);

  if (props.collapsed) {
    return (
      <div
        style={{
          width: 60,
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '6px 0 12px',
        }}
      >
        <div
          className="hs-scroll"
          style={{
            flex: 1,
            minHeight: 0,
            alignSelf: 'stretch',
            overflow: 'hidden auto',
            scrollbarGutter: 'stable both-edges',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 2,
            paddingBottom: 64,
            WebkitMaskImage:
              'linear-gradient(180deg,#000 calc(100% - 64px),transparent calc(100% - 12px))',
            maskImage:
              'linear-gradient(180deg,#000 calc(100% - 64px),transparent calc(100% - 12px))',
          }}
        >
          {props.apps.map((p) => {
            const active = props.selectedApp === p.id;
            return (
              <span
                key={p.id}
                title={p.name}
                onClick={() => props.onOpenApp(p.id)}
                className={active ? 'hs-boxact' : 'hs-hovbox'}
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 38,
                  height: 29,
                  borderRadius: 'var(--r-row)',
                  color: 'var(--text)',
                  cursor: active ? undefined : 'pointer',
                  flex: 'none',
                }}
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
          title="Plugin Marketplace"
          className="hs-glassbtn"
          onClick={props.onMarketplace}
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 44,
            height: 40,
            color: 'var(--text)',
            marginTop: 4,
            flex: 'none',
            cursor: 'pointer',
          }}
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
      <div key={s.id} style={{ display: 'flex', height: SESSION_ROW, alignItems: 'flex-start' }}>
        <div
          className={`hs-sessrow hs-hovbox-ink hs-inkmut${open || picked || sMenuOpen ? ' hs-boxsel' : ''}`}
          data-drop={`row:${s.id}`}
          data-drop-app={appId}
          data-ins={ins}
          onMouseDown={(e) => pressRow(e, s.id, appId)}
          onClick={(e) =>
            props.onSessionClick(s.id, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey }, order)
          }
          style={{
            position: 'relative',
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            fontSize: 'var(--fs-sm)',
            cursor: 'pointer',
            userSelect: 'none',
            minWidth: 0,
            gap: 2,
            marginLeft: list ? 14 : 0,
            opacity: dragged ? 0.45 : undefined,
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 20,
              height: 28,
              marginLeft: 4,
              flex: 'none',
            }}
          >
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
            <span
              className="hs-stitle"
              style={{ flex: 1, padding: '0 4px', whiteSpace: 'nowrap', overflow: 'hidden' }}
            >
              {s.title}
            </span>
          )}
          {s.pinned && props.renaming !== s.id && (
            <span
              className="hs-pinned"
              style={{
                position: 'absolute',
                right: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                display: 'grid',
                color: 'var(--dim)',
              }}
            >
              <PinGlyph size={12} />
            </span>
          )}
          <span
            className="hs-rowact"
            data-open={sMenuOpen ? 'true' : 'false'}
            style={{
              position: 'absolute',
              right: 4,
              top: '50%',
              transform: 'translateY(-50%)',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <span
              className={`hs-hovink ${s.pinned ? 'hs-inktext' : 'hs-inkmut'}`}
              title={s.pinned ? 'Unpin' : 'Pin'}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                props.onPin(s.id, !s.pinned);
              }}
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 24,
                height: 26,
                cursor: 'pointer',
                flex: 'none',
              }}
            >
              <PinGlyph size={15} />
            </span>
            <span
              className="hs-hovink hs-inkmut"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                props.onSessionMenu(s.id, e);
              }}
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 24,
                height: 26,
                cursor: 'pointer',
                flex: 'none',
                marginLeft: -8,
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
      <div key={s.id} style={{ display: 'flex', height: SUBAGENT_ROW, alignItems: 'flex-start' }}>
        <div
          className={`hs-sessrow hs-hovbox-ink hs-inkmut${open ? ' hs-boxsel' : ''}`}
          onClick={() => props.onSessionClick(s.id, { shift: false, ctrl: false }, [s.id])}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            fontSize: 'var(--fs-sm)',
            cursor: 'pointer',
            userSelect: 'none',
            minWidth: 0,
            gap: 2,
            marginLeft: (list ? 14 : 0) + 16,
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 20,
              height: 26,
              marginLeft: 4,
              flex: 'none',
            }}
          >
            <SessionStatusGlyph
              state={
                props.running.has(s.id) ? 'working' : props.unread.has(s.id) ? 'unread' : 'rest'
              }
            />
          </span>
          <span
            className="hs-stitle"
            style={{ flex: 1, padding: '0 4px', whiteSpace: 'nowrap', overflow: 'hidden' }}
          >
            {s.title}
          </span>
          <span
            title={s.app}
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 16,
              height: 16,
              marginRight: 8,
              flex: 'none',
              color: 'var(--mut)',
            }}
          >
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
      <div
        key={project.id}
        style={{ display: 'flex', height: PROJECT_ROW, alignItems: 'flex-start' }}
      >
        <div
          className={`hs-projrow hs-hovbox-ink hs-inkmut${pMenuOpen || over ? ' hs-boxsel' : ''}`}
          data-drop={`project:${project.id}`}
          data-drop-app={appId}
          onClick={() => props.onToggleProject(project.id)}
          style={{
            position: 'relative',
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            fontSize: 'var(--fs-body)',
            fontWeight: 'var(--fw-semi)',
            cursor: 'pointer',
            userSelect: 'none',
            minWidth: 0,
            ...(over ? dropOutline : {}),
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 20,
              height: 30,
              marginLeft: 4,
              flex: 'none',
            }}
          >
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
            <span
              className="hs-stitle"
              style={{ flex: 1, padding: '0 4px', whiteSpace: 'nowrap', overflow: 'hidden' }}
            >
              {project.name}
              {!open && count > 0 && (
                <span style={{ fontWeight: 400, color: 'var(--dim)', marginLeft: 6 }}>{count}</span>
              )}
            </span>
          )}
          <span
            className="hs-rowact"
            data-open={pMenuOpen ? 'true' : 'false'}
            style={{
              position: 'absolute',
              right: 4,
              top: '50%',
              transform: 'translateY(-50%)',
              display: 'flex',
              alignItems: 'center',
            }}
          >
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
    <div
      key="new-project"
      style={{ display: 'flex', height: PROJECT_ROW, alignItems: 'flex-start' }}
    >
      <div
        className="hs-projrow"
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 20,
            height: 30,
            marginLeft: 4,
            flex: 'none',
            color: 'var(--mut)',
          }}
        >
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
        className={`hs-hovink ${danger ? 'hs-inkbad' : 'hs-inkmut'}`}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        style={{
          padding: '0 4px',
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        {label}
      </span>
    );
    return (
      <div
        key="bar"
        style={{
          display: 'flex',
          alignItems: 'center',
          height: BAR_ROW,
          marginTop: 2,
          padding: '0 0 0 4px',
          fontSize: 'var(--fs-cap)',
          color: 'var(--mut)',
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ flex: 1, fontWeight: 'var(--fw-semi)' }}>{count} selected</span>
        {app.projects && action('Move to', (e) => props.onSelectionMove(app.id, e))}
        {action('Archive', () => props.onSelectionArchive())}
        {action('Delete', () => props.onSelectionDelete(), true)}
      </div>
    );
  };

  return (
    <div
      style={{
        width: 236,
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        padding: '6px 0 12px 10px',
      }}
    >
      <div
        ref={scrollRef}
        onScroll={onListScroll}
        className="hs-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          paddingRight: 4,
          paddingBottom: 76,
          WebkitMaskImage:
            'linear-gradient(180deg,#000 calc(100% - 76px),transparent calc(100% - 14px))',
          maskImage: 'linear-gradient(180deg,#000 calc(100% - 76px),transparent calc(100% - 14px))',
        }}
      >
        {props.apps.map((p) => {
          const listed = p.sessions === 'many';
          const rows = rowsOf(p);
          rowsRef.current.set(p.id, rows);
          const order = sessionOrder(rows);
          const picked = order.filter((id) => props.selected.has(id)).length;
          const open = props.openLists[p.id] ?? false;
          const menuOpen = props.menuApp === p.id;
          const over = overKey === `app:${p.id}`;
          return (
            <div key={p.id} style={{ display: 'contents' }}>
              <div
                className={`hs-plugrow hs-hovbox hs-inktext${menuOpen || over ? ' hs-boxsel' : ''}`}
                data-drop={`app:${p.id}`}
                data-drop-app={p.id}
                onClick={() => (listed ? props.onToggleList(p.id) : props.onOpenApp(p.id))}
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 'var(--fs-body)',
                  fontWeight: 'var(--fw-semi)',
                  cursor: 'pointer',
                  userSelect: 'none',
                  flex: 'none',
                  ...(over ? dropOutline : {}),
                }}
              >
                <span
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 20,
                    height: 20,
                    marginRight: -4,
                    transform: 'translateY(-1px)',
                    color: 'var(--text)',
                  }}
                >
                  {p.logo}
                </span>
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
                      ref={(el) => {
                        if (el) blockRefs.current.set(p.id, el);
                        else blockRefs.current.delete(p.id);
                      }}
                      style={{
                        position: 'relative',
                        display: 'flex',
                        flexDirection: 'column',
                        padding: '0 0 8px 6px',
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
      <div
        style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 2, paddingRight: 4 }}
      >
        <div
          className="hs-glassbtn"
          onClick={props.onMarketplace}
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            height: 40,
            padding: '0 10px',
            fontSize: 'var(--fs-body)',
            fontWeight: 'var(--fw-semi)',
            color: 'var(--text)',
            userSelect: 'none',
            marginTop: 2,
            cursor: 'pointer',
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 20,
              height: 20,
              marginRight: -4,
            }}
          >
            <MarketGlyph size={18} />
          </span>
          Plugin Marketplace
        </div>
      </div>
      {drag && (
        <div
          style={{
            position: 'fixed',
            left: drag.x + 12,
            top: drag.y + 12,
            zIndex: 90,
            pointerEvents: 'none',
            maxWidth: 220,
            padding: '5px 10px',
            borderRadius: 'var(--r-row)',
            background: 'var(--tipbg)',
            border: 'var(--bw) solid var(--tipline)',
            boxShadow: 'var(--shadow-drag)',
            fontSize: 'var(--fs-sm)',
            fontWeight: 'var(--fw-semi)',
            color: 'var(--text)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {drag.label}
        </div>
      )}
    </div>
  );
}
