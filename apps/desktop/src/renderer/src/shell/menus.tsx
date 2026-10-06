/**
 * The window's menus: the menu open and what it acts on, and the menu of a
 * tile.
 */
import { useCallback, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  anchorFrom,
  CloseGlyph,
  MaximizeGlyph,
  MenuSurface,
  MItem,
  PencilGlyph,
  RestoreGlyph,
  SplitGlyph,
  SwapGlyph,
  type Direction,
  type MenuAnchor,
} from '@hearthscale/ui';
import { useShell } from './context.ts';
import { renamable, shownTiles } from './workspace/model.ts';

export function useMenus() {
  const [menu, setMenu] = useState<MenuAnchor | null>(null);
  /** What the open menu acts on: the tile whose menu it is. */
  const [menuTarget, setMenuTarget] = useState<string | null>(null);

  const menuTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const closeMenus = useCallback(() => {
    setMenu((m) => {
      if (!m || m.closing) return m;
      clearTimeout(menuTimer.current);
      menuTimer.current = setTimeout(() => {
        setMenu(null);
        setMenuTarget(null);
      }, 140);
      return { ...m, closing: true };
    });
  }, []);

  /** Opens the menu of one key on one target, or closes it when the same
   *  menu is open. */
  const openMenu = (key: string, target: string, e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation();
    clearTimeout(menuTimer.current);
    setMenuTarget(target);
    if (menu?.key === key && !menu.closing) {
      closeMenus();
      return;
    }
    setMenu(anchorFrom(key, e));
  };
  return { menu, menuTarget, closeMenus, openMenu };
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

/** The menu of a tile, from its lane: the four splits, a swap toward each
 *  side where a tile lies, Maximize or Restore, the in-place rename of the
 *  tab in front, and the tile's close. */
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
    <MenuSurface anchor={menu} onDismiss={closeMenus} minWidth={220}>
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
