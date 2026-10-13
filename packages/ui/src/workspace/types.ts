/**
 * The workspace's words: the split tree a window's tiles are laid out by,
 * what a tab and the surface it shows say of themselves, and what the
 * workspace tells its owner. The tree is plain data, so the owner keeps it,
 * stores it and changes it; the workspace only draws it and reports the
 * person's gestures.
 */
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';

/** A side of a tile: where a split opens a new tile, where a drop lands,
 *  where a neighbour lies. */
export type Direction = 'left' | 'right' | 'up' | 'down';

/** A tile: its tabs in strip order and the tab on screen. A tile holds at
 *  least one tab; a tile whose last tab leaves is gone from the tree. */
export interface TileNode {
  kind: 'tile';
  id: string;
  tabs: string[];
  active: string;
}

/** Two parts side by side (`row`) or one above the other (`column`), with
 *  the tile gap between them. */
export interface SplitNode {
  kind: 'split';
  id: string;
  axis: 'row' | 'column';
  /** The first part's share of the length the gap leaves, from 0 to 1. */
  ratio: number;
  /** The left or upper part. */
  a: LayoutNode;
  /** The right or lower part. */
  b: LayoutNode;
}

/** A node of the split tree: a tile, or a split of two nodes. */
export type LayoutNode = TileNode | SplitNode;

/** What a tab shows of itself in its tile's lane and hover card. */
export interface TabDescriptor {
  /** The name of the tab's app, which leads the breadcrumb. */
  app: string;
  /** The app's mark, or the page's icon, drawn `size` pixels square: the
   *  breadcrumb draws it larger than a tab of the strip. */
  mark: (size: number) => ReactNode;
  title: string;
  /** The tab's name in a strip of tabs, where the title alone would read
   *  as another tab's: the breadcrumb of a lone tab already names the app
   *  before the title. */
  label?: string;
  /** The surface the tab shows. */
  surface: string;
  /** A picture of the tab's page for the hover card, as an image address. */
  preview?: string;
  /** An agent drives the tab. */
  driven?: boolean;
  /** The tab is the page a tile shows when it holds nothing else. As the
   *  workspace's only tab it has no close, which would bring the same page
   *  back. */
  blank?: boolean;
}

/** One surface of the stable layer: a guest (a `<webview>`, a framed view)
 *  or a page the shell draws. It mounts once, at the end of the layer, and
 *  never moves in the document; the layer lays it over the panel of the
 *  tile whose tab on screen shows it. */
export interface SurfaceDescriptor {
  id: string;
  content: ReactNode;
}

/** A rectangle in the workspace's own coordinates. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The tiles as last laid out, and the measures the frame's rules read. */
export interface WorkspaceLayout {
  /** Each tile's rectangle, its lane included. */
  tiles: ReadonlyMap<string, Rect>;
  /** Whether halving the tile toward `side` leaves both halves at least the
   *  least tile size. */
  hasRoom: (tile: string, side: Direction) => boolean;
  /** The tile across the gap on `side` that shares the longest edge with
   *  `tile`, the upper or left one on a tie; null when none lies there. */
  neighbour: (tile: string, side: Direction) => string | null;
  /** The tiles left to right, then top to bottom. */
  readingOrder: () => string[];
}

/** Where a dragged tab was let go: into a tile's strip before the `index`th
 *  of the strip's other tabs, or on a tile's edge, where the drop opens a
 *  new tile on that side. An edge
 *  drop is reported only where the workspace showed a new tile: with fewer
 *  than four tiles and room to halve the tile, or with a tile maximized;
 *  anywhere else a drop on a tile joins its strip. */
export type TabDrop =
  | { tab: string; from: string; to: string; place: 'strip'; index: number }
  | { tab: string; from: string; to: string; place: 'edge'; side: Direction };

/** The controls a lane carries beside its tabs. */
export type LaneControl = 'plus' | 'maximize' | 'restore' | 'split' | 'menu';

export interface WorkspaceProps {
  tree: LayoutNode;
  /** Every tab of the tree, by id. */
  tabs: Readonly<Record<string, TabDescriptor>>;
  /** Every surface that is live or warm, in any order. A surface the tab on
   *  screen of a tile shows is live and laid over that tile's panel; every
   *  other one is warm, mounted and unseen. A surface left out is
   *  discarded: its content unmounts, and it mounts afresh when it comes
   *  back. */
  surfaces: readonly SurfaceDescriptor[];
  /** One tile holds every tab over the whole workspace; its lane offers
   *  Restore in place of Maximize. */
  maximized: boolean;
  /** The keys bound to a lane control, shown in its tip. */
  shortcut: (control: LaneControl) => string | undefined;
  /** The tab whose title its lane edits in place, or null. */
  renaming: string | null;
  onActivate: (tile: string, tab: string) => void;
  onClose: (tile: string, tab: string) => void;
  /** A double press on a tab's title asks to edit it in place. */
  onRenameStart: (tile: string, tab: string) => void;
  /** The edit in place ended: the new title, or null to keep the old one. */
  onRename: (tile: string, tab: string, title: string | null) => void;
  onPlus: (tile: string) => void;
  /** The lane's Split was pressed: toward the right where the tile can be
   *  halved across, otherwise down. */
  onSplit: (tile: string, direction: Direction) => void;
  onMaximize: (tile: string) => void;
  onRestore: () => void;
  /** The tile menu was pressed; the event is what a menu measures its
   *  anchor from. */
  onMenu: (tile: string, e: ReactMouseEvent<HTMLElement>) => void;
  /** The tile whose menu is open, or null. */
  menuTile: string | null;
  /** A divider was let go, reset by a double press or moved by the keys. */
  onResize: (split: string, ratio: number) => void;
  onDrop: (drop: TabDrop) => void;
  /** A tile took a press or the keyboard focus, in its lane or its surface. */
  onFocus: (tile: string) => void;
  /** The tiles were laid out anew: the tree or the workspace's size
   *  changed. Called once a drag settles, not on each of its moves. */
  onLayout: (layout: WorkspaceLayout) => void;
}
