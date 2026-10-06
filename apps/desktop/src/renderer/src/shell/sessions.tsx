/**
 * The conversations of the window: the app and the conversation on
 * screen, which the workspace's tabs decide, the helpers of the open
 * conversation's family, the apps of the rail in their order, and what
 * opens an app, a conversation or a new one.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppRecord, Session } from '@hearthscale/contract';
import { client } from '../platform.ts';
import { AppMark } from './AppMark.tsx';
import type { MenusState } from './menus.tsx';
import { appTitle, railApps, type PlatformState } from './platform.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

/** An app as the rail draws it. */
export interface ShellApp {
  id: string;
  name: string;
  logo: ReactNode;
}

export function useSessions({
  platform,
  menus,
  workspace,
}: {
  platform: PlatformState;
  menus: MenusState;
  workspace: WorkspaceHook;
}) {
  const { apps, sessions, setSessions } = platform;
  const { closeMenus } = menus;
  /** The helpers the selected conversation started, whose requests name
   *  the helper they were raised in. */
  const [children, setChildren] = useState<Session[]>([]);
  // The app and the conversation on screen are those of the workspace's
  // app tab the person is at.
  const { current } = workspace;
  const selAppId = current?.app ?? null;
  const selSession = current?.session ?? null;
  const [appOrder, setAppOrder] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('shell:appOrder') ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const [vswitch, setVswitch] = useState(false);

  // The helpers of the open conversation's family, for the requests they
  // raise: the open conversation's own, or, when a helper is open, those
  // of the conversation that started it.
  const familyRef = useRef<string | null>(null);
  const refreshChildren = useCallback(async () => {
    const root = familyRef.current;
    if (!root) return;
    const rows = await client.sessions.list({ spawnedBy: root });
    if (familyRef.current === root) setChildren(rows);
  }, []);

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

  /** An app as the rail draws it. */
  const shellApp = useCallback(
    (a: AppRecord): ShellApp => ({
      id: a.id,
      name: appTitle(a),
      logo: <AppMark app={a} size={18} />,
    }),
    [],
  );
  // The rail draws every enabled app that places a surface in it, in the
  // order drags left the apps; an app the order has not met follows in
  // the catalogue's order.
  const shellApps: ShellApp[] = useMemo(
    () => railApps(apps, appOrder).map(shellApp),
    [apps, appOrder, shellApp],
  );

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

  const openSessionRef = useRef<(id: string) => void>(() => {});
  useEffect(() => window.hearthscale.onOpenSession((id) => openSessionRef.current(id)), []);

  /** Opens a conversation. One the session list does not hold yet, such
   *  as a helper, a fork or one another app started, is read and added
   *  first; the workspace brings it forward in a tab of its app. */
  const openSession = (id: string) => {
    const known = sessions.find((x) => x.id === id);
    if (known) {
      workspace.showConversation(known.app, id);
      return;
    }
    void client.sessions
      .get(id)
      .then((summary) => {
        setSessions((rows) => (rows.some((r) => r.id === id) ? rows : [summary, ...rows]));
        workspace.showConversation(summary.app, id);
      })
      .catch(() => {});
  };
  openSessionRef.current = openSession;

  const openApp = (appId: string) => {
    closeMenus();
    workspace.openApp(appId);
  };

  // Starting a session is an intent, not a record: nothing is written
  // until the first message, so an abandoned one leaves no trace.
  const newSession = (appId: string) => workspace.showConversation(appId, null);

  return {
    children,
    setChildren,
    familyRef,
    refreshChildren,
    selAppId,
    selSession,
    appOrder,
    setAppOrder,
    vswitch,
    shellApps,
    session,
    forkedFrom,
    openSession,
    openApp,
    newSession,
  };
}

export type SessionsState = ReturnType<typeof useSessions>;
