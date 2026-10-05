/**
 * The divider between two parts of a split: invisible, the gap and a reach
 * into each panel, with the resize cursor as its only sign. A drag resizes
 * the parts live, a double press shares them evenly, and the arrow keys
 * move a focused divider.
 */
import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { clampRatio, type Divider as Laid, type Metrics } from './geometry.js';

/** How far one arrow key press moves a divider, in pixels. */
const KEY_STEP = 10;

export function Divider({
  divider,
  ratio,
  metrics,
  onDrag,
  onDragging,
  onResize,
}: {
  divider: Laid;
  /** The ratio on screen, a drag's included. */
  ratio: number;
  metrics: Metrics;
  /** A drag moved the divider to `ratio`. */
  onDrag: (ratio: number) => void;
  /** A drag began or ended. */
  onDragging: (dragging: boolean) => void;
  onResize: (ratio: number) => void;
}) {
  const { split, box, rect } = divider;
  const row = split.axis === 'row';
  const length = (row ? box.width : box.height) - metrics.gap;
  const held = useRef<number | null>(null);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    onDragging(true);
    const start = row ? e.clientX : e.clientY;
    held.current = ratio;
    const move = (ev: globalThis.PointerEvent) => {
      const at = clampRatio(
        split,
        box,
        ratio + ((row ? ev.clientX : ev.clientY) - start) / length,
        metrics,
      );
      held.current = at;
      onDrag(at);
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('lostpointercapture', end);
      onDragging(false);
      const at = held.current;
      held.current = null;
      if (at !== null && at !== split.ratio) onResize(at);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('lostpointercapture', end);
  };

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = row
      ? { ArrowLeft: -1, ArrowRight: 1 }
      : { ArrowUp: -1, ArrowDown: 1 };
    const step = steps[e.key];
    if (!step) return;
    e.preventDefault();
    onResize(clampRatio(split, box, ratio + (step * KEY_STEP) / length, metrics));
  };

  const style: CSSProperties = {
    left: rect.x,
    top: rect.y,
    width: rect.width,
    height: rect.height,
  };
  return (
    <div
      className="hs-divider"
      data-axis={split.axis}
      role="separator"
      aria-orientation={row ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(ratio * 100)}
      tabIndex={0}
      style={style}
      onPointerDown={down}
      onDoubleClick={() => onResize(clampRatio(split, box, 0.5, metrics))}
      onKeyDown={key}
    />
  );
}
