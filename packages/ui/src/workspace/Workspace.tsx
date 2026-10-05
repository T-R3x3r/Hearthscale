/**
 * The workspace: one to four tiles from a split tree, the invisible
 * dividers between them, and one stable layer of surfaces beside them. The
 * tiles draw lanes and empty panels; each live surface lies over its tile's
 * panel by rectangle and never changes parent, so a guest keeps its page
 * through every change of the layout. A change of the tree moves tiles and
 * surfaces on the motion tokens; a divider drag resizes them live.
 */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { Tile } from '../tile/Tile.js';
import { TabCard } from '../tabs/TabCard.js';
import { Divider } from './Divider.js';
import {
  atTop,
  halfOf,
  hasRoom,
  laneOf,
  laneRules,
  lay,
  surfaceRect,
  workspaceLayout,
  zoneOf,
  type Grid,
  type Metrics,
} from './geometry.js';
import { SurfaceLayer } from './SurfaceLayer.js';
import type { LayoutNode, Rect, TabDrop, TileNode, WorkspaceProps } from './types.js';

/** How far a press must move before it drags its tab. */
const ARM_PX = 4;

const NO_RATIOS: ReadonlyMap<string, number> = new Map();

/** The theme lengths the layout reads, each measured from one probe. */
const MEASURES = [
  'gap',
  'grab',
  'min-width',
  'min-height',
  'lane',
  'lane-low',
  'rule',
  'border',
  'card',
];

function measure(probe: HTMLElement) {
  const size = (name: string) => {
    const r = probe.querySelector(`[data-m="${name}"]`)!.getBoundingClientRect();
    return Math.max(r.width, r.height);
  };
  const metrics: Metrics = {
    gap: size('gap'),
    grab: size('grab'),
    minWidth: size('min-width'),
    minHeight: size('min-height'),
    lane: size('lane'),
    laneLow: size('lane-low'),
    rule: size('rule'),
    border: size('border'),
  };
  return { metrics, card: size('card') };
}

function tilesOf(node: LayoutNode, out = new Map<string, TileNode>()) {
  if (node.kind === 'tile') out.set(node.id, node);
  else {
    tilesOf(node.a, out);
    tilesOf(node.b, out);
  }
  return out;
}

const boxStyle = (r: Rect): CSSProperties => ({
  left: r.x,
  top: r.y,
  width: r.width,
  height: r.height,
});

interface TabDrag {
  tab: string;
  title: string;
  x: number;
  y: number;
  target: { box: Rect; drop: TabDrop } | null;
}

export function Workspace(props: WorkspaceProps) {
  const { tree, tabs, surfaces, maximized, shortcut } = props;
  const root = useRef<HTMLDivElement | null>(null);
  const probe = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [grid, setGrid] = useState<Grid>({ scale: 1, x: 0, y: 0 });
  const [measured, setMeasured] = useState<{ metrics: Metrics; card: number } | null>(null);
  const [held, setHeld] = useState(NO_RATIOS);
  const [resizing, setResizing] = useState<'row' | 'column' | null>(null);
  const [drag, setDrag] = useState<TabDrag | null>(null);
  const [pressing, setPressing] = useState(false);
  const [hover, setHover] = useState<{ tile: string; tab: string; left: number } | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useLayoutEffect(() => {
    const el = root.current!;
    const box = probe.current!;
    const resize = () => {
      setSize({ width: el.clientWidth, height: el.clientHeight });
      const at = el.getBoundingClientRect();
      const scale = window.devicePixelRatio;
      setGrid((g) =>
        g.scale === scale && g.x === at.left && g.y === at.top
          ? g
          : { scale, x: at.left, y: at.top },
      );
    };
    const remeasure = () => setMeasured(measure(box));
    resize();
    remeasure();
    // A theme or a colourway that changes a frame token resizes its probe.
    const sizes = new ResizeObserver(resize);
    sizes.observe(el);
    const tokens = new ResizeObserver(remeasure);
    for (const child of box.children) tokens.observe(child);
    // The device scale changes with the display and the page's zoom.
    let scaled: MediaQueryList | null = null;
    const watchScale = () => {
      scaled?.removeEventListener('change', onScale);
      scaled = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      scaled.addEventListener('change', onScale);
    };
    const onScale = () => {
      watchScale();
      resize();
    };
    watchScale();
    return () => {
      sizes.disconnect();
      tokens.disconnect();
      scaled?.removeEventListener('change', onScale);
    };
  }, []);

  const m = measured?.metrics ?? null;
  const nodes = useMemo(() => tilesOf(tree), [tree]);
  const laid = useMemo(
    () => (size && m ? lay(tree, size.width, size.height, m, held) : null),
    [tree, size, m, held],
  );

  // What the last committed layout held: a change of the tree since moves
  // the tiles and surfaces on the motion tokens, and a tile that was not
  // there fades in.
  const before = useRef<{
    tree: LayoutNode;
    maximized: boolean;
    tiles: ReadonlySet<string>;
  } | null>(null);
  const animate =
    !!before.current &&
    resizing === null &&
    (before.current.tree !== tree || before.current.maximized !== maximized);
  const enteringTiles = new Set<string>();
  if (animate && laid) {
    for (const id of laid.tiles.keys()) if (!before.current!.tiles.has(id)) enteringTiles.add(id);
  }
  useLayoutEffect(() => {
    if (laid) before.current = { tree, maximized, tiles: new Set(laid.tiles.keys()) };
  });

  useEffect(() => {
    if (laid && m && resizing === null) latest.current.onLayout(workspaceLayout(laid.tiles, m));
  }, [laid, m, resizing]);

  const placements = new Map<string, Rect>();
  const entering = new Set<string>();
  const shownBy = new Map<string, string>();
  if (laid && m) {
    for (const [id, r] of laid.tiles) {
      const surface = tabs[nodes.get(id)!.active]?.surface;
      if (!surface) continue;
      placements.set(surface, surfaceRect(r, m, grid));
      shownBy.set(surface, id);
      if (enteringTiles.has(id)) entering.add(surface);
    }
  }

  /** Where a tab dragged by the pointer at (`px`, `py`) in the workspace
   *  would land, and the box that shows it. */
  const targetAt = (tab: string, from: string, px: number, py: number, clientX: number) => {
    if (!laid || !m) return null;
    for (const [id, r] of laid.tiles) {
      if (px < r.x || px > r.x + r.width || py < r.y || py > r.y + r.height) continue;
      const node = nodes.get(id)!;
      const others = node.tabs.filter((t) => t !== tab);
      const alone = id === from && others.length === 0;
      const lane = laneOf(r, m);
      if (py < r.y + lane) {
        if (alone) return null;
        const marks = root.current!.querySelectorAll<HTMLElement>(
          `.hs-workspace-tile[data-tile="${CSS.escape(id)}"] .hs-lane [data-tab]`,
        );
        let index = 0;
        for (const el of marks) {
          if (el.dataset.tab === tab) continue;
          const b = el.getBoundingClientRect();
          if (b.left + b.width / 2 < clientX) index++;
        }
        return { box: r, drop: { tab, from, to: id, place: 'strip', index } as TabDrop };
      }
      const panel = { x: r.x, y: r.y + lane, width: r.width, height: r.height - lane };
      const zone = zoneOf(panel, px, py);
      if (
        zone !== 'middle' &&
        !alone &&
        (maximized || (laid.tiles.size < 4 && hasRoom(r, zone, m)))
      ) {
        return {
          box: halfOf(panel, zone),
          drop: { tab, from, to: id, place: 'edge', side: zone } as TabDrop,
        };
      }
      if (id === from) return null;
      return {
        box: r,
        drop: { tab, from, to: id, place: 'strip', index: others.length } as TabDrop,
      };
    }
    return null;
  };

  /** A press on a tab: a release in place brings it forward, a move past
   *  the arming distance drags it, and Escape ends the drag. The guests let
   *  go of the pointer from the press on: a quick move would otherwise
   *  reach the guest under it before the drag arms, and keep the gesture. */
  const pressTab = (tile: string, tab: string, e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const start = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
    setPressing(true);
    const origin = root.current!.getBoundingClientRect();
    let armed = false;
    let target: TabDrag['target'] = null;
    const move = (ev: globalThis.PointerEvent) => {
      if (!armed) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < ARM_PX) return;
        armed = true;
        setHover(null);
      }
      target = targetAt(tab, tile, ev.clientX - origin.left, ev.clientY - origin.top, ev.clientX);
      setDrag({ tab, title: tabs[tab]?.title ?? '', x: ev.clientX, y: ev.clientY, target });
    };
    const finish = (drop: boolean) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('lostpointercapture', lost);
      window.removeEventListener('keydown', key, true);
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      setDrag(null);
      setPressing(false);
      if (!armed) {
        if (drop && nodes.get(tile)?.active !== tab) latest.current.onActivate(tile, tab);
      } else if (drop && target) {
        latest.current.onDrop(target.drop);
      }
    };
    const up = () => finish(true);
    const lost = () => finish(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !armed) return;
      ev.preventDefault();
      ev.stopPropagation();
      finish(false);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('lostpointercapture', lost);
    window.addEventListener('keydown', key, true);
  };

  const card = (() => {
    if (!hover || drag || !laid || !m || !measured) return null;
    const node = nodes.get(hover.tile);
    const r = laid.tiles.get(hover.tile);
    const tab = tabs[hover.tab];
    if (!node || !r || !tab || node.tabs.length < 2 || !node.tabs.includes(hover.tab)) return null;
    const origin = root.current!.getBoundingClientRect();
    const x = Math.max(r.x, Math.min(hover.left - origin.left, r.x + r.width - measured.card));
    return { id: hover.tab, tab, x: Math.round(x), y: Math.round(r.y + laneOf(r, m)) };
  })();

  const focusSurface = (surface: string) => {
    const tile = shownBy.get(surface);
    if (tile) latest.current.onFocus(tile);
  };

  return (
    <div
      ref={root}
      className="hs-workspace"
      data-anim={animate ? 'true' : 'false'}
      data-drag={resizing ?? (drag ? 'tab' : undefined)}
    >
      <div ref={probe} className="hs-workspace-measure" aria-hidden="true">
        {MEASURES.map((name) => (
          <span key={name} data-m={name} />
        ))}
      </div>
      {laid &&
        m &&
        size &&
        [...laid.tiles].map(([id, r]) => {
          const node = nodes.get(id)!;
          const top = atTop(r);
          return (
            <Tile
              key={id}
              id={id}
              rect={r}
              entering={enteringTiles.has(id)}
              onFocus={props.onFocus}
              lane={{
                tabs: node.tabs.flatMap((t) => (tabs[t] ? [{ id: t, tab: tabs[t] }] : [])),
                active: node.active,
                top,
                caption: top && Math.abs(r.x + r.width - size.width) < 0.5,
                fill: maximized ? 'restore' : laid.tiles.size > 1 ? 'maximize' : null,
                shortcut,
                dragged: drag?.tab ?? null,
                onPress: (tab, e) => pressTab(id, tab, e),
                onClose: (tab) => props.onClose(id, tab),
                renaming: props.renaming,
                onRenameStart: (tab) => props.onRenameStart(id, tab),
                onRename: (tab, title) => props.onRename(id, tab, title),
                onHover: (tab, left) => setHover(tab ? { tile: id, tab, left } : null),
                onPlus: () => props.onPlus(id),
                onFill: () => (maximized ? props.onRestore() : props.onMaximize(id)),
                onSplit: () => props.onSplit(id, hasRoom(r, 'right', m) ? 'right' : 'down'),
                onMenu: (e) => props.onMenu(id, e),
              }}
            />
          );
        })}
      {laid &&
        m &&
        laneRules(laid.tiles, m).map((r) => (
          <span key={`${r.x}:${r.y}`} className="hs-lane-rule" style={{ left: r.x, top: r.y }} />
        ))}
      <SurfaceLayer
        surfaces={surfaces}
        placements={placements}
        animate={animate}
        entering={entering}
        dragging={resizing !== null || pressing}
        onFocusSurface={focusSurface}
      />
      {laid &&
        m &&
        laid.dividers.map((d) => (
          <Divider
            key={d.split.id}
            divider={d}
            ratio={held.get(d.split.id) ?? d.split.ratio}
            metrics={m}
            onDrag={(ratio) => setHeld(new Map([[d.split.id, ratio]]))}
            onDragging={(on) => {
              setResizing(on ? d.split.axis : null);
              if (!on) setHeld(NO_RATIOS);
            }}
            onResize={(ratio) => props.onResize(d.split.id, ratio)}
          />
        ))}
      {drag?.target && <div className="hs-tile-drop" style={boxStyle(drag.target.box)} />}
      <TabCard shown={card} />
      {drag && (
        <div className="hs-sidebar-drag" style={{ left: drag.x + 12, top: drag.y + 12 }}>
          {drag.title}
        </div>
      )}
    </div>
  );
}
