/**
 * The sidebar: the enabled apps, each opening its projects and sessions
 * behind the app row. A project is a folder that holds sessions; loose
 * sessions follow the projects. Wide 236px ↔ rail 60px; the shell root's
 * data-collapsed drives the width transition. App rows never navigate —
 * sessions do; rail icons navigate directly.
 */
import { useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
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

export interface SidebarProps {
  collapsed: boolean;
  apps: ShellApp[];
  sessions: SessionSummary[];
  projects: ProjectRecord[];
  selectedSession: string | null;
  selectedApp: string | null;
  openLists: Record<string, boolean>;
  openProjects: Record<string, boolean>;
  menuApp: string | null;
  menuSession: string | null;
  menuProject: string | null;
  onToggleList: (appId: string) => void;
  onToggleProject: (id: string) => void;
  onOpenApp: (appId: string) => void;
  onOpenSession: (id: string) => void;
  onNewSession: (appId: string, project: string | null) => void;
  /** The app row's `+` for an app with projects: opens the choice. */
  onAppPlus: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onAppMenu: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onSessionMenu: (id: string, e: ReactMouseEvent<HTMLElement>) => void;
  onProjectMenu: (id: string, e: ReactMouseEvent<HTMLElement>) => void;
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
  /** The app a new project is being named for. */
  creatingProject: string | null;
  onCreateProject: (appId: string, name: string) => void;
  onCreateProjectCancel: () => void;
}

const SESSION_ROW = 29;
const PROJECT_ROW = 31;

type Row =
  | { kind: 'new-project'; app: string }
  | { kind: 'project'; project: ProjectRecord; open: boolean; count: number }
  | { kind: 'session'; session: SessionSummary; inProject: boolean };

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
      className="hs-rowact hs-hovink"
      data-open={open ? 'true' : 'false'}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 24,
        height: 26,
        color: 'var(--mut)',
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
        fontSize: bold ? 12.5 : 12,
        fontWeight: bold ? 600 : undefined,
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
    const sessions = props.sessions.filter((s) => s.app === app.id);
    if (app.projects) {
      for (const project of props.projects.filter((p) => p.app === app.id).sort(byRank)) {
        const members = sessions.filter((s) => s.project === project.id).sort(byRank);
        const open = props.openProjects[project.id] ?? false;
        rows.push({ kind: 'project', project, open, count: members.length });
        if (open)
          for (const session of members) rows.push({ kind: 'session', session, inProject: true });
      }
    }
    for (const session of sessions.filter((s) => !s.project).sort(byRank)) {
      rows.push({ kind: 'session', session, inProject: false });
    }
    return rows;
  };
  const heightOf = (row: Row) => (row.kind === 'session' ? SESSION_ROW : PROJECT_ROW);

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
            gap: 4,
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
                  height: 34,
                  borderRadius: 8,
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
          title="Plugin Marketplace (coming soon)"
          className="hs-glassbtn"
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 44,
            height: 40,
            borderRadius: 8,
            color: 'var(--text)',
            marginTop: 4,
            flex: 'none',
          }}
        >
          <MarketGlyph size={18} />
        </span>
      </div>
    );
  }

  const renderSession = (s: SessionSummary, inProject: boolean) => {
    const selected = props.selectedSession === s.id;
    const sMenuOpen = props.menuSession === s.id;
    return (
      <div key={s.id} style={{ display: 'flex', height: SESSION_ROW, alignItems: 'flex-start' }}>
        <div
          className={`hs-sessrow hs-hovbox-ink${selected || sMenuOpen ? ' hs-boxsel' : ''}`}
          onClick={() => props.onOpenSession(s.id)}
          style={{
            position: 'relative',
            flex: 1,
            height: 28,
            display: 'flex',
            alignItems: 'center',
            borderRadius: 6,
            fontSize: 12,
            color: 'var(--mut)',
            cursor: 'pointer',
            userSelect: 'none',
            minWidth: 0,
            marginLeft: inProject ? 14 : 0,
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 16,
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
              className="hs-hovink"
              title={s.pinned ? 'Unpin' : 'Pin'}
              onClick={(e) => {
                e.stopPropagation();
                props.onPin(s.id, !s.pinned);
              }}
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 24,
                height: 26,
                color: s.pinned ? 'var(--text)' : 'var(--mut)',
                cursor: 'pointer',
                flex: 'none',
              }}
            >
              <PinGlyph size={15} />
            </span>
            <span
              className="hs-hovink"
              onClick={(e) => {
                e.stopPropagation();
                props.onSessionMenu(s.id, e);
              }}
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 24,
                height: 26,
                color: 'var(--mut)',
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

  const renderProject = (row: Extract<Row, { kind: 'project' }>, appId: string) => {
    const { project, open, count } = row;
    const pMenuOpen = props.menuProject === project.id;
    return (
      <div
        key={project.id}
        style={{ display: 'flex', height: PROJECT_ROW, alignItems: 'flex-start' }}
      >
        <div
          className={`hs-projrow hs-hovbox-ink${pMenuOpen ? ' hs-boxsel' : ''}`}
          onClick={() => props.onToggleProject(project.id)}
          style={{
            position: 'relative',
            flex: 1,
            height: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            borderRadius: 6,
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--mut)',
            cursor: 'pointer',
            userSelect: 'none',
            minWidth: 0,
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 16,
              height: 30,
              marginLeft: 4,
              flex: 'none',
            }}
          >
            <ProjectGlyph open={open} size={16} />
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
              style={{ flex: 1, padding: '0 2px', whiteSpace: 'nowrap', overflow: 'hidden' }}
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
          height: 30,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          borderRadius: 6,
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 16,
            height: 30,
            marginLeft: 4,
            flex: 'none',
            color: 'var(--mut)',
          }}
        >
          <ProjectGlyph open={false} size={16} />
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
          const open = props.openLists[p.id] ?? false;
          const menuOpen = props.menuApp === p.id;
          return (
            <div key={p.id} style={{ display: 'contents' }}>
              <div
                className={`hs-plugrow hs-hovbox${menuOpen ? ' hs-boxsel' : ''}`}
                onClick={() => (listed ? props.onToggleList(p.id) : props.onOpenApp(p.id))}
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  height: 34,
                  padding: '0 10px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--text)',
                  cursor: 'pointer',
                  userSelect: 'none',
                  flex: 'none',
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
                        padding: '2px 0 8px 18px',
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
                                  ? renderSession(row.session, row.inProject)
                                  : row.kind === 'project'
                                    ? renderProject(row, p.id)
                                    : renderNewProject(row.app),
                              )}
                            {end < rows.length && (
                              <div style={{ height: total - tops[end], flex: 'none' }} />
                            )}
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
          title="Coming soon"
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            height: 40,
            padding: '0 10px',
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--text)',
            userSelect: 'none',
            marginTop: 2,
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
    </div>
  );
}
