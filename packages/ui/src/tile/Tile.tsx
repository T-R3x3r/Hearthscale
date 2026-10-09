/**
 * A tile: its lane on the frame's glass and its panel below, the window's
 * rounded panel as the inner window draws it. The panel is empty; the
 * surface the tile shows lies over it from the stable layer.
 */
import { boxStyle } from '../workspace/geometry.js';
import type { Rect } from '../workspace/types.js';
import { Lane, type LaneProps } from './Lane.js';

export function Tile({
  id,
  rect,
  lane,
  onFocus,
}: {
  id: string;
  rect: Rect;
  lane: LaneProps;
  onFocus: (tile: string) => void;
}) {
  return (
    <div
      className="hs-workspace-tile"
      data-tile={id}
      style={boxStyle(rect)}
      onPointerDown={() => onFocus(id)}
    >
      <Lane {...lane} />
      <div className="hs-window hs-tile-panel" />
    </div>
  );
}
