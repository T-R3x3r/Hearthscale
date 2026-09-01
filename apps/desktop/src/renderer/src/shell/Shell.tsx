/**
 * The shell: one continuous frosted-glass sheet (grab bar + sidebar) over
 * the color-blob layer, with the solid inner window floating on it. Owns
 * the app-level state — plugins, sessions, selection, menus, per-session
 * memory — and the one session-event subscription every part feeds from.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import type { ModelInfo, TierBundle } from '@hearthscale/contract';
import { LOOPBACK_PORT } from '@hearthscale/contract';
import type { Ask, PlatformEvent, PluginEntry, SessionSummary } from '@hearthscale/contract';
import {
  anchorFrom,
  ArchiveGlyph,
  AttachPlusGlyph,
  ChevronDownGlyph,
  CloudGlyph,
  GearGlyph,
  LaptopGlyph,
  Mark,
  MDivider,
  MenuSurface,
  MItem,
  MSection,
  PanelClosedGlyph,
  PanelOpenGlyph,
  PencilGlyph,
  PinGlyph,
  PlugGlyph,
  SideNarrowGlyph,
  SideWideGlyph,
  Tip,
  TrashGlyph,
  type MenuAnchor,
} from '@hearthscale/ui';
import {
  answerAsk,
  createSession,
  deleteSession,
  getSession,
  listPlugins,
  listSessions,
  subscribeEvents,
} from '../api.ts';
import { useViews } from '../workspace.tsx';
import { ChatView } from './ChatView.tsx';
import { PANEL_DEFAULT, RightPanel, newTabId, type PanelState } from './RightPanel.tsx';
import { Sidebar, type ShellPlugin } from './Sidebar.tsx';
import { TitleBar } from './TitleBar.tsx';
import { SettingsModal } from './SettingsModal.tsx';

const GRAIN =
  'url(data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%27140%27%20height=%27140%27%3E%3Cfilter%20id=%27n%27%3E%3CfeTurbulence%20type=%27fractalNoise%27%20baseFrequency=%270.85%27%20numOctaves=%272%27%20stitchTiles=%27stitch%27/%3E%3C/filter%3E%3Crect%20width=%27100%25%27%20height=%27100%25%27%20filter=%27url%28%23n%29%27/%3E%3C/svg%3E)';

interface SessionMemory {
  draft?: string;
  /** Files handed to the next message as context, by absolute path. */
  attached?: string[];
  model?: string;
  panel?: PanelState;
}

export function Shell() {
  const [plugins, setPlugins] = useState<PluginEntry[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [bundle, setBundle] = useState<TierBundle | null>(null);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('shell:collapsed') === 'true',
  );
  const [openLists, setOpenLists] = useState<Record<string, boolean>>({ chat: true });
  const [selPlugin, setSelPlugin] = useState('chat');
  const [selSession, setSelSession] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  const [menuSession, setMenuSession] = useState<string | null>(null);
  const [menuPlugin, setMenuPlugin] = useState<string | null>(null);
  const [menuFile, setMenuFile] = useState<string | null>(null);
  const [memory, setMemory] = useState<Record<string, SessionMemory>>({});
  const [globalAsk, setGlobalAsk] = useState<Ask | null>(null);
  const [ctxPct, setCtxPct] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPage, setSettingsPage] = useState<string | undefined>();
  const [rdrag, setRdrag] = useState(false);
  const [vswitch, setVswitch] = useState(false);

  const views = useViews();
  const menuTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const listeners = useRef(new Set<(event: PlatformEvent) => void>());

  const refreshSessions = useCallback(async () => {
    const list = await listSessions();
    setSessions(list);
    return list;
  }, []);

  // One subscription for the window's lifetime; the chat view listens
  // through the fan-out. Session rows update from the stream's own
  // events — the refetch-everything-after-every-turn loop is gone, and a
  // reconnect refetches once, then resumes at the last durable seq.
  // Asks with no session — the files panel confirming a protected read —
  // float over the shell instead of a transcript.
  useEffect(() => {
    return subscribeEvents({
      onEvent: (event) => {
        for (const listener of listeners.current) listener(event);
        if (event.type === 'session/created' || event.type === 'session/updated') {
          void getSession(event.sessionId)
            .then((summary) =>
              setSessions((rows) => {
                const rest = rows.filter((r) => r.id !== summary.id);
                return [summary, ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
              }),
            )
            .catch(() => {});
        }
        if (event.type === 'session/deleted') {
          setSessions((rows) => rows.filter((r) => r.id !== event.sessionId));
        }
        if (event.type === 'ask/opened' && !event.ask.sessionId) setGlobalAsk(event.ask);
        if (event.type === 'ask/closed') {
          setGlobalAsk((current) => (current && current.id === event.askId ? null : current));
        }
      },
      onReconnect: () => {
        void refreshSessions();
        for (const listener of listeners.current) listener({ type: 'resync' });
      },
    });
  }, [refreshSessions]);

  const subscribeTurn = useCallback((fn: (event: PlatformEvent) => void) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);

  // Boot: sessions, the plugin catalog, and the model bundle. Brief
  // retries cover the harness server still binding.
  useEffect(() => {
    void (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const list = await refreshSessions();
          setPlugins(await listPlugins());
          const chatSessions = list.filter((s) => s.app === 'chat');
          if (chatSessions.length) setSelSession(chatSessions[0].id);
          break;
        } catch {
          if (attempt >= 4) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      try {
        const res = await fetch(`http://127.0.0.1:${LOOPBACK_PORT}/control/bundle`);
        if (res.ok) setBundle((await res.json()) as TierBundle);
      } catch {
        // The inference client's absence surfaces on the first turn.
      }
    })();
  }, [refreshSessions]);

  useEffect(() => {
    localStorage.setItem('shell:collapsed', String(collapsed));
  }, [collapsed]);

  // The session switch is a clean cut for the panel too: suppress its
  // width and mount animations for one frame around the change.
  useEffect(() => {
    setVswitch(true);
    const t = setTimeout(() => setVswitch(false), 80);
    return () => clearTimeout(t);
  }, [selSession]);

  const shellPlugins: ShellPlugin[] = useMemo(() => {
    const fromCatalog = plugins
      .filter((p) => p.enabled)
      .map((p) => {
        const view = views.find((v) => v.id === p.manifest.id);
        return {
          id: p.manifest.id,
          name: p.manifest.name,
          logo: view?.icon ?? <PlugGlyph size={18} />,
          hasSessions: p.hasHarness,
        };
      });
    return [
      { id: 'chat', name: 'Chat', logo: <Mark width={18} height={14} />, hasSessions: true },
      ...fromCatalog,
    ];
  }, [plugins, views]);

  const closeMenus = useCallback(() => {
    setMenu((m) => {
      if (!m || m.closing) return m;
      clearTimeout(menuTimer.current);
      menuTimer.current = setTimeout(() => {
        setMenu(null);
        setMenuSession(null);
        setMenuPlugin(null);
        setMenuFile(null);
      }, 140);
      return { ...m, closing: true };
    });
  }, []);

  const openMenu = (key: string, e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation();
    clearTimeout(menuTimer.current);
    if (menu?.key === key && !menu.closing) {
      closeMenus();
      return;
    }
    setMenu(anchorFrom(key, e));
  };

  const session = sessions.find((s) => s.id === selSession) ?? null;
  const memKey = selSession ?? `new:${selPlugin}`;
  const mem = memory[memKey] ?? {};
  const patchMem = (patch: SessionMemory) =>
    setMemory((m) => ({ ...m, [memKey]: { ...(m[memKey] ?? {}), ...patch } }));

  const attachFile = (path: string) =>
    setMemory((m) => {
      const cur = m[memKey] ?? {};
      const attached = cur.attached ?? [];
      if (attached.includes(path)) return m;
      return { ...m, [memKey]: { ...cur, attached: [...attached, path] } };
    });

  const panel = mem.panel ?? PANEL_DEFAULT;
  const patchPanel = (patch: Partial<PanelState>) =>
    setMemory((m) => {
      const cur = m[memKey] ?? {};
      return { ...m, [memKey]: { ...cur, panel: { ...(cur.panel ?? PANEL_DEFAULT), ...patch } } };
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.shiftKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        setCollapsed((c) => !c);
      } else if (key === '.') {
        e.preventDefault();
        patchPanel({ open: !panel.open });
      } else if (key === 't') {
        e.preventDefault();
        const id = newTabId();
        patchPanel({
          open: true,
          tabs: [...panel.tabs, { id, kind: 'browser', title: 'New tab' }],
          active: id,
        });
      } else if (key === 'p') {
        e.preventDefault();
        const id = newTabId();
        patchPanel({
          open: true,
          tabs: [...panel.tabs, { id, kind: 'files', title: 'Files' }],
          active: id,
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const localModels = useMemo(
    () => (bundle?.models ?? []).filter((m) => m.role === 'chat' && !m.location),
    [bundle],
  );
  const cloudModels = useMemo(
    () => (bundle?.models ?? []).filter((m) => m.location === 'cloud'),
    [bundle],
  );
  const defaultModel = localModels[0];
  const modelId = mem.model ?? session?.model ?? defaultModel?.id;
  const modelInfo: ModelInfo | undefined = [...localModels, ...cloudModels].find(
    (m) => m.id === modelId,
  );
  const modelIsCloud = modelInfo?.location === 'cloud';
  const contextTokens = (modelInfo?.contextLength || defaultModel?.contextLength) ?? 16384;

  const activeView = views.find((v) => v.id === selPlugin);
  const showChat = !activeView || selPlugin === 'chat';
  const shellPlugin = shellPlugins.find((p) => p.id === selPlugin);
  const pluginName = shellPlugin?.name ?? selPlugin;
  const pluginLogo = shellPlugin?.logo;
  const pluginHasSessions = shellPlugin?.hasSessions ?? false;

  const openSession = (id: string) => {
    const s = sessions.find((x) => x.id === id);
    setSelSession(id);
    if (s) setSelPlugin(s.app);
  };

  const openPlugin = (pluginId: string) => {
    setSelPlugin(pluginId);
    const list = sessions.filter((s) => s.app === pluginId);
    setSelSession(list.length ? list[0].id : null);
  };

  // Starting a session is an intent, not a record: nothing is written
  // until the first message, so an abandoned one leaves no trace.
  const newSession = (pluginId: string) => {
    setSelPlugin(pluginId);
    setSelSession(null);
    setOpenLists((m) => ({ ...m, [pluginId]: true }));
  };

  const ensureSession = async () => {
    if (selSession) return selSession;
    const s = await createSession(selPlugin);
    await refreshSessions();
    // What the unsaved screen carried — model, panel — is
    // the new session's, so the send that creates it changes nothing.
    setMemory((m) => ({ ...m, [s.id]: { ...(m[`new:${selPlugin}`] ?? {}), draft: '' } }));
    setSelSession(s.id);
    return s.id;
  };

  const removeSession = async (id: string) => {
    await deleteSession(id);
    const list = await refreshSessions();
    if (selSession === id) {
      const remaining = list.filter((s) => s.app === selPlugin);
      setSelSession(remaining.length ? remaining[0].id : null);
    }
  };

  const ViewBody = activeView?.component;

  return (
    <div
      className="hs-shell"
      data-collapsed={collapsed ? 'true' : 'false'}
      data-rdrag={rdrag ? 'true' : 'false'}
      data-vswitch={vswitch ? 'true' : 'false'}
      onClick={closeMenus}
      style={{
        position: 'relative',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--fadeL)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--glass)',
          backdropFilter: 'blur(36px) saturate(1.45)',
          WebkitBackdropFilter: 'blur(36px) saturate(1.45)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'var(--gloss)',
          boxShadow: 'inset 0 1px 0 var(--glossline)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 90,
          opacity: 'var(--grain)' as unknown as number,
          backgroundImage: GRAIN,
          backgroundSize: '140px 140px',
        }}
      />

      <TitleBar onSettings={() => setSettingsOpen(true)} />

      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex' }}>
        <div
          className="hs-side"
          style={{ flex: 'none', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        >
          <Sidebar
            collapsed={collapsed}
            plugins={shellPlugins}
            sessions={sessions}
            selectedSession={selSession}
            selectedPlugin={selPlugin}
            openLists={openLists}
            menuPlugin={menuPlugin}
            menuSession={menuSession}
            onToggleList={(id) => setOpenLists((m) => ({ ...m, [id]: !(m[id] ?? false) }))}
            onOpenPlugin={openPlugin}
            onOpenSession={openSession}
            onNewSession={newSession}
            onPluginMenu={(id, e) => {
              setMenuPlugin(id);
              openMenu('plugin', e);
            }}
            onSessionMenu={(id, e) => {
              setMenuSession(id);
              openMenu('session', e);
            }}
          />
        </div>

        <div style={{ position: 'relative', flex: 1, minWidth: 0, padding: '0 6px 6px 4px' }}>
          <div
            style={{
              position: 'relative',
              height: '100%',
              borderRadius: 12,
              background: 'var(--win)',
              border: '1px solid var(--winb)',
              boxShadow: 'var(--wshadow)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                position: 'relative',
                zIndex: 20,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                height: 46,
                flex: 'none',
                padding: '0 12px 0 8px',
                borderBottom: '1px solid var(--line)',
              }}
            >
              <span
                className="hs-tipwrap hs-hovmut"
                onClick={() => setCollapsed((c) => !c)}
                style={{
                  position: 'relative',
                  display: 'grid',
                  placeItems: 'center',
                  width: 30,
                  height: 30,
                  borderRadius: 6,
                  color: 'var(--dim)',
                  cursor: 'pointer',
                }}
              >
                {collapsed ? <SideNarrowGlyph size={16} /> : <SideWideGlyph size={16} />}
                <Tip style={{ top: 34, left: 0 }} title="Toggle sidebar" chip="Ctrl+B" />
              </span>

              <span
                className={pluginHasSessions ? 'hs-tipwrap hs-hovbox' : undefined}
                onClick={pluginHasSessions ? () => newSession(selPlugin) : undefined}
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 30,
                  margin: '0 -6px',
                  padding: '0 6px',
                  borderRadius: 6,
                  cursor: pluginHasSessions ? 'pointer' : undefined,
                  userSelect: 'none',
                }}
              >
                <span
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 22,
                    height: 22,
                    transform: 'translateY(-1px)',
                    color: 'var(--text)',
                  }}
                >
                  {pluginLogo}
                </span>
                <span
                  style={{
                    fontSize: 15.5,
                    fontWeight: 620,
                    color: 'var(--mut)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {pluginName}
                </span>
                {pluginHasSessions && <Tip style={{ top: 34, left: 0 }} title="New session" />}
              </span>
              {session && (
                <>
                  <span
                    style={{
                      fontSize: 18.5,
                      fontWeight: 620,
                      color: 'var(--dim)',
                      transform: 'scaleY(1.12)',
                    }}
                  >
                    /
                  </span>
                  <span
                    style={{
                      fontSize: 15.5,
                      fontWeight: 620,
                      color: 'var(--text)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      minWidth: 0,
                    }}
                  >
                    {session.title}
                  </span>
                </>
              )}

              <span style={{ flex: 1 }} />
              {showChat && modelInfo && (
                <span
                  className={`hs-tipwrap hs-hovbox${menu?.key === 'model' ? ' hs-boxsel' : ''}`}
                  onClick={(e) => openMenu('model', e)}
                  style={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 26,
                    padding: '0 8px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  {modelIsCloud ? (
                    <CloudGlyph size={16} style={{ color: 'var(--mut)' }} />
                  ) : (
                    <LaptopGlyph size={16} style={{ color: 'var(--mut)' }} />
                  )}
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      letterSpacing: '0.1em',
                      color: 'var(--mut)',
                      textTransform: 'uppercase',
                    }}
                  >
                    {modelInfo.name}
                  </span>
                  <ChevronDownGlyph size={11} style={{ color: 'var(--dim)' }} />
                  {menu?.key !== 'model' && (
                    <Tip
                      style={{ top: 32, right: 0 }}
                      title={modelIsCloud ? 'Runs in the cloud' : 'Runs locally'}
                      sub={
                        modelIsCloud
                          ? `via ${modelId?.split(':')[1]?.split('/')[0] ?? 'provider'}`
                          : 'on this computer'
                      }
                    />
                  )}
                </span>
              )}
              {showChat && (
                <span
                  className="hs-tipwrap hs-hovmut"
                  onClick={() => patchPanel({ open: !panel.open })}
                  style={{
                    position: 'relative',
                    display: 'grid',
                    placeItems: 'center',
                    width: 30,
                    height: 30,
                    borderRadius: 6,
                    color: 'var(--dim)',
                    cursor: 'pointer',
                  }}
                >
                  {panel.open ? <PanelOpenGlyph size={16} /> : <PanelClosedGlyph size={16} />}
                  <Tip style={{ top: 34, right: 0 }} title="Toggle panel" chip="Ctrl+." />
                </span>
              )}
            </div>

            <div
              className="hs-crow"
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                overflow: 'hidden',
                display: 'flex',
              }}
            >
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                {showChat ? (
                  <ChatView
                    sessionId={selSession}
                    draft={mem.draft ?? ''}
                    onDraftChange={(text) => patchMem({ draft: text })}
                    attached={mem.attached ?? []}
                    onAttachedChange={(paths) => patchMem({ attached: paths })}
                    ensureSession={ensureSession}
                    refreshSessions={refreshSessions}
                    subscribeTurn={subscribeTurn}
                    model={mem.model ?? session?.model}
                    contextTokens={contextTokens}
                    onCtxClick={(e) => openMenu('ctx', e)}
                    ctxMenuOpen={menu?.key === 'ctx'}
                    onContextPct={setCtxPct}
                  />
                ) : (
                  ViewBody && (
                    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden auto' }}>
                      <ViewBody />
                    </div>
                  )
                )}
              </div>
              {showChat && (
                <RightPanel
                  state={panel}
                  onChange={patchPanel}
                  onResizing={setRdrag}
                  onAttach={attachFile}
                  onFileMenu={(path, e) => {
                    setMenuFile(path);
                    openMenu('file', e);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {menu?.key === 'plugin' && menuPlugin && (
        <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={180}>
          <MItem
            icon={<GearGlyph size={14} />}
            label="Plugin settings"
            onClick={() => {
              setSettingsPage(`p-${menuPlugin}`);
              setSettingsOpen(true);
              closeMenus();
            }}
          />
          <MDivider />
          <MItem
            danger
            icon={<TrashGlyph size={14} />}
            label="Remove plugin"
            onClick={closeMenus}
          />
        </MenuSurface>
      )}

      {menu?.key === 'file' && menuFile && (
        <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
          <MItem
            icon={<AttachPlusGlyph size={14} />}
            label="Add to chat"
            onClick={() => {
              attachFile(menuFile);
              closeMenus();
            }}
          />
        </MenuSurface>
      )}

      {menu?.key === 'session' && menuSession && (
        <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={170}>
          <MItem icon={<PencilGlyph size={14} />} label="Rename" onClick={closeMenus} />
          <MItem icon={<ArchiveGlyph size={14} />} label="Archive" onClick={closeMenus} />
          <MItem icon={<PinGlyph size={14} />} label="Pin" onClick={closeMenus} />
          <MDivider />
          <MItem
            danger
            icon={<TrashGlyph size={14} />}
            label="Delete"
            onClick={() => {
              const id = menuSession;
              closeMenus();
              void removeSession(id);
            }}
          />
        </MenuSurface>
      )}

      {menu?.key === 'model' && (
        <MenuSurface anchor={menu} align="right" onDismiss={closeMenus} minWidth={238}>
          <MSection>ON THIS DEVICE</MSection>
          {localModels.map((m) => (
            <MItem
              key={m.id}
              icon={<LaptopGlyph size={14} />}
              label={m.name}
              selected={m.id === modelId}
              checked={m.id === modelId}
              onClick={() => {
                patchMem({ model: m.id });
                closeMenus();
              }}
            />
          ))}
          {cloudModels.length > 0 && (
            <>
              <MDivider />
              <MSection>CLOUD PROVIDERS</MSection>
              {cloudModels.map((m) => (
                <MItem
                  key={m.id}
                  icon={<CloudGlyph size={14} />}
                  label={m.name}
                  selected={m.id === modelId}
                  checked={m.id === modelId}
                  onClick={() => {
                    patchMem({ model: m.id });
                    closeMenus();
                  }}
                />
              ))}
            </>
          )}
        </MenuSurface>
      )}

      {menu?.key === 'ctx' && (
        <MenuSurface anchor={menu} align="right" dir="up" onDismiss={closeMenus} minWidth={0}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              padding: '3px 6px',
              whiteSpace: 'nowrap',
            }}
          >
            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text)' }}>
              Context {ctxPct}% full
            </span>
            <span style={{ fontSize: 10.5, color: 'var(--mut)' }}>
              {100 - ctxPct}% remaining before compaction
            </span>
          </div>
        </MenuSurface>
      )}

      {globalAsk && (
        <div
          className="hs-menu"
          style={{
            position: 'absolute',
            right: 20,
            bottom: 20,
            zIndex: 60,
            width: 340,
            padding: '13px 15px',
            borderRadius: 12,
            background: 'var(--tipbg)',
            backdropFilter: 'blur(14px) saturate(1.35)',
            WebkitBackdropFilter: 'blur(14px) saturate(1.35)',
            border: '1px solid var(--tipline)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.6 }}>
            Open{' '}
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11.5,
                padding: '1px 6px',
                borderRadius: 6,
                background: 'var(--hov)',
                wordBreak: 'break-all',
              }}
            >
              {globalAsk.facts.path}
            </span>
            ? This path holds credentials or another program's secrets.
          </span>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <span
              className="hs-glassbtn"
              onClick={() => void answerAsk(globalAsk.id, { allow: false })}
              style={{
                padding: '5px 14px',
                borderRadius: 8,
                fontSize: 12.5,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              Deny
            </span>
            <span
              className="hs-glassbtn hs-hovink"
              onClick={() => void answerAsk(globalAsk.id, { allow: true })}
              style={{
                padding: '5px 14px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              Open once
            </span>
          </div>
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          plugins={plugins}
          bundle={bundle}
          initialPage={settingsPage}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsPage(undefined);
          }}
          onPluginsChanged={() => void listPlugins().then(setPlugins)}
        />
      )}
    </div>
  );
}
