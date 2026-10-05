/**
 * The panel tabs of the workspace and what opens in them: the source
 * each tab reads through for the app it belongs to, the window's browser
 * pages, the source of the views of hosted results, the links a reply
 * follows, the changes a turn made, and the panels an app's page opens.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { networkCovers, type VcsRepo } from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import {
  createPageHost,
  instanceTab,
  textDraft,
  useScheme,
  type AppPanel,
  type PanelSource,
  type PanelTab,
  type ViewSource,
} from '@hearthscale/ui';
import { useAppearance, useGuestAppearance } from '../appearance.tsx';
import { client } from '../platform.ts';
import { PREVIEW_PARTITION } from '../../../shared/preview.ts';
import { viewProxyUrl } from '../../../shared/view-host.ts';
import type { KeyChips } from './commands.tsx';
import { TERMINAL_KEYS } from './keybindings.ts';
import type { MemoryState } from './memory.ts';
import type { PagesState } from './pages.ts';
import { dropKey, type PlatformState } from './platform.ts';
import { writeComposer } from './records.ts';
import type { SessionsState } from './sessions.tsx';
import { useSurfaceExecutor } from './surfaceExecutor.ts';
import { viewExtensions } from './view-extensions.ts';
import { createWebPages } from './web.tsx';
import { shownTiles } from './workspace/model.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

/** The repositories of the folders granted to any app that an app may
 *  read, each at its own top level. */
async function readRepos(app: string): Promise<VcsRepo[]> {
  const subjects = new Set<string>();
  for (const grant of await client.grants.list()) {
    if (grant.right === 'fs.read' || grant.right === 'fs.write') subjects.add(grant.subject);
  }
  const found = new Map<string, VcsRepo>();
  for (const subject of subjects) {
    const head = await client.vcs.repo(subject, app).catch(() => null);
    if (head) found.set(head.root, head);
  }
  return [...found.values()];
}

/** The repositories an app may read that hold some of the files, each
 *  with those files as `git` names them inside it. */
export async function reposOf(paths: string[], app: string): Promise<Map<string, string[]>> {
  const heads = new Map<string, VcsRepo | null>();
  const out = new Map<string, string[]>();
  for (const path of paths) {
    const folder = path.replace(/[\\/][^\\/]*$/, '');
    if (!heads.has(folder)) heads.set(folder, await client.vcs.repo(folder, app).catch(() => null));
    const head = heads.get(folder);
    if (!head) continue;
    const inside = path.replace(/\\/g, '/').slice(head.root.replace(/\\/g, '/').length + 1);
    out.set(head.root, [...(out.get(head.root) ?? []), inside]);
  }
  return out;
}

export function usePanels({
  platform,
  sessions,
  pages,
  memory: kept,
  keys,
  workspace,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  pages: PagesState;
  memory: MemoryState;
  keys: KeyChips;
  workspace: WorkspaceHook;
}) {
  const { apps, models, subscribeTurn } = platform;
  const { selAppId, selApp, openSession } = sessions;
  const openSessionRef = useRef(openSession);
  openSessionRef.current = openSession;
  const { openSettings } = pages;
  const { draftRef } = kept;
  const { keyChip, keyOverrides } = keys;
  /** The window's browser pages, which live in its page layer. */
  const [pageHost] = useState(createPageHost);
  /** The pages of the window's web surfaces, which live in the stable
   *  layer. */
  const [webPages] = useState(createWebPages);
  const appsRef = useRef(apps);
  appsRef.current = apps;
  /** The web surface an app declares in the rail or a tab. */
  const webSurfaceOf = (app: string) =>
    appsRef.current
      .find((a) => a.id === app)
      ?.manifest.surfaces?.find(
        (s) => s.kind === 'web' && (s.placements.includes('rail') || s.placements.includes('tab')),
      ) ?? null;
  /** Ends what the window keeps of a conversation in the archive; set
   *  where the surface executor mounts. */
  const archivePages = useRef<(key: string) => void>(() => {});
  const { prefs } = useAppearance();
  const guestAppearance = useGuestAppearance();
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  /** The panel tab that `match` picks, among every tab of the workspace. */
  const findPanelTab = (match: (panel: PanelTab) => boolean): string | null => {
    const tab = Object.values(workspaceRef.current.state.tabs).find(
      (t) => t.kind === 'panel' && match(t.panel),
    );
    return tab?.id ?? null;
  };
  /** Opens a panel tab of the app on screen in the focused tile. */
  const openTab = (panel: Omit<PanelTab, 'id'>) => {
    if (selAppId) workspaceRef.current.openHere({ kind: 'panel', app: selAppId, panel });
  };
  /** A web address a reply or a view links to: a browser tab near the
   *  conversation when its app shows the browser panel, else the system's
   *  browser. */
  const openLink = (url: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    if (selAppId && selApp?.manifest.contributes?.corePanels?.includes('browser')) {
      workspaceRef.current.openNear({
        kind: 'panel',
        app: selAppId,
        panel: { kind: 'browser', title: new URL(url).host, url },
      });
    } else void window.hearthscale.openExternal(url);
  };
  /** What a turn changed, in a Diff tab of the repository that holds the
   *  files, near the conversation. */
  const showChanges = async (paths: string[]) => {
    const app = selAppId;
    if (!app) return;
    const [first] = await reposOf(paths, app);
    if (!first) return;
    const [root, inside] = first;
    workspaceRef.current.openNear({
      kind: 'panel',
      app,
      panel: { kind: 'diff', title: 'Diff', source: { root, scope: 'working', paths: inside } },
    });
  };
  const scheme = useScheme();
  const chatState = { app: selAppId, apps, models, scheme, openLink, showChanges, openSettings };
  const chatLive = useRef(chatState);
  chatLive.current = chatState;
  // The panels the launcher offers with the app on screen: the app's own,
  // then those of the enabled plugins attached to it.
  const appPanels = useMemo<AppPanel[]>(
    () =>
      apps
        .filter(
          (a) =>
            a.state === 'enabled' &&
            a.available &&
            (a.id === selAppId || (selAppId !== null && a.attachedTo.includes(selAppId))),
        )
        .sort((a, b) => Number(a.id !== selAppId) - Number(b.id !== selAppId))
        .flatMap((a) =>
          (a.manifest.contributes?.panels ?? []).map((p) => ({
            app: a.id,
            id: p.id,
            title: p.title,
            instances: p.instances ?? 'one',
            plugin: a.id !== selAppId,
          })),
        ),
    [apps, selAppId],
  );
  const corePanels = useMemo(
    () => apps.find((a) => a.id === selAppId)?.manifest.contributes?.corePanels ?? [],
    [apps, selAppId],
  );
  const showsDiff = corePanels.includes('diff');

  // The repositories of the granted folders, per app: reading them runs
  // `git` once per folder, so the window keeps each list until a grant
  // changes or the Diff tab's Refresh asks.
  const repoLists = useRef(new Map<string, Promise<VcsRepo[]>>());
  useEffect(() => {
    const off = subscribeTurn((event) => {
      if (event.type === 'grant.changed') repoLists.current.clear();
    });
    return () => {
      off();
    };
  }, [subscribeTurn]);

  // A panel tab reads files, repositories and terminals through the
  // client, for the app it belongs to; one source per app.
  const sources = useMemo(
    () => new Map<string, PanelSource>(),
    [prefs.scheme, prefs.light, prefs.dark, subscribeTurn, keyOverrides],
  );
  const sourceFor = (app: string): PanelSource => {
    const held = sources.get(app);
    if (held) return held;
    const made: PanelSource = {
      home: window.hearthscale.home,
      paint: `${prefs.scheme}/${prefs.light ?? ''}/${prefs.dark ?? ''}`,
      fsList: (path) => client.fs.list(path, app),
      fsRead: (path) =>
        client.fs.read(path, app).catch((e: unknown) => {
          throw e instanceof ClientError ? { code: e.code, message: e.message } : e;
        }),
      repos: (again) => {
        const list = repoLists.current.get(app);
        if (list && !again) return list;
        const read = readRepos(app);
        read.catch(() => repoLists.current.delete(app));
        repoLists.current.set(app, read);
        return read;
      },
      refs: (root) => client.vcs.refs(root, app),
      diff: (query) => client.vcs.diff(query, app),
      diffFile: (query) => client.vcs.file(query, app),
      terminalOpen: (body) =>
        client.terminals.open({ ...body, app }).catch((e: unknown) => {
          throw e instanceof ClientError ? { code: e.code, message: e.message } : e;
        }),
      terminalStream: (id, onFrame, onGone) => {
        const controller = new AbortController();
        void (async () => {
          // A stream the daemon ends, or a terminal it no longer holds, is
          // the shell gone.
          try {
            for await (const frame of client.terminals.stream(id, controller.signal))
              onFrame(frame);
            if (!controller.signal.aborted) onGone();
          } catch (e) {
            if (e instanceof ClientError && e.status === 404) onGone();
          }
        })();
        return () => controller.abort();
      },
      terminalWrite: (id, data) => client.terminals.write(id, data),
      terminalResize: (id, cols, rows) => client.terminals.resize(id, cols, rows),
      terminalClose: (id) => client.terminals.close(id),
      terminalKeys: TERMINAL_KEYS,
      fileIcon: (path, isDir) =>
        isDir ? window.hearthscale.files.folderIcon(path) : window.hearthscale.files.icon(path),
      previewPartition: PREVIEW_PARTITION,
      previewAddress: (path) => window.hearthscale.files.preview(app, path),
      defaultApp: (path) => window.hearthscale.files.defaultApp(path),
      openPath: (path) => void window.hearthscale.openPath(path),
      openExternal: (url) => void window.hearthscale.openExternal(url),
      pages: pageHost,
      shortcut: keyChip,
      events: subscribeTurn,
    };
    sources.set(app, made);
    return made;
  };

  // The window executes the daemon's surface commands for any app, against
  // the browser tabs of the workspace.
  const { hiddenTabs, forget: forgetSurface } = useSurfaceExecutor({
    subscribe: subscribeTurn,
    pages: pageHost,
    listed: (tab) => tab in workspaceRef.current.state.tabs,
    adoptable: () => {
      const { state } = workspaceRef.current;
      const paged = (id: string) => {
        const tab = state.tabs[id];
        return tab?.kind === 'panel' && tab.panel.kind === 'browser' && !!tab.panel.url;
      };
      const tiles = shownTiles(state);
      return (
        tiles.map((t) => t.active).find(paged) ?? tiles.flatMap((t) => t.tabs).find(paged) ?? null
      );
    },
    patchTab: (tab, patch) => workspaceRef.current.patchPanel(tab, patch),
    closeTab: (tab) => workspaceRef.current.closeTab(tab),
    list: (session, app, panel) =>
      workspaceRef.current.openNear({ kind: 'panel', app, panel }, { id: panel.id, session }),
    front: (tab) => workspaceRef.current.front(tab),
    webPages,
    webSurface: (app) => webSurfaceOf(app)?.id ?? null,
    reaches: (app, url) => {
      const network = appsRef.current.find((a) => a.id === app)?.manifest.environment?.network;
      try {
        const at = new URL(url);
        const port = Number(at.port) || (at.protocol === 'https:' ? 443 : 80);
        return networkCovers(network ?? [], at.hostname, port);
      } catch {
        return false;
      }
    },
    webTab: (app, surface) => {
      const { state } = workspaceRef.current;
      const rail = appsRef.current
        .find((a) => a.id === app)
        ?.manifest.surfaces?.find((s) => s.placements.includes('rail'))?.id;
      const shows = (id: string) => {
        const tab = state.tabs[id];
        return tab?.kind === 'app'
          ? tab.app === app && rail === surface
          : tab?.kind === 'panel' && tab.panel.app?.app === app && tab.panel.app.panel === surface;
      };
      const tiles = shownTiles(state);
      return (
        tiles.map((t) => t.active).find(shows) ?? tiles.flatMap((t) => t.tabs).find(shows) ?? null
      );
    },
    openWeb: (app, surface, session) => workspaceRef.current.openSurface(app, surface, session),
  });
  // An archived conversation keeps no composer in the window: its record
  // keeps the draft and the shelf as they stand, and the agent's tab that
  // the workspace does not list goes.
  archivePages.current = (key) => {
    const held = kept.memory[key];
    if (held?.shelf) writeComposer(key, { draft: held.draft ?? null, shelf: held.shelf });
    kept.setMemory((m) => dropKey(m, key));
    forgetSurface(key);
  };
  /** Every browser tab with a page: those of the workspace, and the
   *  agent's tabs that it does not list. */
  const browserPages = useMemo(
    () => [
      ...Object.values(workspace.state.tabs).flatMap((t) =>
        t.kind === 'panel' && t.panel.kind === 'browser' && t.panel.url
          ? [{ tab: t.id, url: t.panel.url }]
          : [],
      ),
      ...hiddenTabs.map((tab) => ({ tab, url: 'about:blank' })),
    ],
    [workspace.state.tabs, hiddenTabs],
  );
  /** What a page tells of itself, for its tab. */
  const patchPage = useCallback(
    (tab: string, patch: Partial<PanelTab>) => workspaceRef.current.patchPanel(tab, patch),
    [],
  );
  // A realm opens and closes tabs of its app's own panels: a one-instance
  // panel opens once, and a many-instance panel once per key or anew when
  // the opening names no key; an open one comes forward.
  useEffect(
    () =>
      window.hearthscale.realm.onPanel((request) => {
        if (request.action === 'close') {
          const open = findPanelTab(
            (p) =>
              p.kind === 'app' &&
              p.app?.app === request.app &&
              p.app.panel === request.id &&
              (p.app.key ?? '') === (request.key ?? ''),
          );
          if (open) workspaceRef.current.closeTab(open);
          return;
        }
        const declared = apps
          .find((a) => a.id === request.app && a.state === 'enabled' && a.available)
          ?.manifest.contributes?.panels?.find((p) => p.id === request.id);
        if (!declared) return;
        const panelTabs = Object.values(workspaceRef.current.state.tabs).flatMap((t) =>
          t.kind === 'panel' ? [t.panel] : [],
        );
        const open = instanceTab(
          panelTabs,
          { app: request.app, id: request.id, instances: declared.instances ?? 'one' },
          request.key,
        )?.id;
        if (open) {
          if (request.title) workspaceRef.current.patchPanel(open, { title: request.title });
          workspaceRef.current.front(open);
          return;
        }
        workspaceRef.current.openNear({
          kind: 'panel',
          app: request.app,
          panel: {
            kind: 'app',
            title: request.title ?? declared.title,
            app: { app: request.app, panel: request.id, ...(request.key && { key: request.key }) },
          },
        });
      }),
    [apps],
  );

  // The extensions of every view this window frames.
  const extensions = useMemo(
    () =>
      viewExtensions({
        subscribe: subscribeTurn,
        openSurface: (...args) => workspaceRef.current.openSurface(...args),
        openSession: (session) => openSessionRef.current(session),
      }),
    [subscribeTurn],
  );

  // A result's view, and a view surface in a tab, is hosted on this
  // window's attachment: the document from the daemon, an instance per
  // hosted result or tab, its app's tools on a click inside, its context
  // as chips of this window, its app's settings, its messages, a draft in
  // the composer, the files it hands over to save, and its extensions.
  const views = useMemo<ViewSource>(
    () => ({
      proxyUrl: viewProxyUrl,
      resource: (app, view) => client.views.resource(app, view),
      instance: (target) =>
        client.views.instance(
          'call' in target
            ? { app: target.app, view: target.view, session: target.session, call: target.call }
            : { app: target.app, view: target.view, input: target.arguments },
        ),
      call: (instance, name, input, activation) =>
        client.views.call(instance, name, input, activation),
      read: (instance, uri, meta) => client.views.read(instance, uri, meta),
      write: (instance, write) => client.views.write(instance, write),
      subscribe: (instance, uri) => client.views.subscribe(instance, uri),
      unsubscribe: (instance, uri) => client.views.unsubscribe(instance, uri),
      onResourceUpdated: (instance, fn) =>
        subscribeTurn((event) => {
          if (event.type === 'view.resource.updated' && event.instance === instance) fn(event.uri);
        }),
      context: (instance, update) => client.views.context(instance, update),
      onContext: (instance, fn) =>
        subscribeTurn((event) => {
          if (event.type === 'view.context' && event.instance === instance) fn(event.state);
        }),
      onSettings: (app, fn) =>
        subscribeTurn((event) => {
          if (event.type === 'settings.changed' && event.app === app) fn(event.values);
        }),
      message: (instance, message) => client.views.message(instance, message),
      draft: (text) => draftRef.current(textDraft(text)),
      show: (session) => openSessionRef.current(session),
      download: (file) => window.hearthscale.views.download(file),
      openLink: (url) => chatLive.current.openLink(url),
      extensions,
      appearance: guestAppearance,
    }),
    [guestAppearance, subscribeTurn, extensions],
  );

  return {
    pageHost,
    webPages,
    archivePages,
    guestAppearance,
    openTab,
    chatLive,
    corePanels,
    appPanels,
    showsDiff,
    sourceFor,
    findPanelTab,
    browserPages,
    patchPage,
    views,
  };
}

export type PanelsState = ReturnType<typeof usePanels>;
