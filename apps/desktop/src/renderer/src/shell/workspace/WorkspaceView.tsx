/**
 * The workspace on screen: the tiles of the window's split tree, each tab
 * described for its lane and its hover card's picture and drawn once in the
 * stable layer unless its surface is discarded, and the person's gestures
 * handed to the workspace's actions.
 */
import { useEffect } from 'react';
import { Workspace, type LaneControl } from '@hearthscale/ui';
import { useShell } from '../context.ts';
import { appOpened } from '../telemetry.ts';
import { TranscriptViews } from '../transcriptViews.tsx';
import { useDiscarded } from './lifecycle.ts';
import { shownTiles, type Tab } from './model.ts';
import { usePictures } from './previews.ts';
import { reloadable, TabSurface, useDescriptor } from './surfaces.tsx';
import { pruneWidgetStates } from './widgetState.ts';

export function WorkspaceView() {
  const { workspace, keys, panels, menus, platform } = useShell();
  const describe = useDescriptor();
  const { state } = workspace;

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
      content: (
        <TabSurface tab={tab} front={fronts.has(tab.id)} history={workspace.historyOf(tab.id)} />
      ),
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
