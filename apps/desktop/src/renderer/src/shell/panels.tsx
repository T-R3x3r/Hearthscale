/**
 * What opens in the workspace's tabs and how it reaches the platform: the
 * person's browser and the links a reply or a view follows, the files the
 * person opens, the surfaces apps place in a tab as the launcher offers
 * them, the window's web pages and the surface commands an agent drives
 * them with, the source of the views of hosted results and of view
 * surfaces, and the live terminals of a view's terminal slots.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ClientError } from '@hearthscale/client';
import { textDraft, useScheme, type TerminalSource, type ViewSource } from '@hearthscale/ui';
import { useViewAppearance } from '../appearance.tsx';
import { client } from '../platform.ts';
import { viewProxyUrl } from '../../../shared/view-host.ts';
import { TERMINAL_KEYS } from './keybindings.ts';
import type { MemoryState } from './memory.ts';
import type { MenusState } from './menus.tsx';
import type { PagesState } from './pages.ts';
import { dropKey, openersOf, type PlatformState } from './platform.ts';
import { writeComposer } from './records.ts';
import type { SessionsState } from './sessions.tsx';
import { useSurfaceExecutor, type PageSurface } from './surfaceExecutor.ts';
import type { TicketsState } from './rooms.tsx';
import { viewExtensions } from './view-extensions.ts';
import { problemWords } from './words.ts';
import { createWebPages, keepPageAddress, pageAddress, reaches } from './web.tsx';
import { browserOf, browserSurface, type BrowserPick } from '../../../shared/browser.ts';
import type { SurfaceTab, TabContent } from './workspace/model.ts';
import { shownTiles } from './workspace/model.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

/** One surface an app places in a tab, as the launcher offers it. */
export interface TabOffer {
  app: string;
  surface: string;
  title: string;
  /** Placed by another app than the one on screen. */
  other: boolean;
}

export function usePanels({
  platform,
  sessions,
  pages,
  memory: kept,
  workspace,
  menus,
  tickets,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  pages: PagesState;
  memory: MemoryState;
  workspace: WorkspaceHook;
  menus: MenusState;
  tickets: TicketsState;
}) {
  const { apps, models, subscribeTurn } = platform;
  const { selAppId, openSession } = sessions;
  const openSessionRef = useRef(openSession);
  openSessionRef.current = openSession;
  const { openSettings } = pages;
  const { draftRef } = kept;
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
  const viewAppearance = useViewAppearance();
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  /** The surface's tab that `match` picks, among every tab of the
   *  workspace. */
  const findTab = (match: (tab: SurfaceTab) => boolean): string | null => {
    const tab = Object.values(workspaceRef.current.state.tabs).find(
      (t) => t.kind === 'surface' && match(t),
    );
    return tab?.id ?? null;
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
      ? { kind: 'surface', app: app.id, surface: surface.id, title: surface.title }
      : null;
  };
  /** Opens a `hearthscale:` link; set where the window's commands are
   *  made. */
  const appLink = useRef<(url: string) => void>(() => {});
  /** An address a reply or a view links to: a `hearthscale:` link opens
   *  what it names in the window; a web address opens in a new tab of the
   *  person's browser near the conversation on screen, else in the
   *  system's browser, which a link from the person's browser itself also
   *  goes to. */
  const openLink = (url: string, from?: string) => {
    if (/^hearthscale:/i.test(url)) {
      appLink.current(url);
      return;
    }
    if (!/^https?:\/\//i.test(url)) return;
    const content = browserTab();
    if (content && from !== browserRef.current?.id) {
      keepPageAddress(workspaceRef.current.openNear(content), url);
    } else void window.hearthscale.openExternal(url);
  };
  /** Opens a file of this machine in the app that opens its kind, or in
   *  the one the person names: in a tab of its view beside the
   *  conversation; with no such app, in the system's own app. */
  const openFileIn = async (path: string, session: string | null, app?: string) => {
    try {
      const opened = await client.opens.open({ path, ...(app && { app }) });
      const refused =
        opened.app === null
          ? await window.hearthscale.openPath(path)
          : workspaceRef.current.openSurface(opened.app, opened.surface, session, {
              file: opened.file,
            });
      if (refused) window.hearthscale.notify({ title: 'The file did not open', body: refused });
    } catch (e) {
      window.hearthscale.notify({ title: 'The file did not open', body: problemWords(e) });
    }
  };
  /** Opens a file the person pressed Open for: in its one app, or, where
   *  several apps open its kind, in the one the person picks from a menu
   *  at the press. */
  const openFile = (path: string, session: string | null, at: HTMLElement) => {
    if (openersOf(appsRef.current, path).length > 1) {
      menus.openAt('open-with', JSON.stringify({ path, session }), at);
      return;
    }
    void openFileIn(path, session);
  };
  const scheme = useScheme();
  const chatState = { app: selAppId, apps, models, scheme, openLink, openFile, openSettings };
  const chatLive = useRef(chatState);
  chatLive.current = chatState;
  // The surfaces the launcher offers to open in a tab: those of the app on
  // screen, then those the other usable apps place in a tab.
  const tabOffers = useMemo<TabOffer[]>(
    () =>
      apps
        .filter((a) => a.state === 'enabled' && a.available)
        .sort((a, b) => Number(a.id !== selAppId) - Number(b.id !== selAppId))
        .flatMap((a) =>
          (a.manifest.surfaces ?? []).flatMap((surface) =>
            surface.placements.includes('tab')
              ? [{ app: a.id, surface: surface.id, title: surface.title, other: a.id !== selAppId }]
              : [],
          ),
        ),
    [apps, selAppId],
  );

  // A view's terminal slot reaches the person's own shells through the
  // client, for the view's app; one source per app.
  const terminals = useMemo(() => new Map<string, TerminalSource>(), []);
  const terminalSource = (app: string): TerminalSource => {
    const held = terminals.get(app);
    if (held) return held;
    const made: TerminalSource = {
      open: (body) => client.terminals.open({ ...body, app }),
      stream: (id, onFrame, onGone) => {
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
      write: (id, data) => client.terminals.write(id, data),
      resize: (id, cols, rows) => client.terminals.resize(id, cols, rows),
      close: (id) => client.terminals.close(id),
      keys: TERMINAL_KEYS,
      openExternal: (url) => void window.hearthscale.openExternal(url),
    };
    terminals.set(app, made);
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
            : tab?.kind === 'surface' && tab.app === app && tab.surface === surface;
        return ofSurface && (!paged || pageAddress(id) !== null);
      };
      const tiles = shownTiles(state);
      return (
        tiles.map((t) => t.active).find(shows) ?? tiles.flatMap((t) => t.tabs).find(shows) ?? null
      );
    },
    drive: (tab) => workspaceRef.current.patchSurface(tab, { driven: true }),
    closeTab: (tab) => workspaceRef.current.closeTab(tab),
    list: (session, hidden) =>
      workspaceRef.current.openNear(
        {
          kind: 'surface',
          app: hidden.app,
          surface: hidden.surface,
          title: hidden.title,
          driven: true,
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
  // The extensions of every view this window frames.
  const extensions = useMemo(
    () =>
      viewExtensions({
        subscribe: subscribeTurn,
        openSurface: (...args) => workspaceRef.current.openSurface(...args),
        openSession: (session) => openSessionRef.current(session),
        openers: (path) => openersOf(appsRef.current, path).length,
        chooseOpener: (path, near) => {
          // A view's open follows the person's click in it, so its frame
          // holds the focus.
          const frame = document.activeElement;
          if (frame instanceof HTMLIFrameElement)
            menus.openOver('open-with', JSON.stringify({ path, session: near }), frame);
        },
        askTicket: tickets.ask,
      }),
    [subscribeTurn, tickets.ask],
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
      appearance: viewAppearance,
    }),
    [viewAppearance, subscribeTurn, extensions],
  );

  return {
    appLink,
    openFileIn,
    webPages,
    hiddenTabs,
    browser,
    pickBrowser,
    browserTab,
    archivePages,
    chatLive,
    tabOffers,
    terminalSource,
    findTab,
    views,
  };
}

export type PanelsState = ReturnType<typeof usePanels>;
