/**
 * The right panel of the conversation on screen and what opens in it: its
 * tabs and the source its tabs read through, the window's browser pages,
 * the source of the views of hosted results, the links a reply follows,
 * and the panels an app's page opens.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VcsRepo } from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import {
  createPageHost,
  instanceTab,
  newTabId,
  PANEL_DEFAULT,
  textDraft,
  UiIcon,
  useScheme,
  type AppPanel,
  type PanelSource,
  type PanelState,
  type PanelTab,
  type ViewSource,
} from '@hearthscale/ui';
import { useAppearance, useGuestAppearance } from '../appearance.tsx';
import { client } from '../platform.ts';
import { PREVIEW_PARTITION } from '../../../shared/preview.ts';
import { viewProxyUrl } from '../../../shared/view-host.ts';
import { AppMark, PanelMark } from './AppMark.tsx';
import type { KeyChips } from './commands.tsx';
import type { ComposerState } from './composer.ts';
import { TERMINAL_KEYS } from './keybindings.ts';
import { recalled, type MemoryState } from './memory.ts';
import type { ModesState } from './modes.ts';
import { dropKey, type PlatformState } from './platform.ts';
import { RealmSlot } from './RealmSlot.tsx';
import { realmKey, type RealmsState } from './realms.ts';
import { writeComposer, writePanel } from './records.ts';
import type { SessionsState } from './sessions.tsx';
import { useSurfaceExecutor } from './surfaceExecutor.ts';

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
  modes,
  memory: kept,
  keys,
  composer,
  realms,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  modes: ModesState;
  memory: MemoryState;
  keys: KeyChips;
  composer: ComposerState;
  realms: RealmsState;
}) {
  const { apps, appsRef, models, levels, subscribeTurn, daemonUrl } = platform;
  const { selAppId, selApp, showChat, showOwn, openSession } = sessions;
  const openSessionRef = useRef(openSession);
  openSessionRef.current = openSession;
  const { openSettings } = modes;
  const {
    memory,
    memoryRef,
    setMemory,
    writtenPanels,
    panelState,
    patchPanel,
    patchPanelOf,
    draftRef,
  } = kept;
  const { keyChip, keyOverrides } = keys;
  const { shownRefused } = composer;
  const { realmHost } = realms;
  /** The window's browser pages, which live in its page layer. */
  const [pageHost] = useState(createPageHost);
  /** Ends the pages of a conversation in the archive; set where the
   *  surface executor mounts. */
  const archivePages = useRef<(key: string) => void>(() => {});
  const { prefs } = useAppearance();
  const guestAppearance = useGuestAppearance();
  /** Opens a tab in the panel, or brings forward the one with its id. */
  const openTab = (tab: PanelTab) =>
    patchPanel((panel) => ({
      open: true,
      active: tab.id,
      ...(!panel.tabs.some((t) => t.id === tab.id) && { tabs: [...panel.tabs, tab] }),
    }));
  /** A web address a reply or a view links to: a browser tab in the panel
   *  when the app shows the browser panel, else the system's browser. */
  const openLink = (url: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    if (selApp?.manifest.contributes?.corePanels?.includes('browser')) {
      openTab({ id: newTabId(), kind: 'browser', title: new URL(url).host, url });
    } else void window.hearthscale.openExternal(url);
  };
  /** What a turn changed, in the panel's Diff of the repository that
   *  holds the files. */
  const showChanges = async (paths: string[]) => {
    const [first] = await reposOf(paths, selAppId ?? '');
    if (!first) return;
    const [root, inside] = first;
    openTab({
      id: newTabId(),
      kind: 'diff',
      title: 'Diff',
      source: { root, scope: 'working', paths: inside },
    });
  };
  const scheme = useScheme();
  const chatState = { app: selAppId, apps, models, scheme, openLink, showChanges, openSettings };
  const chatLive = useRef(chatState);
  chatLive.current = chatState;
  // The panels of this window for the launcher: the app's own, then
  // those of the enabled plugins attached to it.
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

  // The panel reads files, repositories and terminals through the client,
  // for the app whose window this is.
  const panelSource = useMemo<PanelSource>(
    () => ({
      home: window.hearthscale.home,
      corePanels,
      paint: `${prefs.scheme}/${prefs.light ?? ''}/${prefs.dark ?? ''}`,
      fsList: (path) => client.fs.list(path, selAppId ?? ''),
      fsRead: (path) =>
        client.fs.read(path, selAppId ?? '').catch((e: unknown) => {
          throw e instanceof ClientError ? { code: e.code, message: e.message } : e;
        }),
      repos: (again) => {
        const app = selAppId ?? '';
        const held = repoLists.current.get(app);
        if (held && !again) return held;
        const list = readRepos(app);
        list.catch(() => repoLists.current.delete(app));
        repoLists.current.set(app, list);
        return list;
      },
      refs: (root) => client.vcs.refs(root, selAppId ?? ''),
      diff: (query) => client.vcs.diff(query, selAppId ?? ''),
      diffFile: (query) => client.vcs.file(query, selAppId ?? ''),
      terminalOpen: (body) =>
        client.terminals.open({ ...body, app: selAppId ?? '' }).catch((e: unknown) => {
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
      previewAddress: (path) => window.hearthscale.files.preview(selAppId ?? '', path),
      defaultApp: (path) => window.hearthscale.files.defaultApp(path),
      openPath: (path) => void window.hearthscale.openPath(path),
      openExternal: (url) => void window.hearthscale.openExternal(url),
      pages: pageHost,
      shortcut: keyChip,
      onStep: (listener) => window.hearthscale.onPanelStep(listener),
      events: subscribeTurn,
      appPanels,
      appMark: (app, size) => {
        const record = appsRef.current.find((a) => a.id === app);
        return record ? <AppMark app={record} size={size} /> : <UiIcon name="app" size={size} />;
      },
      panelMark: ({ app, id }, size) => {
        const record = appsRef.current.find((a) => a.id === app);
        return record ? (
          <PanelMark app={record} panel={id} size={size} />
        ) : (
          <UiIcon name="app" size={size} />
        );
      },
      renderApp: (target, shown) =>
        daemonUrl ? (
          <RealmSlot
            key={realmKey(daemonUrl, target.app, appsRef.current)}
            url={daemonUrl}
            app={target.app}
            slot={{ kind: 'panel', id: target.panel, ...(target.key && { key: target.key }) }}
            shown={shown}
            appearance={guestAppearance}
            onOpenLink={(url) => chatLive.current.openLink(url)}
            {...realmHost(target.app)}
          />
        ) : null,
    }),
    [
      selAppId,
      levels,
      shownRefused,
      prefs.scheme,
      prefs.light,
      prefs.dark,
      subscribeTurn,
      appPanels,
      corePanels,
      keyOverrides,
      daemonUrl,
      guestAppearance,
    ],
  );

  // The window executes the daemon's surface commands for any app,
  // against the panel of the session each command names.
  const { hiddenTabs, forget: forgetSurface } = useSurfaceExecutor({
    subscribe: subscribeTurn,
    pages: pageHost,
    getPanel: (id) => recalled(memoryRef.current, id).panel ?? PANEL_DEFAULT,
    patchPanel: patchPanelOf,
  });
  // An archived conversation keeps no page: its record keeps the panel and
  // the composer as they stand, so a restore opens its tabs' addresses
  // again, and the agent's tab that no panel lists goes.
  archivePages.current = (key) => {
    const held = memoryRef.current[key];
    if (held?.panel) writePanel(key, held.panel);
    if (held?.shelf) writeComposer(key, { draft: held.draft ?? null, shelf: held.shelf });
    writtenPanels.current.delete(key);
    setMemory((m) => dropKey(m, key));
    forgetSurface(key);
  };
  /** Every browser tab with a page: those of each conversation the window
   *  holds, and the agent's tabs that no panel lists. */
  const browserPages = useMemo(
    () => [
      ...Object.values(memory).flatMap((held) =>
        (held.panel?.tabs ?? []).flatMap((t) =>
          t.kind === 'browser' && t.url ? [{ tab: t.id, url: t.url }] : [],
        ),
      ),
      ...hiddenTabs.map((tab) => ({ tab, url: 'about:blank' })),
    ],
    [memory, hiddenTabs],
  );
  /** What a page tells of itself, for its tab in whichever conversation's
   *  panel lists it. */
  const patchPage = useCallback(
    (tab: string, patch: Partial<PanelTab>) => {
      const held = memoryRef.current;
      const key = Object.keys(held).find((k) => held[k]?.panel?.tabs.some((t) => t.id === tab));
      if (!key) return;
      patchPanelOf(key, (panel) => ({
        tabs: panel.tabs.map((t) => (t.id === tab ? { ...t, ...patch } : t)),
      }));
    },
    [patchPanelOf],
  );
  // A realm opens and closes tabs of its own panels in this window: a
  // one-instance panel opens once, and a many-instance panel once per key
  // or anew when the opening names no key.
  useEffect(
    () =>
      window.hearthscale.realm.onPanel((request) => {
        // Only a panel this window offers opens in it.
        const declared = appPanels.find((p) => p.app === request.app && p.id === request.id);
        if (request.action !== 'close' && !declared) return;
        patchPanel((state): Partial<PanelState> => {
          if (request.action === 'close') {
            const found = state.tabs.find(
              (t) =>
                t.kind === 'app' &&
                t.app?.app === request.app &&
                t.app.panel === request.id &&
                (t.app.key ?? '') === (request.key ?? ''),
            );
            if (!found) return {};
            const tabs = state.tabs.filter((t) => t.id !== found.id);
            return {
              tabs,
              active: state.active === found.id ? (tabs.at(-1)?.id ?? null) : state.active,
            };
          }
          const found = instanceTab(state.tabs, declared!, request.key);
          if (found) {
            return {
              open: true,
              active: found.id,
              ...(request.title && {
                tabs: state.tabs.map((t) =>
                  t.id === found.id ? { ...t, title: request.title! } : t,
                ),
              }),
            };
          }
          const id = newTabId();
          return {
            open: true,
            active: id,
            tabs: [
              ...state.tabs,
              {
                id,
                kind: 'app',
                title: request.title ?? declared!.title,
                app: {
                  app: request.app,
                  panel: request.id,
                  ...(request.key && { key: request.key }),
                },
              },
            ],
          };
        });
      }),
    [appPanels, patchPanel],
  );

  // A result's view is hosted on this window's attachment: the document
  // from the daemon, an instance per hosted result, its app's tools on a
  // click inside, its context as chips of this window, its messages, a
  // draft in the composer, and the files it hands over to save.
  const views = useMemo<ViewSource>(
    () => ({
      proxyUrl: viewProxyUrl,
      resource: (app, view) => client.views.resource(app, view),
      instance: (target) =>
        client.views.instance({
          app: target.app,
          view: target.view,
          session: target.session,
          call: target.call,
        }),
      call: (instance, name, input, activation) =>
        client.views.call(instance, name, input, activation),
      read: (instance, uri) => client.views.read(instance, uri),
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
      appearance: guestAppearance,
    }),
    [guestAppearance, subscribeTurn],
  );

  // An app's window has the right panel when the app offers a panel, or
  // while a view of its conversation is open there.
  const hasPanel =
    (showChat || showOwn) &&
    (corePanels.length > 0 || appPanels.length > 0 || panelState.tabs.length > 0);
  const togglePanel = () => patchPanel((panel) => ({ open: !panel.open }));
  return {
    pageHost,
    archivePages,
    guestAppearance,
    openTab,
    chatLive,
    corePanels,
    showsDiff,
    panelSource,
    browserPages,
    patchPage,
    views,
    hasPanel,
    togglePanel,
  };
}

export type PanelsState = ReturnType<typeof usePanels>;
