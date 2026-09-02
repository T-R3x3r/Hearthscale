/**
 * The sidebar: a flat list of enabled apps (Chat first), each row
 * expanding its session list behind one rounded guide line. Wide 236px ↔
 * rail 60px; the shell root's data-collapsed drives the width transition.
 * Rows never navigate — only sessions do; rail icons navigate directly.
 */
import { useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import type { SessionSummary } from '@hearthscale/contract';
import { DotsGlyph, MarketGlyph, PinGlyph, PlusGlyph, SessionStatusGlyph } from '@hearthscale/ui';

export interface ShellApp {
  id: string;
  name: string;
  logo: ReactNode;
  /** Sessions group under the app; a view-only app navigates directly
   *  instead. */
  hasSessions: boolean;
}

export interface SidebarProps {
  collapsed: boolean;
  apps: ShellApp[];
  sessions: SessionSummary[];
  selectedSession: string | null;
  selectedApp: string | null;
  openLists: Record<string, boolean>;
  menuApp: string | null;
  menuSession: string | null;
  onToggleList: (appId: string) => void;
  onOpenApp: (appId: string) => void;
  onOpenSession: (id: string) => void;
  onNewSession: (appId: string) => void;
  onAppMenu: (appId: string, e: ReactMouseEvent<HTMLElement>) => void;
  onSessionMenu: (id: string, e: ReactMouseEvent<HTMLElement>) => void;
  /** Sessions with a turn running; sessions whose turn finished unseen. */
  running: Set<string>;
  unread: Set<string>;
  /** The session whose title is being edited in place. */
  renaming: string | null;
  onRename: (id: string, title: string) => void;
  onRenameCancel: () => void;
  onPin: (id: string, pinned: boolean) => void;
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

export function Sidebar(props: SidebarProps) {
  const sessionsOf = (appId: string) => props.sessions.filter((s) => s.app === appId);

  // The DOM is the first thing to break at about 5,000 rows, so long
  // session lists render only the window the scroll position shows, with
  // spacers holding the scrollbar honest.
  const ROW = 29;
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
  const windowOf = (appId: string, length: number): { start: number; end: number } => {
    const container = scrollRef.current;
    const block = blockRefs.current.get(appId);
    if (!container || !block || length <= 60) return { start: 0, end: length };
    const offset =
      block.getBoundingClientRect().top - container.getBoundingClientRect().top + scrollY;
    const start = Math.max(0, Math.floor((scrollY - offset) / ROW) - OVERSCAN);
    const end = Math.min(
      length,
      Math.ceil((scrollY + container.clientHeight - offset) / ROW) + OVERSCAN,
    );
    return { start, end };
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
          const list = p.hasSessions ? sessionsOf(p.id) : [];
          const open = props.openLists[p.id] ?? false;
          const menuOpen = props.menuApp === p.id;
          return (
            <div key={p.id} style={{ display: 'contents' }}>
              <div
                className={`hs-plugrow hs-hovbox${menuOpen ? ' hs-boxsel' : ''}`}
                onClick={() => (p.hasSessions ? props.onToggleList(p.id) : props.onOpenApp(p.id))}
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
                {p.hasSessions && (
                  <RowAction tight onClick={() => props.onNewSession(p.id)}>
                    <span style={{ marginRight: -6, display: 'grid', placeItems: 'center' }}>
                      <PlusGlyph size={16} />
                    </span>
                  </RowAction>
                )}
              </div>
              {p.hasSessions && (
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
                        gap: 1,
                        padding: '2px 0 8px 18px',
                      }}
                    >
                      {(() => {
                        const { start, end } = windowOf(p.id, list.length);
                        return (
                          <>
                            {start > 0 && <div style={{ height: start * ROW, flex: 'none' }} />}
                            {list.slice(start, end).map((s) => {
                              const selected = props.selectedSession === s.id;
                              const sMenuOpen = props.menuSession === s.id;
                              return (
                                <div key={s.id} style={{ display: 'flex' }}>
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
                                          props.running.has(s.id)
                                            ? 'working'
                                            : props.unread.has(s.id)
                                              ? 'unread'
                                              : 'rest'
                                        }
                                      />
                                    </span>
                                    {props.renaming === s.id ? (
                                      <input
                                        className="hs-in"
                                        autoFocus
                                        defaultValue={s.title}
                                        onFocus={(e) => e.currentTarget.select()}
                                        onClick={(e) => e.stopPropagation()}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter')
                                            props.onRename(s.id, e.currentTarget.value);
                                          else if (e.key === 'Escape') props.onRenameCancel();
                                        }}
                                        onBlur={(e) =>
                                          e.currentTarget.value.trim()
                                            ? props.onRename(s.id, e.currentTarget.value)
                                            : props.onRenameCancel()
                                        }
                                        style={{
                                          flex: 1,
                                          minWidth: 0,
                                          height: 28,
                                          padding: '0 4px',
                                          fontSize: 12,
                                          color: 'var(--text)',
                                          background: 'transparent',
                                          border: 'none',
                                          outline: 'none',
                                        }}
                                      />
                                    ) : (
                                      <span
                                        className="hs-stitle"
                                        style={{
                                          flex: 1,
                                          padding: '0 4px',
                                          whiteSpace: 'nowrap',
                                          overflow: 'hidden',
                                        }}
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
                            })}
                            {end < list.length && (
                              <div style={{ height: (list.length - end) * ROW, flex: 'none' }} />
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
