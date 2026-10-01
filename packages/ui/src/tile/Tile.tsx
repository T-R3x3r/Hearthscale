/**
 * A tile: its lane on the frame's glass and its panel below, the window's
 * rounded panel as the inner window draws it. The panel is empty; the
 * surface the tile shows lies over it from the stable layer.
 */
import type { CSSProperties } from 'react';
import type { Rect } from '../workspace/types.js';
import { Lane, type LaneProps } from './Lane.js';

export function Tile({
  id,
  rect,
  entering,
  lane,
  onFocus,
}: {
  id: string;
  rect: Rect;
  /** The tile came with this layout and fades in. */
  entering: boolean;
  lane: LaneProps;
  onFocus: (tile: string) => void;
}) {
  const style: CSSProperties = {
    left: rect.x,
    top: rect.y,
    width: rect.width,
    height: rect.height,
  };
  return (
    <div
      className="hs-workspace-tile"
      data-tile={id}
      data-enter={entering ? 'true' : undefined}
      style={style}
      onPointerDown={() => onFocus(id)}
    >
      <Lane {...lane} />
      <div className="hs-window hs-tile-panel" />
    </div>
  );
}
