/**
 * The window's menus: the menu open and what it acts on, the menu of a
 * tile, the menu of an app's rail plate, and the places a file may open
 * in.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  anchorFrom,
  CloseGlyph,
  ExternalGlyph,
  GearGlyph,
  MaximizeGlyph,
  MDivider,
  MenuSurface,
  MItem,
  PencilGlyph,
  PlusGlyph,
  popupRoot,
  RestoreGlyph,
  RunGlyph,
  SplitGlyph,
  SwapGlyph,
  Toggle,
  spaces,
  type Direction,
  type MenuAnchor,
} from '@hearthscale/ui';
import { fileKind } from '@hearthscale/contract';
import { client } from '../platform.ts';
import { AppMark } from './AppMark.tsx';
import { SYSTEM_APP } from '../../../shared/system-app.ts';
import { useShell } from './context.ts';
import { notifyRefusal } from './panels.tsx';
import { kindOf, openersOf, railSurface, systemShows } from './platform.ts';
import { appPage } from './settings/corePages.tsx';
import { problemWords } from './words.ts';
import { renamable, shownTiles } from './workspace/model.ts';

export function useMenus() {
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  /** What the open menu acts on: the tile whose menu it is. */
  const [menuTarget, setMenuTarget] = useState<string | null>(null);

  const closeMenus = useCallback(() => {
    setMenu(null);
    setMenuTarget(null);
  }, []);

  /** Opens the menu of one key on one target, or closes it when the same
   *  menu is open. */
  const openMenu = (key: string, target: string, e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation();
    if (menu?.key === key) {
      closeMenus();
      return;
    }
    setMenuTarget(target);
    setMenu(anchorFrom(key, e));
  };
  /** Opens the menu of one key on one target at an element. */
  const openAt = (key: string, target: string, element: HTMLElement) => {
    setMenuTarget(target);
    setMenu({ key, element });
  };
  /** The point a menu over a large element opens at, while it is open. */
  const spot = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (menu) return;
    spot.current?.remove();
    spot.current = null;
  }, [menu]);
  /** Opens the menu of one key on one target in the upper middle of an
   *  element too large for a menu at its edge, such as a view's frame. */
  const openOver = (key: string, target: string, element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    const at = document.createElement('span');
    at.className = 'hs-menu-spot';
    at.style.left = `${box.left + box.width / 2}px`;
    at.style.top = `${box.top + box.height / 3}px`;
    popupRoot(element).append(at);
    spot.current?.remove();
    spot.current = at;
    openAt(key, target, at);
  };
  return { menu, menuTarget, closeMenus, openMenu, openAt, openOver };
}

export type MenusState = ReturnType<typeof useMenus>;

const SPLITS: { direction: Direction; label: string }[] = [
  { direction: 'right', label: 'Split right' },
  { direction: 'left', label: 'Split left' },
  { direction: 'up', label: 'Split up' },
  { direction: 'down', label: 'Split down' },
];

const SWAPS: { direction: Direction; label: string }[] = [
  { direction: 'left', label: 'Swap left' },
  { direction: 'right', label: 'Swap right' },
  { direction: 'up', label: 'Swap up' },
  { direction: 'down', label: 'Swap down' },
];

/** The menu of a tile, from its lane: a new tab, the four splits, a swap
 *  toward each side where a tile lies, Maximize or Restore, the in-place
 *  rename of the tab in front, and the tile's close. */
export function TileMenu() {
  const shell = useShell();
  const { menu, menuTarget, closeMenus } = shell.menus;
  const { keyChip } = shell.keys;
  const { workspace } = shell;
  const tile =
    menu?.key === 'tile' ? shownTiles(workspace.state).find((t) => t.id === menuTarget) : null;
  if (!menu || !tile) return null;
  const run = (action: () => void) => () => {
    closeMenus();
    action();
  };
  const chip = (command: string) => {
    const keys = keyChip(command);
    return keys ? { chip: keys } : {};
  };
  return (
    <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={spaces(55)}>
      <MItem
        icon={<PlusGlyph size={14} />}
        label="New tab"
        onClick={run(() => workspace.plus(tile.id))}
      />
      <MDivider />
      {SPLITS.map(({ direction, label }) => (
        <MItem
          key={direction}
          icon={<SplitGlyph size={14} />}
          label={label}
          {...(direction === 'right' && chip('tile.split'))}
          onClick={run(() => workspace.split(tile.id, direction))}
        />
      ))}
      {SWAPS.filter(({ direction }) => workspace.neighbour(tile.id, direction)).map(
        ({ direction, label }) => (
          <MItem
            key={direction}
            icon={<SwapGlyph size={14} />}
            label={label}
            onClick={run(() => workspace.swap(tile.id, direction))}
          />
        ),
      )}
      {workspace.maximized ? (
        <MItem
          icon={<RestoreGlyph size={14} />}
          label="Restore"
          {...chip('tile.maximize')}
          onClick={run(workspace.restore)}
        />
      ) : (
        workspace.tileCount > 1 && (
          <MItem
            icon={<MaximizeGlyph size={14} />}
            label="Maximize"
            {...chip('tile.maximize')}
            onClick={run(() => workspace.maximize(tile.id))}
          />
        )
      )}
      <MItem
        icon={<PencilGlyph size={14} />}
        label="Rename tab"
        disabled={!renamable(workspace.state.tabs[tile.active])}
        onClick={run(() => workspace.startRename(tile.active))}
      />
      <MItem
        icon={<CloseGlyph size={14} />}
        label="Close tile"
        onClick={run(() => workspace.closeTile(tile.id))}
      />
    </MenuSurface>
  );
}

/** The menu of an app's rail plate: the quick actions of its rail
 *  surface, each a call of the app's tool as the person's act, then the
 *  app's settings page. A quick action whose result names a view opens
 *  that view as a tab of the focused tile; one that fails says why in a
 *  notice. */
export function RailMenu() {
  const shell = useShell();
  const { menu, menuTarget, closeMenus } = shell.menus;
  const { platform, pages, workspace } = shell;
  const record = menu?.key === 'rail' ? platform.apps.find((a) => a.id === menuTarget) : undefined;
  if (!menu || !record) return null;
  const actions = railSurface(record)?.quickActions ?? [];
  const run = (index: number) => {
    const action = actions[index]!;
    closeMenus();
    void client.apps.quickAction(record.id, index).then(
      (result) => {
        if (!result.view) return;
        workspace.openHere({
          kind: 'result',
          app: result.view.app,
          target: {
            app: result.view.app,
            view: result.view.id,
            arguments: action.args ?? {},
            result: {
              content: result.content,
              ...(result.structured && { structured: result.structured }),
              isError: false,
            },
          },
        });
      },
      (e: unknown) => window.hearthscale.notify({ title: action.title, body: problemWords(e) }),
    );
  };
  return (
    <MenuSurface anchor={menu} dir="right" onDismiss={closeMenus} minWidth={spaces(50)}>
      {actions.map((action, i) => (
        <MItem
          key={`${i}:${action.title}`}
          icon={<RunGlyph size={14} />}
          label={action.title}
          onClick={() => run(i)}
        />
      ))}
      {actions.length > 0 && <MDivider />}
      <MItem
        icon={<GearGlyph size={14} />}
        label="App settings"
        onClick={() => {
          closeMenus();
          pages.openSettings(appPage(record.id));
        }}
      />
    </MenuSurface>
  );
}

/** The places a file or an asset the person opened may open in, where
 *  its kind has several and no default: each app whose view opens the
 *  kind, and the system's own app where the system shows it. A press on
 *  one opens it there; with Always on, the press also makes it the kind's
 *  default. */
export function OpenWithMenu() {
  const { menu, menuTarget } = useShell().menus;
  if (menu?.key !== 'open-with' || !menuTarget) return null;
  return <OpenWithPlaces anchor={menu} target={menuTarget} />;
}

function OpenWithPlaces({ anchor, target }: { anchor: MenuAnchor; target: string }) {
  const shell = useShell();
  const { closeMenus } = shell.menus;
  const { platform, panels } = shell;
  const [always, setAlways] = useState(false);
  const opened = JSON.parse(target) as
    | { path: string; session: string | null; from?: string }
    | { asset: string; name: string; mediaType: string };
  const kind = 'asset' in opened ? fileKind(opened.name, opened.mediaType)! : kindOf(opened.path)!;
  const open = (place: string) => {
    closeMenus();
    if (always) panels.setFileDefault(kind, place);
    void (
      'asset' in opened
        ? panels.openAssetIn(opened.asset, opened.name, place)
        : panels.openFileIn(opened.path, opened.session, place, opened.from)
    ).then(notifyRefusal);
  };
  const alwaysLabel = `Always use this app for ${kind} files`;
  return (
    <MenuSurface anchor={anchor} onDismiss={closeMenus} minWidth={spaces(50)}>
      {openersOf(platform.apps, kind).map((app) => (
        <MItem
          key={app.id}
          icon={<AppMark app={app} size={14} />}
          label={`Open in ${app.manifest.name}`}
          onClick={() => open(app.id)}
        />
      ))}
      {systemShows(kind) && (
        <MItem
          icon={<ExternalGlyph size={14} />}
          label="Open in the system app"
          onClick={() => open(SYSTEM_APP)}
        />
      )}
      <MDivider />
      <MItem
        label={alwaysLabel}
        onClick={() => setAlways(!always)}
        trailing={<Toggle checked={always} aria-label={alwaysLabel} />}
      />
    </MenuSurface>
  );
}
