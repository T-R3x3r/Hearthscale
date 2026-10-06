/**
 * The panel tabs of the workspace and what opens in them: the source
 * each tab reads through for the app it belongs to, the window's browser
 * pages, the source of the views of hosted results, the links a reply
 * follows, the changes a turn made, and the surfaces apps place in a tab.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VcsRepo } from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import {
  createPageHost,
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
import { useSurfaceExecutor, type PageSurface } from './surfaceExecutor.ts';
import { viewExtensions } from './view-extensions.ts';
import { createWebPages, keepPageAddress, pageAddress, reaches } from './web.tsx';
import { browserOf, browserSurface, type BrowserPick } from '../../../shared/browser.ts';
import type { TabContent } from './workspace/model.ts';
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
  const { selAppId, openSession } = sessions;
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
  /** The surface an app's commands drive: its first surface placed in a
   *  tab or the rail, a web surface's page or a view tab's page. */
  const pageSurfaceOf = (app: string): PageSurface | null => {
    const surface = appsRef.current
      .find((a) => a.id === app)
      ?.manifest.surfaces?.find(
        (s) => s.placements.includes('tab') || s.placements.includes('rail'),
      );
    return surface ? { id: surface.id, kind: surface.kind, title: surface.title } : null;
  };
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
  // The person's pick of a browser, read once from the client's shared
  // folder; undefined until read. The app it names now goes to the main
  // process, which blocks ads in that app's pages.
  const [browserPick, setBrowserPick] = useState<BrowserPick | undefined>(undefined);
  useEffect(() => {
    void window.hearthscale.browserPick().then(setBrowserPick);
  }, []);
  const browser = browserPick === undefined ? null : browserOf(apps, browserPick);
  const browserId = browser?.id ?? null;
  useEffect(() => {
    if (browserPick !== undefined) void window.hearthscale.setBrowserApp(browserId);
  }, [browserPick, browserId]);
  const pickBrowser = (pick: BrowserPick) => {
    setBrowserPick(pick);
    void window.hearthscale.setBrowserPick(pick);
  };
  const browserRef = useRef(browser);
  browserRef.current = browser;
  /** What a tab of the person's browser shows: its surface that opens web
   *  addresses; null while the system's browser is theirs. */
  const browserTab = (): TabContent | null => {
    const app = browserRef.current;
    const surface = app && browserSurface(app);
    return app && surface
      ? {
          kind: 'panel',
          app: app.id,
          panel: { kind: 'app', title: surface.title, app: { app: app.id, panel: surface.id } },
        }
      : null;
  };
  /** A web address a reply or a view links to: a new tab of the person's
   *  browser near the conversation on screen, else the system's browser,
   *  which a link from the person's browser itself also goes to. */
  const openLink = (url: string, from?: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    const content = browserTab();
    if (content && from !== browserRef.current?.id) {
      keepPageAddress(workspaceRef.current.openNear(content), url);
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
  // The surfaces the launcher offers to open in a tab: those of the app on
  // screen, then those the other usable apps place in a tab.
  const appPanels = useMemo<AppPanel[]>(
    () =>
      apps
        .filter((a) => a.state === 'enabled' && a.available)
        .sort((a, b) => Number(a.id !== selAppId) - Number(b.id !== selAppId))
        .flatMap((a) =>
          (a.manifest.surfaces ?? []).flatMap((surface) =>
            surface.placements.includes('tab')
              ? [{ app: a.id, id: surface.id, title: surface.title, other: a.id !== selAppId }]
              : [],
          ),
        ),
    [apps, selAppId],
  );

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
  // the web pages of its tabs.
  const { hiddenTabs, forget: forgetSurface } = useSurfaceExecutor({
    subscribe: subscribeTurn,
    webPages,
    listed: (tab) => tab in workspaceRef.current.state.tabs,
    pageSurface: pageSurfaceOf,
    reaches: (app, url) => {
      const record = appsRef.current.find((a) => a.id === app);
      return record !== undefined && reaches(record, url);
    },
    shownTab: (app, surface, paged) => {
      const { state } = workspaceRef.current;
      const rail = appsRef.current
        .find((a) => a.id === app)
        ?.manifest.surfaces?.find((s) => s.placements.includes('rail'))?.id;
      const shows = (id: string) => {
        const tab = state.tabs[id];
        const ofSurface =
          tab?.kind === 'app'
            ? tab.app === app && rail === surface
            : tab?.kind === 'panel' &&
              tab.panel.app?.app === app &&
              tab.panel.app.panel === surface;
        return ofSurface && (!paged || pageAddress(id) !== null);
      };
      const tiles = shownTiles(state);
      return (
        tiles.map((t) => t.active).find(shows) ?? tiles.flatMap((t) => t.tabs).find(shows) ?? null
      );
    },
    patchTab: (tab, patch) => workspaceRef.current.patchPanel(tab, patch),
    closeTab: (tab) => workspaceRef.current.closeTab(tab),
    list: (session, hidden) =>
      workspaceRef.current.openNear(
        {
          kind: 'panel',
          app: hidden.app,
          panel: {
            kind: 'app',
            title: hidden.title,
            driven: true,
            app: { app: hidden.app, panel: hidden.surface },
          },
        },
        { id: hidden.tab, session },
      ),
    front: (tab) => workspaceRef.current.front(tab),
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
  /** Every browser tab with a page. */
  const browserPages = useMemo(
    () =>
      Object.values(workspace.state.tabs).flatMap((t) =>
        t.kind === 'panel' && t.panel.kind === 'browser' && t.panel.url
          ? [{ tab: t.id, url: t.panel.url }]
          : [],
      ),
    [workspace.state.tabs],
  );
  /** What a page tells of itself, for its tab. */
  const patchPage = useCallback(
    (tab: string, patch: Partial<PanelTab>) => workspaceRef.current.patchPanel(tab, patch),
    [],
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
      openLink: (url, from) => chatLive.current.openLink(url, from),
      extensions,
      appearance: guestAppearance,
    }),
    [guestAppearance, subscribeTurn, extensions],
  );

  return {
    pageHost,
    webPages,
    hiddenTabs,
    browser,
    browserPick,
    pickBrowser,
    browserTab,
    archivePages,
    guestAppearance,
    openTab,
    chatLive,
    appPanels,
    sourceFor,
    findPanelTab,
    browserPages,
    patchPage,
    views,
  };
}

export type PanelsState = ReturnType<typeof usePanels>;
