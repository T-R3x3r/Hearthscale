/**
 * What opens in the workspace's tabs and how it reaches the platform: the
 * person's browser and the links a reply or a view follows, the files and
 * the assets the person opens and the default app for each kind of file,
 * the surfaces
 * apps place in a tab as the launcher offers
 * them, the window's web pages and the surface commands an agent drives
 * them with, the source of the views of hosted results and of view
 * surfaces, and the live terminals of a view's terminal slots and of the
 * terminal tabs.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ClientError } from '@hearthscale/client';
import { fileKind } from '@hearthscale/contract';
import { textDraft, useScheme, type TerminalSource, type ViewSource } from '@hearthscale/ui';
import { useViewAppearance } from '../appearance.tsx';
import { client } from '../platform.ts';
import { sendOver } from '../ports.ts';
import type { DownloadEnd } from '../../../main/views.ts';
import { viewProxyUrl } from '../../../shared/view-host.ts';
import { TERMINAL_KEYS } from './keybindings.ts';
import type { MemoryState } from './memory.ts';
import type { MenusState } from './menus.tsx';
import type { PagesState } from './pages.ts';
import { holds } from './paths.ts';
import {
  dropKey,
  kindOf,
  placesOf,
  PUBLISHERS_PATH,
  railSurface,
  showerOf,
  type PlatformState,
} from './platform.ts';
import { writeComposer } from './records.ts';
import { useRegion } from './region.ts';
import type { SessionsState } from './sessions.tsx';
import { appPage } from './settings/corePages.tsx';
import { useSurfaceExecutor, type PageSurface } from './surfaceExecutor.ts';
import type { TicketsState } from './rooms.tsx';
import { viewExtensions } from './view-extensions.ts';
import { problemWords } from './words.ts';
import { createWebPages, keepPageAddress, pageAddress, reaches } from './web.tsx';
import { browserOf, browserSurface, type BrowserPick } from '../../../shared/browser.ts';
import { SYSTEM_APP } from '../../../shared/system-app.ts';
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

/** Tells the person why a file did not open, when it did not. */
export function notifyRefusal(refused: string | null): void {
  if (refused) window.hearthscale.notify({ title: 'The file did not open', body: refused });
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
  const { apps, catalogued, models, subscribeTurn } = platform;
  const daemonUrl = platform.daemon?.kind === 'running' ? platform.daemon.url : null;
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
  const region = useRegion();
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
  // The person's default app for each kind of file, read once from the
  // client's shared folder; undefined until read.
  const [fileDefaults, setFileDefaults] = useState<Record<string, string>>();
  useEffect(() => {
    void window.hearthscale.fileDefaults().then(setFileDefaults);
  }, []);
  const fileDefaultsRef = useRef(fileDefaults);
  fileDefaultsRef.current = fileDefaults;
  /** Makes a place the default for a kind of file; null lets the person
   *  choose each time again. */
  const setFileDefault = (kind: string, place: string | null) => {
    setFileDefaults((held) =>
      place === null ? dropKey(held ?? {}, kind) : { ...held, [kind]: place },
    );
    void window.hearthscale.setFileDefault(kind, place);
  };
  // A default holds while it is a place its kind opens: one whose app is
  // removed, disabled or no longer opens the kind is dropped.
  useEffect(() => {
    if (!catalogued || !fileDefaults) return;
    for (const [kind, place] of Object.entries(fileDefaults)) {
      if (!placesOf(apps, kind).includes(place)) setFileDefault(kind, null);
    }
  }, [catalogued, apps, fileDefaults]);
  /** Opens a file of this machine in a place its kind opens: a tab of an
   *  app's view beside the conversation, or the system's own app once the
   *  platform has checked it, which opens a file of the data folder of
   *  `from`, the app whose view opens it. Answers why it did not open, or
   *  null. */
  const openFileIn = async (
    path: string,
    session: string | null,
    place: string,
    from?: string,
  ): Promise<string | null> => {
    try {
      if (place === SYSTEM_APP) {
        await client.opens.system({ path, ...(from && { app: from }) });
        return (await window.hearthscale.openPath(path)) || null;
      }
      const opened = await client.opens.open({ path, app: place });
      if (opened.app === null) return 'no app opens this file';
      return workspaceRef.current.openSurface(opened.app, opened.surface, session, {
        file: opened.file,
      });
    } catch (e) {
      return problemWords(e);
    }
  };
  /** Opens an asset in a place its kind opens: a tab of an app's view,
   *  which then holds the asset, or the system's own app. Answers why it
   *  did not open, or null. */
  const openAssetIn = async (
    asset: string,
    name: string,
    place: string,
  ): Promise<string | null> => {
    try {
      if (place === SYSTEM_APP) {
        return (await window.hearthscale.files.open(asset, name))
          ? null
          : 'the system app did not open it';
      }
      const opened = await client.opens.asset({ asset, app: place, name });
      return workspaceRef.current.openSurface(opened.app, opened.surface, null, {
        file: opened.file,
      });
    } catch (e) {
      return problemWords(e);
    }
  };
  /** Where a file of a kind opens: the person's default for the kind,
   *  else its one place, else none of its `places`, which the person
   *  picks from. */
  const placeOf = (kind: string | null): { place: string | null; places: string[] } => {
    const places = placesOf(appsRef.current, kind);
    const held = kind === null ? undefined : fileDefaultsRef.current?.[kind];
    if (held !== undefined && places.includes(held)) return { place: held, places };
    return { place: places.length === 1 ? places[0]! : null, places };
  };
  /** Opens a file of this machine in the person's default for its kind,
   *  else in its one place; a file with several places and no default
   *  calls `choose`, which lets the person pick. Answers why it did not
   *  open, or null. */
  const openFile = async (
    path: string,
    session: string | null,
    choose: () => void,
    from?: string,
  ): Promise<string | null> => {
    const { place, places } = placeOf(kindOf(path));
    if (place !== null) return openFileIn(path, session, place, from);
    if (places.length === 0) return 'the system runs a file of this kind, so it does not open here';
    choose();
    return null;
  };
  /** Opens a file the person pressed Open for; where the menu of its
   *  places opens, it opens at the press. */
  const openFileAt = (path: string, session: string | null, at: HTMLElement) => {
    void openFile(path, session, () =>
      menus.openAt('open-with', JSON.stringify({ path, session }), at),
    ).then(notifyRefusal);
  };
  /** Opens an asset the person pressed Open for, by the same rules as a
   *  file of its kind; where the menu of its places opens, it opens at
   *  the press. */
  const openAssetAt = (asset: string, name: string, mediaType: string, at: HTMLElement) => {
    const { place, places } = placeOf(fileKind(name, mediaType));
    if (place !== null) {
      void openAssetIn(asset, name, place).then(notifyRefusal);
    } else if (places.length > 0) {
      menus.openAt('open-with', JSON.stringify({ asset, name, mediaType }), at);
    }
  };
  /** The app that shows a file a turn changed: the one that shows its
   *  change while `repo`, the repository whose working tree holds it, is
   *  known, else the one that shows files; null with no such app. */
  const showerFor = (repo: string | null) =>
    showerOf(appsRef.current, repo === null ? 'file' : 'change');
  /** Where a press on a file a turn changed opens, in words; null where it
   *  opens nowhere here. */
  const changedWords = (path: string, repo: string | null): string | null => {
    const shower = showerFor(repo);
    if (shower) {
      return repo === null
        ? `Open in ${shower.app.manifest.name}`
        : `Open the change in ${shower.app.manifest.name}`;
    }
    const { place, places } = placeOf(kindOf(path));
    if (place === SYSTEM_APP) return 'Open in the system app';
    if (place !== null) {
      return `Open in ${appsRef.current.find((a) => a.id === place)?.manifest.name ?? place}`;
    }
    return places.length > 0 ? 'Open with' : null;
  };
  /** Opens a file in the app that shows it, beside the conversation, on
   *  the file's address with `page` where one is named. The app reads
   *  `folder`, the repository or the file's folder, under a grant the
   *  press gives, when its folders do not hold it yet. */
  const showFile = (
    shower: NonNullable<ReturnType<typeof showerFor>>,
    folder: string,
    path: string,
    page: number | null,
    session: string,
  ) => {
    const { app, surface } = shower;
    void (async () => {
      try {
        const { mounts } = await client.apps.environment(app.id);
        if (!mounts.some((m) => holds(m.path, folder))) {
          await client.grants.add({
            principal: { kind: 'app', id: app.id },
            right: 'fs.read',
            subject: folder,
            label: `${app.manifest.name} may read ${folder}`,
          });
        }
        return workspaceRef.current.openSurface(app.id, surface, session, {
          path: `/?path=${encodeURIComponent(path)}${page === null ? '' : `&page=${page}`}`,
        });
      } catch (e) {
        return problemWords(e);
      }
    })().then(notifyRefusal);
  };
  const folderOf = (path: string) => path.replace(/[\\/][^\\/]*$/, '');
  /** Opens a file a turn changed where `changedWords` says: in the app
   *  that shows it, else by the rules of its kind. */
  const openChanged = (path: string, session: string, repo: string | null, at: HTMLElement) => {
    const shower = showerFor(repo);
    if (shower) showFile(shower, repo ?? folderOf(path), path, null, session);
    else openFileAt(path, session, at);
  };
  /** Opens a file a turn's calls link to where `changedWords` says of a
   *  file outside a repository: in the app that shows files, at the page
   *  the link names, else by the rules of its kind. */
  const openCited = (path: string, page: number | null, session: string, at: HTMLElement) => {
    const shower = showerFor(null);
    if (shower) showFile(shower, folderOf(path), path, page, session);
    else openFileAt(path, session, at);
  };
  const scheme = useScheme();
  const chatState = {
    app: selAppId,
    apps,
    models,
    scheme,
    openLink,
    openFile: openFileAt,
    openAsset: openAssetAt,
    changedWords,
    openChanged,
    openCited,
    openSettings,
  };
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
  // client for the view's app, and a terminal tab for no app; one source
  // for each.
  const terminals = useMemo(() => new Map<string | undefined, TerminalSource>(), []);
  const terminalSource = (app?: string): TerminalSource => {
    const held = terminals.get(app);
    if (held) return held;
    const made: TerminalSource = {
      open: (body) => client.terminals.open({ ...body, ...(app !== undefined && { app }) }),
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
  const {
    hiddenTabs,
    drivenTabs,
    forget: forgetSurface,
  } = useSurfaceExecutor({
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
      const record = appsRef.current.find((a) => a.id === app);
      const rail = record && railSurface(record)?.id;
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
    drive: (tab) => workspaceRef.current.drive(tab),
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
        openFile: (path, near, from) =>
          openFile(
            path,
            near,
            () => {
              // A view's open follows the person's click in it, so its
              // frame holds the focus.
              const frame = document.activeElement;
              if (frame instanceof HTMLIFrameElement)
                menus.openOver('open-with', JSON.stringify({ path, session: near, from }), frame);
            },
            from,
          ),
        askTicket: tickets.ask,
      }),
    [subscribeTurn, tickets.ask],
  );

  // A result's view, and a view surface in a tab, is hosted on this
  // window's attachment: the document from the daemon, an instance per
  // hosted result or tab, its app's tools on a click inside, its context
  // as chips of this window, its app's settings and their page, its
  // messages, a draft in the composer, the files it hands over to save,
  // and its extensions.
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
      release: (instance) => client.views.release(instance),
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
      onEnded: (instance, fn) =>
        subscribeTurn((event) => {
          if (event.type === 'view.ended' && event.instance === instance) fn();
        }),
      onAppChanged: (app, fn) =>
        subscribeTurn((event) => {
          if (event.type === 'app.changed' && event.id === app) fn();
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
      download: async (file) =>
        (await sendOver<DownloadEnd>({ type: 'hs:view:download', name: file.name }, file.blob))
          .saved,
      openLink: (url, from) => chatLive.current.openLink(url, from),
      openSettings: (app) => chatLive.current.openSettings(appPage(app)),
      openExplore: (task) => window.hearthscale.showServer({ explore: task }),
      publishers: daemonUrl ? `${daemonUrl}${PUBLISHERS_PATH}` : '',
      extensions,
      appearance: viewAppearance,
      region,
    }),
    [viewAppearance, region, subscribeTurn, extensions, daemonUrl],
  );

  return {
    appLink,
    fileDefaults,
    setFileDefault,
    openFileIn,
    openAssetIn,
    webPages,
    hiddenTabs,
    drivenTabs,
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
