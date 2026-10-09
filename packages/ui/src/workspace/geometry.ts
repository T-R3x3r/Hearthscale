/**
 * The workspace's geometry: the rectangles a split tree lays its tiles,
 * dividers and lane rules on, and the measures the frame's rules read from
 * them. Every function is pure; the lengths come from the theme's tokens,
 * which the workspace measures.
 */
import type { CSSProperties } from 'react';
import type { Direction, LayoutNode, Rect, SplitNode, WorkspaceLayout } from './types.js';

/** The theme's lengths the layout reads, in pixels. */
export interface Metrics {
  /** The gap between two tiles. */
  gap: number;
  /** How far a divider's grab area reaches into each panel beside it. */
  grab: number;
  minWidth: number;
  minHeight: number;
  /** A lane at the workspace's top edge, and a lane below it. */
  lane: number;
  laneLow: number;
  /** The height of the hairline between two lanes in one row. */
  rule: number;
  /** The panel's border, which a surface sits inside. */
  border: number;
}

/** The device pixels of the page: how many lie in one pixel, and where
 *  the workspace's origin lies in the page. */
export interface Grid {
  scale: number;
  x: number;
  y: number;
}

export interface Divider {
  split: SplitNode;
  /** The split's own rectangle, which the divider shares out. */
  box: Rect;
  /** The grab area: the gap and a reach into each panel. */
  rect: Rect;
}

export interface Laid {
  tiles: Map<string, Rect>;
  dividers: Divider[];
}

/** Lays the tree over a workspace of `width` by `height`. `ratios` holds a
 *  ratio a divider drag holds before the tree takes it. */
export function lay(
  root: LayoutNode,
  width: number,
  height: number,
  m: Metrics,
  ratios: ReadonlyMap<string, number>,
): Laid {
  const tiles = new Map<string, Rect>();
  const dividers: Divider[] = [];
  const walk = (node: LayoutNode, r: Rect) => {
    if (node.kind === 'tile') {
      tiles.set(node.id, r);
      return;
    }
    const ratio = ratios.get(node.id) ?? node.ratio;
    if (node.axis === 'row') {
      const aw = Math.round((r.width - m.gap) * ratio);
      walk(node.a, { x: r.x, y: r.y, width: aw, height: r.height });
      walk(node.b, { x: r.x + aw + m.gap, y: r.y, width: r.width - m.gap - aw, height: r.height });
      dividers.push({
        split: node,
        box: r,
        rect: { x: r.x + aw - m.grab, y: r.y, width: m.gap + 2 * m.grab, height: r.height },
      });
    } else {
      const ah = Math.round((r.height - m.gap) * ratio);
      walk(node.a, { x: r.x, y: r.y, width: r.width, height: ah });
      walk(node.b, { x: r.x, y: r.y + ah + m.gap, width: r.width, height: r.height - m.gap - ah });
      dividers.push({
        split: node,
        box: r,
        rect: { x: r.x, y: r.y + ah - m.grab, width: r.width, height: m.gap + 2 * m.grab },
      });
    }
  };
  walk(root, { x: 0, y: 0, width, height });
  return { tiles, dividers };
}

/** A tile at the workspace's top edge holds the window's title row. */
export const atTop = (r: Rect) => r.y < 0.5;

export const laneOf = (r: Rect, m: Metrics) => (atTop(r) ? m.lane : m.laneLow);

/** Where a tile's surface lies: its panel, inside the panel's border, on
 *  whole device pixels. The panel paints its edges on the device pixels
 *  nearest them and its border a whole number of device pixels wide, at
 *  least one; the surface takes the device pixels inside that border, so
 *  a guest's page lies on the same pixel grid as the shell's own text. */
export function surfaceRect(r: Rect, m: Metrics, grid: Grid): Rect {
  const { scale, x: ox, y: oy } = grid;
  const lane = laneOf(r, m);
  const edge = m.border > 0 ? Math.max(1, Math.floor(m.border * scale)) : 0;
  const left = Math.round((ox + r.x) * scale) + edge;
  const right = Math.round((ox + r.x + r.width) * scale) - edge;
  const top = Math.round((oy + r.y + lane) * scale) + edge;
  const bottom = Math.round((oy + r.y + r.height) * scale) - edge;
  return {
    x: left / scale - ox,
    y: top / scale - oy,
    width: Math.max(0, right - left) / scale,
    height: Math.max(0, bottom - top) / scale,
  };
}

/** The least size a node can take: its tiles at the least tile size. */
function least(node: LayoutNode, m: Metrics): { width: number; height: number } {
  if (node.kind === 'tile') return { width: m.minWidth, height: m.minHeight };
  const a = least(node.a, m);
  const b = least(node.b, m);
  return node.axis === 'row'
    ? { width: a.width + b.width + m.gap, height: Math.max(a.height, b.height) }
    : { width: Math.max(a.width, b.width), height: a.height + b.height + m.gap };
}

/** The ratio nearest `ratio` that keeps both parts at their least size; the
 *  middle where the split is too small for both. */
export function clampRatio(split: SplitNode, box: Rect, ratio: number, m: Metrics): number {
  const row = split.axis === 'row';
  const length = (row ? box.width : box.height) - m.gap;
  const a = least(split.a, m);
  const b = least(split.b, m);
  const lo = (row ? a.width : a.height) / length;
  const hi = 1 - (row ? b.width : b.height) / length;
  return lo > hi ? 0.5 : Math.min(hi, Math.max(lo, ratio));
}

const across = (side: Direction) => side === 'left' || side === 'right';

export function hasRoom(r: Rect, side: Direction, m: Metrics): boolean {
  return across(side) ? r.width >= 2 * m.minWidth + m.gap : r.height >= 2 * m.minHeight + m.gap;
}

/** Where the lane hairlines go: one in the gap between two tiles side by
 *  side whose lanes start at the same height, its middle at `x` and its top
 *  at `y`, centred on the lane. */
export function laneRules(
  tiles: ReadonlyMap<string, Rect>,
  m: Metrics,
): { x: number; y: number }[] {
  const rules: { x: number; y: number }[] = [];
  for (const a of tiles.values()) {
    for (const b of tiles.values()) {
      if (Math.abs(b.x - (a.x + a.width + m.gap)) > 0.5 || Math.abs(b.y - a.y) > 0.5) continue;
      rules.push({ x: a.x + a.width + m.gap / 2, y: a.y + (laneOf(a, m) - m.rule) / 2 });
    }
  }
  return rules;
}

/** The layout the workspace reports to its owner. */
export function workspaceLayout(tiles: ReadonlyMap<string, Rect>, m: Metrics): WorkspaceLayout {
  return {
    tiles,
    hasRoom: (tile, side) => {
      const r = tiles.get(tile);
      return !!r && hasRoom(r, side, m);
    },
    neighbour: (tile, side) => {
      const from = tiles.get(tile);
      if (!from) return null;
      let best: string | null = null;
      let bestLength = 0;
      let bestKey = Infinity;
      for (const [id, t] of tiles) {
        if (id === tile) continue;
        const touches =
          side === 'right'
            ? Math.abs(t.x - (from.x + from.width + m.gap)) <= 0.5
            : side === 'left'
              ? Math.abs(from.x - (t.x + t.width + m.gap)) <= 0.5
              : side === 'down'
                ? Math.abs(t.y - (from.y + from.height + m.gap)) <= 0.5
                : Math.abs(from.y - (t.y + t.height + m.gap)) <= 0.5;
        const length = across(side)
          ? Math.min(t.y + t.height, from.y + from.height) - Math.max(t.y, from.y)
          : Math.min(t.x + t.width, from.x + from.width) - Math.max(t.x, from.x);
        if (!touches || length <= 0) continue;
        const key = across(side) ? t.y : t.x;
        if (length > bestLength + 0.5 || (Math.abs(length - bestLength) <= 0.5 && key < bestKey)) {
          best = id;
          bestLength = length;
          bestKey = key;
        }
      }
      return best;
    },
    readingOrder: () =>
      [...tiles]
        .sort(([, a], [, b]) => (Math.abs(a.y - b.y) > 0.5 ? a.y - b.y : a.x - b.x))
        .map(([id]) => id),
  };
}

/** The side of a panel a point is near: within a quarter of the panel from
 *  an edge, the nearest edge; otherwise the middle. */
export function zoneOf(panel: Rect, x: number, y: number): Direction | 'middle' {
  const fx = (x - panel.x) / panel.width;
  const fy = (y - panel.y) / panel.height;
  const edges: [Direction, number][] = [
    ['left', fx],
    ['right', 1 - fx],
    ['up', fy],
    ['down', 1 - fy],
  ];
  edges.sort((a, b) => a[1] - b[1]);
  const [side, distance] = edges[0]!;
  return distance < 0.25 ? side : 'middle';
}

/** The half of a tile a new tile would take on `side`. */
export function halfOf(r: Rect, side: Direction): Rect {
  return {
    x: side === 'right' ? r.x + r.width / 2 : r.x,
    y: side === 'down' ? r.y + r.height / 2 : r.y,
    width: across(side) ? r.width / 2 : r.width,
    height: across(side) ? r.height : r.height / 2,
  };
}

/** The side of its split a tile lies on, which is the side it opened
 *  toward: the right or lower part of a split, or the left or upper one.
 *  Null for a tile that is the whole tree. */
export function sideOf(node: LayoutNode, tile: string): Direction | null {
  if (node.kind === 'tile') return null;
  if (node.a.kind === 'tile' && node.a.id === tile) return node.axis === 'row' ? 'left' : 'up';
  if (node.b.kind === 'tile' && node.b.id === tile) return node.axis === 'row' ? 'right' : 'down';
  return sideOf(node.a, tile) ?? sideOf(node.b, tile);
}

/** The edge of `r` on `side`, as a rectangle of no width or no height. */
export function edgeOf(r: Rect, side: Direction): Rect {
  return {
    x: side === 'right' ? r.x + r.width : r.x,
    y: side === 'down' ? r.y + r.height : r.y,
    width: across(side) ? 0 : r.width,
    height: across(side) ? r.height : 0,
  };
}

/** A rectangle as the style of a box laid by `left`, `top`, `width` and
 *  `height`. */
export const boxStyle = (r: Rect): CSSProperties => ({
  left: r.x,
  top: r.y,
  width: r.width,
  height: r.height,
});

export const sameRect = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.width - b.width) < 0.5 &&
  Math.abs(a.height - b.height) < 0.5;
