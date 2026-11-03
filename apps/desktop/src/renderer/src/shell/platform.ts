/**
 * The platform's data as this window holds it: the app catalogue, the
 * sessions, projects, models, levels and open requests, the daemon's and
 * the Server's states, and the one event stream every part feeds from.
 * `usePlatform` holds the data and its readers; `usePlatformStream` reads
 * the stream and the first catalogue, which also move the workspace's
 * tabs and each conversation's memory.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  mediaTypeOf,
  openingExtension,
  type AppRecord,
  type Ask,
  type LevelState,
  type ModelServer,
  type ModelsAnswer,
  type PlatformEvent,
  type ProjectRecord,
  type Session,
  type Shown,
  type SurfaceDeclaration,
} from '@hearthscale/contract';
import { askTitle, reviewLines } from '@hearthscale/ui';
import { SYSTEM_APP } from '../../../shared/system-app.ts';
import { client } from '../platform.ts';
import { dropRecord } from './records.ts';
import type { MemoryState } from './memory.ts';
import type { PanelsState } from './panels.tsx';
import type { SessionsState } from './sessions.tsx';
import { forgetGoneApps } from './appStorage.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

export function dropFrom(set: Set<string>, id: string): Set<string> {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}

function sortSessions(list: Session[]): Session[] {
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

/** The title an app's own tab shows: the one its view gave it, else its
 *  conversation's, else "New conversation" for an app that is only a
 *  chat and the app's name for any other. */
export function appTabTitle(
  tab: { app: string; session: string | null; title?: string },
  record: AppRecord | undefined,
  sessions: Session[],
): string {
  const session = tab.session ? sessions.find((s) => s.id === tab.session) : undefined;
  const chat = record?.manifest.agent !== undefined && !railSurface(record);
  return (
    tab.title ?? session?.title ?? (chat ? 'New conversation' : record ? appTitle(record) : tab.app)
  );
}

/** The kind of a file as a surface's `opens` names it: the extension of
 *  its name with its dot, in lower case; null for a name with none. */
export function kindOf(path: string): string | null {
  return /\.[^./\\]+$/.exec(path)?.[0].toLowerCase() ?? null;
}

/** The apps whose view opens a file of this kind in a tab: the usable
 *  ones whose view surface names it in `opens`. */
export function openersOf(apps: AppRecord[], kind: string | null): AppRecord[] {
  if (!kind) return [];
  return apps.filter(
    (app) =>
      app.state === 'enabled' &&
      app.available &&
      app.manifest.surfaces?.some((s) => s.kind === 'view' && s.opens?.includes(kind)),
  );
}

/** Whether the system shows a file of this kind in a viewer or an editor
 *  and never runs it; only such a file opens in the system's own app. */
export function systemShows(kind: string | null): boolean {
  // The table of file kinds reads a kind from a file's name.
  return kind !== null && openingExtension(mediaTypeOf(`file${kind}`)) !== null;
}

/** Where a file of this kind may open: each app whose view opens it, by
 *  its id, then `SYSTEM_APP` where the system shows it. */
export function placesOf(apps: AppRecord[], kind: string | null): string[] {
  return [
    ...openersOf(apps, kind).map((app) => app.id),
    ...(systemShows(kind) ? [SYSTEM_APP] : []),
  ];
}

/** The one usable app whose view shows a file or a change at an address,
 *  with that view; null with none or several. */
export function showerOf(
  apps: AppRecord[],
  shown: Shown,
): { app: AppRecord; surface: string } | null {
  const able = apps.flatMap((app) => {
    if (app.state !== 'enabled' || !app.available) return [];
    const surface = app.manifest.surfaces?.find(
      (s) => s.kind === 'view' && s.shows?.includes(shown),
    );
    return surface ? [{ app, surface: surface.id }] : [];
  });
  return able.length === 1 ? able[0]! : null;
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

/** The path under the daemon's address where a model's publisher picture
 *  loads from, followed by the model's Server and the publisher. */
export const PUBLISHERS_PATH = '/ui/publishers/';

export function usePlatform() {
  const [apps, setCatalogue] = useState<AppRecord[]>([]);
  /** Whether the catalogue has been read; until then `apps` is empty for
   *  want of a read. */
  const [catalogued, setCatalogued] = useState(false);
  const setApps = useCallback((list: AppRecord[]) => {
    setCatalogue(list);
    setCatalogued(true);
  }, []);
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
  // The share of each card's files on this computer while it downloads.
  const [downloads, setDownloads] = useState<Record<string, number>>({});
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [asks, setAsks] = useState<Ask[]>([]);
  const [daemon, setDaemon] = useState<DaemonState | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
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
  const subscribeTurn = useCallback((fn: (event: PlatformEvent) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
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
    for (const id of seenAsks.current) {
      if (!asks.some((ask) => ask.id === id)) seenAsks.current.delete(id);
    }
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

  // An update that asks for more than the person approved stops its app
  // until they agree, and the app leaves the rail: a notification says so
  // in the words of its settings page, once for each version, and a click
  // opens that page.
  useEffect(() => {
    for (const app of apps) {
      const told = `shell:review-told:${app.id}`;
      if (app.state !== 'needs-review' || !app.review) {
        localStorage.removeItem(told);
        continue;
      }
      if (localStorage.getItem(told) === app.manifest.version) continue;
      localStorage.setItem(told, app.manifest.version);
      const nameOf = (id: string) => apps.find((a) => a.id === id)?.manifest.name ?? id;
      window.hearthscale.notify({
        title: `${app.manifest.name} needs your approval`,
        body: `Its update asks for more than you approved. ${reviewLines(app.review, app.manifest, nameOf).join('. ')}.`,
        app: app.id,
      });
    }
  }, [apps]);

  // A theme the Marketplace installed follows the version the catalogue
  // lists, at start and every six hours while one is there, and one whose
  // manifest does not read as the theme of its folder is put in place
  // again: a theme has no facts to consent to, so this happens silently.
  // The daemon refreshes the catalogue only for what it installed, so the
  // check reads it afresh.
  useEffect(() => {
    const check = () => {
      const installed: { folder: string; version: string | null }[] = [
        ...window.hearthscale.marketThemes(),
        ...window.hearthscale.brokenThemes().map(({ folder }) => ({ folder, version: null })),
      ];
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

  const [serverStarting, setServerStarting] = useState(false);
  /** The runtime families of this computer's Server whose newer build the
   *  person has not seen. */
  const [serverUpdates, setServerUpdates] = useState<string[]>([]);
  /** The version of this computer's Server where it is older than this
   *  client. */
  const [serverOlder, setServerOlder] = useState<string | null>(null);
  useEffect(() => {
    const seen = (state: ServerAppState) => {
      setServerStarting(state.kind === 'starting');
      setServerUpdates(
        state.kind === 'running' || state.kind === 'attached' ? state.runtimeUpdates : [],
      );
      setServerOlder(state.kind === 'older' ? state.version : null);
    };
    const off = window.hearthscale.server.onState(seen);
    void window.hearthscale.server.state().then(seen);
    return off;
  }, []);

  /** The Servers on other computers this computer manages, which the rail
   *  lists: read again whenever such a Server comes, goes or changes
   *  state, and every minute, for a computer a Server lets manage it. */
  const [managed, setManaged] = useState<ModelServer[]>([]);
  const remoteServers = (models?.providers ?? [])
    .filter((p) => p.kind === 'hearthd' && p.remote)
    .map((p) => `${p.id}:${p.status}`)
    .join(',');
  useEffect(() => {
    let live = true;
    const read = () =>
      void client.models
        .managed()
        .then((servers) => {
          if (live) setManaged(servers);
        })
        .catch(() => {});
    read();
    const timer = setInterval(read, 60_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [remoteServers]);

  const dropSuggestion = (entry: string) =>
    setSuggestions((m) =>
      Object.fromEntries(
        Object.entries(m).flatMap(([k, v]) => {
          const left = v.filter((s) => s.entry !== entry);
          return left.length > 0 ? [[k, left]] : [];
        }),
      ),
    );

  return {
    apps,
    catalogued,
    setApps,
    appsRef,
    sessions,
    setSessions,
    models,
    loads,
    setLoads,
    loadsRef,
    downloads,
    setDownloads,
    levels,
    asks,
    setAsks,
    daemon,
    restarting,
    setRestarting,
    projects,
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
    serverStarting,
    serverUpdates,
    serverOlder,
    managed,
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
    setSessions,
    setApps,
    setSuggestions,
    setLoads,
    loadsRef,
    setDownloads,
    appsRef,
    dropSuggestion,
    refreshSessions,
    refreshApps,
    refreshProjects,
    refreshModels,
    refreshLevels,
    refreshAsks,
  } = platform;
  const { familyRef, setChildren, refreshChildren, appOrder } = sessions;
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
                if (summary.archived) forget.current(summary.id);
              })
              .catch(() => {});
            break;
          case 'session.deleted':
            setSessions((rows) => rows.filter((r) => r.id !== event.id));
            setMemory((m) => dropKey(m, event.id));
            dropRecord(event.id);
            forget.current(event.id);
            break;
          case 'app.changed':
            // An app's models are part of the models answer.
            void refreshApps().catch(() => {});
            void refreshModels();
            void forgetGoneApps();
            break;
          case 'connector.changed':
            void forgetGoneApps();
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
              ...(event.open && { open: { app: event.app, ...event.open } }),
              ...(event.buttons && { buttons: event.buttons }),
              ...(event.notice && { notice: event.notice }),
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
            const progress = event.state === 'downloading' ? event.progress : undefined;
            setDownloads((m) =>
              progress?.totalBytes
                ? { ...m, [event.model]: progress.receivedBytes / progress.totalBytes }
                : dropKey(m, event.model),
            );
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
            void refreshAsks().catch(() => {});
            void refreshChildren().catch(() => {});
            void forgetGoneApps();
            break;
        }
      }
    })();
    return () => controller.abort();
  }, [instance, refreshSessions, refreshApps, refreshModels, refreshLevels, refreshAsks]);

  // Boot: sessions, projects, the app catalogue and the models, read again
  // a few times while a read fails.
  useEffect(() => {
    void (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const list = await refreshSessions();
          const catalogue = await client.apps.list();
          setApps(catalogue);
          void forgetGoneApps();
          await refreshAsks();
          await refreshLevels();
          await refreshProjects();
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
  }, [refreshSessions, refreshModels, refreshAsks, refreshLevels, refreshProjects]);
}
