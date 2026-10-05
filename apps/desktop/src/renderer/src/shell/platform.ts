/**
 * The platform's data as this window holds it: the app catalogue, the
 * sessions, projects, models, levels and open requests, the daemon's and
 * the Server's states, and the one event stream every part feeds from.
 * `usePlatform` holds the data and its readers; `usePlatformStream` reads
 * the stream and the first catalogue, which also move the workspace's
 * tabs and each conversation's memory.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppRecord,
  Ask,
  LevelState,
  ModelsAnswer,
  PlatformEvent,
  ProjectRecord,
  Session,
  SurfaceDeclaration,
} from '@hearthscale/contract';
import { askTitle } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { dropRecord } from './records.ts';
import type { MemoryState } from './memory.ts';
import type { PanelsState } from './panels.tsx';
import type { SessionsState } from './sessions.tsx';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

export function dropFrom(set: Set<string>, id: string): Set<string> {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}

export function sortSessions(list: Session[]): Session[] {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.rank - a.rank);
}

/** The surface an app places in the rail, which its rail button opens. */
export function railSurface(app: AppRecord): SurfaceDeclaration | null {
  return app.manifest.surfaces?.find((s) => s.placements.includes('rail')) ?? null;
}

/** The name an app goes by in the window: the title of its rail surface,
 *  or the name of an app that places none. */
export function appTitle(app: AppRecord): string {
  return railSurface(app)?.title ?? app.manifest.name;
}

/** Whether the rail shows an app: it is enabled and places a surface in
 *  the rail. */
export function onRail(app: AppRecord): boolean {
  return app.state === 'enabled' && railSurface(app) !== null;
}

/** The apps the rail shows, in the order drags left them; an app the
 *  order has not met follows in the catalogue's order. */
export function railApps(apps: AppRecord[], order: string[]): AppRecord[] {
  const place = (id: string) => {
    const at = order.indexOf(id);
    return at === -1 ? order.length : at;
  };
  return apps.filter(onRail).sort((a, b) => place(a.id) - place(b.id));
}

/** A stream that tells its reader to read everything again first. */
async function* afterResync(events: AsyncIterable<PlatformEvent>): AsyncGenerator<PlatformEvent> {
  yield { type: 'resync' };
  yield* events;
}

export function dropKey<T>(map: Record<string, T>, key: string): Record<string, T> {
  if (!(key in map)) return map;
  const rest = { ...map };
  delete rest[key];
  return rest;
}

export function usePlatform() {
  const [apps, setApps] = useState<AppRecord[]>([]);
  const appsRef = useRef(apps);
  appsRef.current = apps;
  const [sessions, setSessions] = useState<Session[]>([]);
  const [models, setModels] = useState<ModelsAnswer | null>(null);
  // The cards the Server reports loading, with the share done where it
  // says; a frame that only moves the share changes nothing else.
  // A model loading, with how much of it is done, or why it waits.
  const [loads, setLoads] = useState<Record<string, { load: number | null; waiting?: string }>>({});
  const loadsRef = useRef(loads);
  loadsRef.current = loads;
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [asks, setAsks] = useState<Ask[]>([]);
  const [daemon, setDaemon] = useState<DaemonState | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  /** Sessions with a turn running, from hello and the stream. */
  const [running, setRunning] = useState<Set<string>>(() => new Set());
  /** Sessions whose turn finished while another was on screen: this
   *  window's view state, kept across restarts. */
  const [unread, setUnread] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem('shell:unread') ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  /** The catalogue entries agents proposed, by session, until one is
   *  installed or let go; the accepted ones still installing; and why an
   *  accepted proposal's install failed. */
  const [suggestions, setSuggestions] = useState<Record<string, { entry: string; name: string }[]>>(
    {},
  );
  const [installing, setInstalling] = useState<Set<string>>(() => new Set());
  const [suggestionNote, setSuggestionNote] = useState<Record<string, string>>({});
  const listeners = useRef(new Set<(event: PlatformEvent) => void>());

  // The open cards, read whole at boot, on every resync and whenever a
  // card outside any session opens or closes; between those, the durable
  // ask entries move the list.
  const refreshAsks = useCallback(async () => {
    setAsks(await client.asks.list());
  }, []);
  const refreshSessions = useCallback(async () => {
    const list = await client.sessions.list();
    setSessions(list);
    return list;
  }, []);
  const refreshApps = useCallback(() => client.apps.list().then(setApps), []);
  const refreshLevels = useCallback(
    () =>
      client.levels
        .get()
        .then(setLevels)
        .catch(() => {}),
    [],
  );
  const refreshProjects = useCallback(() => client.projects.list().then(setProjects), []);
  const refreshModels = useCallback(async () => {
    try {
      setModels(await client.models.list());
    } catch {
      setModels(null);
    }
  }, []);
  const refreshRunning = useCallback(
    () =>
      client
        .hello()
        .then((hello) => setRunning(new Set(hello.running)))
        .catch(() => {}),
    [],
  );

  const subscribeTurn = useCallback((fn: (event: PlatformEvent) => void) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);

  // The daemon's state, for the notice a crash raises.
  useEffect(() => {
    void window.hearthscale.platform.daemon().then(setDaemon);
    return window.hearthscale.platform.onDaemon(setDaemon);
  }, []);

  // A card that opens while no window shows raises an OS notification
  // that names it; a click opens its conversation.
  const seenAsks = useRef(new Set<string>());
  useEffect(() => {
    for (const ask of asks) {
      if (seenAsks.current.has(ask.id)) continue;
      seenAsks.current.add(ask.id);
      const owner = ask.principal.kind === 'app' ? ask.principal.id : 'Hearthscale';
      const name = apps.find((a) => a.id === owner)?.manifest.name ?? owner;
      window.hearthscale.notify({
        title: `${name} is waiting for your answer`,
        body: askTitle(ask, name),
        ...(ask.session && { session: ask.session }),
        whileHidden: true,
      });
    }
  }, [asks, apps]);

  useEffect(() => {
    localStorage.setItem('shell:unread', JSON.stringify([...unread]));
  }, [unread]);

  // A theme the Marketplace installed follows the version the catalogue
  // lists, at start and every six hours while one is there: a theme has
  // no facts to consent to, so a differing version is put in place
  // silently. The daemon refreshes the catalogue only for what it
  // installed, so the check reads it afresh.
  useEffect(() => {
    const check = () => {
      const installed = window.hearthscale.marketThemes();
      if (installed.length === 0) return;
      void client.market
        .refresh()
        .then(() => client.market.list())
        .then(async (listing) => {
          for (const held of installed) {
            const entry = listing.entries.find((e) => e.kind === 'theme' && e.id === held.folder);
            if (entry?.kind !== 'theme' || held.version === entry.version) continue;
            await window.hearthscale.installTheme({
              id: entry.id,
              version: entry.version,
              url: entry.url,
              sha256: entry.sha256,
              bytes: entry.bytes,
            });
          }
        })
        .catch(() => {});
    };
    check();
    const timer = setInterval(check, 6 * 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  /** The daemon's address while it runs: realm pages load from it. */
  const daemonUrl = daemon?.kind === 'running' ? daemon.url : null;

  const [serverStarting, setServerStarting] = useState(false);
  useEffect(() => {
    const seen = (state: ServerAppState) => setServerStarting(state.kind === 'starting');
    const off = window.hearthscale.server.onState(seen);
    void window.hearthscale.server.state().then(seen);
    return off;
  }, []);

  useEffect(() => {
    window.hearthscale.realm.catalogue(
      apps.map((a) => ({ id: a.id, name: a.manifest.name, version: a.manifest.version })),
    );
  }, [apps]);
  const dropSuggestion = (entry: string) =>
    setSuggestions((m) =>
      Object.fromEntries(
        Object.entries(m).map(([k, v]) => [k, v.filter((s) => s.entry !== entry)]),
      ),
    );

  return {
    apps,
    setApps,
    appsRef,
    sessions,
    setSessions,
    models,
    loads,
    setLoads,
    loadsRef,
    levels,
    asks,
    setAsks,
    daemon,
    restarting,
    setRestarting,
    projects,
    running,
    setRunning,
    unread,
    setUnread,
    suggestions,
    setSuggestions,
    installing,
    setInstalling,
    suggestionNote,
    setSuggestionNote,
    listeners,
    subscribeTurn,
    refreshAsks,
    refreshSessions,
    refreshApps,
    refreshLevels,
    refreshProjects,
    refreshModels,
    refreshRunning,
    daemonUrl,
    serverStarting,
    dropSuggestion,
  };
}

export type PlatformState = ReturnType<typeof usePlatform>;

export function usePlatformStream({
  platform,
  sessions,
  memory,
  panels,
  workspace,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  memory: MemoryState;
  panels: PanelsState;
  workspace: WorkspaceHook;
}): void {
  const {
    daemon,
    listeners,
    setAsks,
    setRunning,
    setUnread,
    setSessions,
    setApps,
    setSuggestions,
    setLoads,
    loadsRef,
    appsRef,
    dropSuggestion,
    refreshSessions,
    refreshApps,
    refreshProjects,
    refreshModels,
    refreshLevels,
    refreshRunning,
    refreshAsks,
  } = platform;
  const { selSessionRef, familyRef, setChildren, refreshChildren, appOrder } = sessions;
  const { setMemory } = memory;
  const { archivePages } = panels;
  const { boot, forgetSession } = workspace;
  const forget = useRef(forgetSession);
  forget.current = forgetSession;

  // One subscription per daemon instance; the chat listens through the
  // fan-out. Session rows update from the stream's own events; a resync
  // refetches once, then resumes at the last durable seq. A daemon that
  // came back is a new instance whose stream opens at once, with a resync
  // first, because what happened while it was away reached nobody.
  const instance = daemon?.kind === 'running' ? daemon.instanceId : null;
  const heldInstance = useRef<string | null>(null);
  useEffect(() => {
    if (!instance) return;
    const again = heldInstance.current !== null && heldInstance.current !== instance;
    heldInstance.current = instance;
    const controller = new AbortController();
    void (async () => {
      let after = 0;
      try {
        after = (await client.hello()).seq;
      } catch {
        after = 0;
      }
      const events = client.events(after, controller.signal);
      for await (const event of again ? afterResync(events) : events) {
        for (const listener of listeners.current) listener(event);
        switch (event.type) {
          case 'entry': {
            const entry = event.entry;
            if (entry.type === 'ask.opened') {
              setAsks((open) =>
                open.some((a) => a.id === entry.ask.id) ? open : [...open, entry.ask],
              );
            }
            if (entry.type === 'ask.closed')
              setAsks((open) => open.filter((a) => a.id !== entry.ask));
            if (entry.type === 'turn.started') setRunning((s) => new Set(s).add(entry.session));
            if (entry.type === 'turn.finished') {
              setRunning((s) => dropFrom(s, entry.session));
              if (entry.session !== selSessionRef.current)
                setUnread((s) => new Set(s).add(entry.session));
            }
            break;
          }
          case 'session.changed':
            void client.sessions
              .get(event.session)
              .then((summary) => {
                if (summary.archived) archivePages.current(summary.id);
                // A helper moves no row of the list; one of the open
                // family moves its own row under its parent.
                if (summary.spawnedBy) {
                  if (summary.spawnedBy === familyRef.current) {
                    setChildren((rows) => [...rows.filter((r) => r.id !== summary.id), summary]);
                  }
                  return;
                }
                setSessions((rows) => {
                  const rest = rows.filter((r) => r.id !== summary.id);
                  return sortSessions(summary.archived ? rest : [summary, ...rest]);
                });
                if (summary.archived) {
                  forget.current(summary.id);
                  setUnread((s) => dropFrom(s, summary.id));
                }
              })
              .catch(() => {});
            break;
          case 'session.deleted':
            setSessions((rows) => rows.filter((r) => r.id !== event.id));
            setUnread((s) => dropFrom(s, event.id));
            setMemory((m) => dropKey(m, event.id));
            dropRecord(event.id);
            forget.current(event.id);
            break;
          case 'app.changed':
            // An app's models are part of the models answer.
            void refreshApps().catch(() => {});
            void refreshModels();
            break;
          case 'project.changed':
            void refreshProjects().catch(() => {});
            break;
          case 'notify': {
            // The title names the app it comes from.
            const from =
              appsRef.current.find((a) => a.id === event.app)?.manifest.name ?? event.app;
            window.hearthscale.notify({
              title: `${from}: ${event.title}`,
              body: event.body,
              ...(event.session && { session: event.session }),
            });
            break;
          }
          case 'suggestion':
            setSuggestions((m) => {
              const held = m[event.session] ?? [];
              if (held.some((s) => s.entry === event.entry)) return m;
              return { ...m, [event.session]: [...held, { entry: event.entry, name: event.name }] };
            });
            break;
          case 'market.install':
            if (event.phase === 'installed') dropSuggestion(event.id);
            break;
          case 'ask.changed':
            void refreshAsks().catch(() => {});
            break;
          case 'model.residency': {
            const loading = event.state === 'loading';
            const moved = loading !== event.model in loadsRef.current;
            setLoads((m) =>
              loading
                ? {
                    ...m,
                    [event.model]: {
                      load: event.load ?? m[event.model]?.load ?? null,
                      ...(event.waiting !== undefined && { waiting: event.waiting }),
                    },
                  }
                : dropKey(m, event.model),
            );
            if (moved) {
              void refreshModels();
              void refreshSessions().catch(() => {});
            }
            break;
          }
          case 'provider.changed':
            void refreshModels();
            void refreshSessions().catch(() => {});
            break;
          case 'level.changed':
            void refreshLevels();
            break;
          case 'resync':
            void refreshSessions().catch(() => {});
            void refreshApps().catch(() => {});
            void refreshProjects().catch(() => {});
            void refreshModels();
            void refreshLevels();
            void refreshRunning();
            void refreshAsks().catch(() => {});
            void refreshChildren().catch(() => {});
            break;
        }
      }
    })();
    return () => controller.abort();
  }, [
    instance,
    refreshSessions,
    refreshApps,
    refreshModels,
    refreshLevels,
    refreshRunning,
    refreshAsks,
  ]);

  // Boot: sessions, projects, the app catalogue and the models, read again
  // a few times while a read fails.
  useEffect(() => {
    void (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const list = await refreshSessions();
          const catalogue = await client.apps.list();
          setApps(catalogue);
          await refreshRunning();
          await refreshAsks();
          await refreshLevels();
          await refreshProjects();
          setUnread((s) => new Set([...s].filter((id) => list.some((row) => row.id === id))));
          // A first start opens the rail's first app; a kept workspace
          // opens as it was left.
          const first = railApps(catalogue, appOrder)[0]?.id ?? null;
          boot(catalogue, first, list);
          break;
        } catch {
          if (attempt >= 4) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      await refreshModels();
    })();
  }, [refreshSessions, refreshModels, refreshRunning, refreshAsks, refreshLevels, refreshProjects]);
}
