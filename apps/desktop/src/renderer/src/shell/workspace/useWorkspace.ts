/**
 * The window's workspace as the shell holds it: the model's state, kept
 * across restarts in `localStorage`, the layout the workspace reported
 * last, the actions the lanes, the rail, the menus and the keys run, the
 * report of what the window shows to the platform on each change, the
 * usage events of the tabs it opens and the splits the person makes, and the
 * surfaces an agent's `workspace_open` or a view opens beside the
 * conversation that asked.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppRecord, OpenedFile, Session, WorkspaceTab } from '@hearthscale/contract';
import type { Direction, TabDrop, TabName, WorkspaceLayout } from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { appTabTitle, onRail, railSurface, type PlatformState } from '../platform.ts';
import { shellsOf } from '../slotShells.ts';
import { commandLine, FIRST_SIZE } from '../terminalTabs.ts';
import { record, tabKind } from '../telemetry.ts';
import type { TabHistory } from './history.ts';
import {
  activate,
  addTab,
  closeTab,
  closeTile,
  drop,
  focusTile,
  makeTab,
  maximize,
  newTabId,
  viewOf,
  withPath,
  openBeside,
  pageTab,
  parseWorkspace,
  renamable,
  reportOf,
  resize,
  restore,
  setTab,
  shownTiles,
  shownTree,
  single,
  splitSide,
  swap,
  tilesOf,
  tabOf,
  type AppTab,
  type Rules,
  type ShellPage,
  type SurfaceContent,
  type Tab,
  type TabContent,
  type WorkspaceState,
} from './model.ts';

const KEPT = 'shell:workspace';

/** Keeps the workspace for the next start. The tool results of the view
 *  and result tabs are what can make it larger than the window's storage
 *  takes; then it is kept without those tabs, which end with the window. */
function keep(state: WorkspaceState): void {
  const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
  try {
    localStorage.setItem(KEPT, JSON.stringify(state));
    return;
  } catch (e) {
    console.error(`the workspace is kept without its view and result tabs: ${words(e)}`);
  }
  const light = Object.values(state.tabs).reduce(
    (s, tab) => (tab.kind === 'view' || tab.kind === 'result' ? closeTab(s, tab.id) : s),
    state,
  );
  try {
    localStorage.setItem(KEPT, JSON.stringify(light));
  } catch (e) {
    console.error(`the workspace is not kept: ${words(e)}`);
  }
}

/** What the platform is told of a tab: an app's own tab as its rail
 *  surface, a surface's tab as the surface of that id the app places in a
 *  tab, each with the title its tab shows; every other tab is the shell's
 *  own and is not told. */
function reported(tab: Tab, apps: AppRecord[], sessions: Session[]): WorkspaceTab | null {
  if (tab.kind === 'app') {
    const record = apps.find((a) => a.id === tab.app);
    const surface = record && railSurface(record)?.id;
    if (!surface) return null;
    return {
      app: tab.app,
      surface,
      title: appTabTitle(tab, record, sessions),
      ...(tab.session && { session: tab.session }),
    };
  }
  if (tab.kind === 'surface') {
    const { app, surface, title } = tab;
    const placed = apps
      .find((a) => a.id === app)
      ?.manifest.surfaces?.some((s) => s.id === surface && s.placements.includes('tab'));
    return placed ? { app, surface, title } : null;
  }
  return null;
}

/** The conversation a tab names. */
const sessionOf = (tab: Tab | undefined) => (tab?.kind === 'app' ? tab.session : null);

export function useWorkspace({ platform }: { platform: PlatformState }) {
  const { apps, appsRef, sessions, subscribeTurn, daemon } = platform;
  const kept = useRef<WorkspaceState | null>(null);
  const [state, setState] = useState<WorkspaceState>(() => {
    kept.current = parseWorkspace(localStorage.getItem(KEPT) ?? '');
    return kept.current ?? single(makeTab({ kind: 'launcher' }));
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  /** The layout the workspace reported last, for the rules and the
   *  report. */
  const layoutRef = useRef<WorkspaceLayout | null>(null);
  /** The tab whose title its lane edits in place. */
  const [renaming, setRenaming] = useState<string | null>(null);
  /** The app tab the person met last: the one in front of the tile with
   *  focus, or the one that was there before the focus moved to a tab of
   *  another kind. */
  const [recent, setRecent] = useState<string | null>(null);
  /** Each body registers its history under its tab's id, with one identity
   *  of the registrar for its whole life. */
  const histories = useRef(new Map<string, TabHistory>());
  const registrars = useRef(new Map<string, (history: TabHistory | null) => void>());
  const historyOf = (id: string) => {
    let register = registrars.current.get(id);
    if (!register) {
      register = (history) => {
        if (history) histories.current.set(id, history);
        else histories.current.delete(id);
      };
      registrars.current.set(id, register);
    }
    return register;
  };
  useEffect(() => {
    for (const id of [...registrars.current.keys()]) {
      if (!(id in state.tabs)) registrars.current.delete(id);
    }
  }, [state.tabs]);

  /** The rules of the last layout; before the first one, no tile has room
   *  and none has a neighbour. */
  const rules = useCallback(
    (s: WorkspaceState): Rules =>
      layoutRef.current ?? {
        hasRoom: () => false,
        neighbour: () => null,
        readingOrder: () => shownTiles(s).map((t) => t.id),
      },
    [],
  );

  useEffect(() => keep(state), [state]);

  const tiles = shownTiles(state);
  const focused = tiles.find((t) => t.id === state.focus) ?? tiles[0]!;
  const front = state.tabs[focused.active];
  if (front?.kind === 'app' && recent !== front.id) setRecent(front.id);
  const current: AppTab | null =
    front?.kind === 'app'
      ? front
      : (() => {
          const held = recent ? state.tabs[recent] : undefined;
          if (held?.kind === 'app') return held;
          const first = tiles.flatMap((t) => t.tabs).find((id) => state.tabs[id]?.kind === 'app');
          return first ? (state.tabs[first] as AppTab) : null;
        })();

  /** The tile on screen that holds a tab. */
  const tileOf = (s: WorkspaceState, tab: string) =>
    shownTiles(s).find((t) => t.tabs.includes(tab)) ?? null;
  /** The tile the conversation on screen is in, else the focused one. */
  const homeTile = (s: WorkspaceState) => (current && tileOf(s, current.id)?.id) ?? s.focus;

  /** An app's own tab content: the app on its newest conversation, or on
   *  a new one when it has none. */
  const appContent = (app: string): TabContent => ({
    kind: 'app',
    app,
    session: sessions.find((s) => s.app === app)?.id ?? null,
  });

  /** Brings forward the tab of an app: in the focused tile, else in any
   *  tile; answers whether one was there. */
  const bringApp = (s: WorkspaceState, app: string): WorkspaceState | null => {
    const ofApp = (id: string) => {
      const tab = s.tabs[id];
      return tab?.kind === 'app' && tab.app === app;
    };
    const here = shownTiles(s).find((t) => t.id === s.focus);
    const inFront = shownTiles(s).find((t) => ofApp(t.active));
    if (here && ofApp(here.active)) return s;
    if (inFront) return focusTile(s, inFront.id);
    const held =
      here?.tabs.find(ofApp) ??
      shownTiles(s)
        .flatMap((t) => t.tabs)
        .find(ofApp);
    return held ? activate(s, held) : null;
  };

  /** Puts content in the focused tile: a launcher in front takes it, and
   *  otherwise it opens as a new tab there; with `besideMax`, from a
   *  maximized tile it opens as a new tile beside it. */
  const intoFocused = (s: WorkspaceState, content: TabContent, besideMax = false) => {
    const here = shownTiles(s).find((t) => t.id === s.focus)!;
    const inFront = s.tabs[here.active];
    if (inFront?.kind === 'launcher') {
      return activate(setTab(s, tabOf(inFront.id, content)), inFront.id);
    }
    const tab = makeTab(content);
    return besideMax && s.max
      ? openBeside(s, rules(s), s.max.tile, splitSide(rules(s), s.max.tile), tab)
      : addTab(s, here.id, tab);
  };

  /** Opens an app in the focused tile: its tab comes forward where one is
   *  open, a launcher in front takes it, and otherwise it opens as a new
   *  tab; from a maximized tile it opens as a new tile beside it. */
  const openApp = (app: string) => {
    setState((s) => bringApp(s, app) ?? intoFocused(s, appContent(app), true));
  };

  /** Shows a conversation: its tab comes forward where one shows it;
   *  otherwise the tab of its app in front of the focused tile, else one
   *  in that tile, changes to it; otherwise it opens as a new tab there. */
  const showConversation = (app: string, session: string | null) => {
    const content: TabContent = { kind: 'app', app, session };
    setState((s) => {
      if (session) {
        const showing = shownTiles(s)
          .flatMap((t) => t.tabs)
          .find((id) => sessionOf(s.tabs[id]) === session);
        if (showing) return activate(s, showing);
      }
      const here = shownTiles(s).find((t) => t.id === s.focus)!;
      const ofApp = (id: string) => {
        const tab = s.tabs[id];
        return tab?.kind === 'app' && tab.app === app;
      };
      const held = ofApp(here.active) ? here.active : here.tabs.find(ofApp);
      if (held) {
        return activate(setTab(s, tabOf(held, { ...content, ...viewOf(s.tabs[held]) })), held);
      }
      return intoFocused(s, content);
    });
  };

  /** A tab changes to another conversation of its app, or to a new one,
   *  and comes to the front with the focus; `inPlace`, when its own view
   *  moved its chat, it changes where it stands and the focus stays. */
  const showSession = (tab: string, session: string | null, inPlace = false) =>
    setState((s) => {
      const held = s.tabs[tab];
      if (held?.kind !== 'app') return s;
      const shown = setTab(s, {
        id: tab,
        kind: 'app',
        app: held.app,
        session,
        ...viewOf(held),
      });
      return inPlace ? shown : activate(shown, tab);
    });

  /** Every tab that shows a conversation that went shows a new one of its
   *  app. */
  const forgetSession = (session: string) =>
    setState((s) => {
      let next = s;
      for (const tab of Object.values(s.tabs)) {
        if (tab.kind === 'app' && tab.session === session) {
          next = setTab(next, { ...tab, session: null });
        }
      }
      return next;
    });

  /** Opens a tab near a conversation, the one on screen unless `near`
   *  names a session: in the tile beside its tile on the lane's Split side
   *  when one lies there, else by the split rules. The focus stays. A tab
   *  whose page exists already keeps the id `near` names. */
  const openNear = (content: TabContent, near: { id?: string; session?: string } = {}): string => {
    const tab = near.id ? tabOf(near.id, content) : makeTab(content);
    setState((s) => {
      const showing = near.session
        ? shownTiles(s).find((t) => t.tabs.some((id) => sessionOf(s.tabs[id]) === near.session))
        : undefined;
      const home = showing?.id ?? homeTile(s);
      const side: Direction = splitSide(rules(s), home);
      const beside = s.max ? null : rules(s).neighbour(home, side);
      return beside
        ? addTab(s, beside, tab, false)
        : openBeside(s, rules(s), home, side, tab, false);
    });
    return tab.id;
  };

  /** Opens a tab in the focused tile, in front. */
  const openHere = (content: TabContent): string => {
    const tab = makeTab(content);
    setState((s) => addTab(s, s.focus, tab));
    return tab.id;
  };

  /** Opens the person's own shell in a folder, types a program's command
   *  line into it, and shows it in a terminal tab in front of the focused
   *  tile. The shell holds the line before the tab draws it at the tab's
   *  size. */
  const openTerminal = async (cwd: string, program: string, args: string[]) => {
    const id = newTabId();
    const opened = await client.terminals.open({ id, cwd, ...FIRST_SIZE });
    await client.terminals.write(id, `${commandLine(opened.shell, program, args)}\r`);
    setState((s) => addTab(s, s.focus, tabOf(id, { kind: 'terminal', cwd })));
  };

  /** Opens a tab in the tile of another tab, in front. */
  const openBy = (beside: string, content: TabContent): string => {
    const tab = makeTab(content);
    setState((s) => {
      const tile = tileOf(s, beside);
      return tile ? addTab(s, tile.id, tab) : s;
    });
    return tab.id;
  };

  /** Changes a surface's tab as its page reports. */
  const patchSurface = useCallback(
    (tab: string, patch: Partial<Pick<SurfaceContent, 'title' | 'icon'>>) => {
      setState((s) => {
        const held = s.tabs[tab];
        return held?.kind === 'surface' ? setTab(s, { ...held, ...patch }) : s;
      });
    },
    [],
  );

  /** Marks a tab an agent's command drives: a surface's tab, or an app's
   *  own tab that shows the surface it places in the rail. */
  const drive = useCallback((tab: string) => {
    setState((s) => {
      const held = s.tabs[tab];
      return held?.kind === 'surface' || held?.kind === 'app'
        ? setTab(s, { ...held, driven: true })
        : s;
    });
  }, []);

  /** Opens a page of the shell's own at a place: its tab comes forward
   *  there where one is open; otherwise a launcher in front of the focused
   *  tile takes it, or it opens as a new tab there. */
  const openPage = (page: ShellPage) =>
    setState((s) => {
      const open = pageTab(s, page.kind);
      if (open) return activate(setTab(s, { ...open, page }), open.id);
      return intoFocused(s, { kind: 'page', page, title: null });
    });

  /** Moves a page tab to another place of its page. */
  const setPage = useCallback((tab: string, page: ShellPage) => {
    setState((s) => {
      const held = s.tabs[tab];
      return held?.kind === 'page' ? setTab(s, { ...held, page }) : s;
    });
  }, []);

  /** Names a view's tab as the view asks: an app's own tab keeps the
   *  view's title and mark beside the conversation it shows, and so does
   *  the tab of a result's view; a surface's tab takes them in place of
   *  its surface's. A field left out stays; null gives back the tab's
   *  own. */
  const nameView = useCallback((tab: string, change: TabName) => {
    setState((s) => {
      const held = s.tabs[tab];
      if (held?.kind === 'app' || held?.kind === 'view' || held?.kind === 'result') {
        const { title, icon, ...rest } = held;
        const next = { title, icon, ...change };
        return setTab(s, {
          ...rest,
          ...(next.title && { title: next.title }),
          ...(next.icon && { icon: next.icon }),
        });
      }
      if (held?.kind !== 'surface') return s;
      const declared = appsRef.current
        .find((a) => a.id === held.app)
        ?.manifest.surfaces?.find((x) => x.id === held.surface)?.title;
      const { icon, ...rest } = held;
      const next = { icon, ...change };
      return setTab(s, {
        ...rest,
        ...(change.title !== undefined && { title: change.title ?? declared ?? rest.title }),
        ...(next.icon && { icon: next.icon }),
      });
    });
  }, []);

  /** Names the place a page tab shows, as its page reads it. */
  const titlePage = useCallback((tab: string, title: string) => {
    setState((s) => {
      const held = s.tabs[tab];
      return held?.kind === 'page' && held.title !== title ? setTab(s, { ...held, title }) : s;
    });
  }, []);

  /** Ends the shells of a tab with it, the shell of a terminal tab and
   *  those of a view's terminal slots: the tab is the only way back. */
  const endTerminals = (tab: string) => {
    const own = stateRef.current.tabs[tab]?.kind === 'terminal' ? [tab] : [];
    for (const id of [...own, ...shellsOf(tab)]) void client.terminals.close(id).catch(() => {});
  };

  /** A split the person makes, by a press or by dropping a tab on a
   *  tile's edge: the tile it adds is recorded. */
  const splitWith = (change: (s: WorkspaceState) => WorkspaceState) => {
    const s = stateRef.current;
    if (tilesOf(change(s).tree).length > tilesOf(s.tree).length) {
      record({ event: 'tile_split', properties: {} });
    }
    setState(change);
  };

  const actions = {
    split: (tile: string, direction: Direction) =>
      splitWith((s) => openBeside(s, rules(s), tile, direction, makeTab({ kind: 'launcher' }))),
    maximize: (tile: string) => setState((s) => maximize(s, rules(s), tile)),
    restore: () => setState(restore),
    swap: (tile: string, side: Direction) => setState((s) => swap(s, rules(s), tile, side)),
    /** The tile across `side` of a tile on screen, as the split rules find
     *  it; null where none lies. */
    neighbour: (tile: string, side: Direction) => rules(stateRef.current).neighbour(tile, side),
    plus: (tile: string) => setState((s) => addTab(s, tile, makeTab({ kind: 'launcher' }))),
    /** What the launcher chose, in place of the launcher. */
    fill: (tab: string, content: TabContent) =>
      setState((s) => {
        if (s.tabs[tab]?.kind !== 'launcher') return s;
        return activate(setTab(s, tabOf(tab, content)), tab);
      }),
    /** Starts the edit in place of a tab's title, from a double press or
     *  the tile menu, for a tab that takes a title of its own. */
    startRename: (tab: string) => {
      if (renamable(stateRef.current.tabs[tab])) setRenaming(tab);
    },
    /** Ends the edit in place: the new title, or null to keep the old. */
    endRename: (tab: string, title: string | null) => {
      setRenaming(null);
      if (title !== null) actions.renameTab(tab, title);
    },
    renameTab: (tab: string, title: string) => {
      const held = stateRef.current.tabs[tab];
      if (held?.kind === 'app' && held.session) {
        void client.sessions.patch(held.session, { title }).catch(() => {});
      } else if (held?.kind === 'surface') patchSurface(tab, { title });
    },
    closeTab: (tab: string) => {
      endTerminals(tab);
      setState((s) => closeTab(s, tab));
    },
    closeTile: (tile: string) => {
      const s = stateRef.current;
      const held = tilesOf(s.max ? restore(s).tree : s.tree).find((t) => t.id === tile);
      for (const tab of held?.tabs ?? []) endTerminals(tab);
      setState((now) => closeTile(now, tile));
    },
    activate: (tab: string) => setState((s) => activate(s, tab)),
    /** Brings a tab to the front of its tile; the focus stays. */
    front: (tab: string) => setState((s) => activate(s, tab, false)),
    focusTile: (tile: string) => setState((s) => focusTile(s, tile)),
    focusTab: (tab: string) =>
      setState((s) => {
        const tile = tileOf(s, tab);
        return tile ? focusTile(s, tile.id) : s;
      }),
    resize: (split: string, ratio: number) => setState((s) => resize(s, split, ratio)),
    drop: (at: TabDrop) => splitWith((s) => drop(s, rules(s), at)),
    laidOut: (layout: WorkspaceLayout) => {
      layoutRef.current = layout;
      report.current();
    },
    openApp,
    showConversation,
    showSession,
    forgetSession,
    openNear,
    openHere,
    openBy,
    openTerminal,
    patchSurface,
    drive,
    openPage,
    setPage,
    titlePage,
    nameView,
  };

  /** Runs a bound command of the tiles; answers whether it applied. */
  const runCommand = (command: string): boolean => {
    const s = stateRef.current;
    switch (command) {
      case 'tile.split':
        actions.split(s.max ? s.max.tile : s.focus, 'right');
        return true;
      case 'tile.maximize':
        if (s.max) actions.restore();
        else if (tilesOf(s.tree).length > 1) actions.maximize(s.focus);
        else return false;
        return true;
      case 'tile.close': {
        const tile = shownTiles(s).find((t) => t.id === s.focus);
        if (tile) actions.closeTab(tile.active);
        return true;
      }
      case 'navigate.back':
      case 'navigate.forward': {
        const tile = shownTiles(s).find((t) => t.id === s.focus);
        const history = tile && histories.current.get(tile.active);
        if (command === 'navigate.back') history?.back();
        else history?.forward();
        return true;
      }
    }
    return false;
  };

  // The first catalogue: a kept workspace lets go of the tabs of apps that
  // are gone and of conversations that are; a first start opens the first
  // app with a window on its newest conversation.
  const booted = useRef(false);
  /** The tabs as the last change left them, from the workspace the boot
   *  opens on; null before the boot. */
  const seenTabs = useRef<Record<string, Tab> | null>(null);
  const boot = useCallback((catalogue: AppRecord[], first: string | null, list: Session[]) => {
    booted.current = true;
    seenTabs.current = stateRef.current.tabs;
    if (!kept.current) {
      if (first) {
        const session = list.find((s) => s.app === first)?.id ?? null;
        const opened = single(makeTab({ kind: 'app', app: first, session }));
        seenTabs.current = opened.tabs;
        setState(opened);
      }
      return;
    }
    for (const tab of goneTabs(stateRef.current, catalogue)) endTerminals(tab);
    setState((s) => prune(s, catalogue));
    for (const tab of Object.values(stateRef.current.tabs)) {
      const session = sessionOf(tab);
      if (!session || list.some((row) => row.id === session)) continue;
      void client.sessions.get(session).then(
        (summary) => {
          if (summary.archived) forgetSession(session);
        },
        () => forgetSession(session),
      );
    }
  }, []);

  // A tab that opens after the boot is recorded, and so is a launcher that
  // becomes another tab.
  useEffect(() => {
    const before = seenTabs.current;
    if (!before) return;
    seenTabs.current = state.tabs;
    for (const tab of Object.values(state.tabs)) {
      const was = before[tab.id];
      if (!was || (was.kind === 'launcher' && tab.kind !== 'launcher')) {
        record({ event: 'tab_opened', properties: { kind: tabKind(tab) } });
      }
    }
  }, [state.tabs]);

  // A catalogue that changes lets go of the tabs of an app that left; the
  // first app the rail shows that arrives in a window with no app opens in
  // a launcher in front of the focused tile.
  useEffect(() => {
    if (!booted.current) return;
    for (const tab of goneTabs(stateRef.current, apps)) endTerminals(tab);
    setState((s) => {
      const next = prune(s, apps);
      const anyApp = Object.values(next.tabs).some((t) => t.kind === 'app');
      const here = shownTiles(next).find((t) => t.id === next.focus)!;
      const inFront = next.tabs[here.active];
      const arrived = apps.find(onRail);
      if (anyApp || !arrived || inFront?.kind !== 'launcher') return next;
      return setTab(next, { id: inFront.id, kind: 'app', app: arrived.id, session: null });
    });
  }, [apps]);

  // Each change of what the window shows is reported, once laid out; a
  // daemon that came back is a new instance and hears it again.
  const instance = daemon?.kind === 'running' ? daemon.instanceId : null;
  const sent = useRef<string | null>(null);
  /** The answer to the last report sent, which a change the platform must
   *  hear before the next call waits for. */
  const answered = useRef<Promise<void>>(Promise.resolve());
  const report = useRef(() => {});
  report.current = () => {
    const layout = layoutRef.current;
    if (!layout || !instance) return;
    const body = reportOf(stateRef.current, layout.readingOrder(), (tab) =>
      reported(tab, apps, sessions),
    );
    if (!body) return;
    const said = `${instance}:${JSON.stringify(body)}`;
    if (sent.current === said) return;
    sent.current = said;
    answered.current = client.workspace.report(body).catch(() => {
      sent.current = null;
    });
  };
  useEffect(() => report.current(), [state, apps, sessions, instance]);

  /** Opens a surface an app's manifest places in the rail or a tab, beside
   *  the tile that shows the conversation `near`, else beside the focused
   *  tile, by the split rules, and the focus stays where it is; or with
   *  `here`, in the focused tile, as the app opens there. A tab that shows
   *  the surface comes forward, on the address `path` names when it names
   *  one. The rail's surface opens as the app's own tab, a view or web
   *  page placed in a tab as a surface's tab; a view opens a file in a tab
   *  of its own for each file. No surface shows a conversation. Answers why
   *  the window cannot open it, or null. */
  const openSurface = useRef<
    (
      app: string,
      surface: string,
      near: string | null,
      at?: { path?: string; file?: OpenedFile; here?: boolean },
    ) => string | null
  >(() => null);
  openSurface.current = (app, surface, near, at = {}) => {
    const record = appsRef.current.find((a) => a.id === app);
    const declared = record?.manifest.surfaces?.find(
      (s) => s.id === surface && (s.placements.includes('rail') || s.placements.includes('tab')),
    );
    if (!record || !declared) {
      return `${record?.manifest.name ?? app} places no surface "${surface}" in the rail or a tab`;
    }
    const { path, file } = at;
    if (path !== undefined && declared.kind !== 'view') {
      return `"${declared.title}" is a web page, which opens on no address`;
    }
    const own = railSurface(record)?.id === surface && file === undefined;
    const content: TabContent = own
      ? { ...appContent(app), ...(path !== undefined && { path }) }
      : {
          kind: 'surface',
          app,
          surface,
          title: declared.title,
          ...(file && { file }),
          ...(path !== undefined && { path }),
        };
    setState((s) => {
      const shows = (tab: Tab | undefined) =>
        own
          ? tab?.kind === 'app' && tab.app === app
          : tab?.kind === 'surface' &&
            tab.app === app &&
            tab.surface === surface &&
            tab.file?.resourceUri === file?.resourceUri;
      const open = shownTiles(s)
        .flatMap((t) => t.tabs)
        .find((id) => shows(s.tabs[id]));
      if (open) {
        const moved = path === undefined ? s : setTab(s, withPath(s.tabs[open]!, path));
        return activate(moved, open, at.here === true);
      }
      if (at.here) return intoFocused(s, content, true);
      const showing = near
        ? shownTiles(s).find((t) => t.tabs.some((id) => sessionOf(s.tabs[id]) === near))
        : undefined;
      const asking = showing?.id ?? s.focus;
      return openBeside(s, rules(s), asking, splitSide(rules(s), asking), makeTab(content), false);
    });
    return null;
  };
  // An agent's workspace_open and a backend's surfaces.show open beside
  // the conversation that asked.
  useEffect(
    () =>
      subscribeTurn((event) => {
        if (event.type === 'workspace.open') {
          openSurface.current(event.open.app, event.open.surface, event.open.from, {
            ...(event.open.path !== undefined && { path: event.open.path }),
            ...(event.open.file !== undefined && { file: event.open.file }),
          });
        }
      }),
    [subscribeTurn],
  );

  /** The tree on screen, one object while it does not change: a new
   *  object is what moves the tiles. */
  const tree = useMemo(() => shownTree(state), [state.tree, state.max]);

  return {
    state,
    tree,
    renaming,
    current,
    /** The page of the shell's own in front of the tile with focus. */
    frontPage: front?.kind === 'page' ? front.page : null,
    focus: state.focus,
    maximized: state.max !== null,
    tileCount: tilesOf(state.tree).length,
    boot,
    runCommand,
    historyOf,
    openSurface: (...args: Parameters<typeof openSurface.current>) => openSurface.current(...args),
    /** Settles once the platform answered the last report the window sent. */
    reported: () => answered.current,
    ...actions,
  };
}

/** The tabs of apps the catalogue no longer holds. */
function goneTabs(state: WorkspaceState, catalogue: AppRecord[]): string[] {
  return Object.values(state.tabs).flatMap((tab) =>
    'app' in tab && !catalogue.some((a) => a.id === tab.app) ? [tab.id] : [],
  );
}

/** The workspace without the tabs of apps the catalogue no longer holds. */
function prune(state: WorkspaceState, catalogue: AppRecord[]): WorkspaceState {
  return goneTabs(state, catalogue).reduce(closeTab, state);
}

export type WorkspaceHook = ReturnType<typeof useWorkspace>;
