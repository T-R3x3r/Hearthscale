/**
 * The conversations of the window: the app and the conversation on
 * screen, which the workspace's tabs decide, the sidebar's lists, their
 * order and the rows selected, and what a row, a project, a drop or a
 * menu item does to them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@hearthscale/contract';
import { client } from '../platform.ts';
import { AppMark } from './AppMark.tsx';
import type { DropTarget, ShellApp } from './Sidebar.tsx';
import type { MenusState } from './menus.tsx';
import type { ModesState } from './modes.ts';
import { dropFrom, sortSessions, windowApps, type PlatformState } from './platform.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

export function useSessions({
  platform,
  modes,
  menus,
  workspace,
}: {
  platform: PlatformState;
  modes: ModesState;
  menus: MenusState;
  workspace: WorkspaceHook;
}) {
  const { apps, sessions, setSessions, levels, projects, setUnread, refreshSessions } = platform;
  const { leaveModes } = modes;
  const { closeMenus } = menus;
  /** The helpers the selected conversation started, whose requests name
   *  the helper they were raised in. */
  const [children, setChildren] = useState<Session[]>([]);
  const [openLists, setOpenLists] = useState<Record<string, boolean>>({});
  const [openProjects, setOpenProjects] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('shell:openProjects') ?? '{}') as Record<
        string,
        boolean
      >;
    } catch {
      return {};
    }
  });
  // The app and the conversation on screen are those of the workspace's
  // app tab the person is at; a new conversation's project rides its tab.
  const { current } = workspace;
  const selAppId = current?.app ?? null;
  const selSession = current?.session ?? null;
  const pendingProject = (!selSession && current?.project) || null;
  /** Shows another conversation of the app on screen in its tab. */
  const setSelSession = (id: string | null) => {
    if (current) workspace.showSession(current.id, id);
  };
  const [appOrder, setAppOrder] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('shell:appOrder') ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const selSessionRef = useRef<string | null>(null);
  /** The selected sidebar rows and the row a Shift range starts from. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [vswitch, setVswitch] = useState(false);

  // The helpers of the open conversation's family, for the sidebar and
  // for the requests they raise: the open conversation's own, or, when a
  // helper is open, those of the conversation that started it.
  const familyRef = useRef<string | null>(null);
  const refreshChildren = useCallback(async () => {
    const root = familyRef.current;
    if (!root) return;
    const rows = await client.sessions.list({ spawnedBy: root });
    if (familyRef.current === root) setChildren(rows);
  }, []);
  useEffect(() => {
    localStorage.setItem('shell:openProjects', JSON.stringify(openProjects));
  }, [openProjects]);

  useEffect(() => {
    localStorage.setItem('shell:appOrder', JSON.stringify(appOrder));
  }, [appOrder]);

  // The session switch is a clean cut: suppress the mount animations for
  // one frame around the change.
  useEffect(() => {
    setVswitch(true);
    const t = setTimeout(() => setVswitch(false), 80);
    return () => clearTimeout(t);
  }, [selSession]);

  // The sidebar draws every app with a window, in the order drags left
  // the apps; an app the order has not met follows in the catalogue's
  // order. An app that is not enabled yet still shows: its row opens the
  // enable card.
  const shellApps: ShellApp[] = useMemo(
    () =>
      windowApps(apps, appOrder).map((a) => ({
        id: a.id,
        name: a.manifest.contributes?.main?.title ?? a.manifest.name,
        logo: <AppMark app={a} size={18} />,
        sessions: a.manifest.agent !== undefined,
        projects: a.manifest.agent?.projects === true,
        bypass: levels?.apps[a.id] === 'bypass',
      })),
    [apps, appOrder, levels],
  );

  // The list of the app on screen stands open.
  useEffect(() => {
    if (selAppId) setOpenLists((m) => (m[selAppId] ? m : { ...m, [selAppId]: true }));
  }, [selAppId]);

  const session = sessions.find((s) => s.id === selSession) ?? null;
  const family = session?.spawnedBy ?? selSession;
  familyRef.current = family;
  useEffect(() => {
    setChildren([]);
    void refreshChildren().catch(() => {});
  }, [family, refreshChildren]);
  // The title of the conversation the open one was forked from: the
  // session list's, else read once.
  const forkSource = session?.forkedFrom;
  const listedFork = forkSource ? sessions.find((s) => s.id === forkSource) : undefined;
  const [readFork, setReadFork] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => {
    if (!forkSource || listedFork) return;
    let live = true;
    void client.sessions.get(forkSource).then(
      (summary) => {
        if (live) setReadFork({ id: summary.id, title: summary.title });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [forkSource, listedFork]);
  const forkedFrom =
    listedFork?.title ?? (readFork && readFork.id === forkSource ? readFork.title : undefined);

  const selApp = apps.find((a) => a.id === selAppId) ?? null;
  const openSessionRef = useRef<(id: string) => void>(() => {});
  useEffect(() => window.hearthscale.onOpenSession((id) => openSessionRef.current(id)), []);

  const appName = shellApps.find((p) => p.id === selAppId)?.name ?? selAppId;
  const showChat =
    selApp !== null &&
    selApp.state === 'enabled' &&
    selApp.available &&
    selApp.manifest.contributes?.main?.kind === 'chat';
  const showOwn =
    selApp !== null &&
    selApp.state === 'enabled' &&
    selApp.available &&
    selApp.manifest.contributes?.main?.kind === 'own';
  const showEnable = selApp !== null && !showChat && !showOwn;

  /** The session an own app's page in a tab shows: the tab takes it, and
   *  refuses a session of another app. */
  const realmSession = (tab: string, app: string, id: string | null) => {
    if (id === null) {
      workspace.showSession(tab, null);
      return;
    }
    const known = sessions.find((s) => s.id === id);
    if (known) {
      if (known.app === app) workspace.showSession(tab, id);
      return;
    }
    void client.sessions
      .get(id)
      .then((summary) => {
        if (summary.app !== app || summary.spawnedBy) return;
        setSessions((rows) =>
          rows.some((r) => r.id === id) ? rows : sortSessions([summary, ...rows]),
        );
        workspace.showSession(tab, id);
      })
      .catch(() => {});
  };

  /** Opens a conversation. One the session list does not hold yet, such
   *  as a helper, a fork or one another app started, is read and added
   *  first; the workspace brings it forward in a tab of its app. */
  const openSession = (id: string) => {
    const known = sessions.find((x) => x.id === id);
    const show = (summary: Session) => {
      leaveModes();
      workspace.showConversation(summary.app, id);
      setUnread((set) => dropFrom(set, id));
    };
    if (known) {
      show(known);
      return;
    }
    void client.sessions
      .get(id)
      .then((summary) => {
        setSessions((rows) => (rows.some((r) => r.id === id) ? rows : [summary, ...rows]));
        show(summary);
      })
      .catch(() => {});
  };
  openSessionRef.current = openSession;

  const selectOnly = (id: string | null) => {
    setSelected(new Set(id ? [id] : []));
    setAnchor(id);
  };

  // A plain click opens one row; Shift spans from the anchor over the
  // app's visible order; Ctrl toggles one. Both modifiers stay inside the
  // anchor's app: a row of another app starts a fresh selection.
  const clickSession = (id: string, mods: { shift: boolean; ctrl: boolean }, order: string[]) => {
    const app = sessions.find((s) => s.id === id)?.app;
    const anchorApp = anchor ? sessions.find((s) => s.id === anchor)?.app : undefined;
    const sameApp = anchorApp !== undefined && anchorApp === app;
    if (mods.shift && anchor && sameApp) {
      const a = order.indexOf(anchor);
      const b = order.indexOf(id);
      if (a >= 0 && b >= 0) {
        setSelected(new Set(order.slice(Math.min(a, b), Math.max(a, b) + 1)));
        return;
      }
    }
    if (mods.ctrl && sameApp) {
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      setAnchor(id);
      return;
    }
    selectOnly(id);
    openSession(id);
  };

  // A selection outlives its rows only as long as they exist.
  useEffect(() => {
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => sessions.some((s) => s.id === id)));
      return next.size === prev.size ? prev : next;
    });
  }, [sessions]);

  useEffect(() => {
    if (selected.size < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') selectOnly(selSessionRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected.size]);

  const selectedIds = () => sessions.filter((s) => selected.has(s.id)).map((s) => s.id);

  // A drop is one PATCH per row, filing and rank together. On a project
  // or the app row the rows go to the top of that list. Between two rows
  // the rank is spread evenly inside the gap; when the gap cannot hold
  // distinct values the whole list is re-ranked with integer spacing.
  const dropSessions = async (ids: string[], target: DropTarget) => {
    if (target.kind !== 'between') {
      const project = target.kind === 'project' ? target.id : null;
      const top = Date.now();
      for (const [k, id] of ids.entries())
        await client.sessions.patch(id, { project, rank: top - k });
      return;
    }
    const { project } = target;
    const rankOf = (id: string | null) =>
      id ? (sessions.find((s) => s.id === id)?.rank ?? null) : null;
    const above = rankOf(target.above);
    const below = rankOf(target.below);
    const n = ids.length;
    let ranks: number[];
    if (above !== null && below !== null) {
      const step = (above - below) / (n + 1);
      ranks = ids.map((_, k) => above - step * (k + 1));
    } else if (above !== null) ranks = ids.map((_, k) => above - 60_000 * (k + 1));
    else if (below !== null) ranks = ids.map((_, k) => below + 60_000 * (n - k));
    else ranks = ids.map((_, k) => Date.now() - k);
    const distinct = ranks.every(
      (r, k) =>
        (k === 0 || ranks[k - 1]! > r) &&
        (above === null || r < above) &&
        (below === null || r > below),
    );
    if (distinct) {
      for (const [k, id] of ids.entries())
        await client.sessions.patch(id, { project, rank: ranks[k]! });
      return;
    }
    const app = sessions.find((s) => s.id === ids[0])?.app;
    const list = sortSessions(
      sessions.filter(
        (s) => s.app === app && (s.project ?? null) === project && !ids.includes(s.id),
      ),
    ).map((s) => s.id);
    const at = target.below ? list.indexOf(target.below) : list.length;
    const order = [...list.slice(0, at), ...ids, ...list.slice(at)];
    for (const [k, id] of order.entries())
      await client.sessions.patch(id, { project, rank: (order.length - k) * 1000 });
  };

  /** Files the selected rows into a project, or out of every project. */
  const moveSelection = (project: string | null) => {
    const ids = selectedIds();
    closeMenus();
    selectOnly(selSession);
    for (const id of ids) void client.sessions.patch(id, { project });
  };

  /** A project row opens the project and its empty chat, which names it;
   *  pressed again while that chat shows, it closes. */
  const clickProject = (id: string) => {
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    const onItsChat = selSession === null && pendingProject === id && selAppId === project.app;
    if ((openProjects[id] ?? false) && onItsChat) {
      setOpenProjects((m) => ({ ...m, [id]: false }));
      return;
    }
    newSession(project.app, id);
  };

  const archiveSelection = () => {
    const ids = selectedIds();
    selectOnly(selSession && !ids.includes(selSession) ? selSession : null);
    for (const id of ids) void client.sessions.patch(id, { archived: true });
  };

  const deleteSelection = async (ids: string[]) => {
    for (const id of ids) await client.sessions.delete(id);
    const list = await refreshSessions();
    if (selSession && ids.includes(selSession)) {
      const remaining = list.filter((s) => s.app === selAppId);
      const next = remaining.length ? remaining[0]!.id : null;
      setSelSession(next);
      selectOnly(next);
    } else selectOnly(selSession);
  };

  const openApp = (appId: string) => {
    closeMenus();
    workspace.openApp(appId);
    setOpenLists((m) => ({ ...m, [appId]: true }));
    selectOnly(sessions.find((s) => s.app === appId)?.id ?? null);
  };

  // Starting a session is an intent, not a record: nothing is written
  // until the first message, so an abandoned one leaves no trace.
  const newSession = (appId: string, project: string | null = null) => {
    leaveModes();
    workspace.showConversation(appId, null, project ?? undefined);
    setOpenLists((m) => ({ ...m, [appId]: true }));
    if (project) setOpenProjects((m) => ({ ...m, [project]: true }));
  };

  /** A copy of the conversation from its current leaf, opened beside it. */
  const forkSession = async (id: string) => {
    const forked = await client.sessions.fork(id).catch(() => null);
    if (!forked) return;
    await refreshSessions();
    leaveModes();
    setSelSession(forked.id);
    selectOnly(forked.id);
  };

  const pendingName = pendingProject
    ? projects.find((p) => p.id === pendingProject)?.name
    : undefined;

  selSessionRef.current = selSession;
  return {
    children,
    setChildren,
    familyRef,
    refreshChildren,
    openLists,
    setOpenLists,
    openProjects,
    setOpenProjects,
    pendingProject,
    selAppId,
    selSession,
    setSelSession,
    selSessionRef,
    appOrder,
    setAppOrder,
    selected,
    vswitch,
    shellApps,
    session,
    forkedFrom,
    selApp,
    appName,
    showChat,
    showOwn,
    showEnable,
    realmSession,
    openSession,
    selectOnly,
    clickSession,
    selectedIds,
    dropSessions,
    moveSelection,
    clickProject,
    archiveSelection,
    deleteSelection,
    openApp,
    newSession,
    forkSession,
    pendingName,
  };
}

export type SessionsState = ReturnType<typeof useSessions>;
