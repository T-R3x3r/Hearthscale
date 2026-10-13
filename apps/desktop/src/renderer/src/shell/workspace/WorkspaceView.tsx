/**
 * The workspace on screen: the tiles of the window's split tree, each tab
 * described for its lane and its hover card's picture and drawn once in the
 * stable layer unless its surface is discarded, the person's gestures
 * handed to the workspace's actions, and the back and forward presses
 * routed to the tab they belong to.
 */
import { useEffect, useRef } from 'react';
import { Workspace, type LaneControl } from '@hearthscale/ui';
import { useShell } from '../context.ts';
import { appOpened } from '../telemetry.ts';
import { TranscriptViews } from '../transcriptViews.tsx';
import type { TabHistory } from './history.ts';
import { useDiscarded } from './lifecycle.ts';
import { shownTiles, type Tab } from './model.ts';
import { usePictures } from './previews.ts';
import { reloadable, TabSurface, useDescriptor } from './surfaces.tsx';
import { pruneWidgetStates } from './widgetState.ts';

export function WorkspaceView() {
  const { workspace, keys, panels, menus, platform } = useShell();
  const describe = useDescriptor();
  const { state } = workspace;

  // Each body registers its history under its tab's id, with one identity
  // of the registrar for its whole life; a back or forward press goes to
  // the tab it was made over, or, from a guest page, to the tab in front
  // of the tile with focus.
  const histories = useRef(new Map<string, TabHistory>());
  const registrars = useRef(new Map<string, (history: TabHistory | null) => void>());
  const registrarFor = (id: string) => {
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
  const step = (tab: string, direction: 'back' | 'forward') => {
    const history = histories.current.get(tab);
    (direction === 'back' ? history?.back : history?.forward)?.();
  };
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(
    () =>
      window.hearthscale.onTabStep((direction) => {
        const s = stateRef.current;
        const tile = shownTiles(s).find((t) => t.id === s.focus);
        if (tile) step(tile.active, direction);
      }),
    [],
  );
  // A surface's id is its tab's.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      const tab = (e.target as Element | null)?.closest<HTMLElement>('.hs-surface')?.dataset
        .surface;
      if (!tab) return;
      e.preventDefault();
      step(tab, e.button === 3 ? 'back' : 'forward');
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);
  useEffect(() => {
    for (const id of [...registrars.current.keys()]) {
      if (!(id in state.tabs)) registrars.current.delete(id);
    }
  }, [state.tabs]);
  // A view's saved state and its page's address go with its tab.
  useEffect(
    () =>
      pruneWidgetStates((key) => {
        const place = /^(tab|web):(.*)$/.exec(key);
        return (
          !place || place[2]! in state.tabs || panels.hiddenTabs.some((h) => h.tab === place[2])
        );
      }),
    [state.tabs, panels.hiddenTabs],
  );
  const tree = workspace.tree;
  const fronts = new Set(shownTiles(state).map((t) => t.active));
  // The tabs an agent opened that no tile lists yet keep their surfaces,
  // unseen, under the ids they take when they are listed.
  const hidden = panels.hiddenTabs
    .filter((h) => !(h.tab in state.tabs))
    .map((h): Tab => ({
      id: h.tab,
      kind: 'surface',
      app: h.app,
      surface: h.surface,
      title: h.title,
      driven: true,
    }));
  // A tab a running turn drives stays loaded as one in front does.
  const discarded = useDiscarded(
    new Set([...fronts, ...panels.drivenTabs]),
    [...Object.values(state.tabs), ...hidden].flatMap((t) =>
      reloadable(t, platform.apps) ? [t.id] : [],
    ),
  );
  const pictures = usePictures(fronts, Object.keys(state.tabs));
  const tabs = Object.fromEntries(
    Object.values(state.tabs).map((t) => {
      const preview = pictures.get(t.id);
      return [t.id, { ...describe(t), ...(preview && { preview }) }];
    }),
  );
  const surfaces = [...Object.values(state.tabs), ...hidden]
    .filter((tab) => !discarded.has(tab.id))
    .map((tab) => ({
      id: tab.id,
      content: <TabSurface tab={tab} front={fronts.has(tab.id)} history={registrarFor(tab.id)} />,
    }));
  const shortcut = (control: LaneControl) =>
    control === 'split'
      ? keys.keyChip('tile.split')
      : control === 'maximize' || control === 'restore'
        ? keys.keyChip('tile.maximize')
        : undefined;
  return (
    <TranscriptViews>
      <Workspace
        tree={tree}
        tabs={tabs}
        surfaces={surfaces}
        maximized={workspace.maximized}
        shortcut={shortcut}
        onActivate={(_tile, tab) => {
          const pressed = state.tabs[tab];
          if (pressed && 'app' in pressed && !fronts.has(tab)) {
            appOpened(pressed.app, 'tab', platform.apps);
          }
          workspace.activate(tab);
        }}
        onClose={(_tile, tab) => workspace.closeTab(tab)}
        renaming={workspace.renaming}
        onRenameStart={(_tile, tab) => workspace.startRename(tab)}
        onRename={(_tile, tab, title) => workspace.endRename(tab, title)}
        onPlus={workspace.plus}
        onSplit={workspace.split}
        onMaximize={workspace.maximize}
        onRestore={workspace.restore}
        onMenu={(tile, e) => menus.openMenu('tile', tile, e)}
        menuTile={menus.menu?.key === 'tile' ? menus.menuTarget : null}
        onResize={workspace.resize}
        onDrop={workspace.drop}
        onFocus={workspace.focusTile}
        onLayout={workspace.laidOut}
      />
    </TranscriptViews>
  );
}
