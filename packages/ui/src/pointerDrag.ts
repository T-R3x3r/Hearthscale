/**
 * A press that follows the pointer until it lets go: the pressed element
 * takes the pointer, hears each move, and ends on the release or on a lost
 * capture. A drag that arms waits until the pointer travels `ARM_PX` from
 * the press, and Escape then ends it with no drop.
 */
import type { PointerEvent } from 'react';

/** How far a press must move before an arming drag lifts what it holds. */
const ARM_PX = 4;

export interface PointerDrag {
  /** Whether the drag waits for the arming distance and hears Escape. */
  arming: boolean;
  /** The drag armed, before its first move is heard. */
  onArm?: () => void;
  /** A move once the drag is armed. */
  onMove: (ev: globalThis.PointerEvent) => void;
  /** The end: `drop` on the release, not on a lost capture or Escape;
   *  `armed` whether the drag ever armed. */
  onEnd: (drop: boolean, armed: boolean) => void;
}

export function pointerDrag(e: PointerEvent<HTMLElement>, drag: PointerDrag): void {
  const el = e.currentTarget;
  const start = { x: e.clientX, y: e.clientY };
  el.setPointerCapture(e.pointerId);
  let armed = !drag.arming;
  const move = (ev: globalThis.PointerEvent) => {
    if (!armed) {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < ARM_PX) return;
      armed = true;
      drag.onArm?.();
    }
    drag.onMove(ev);
  };
  const finish = (drop: boolean) => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('lostpointercapture', lost);
    if (drag.arming) window.removeEventListener('keydown', key, true);
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    drag.onEnd(drop, armed);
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
  if (drag.arming) window.addEventListener('keydown', key, true);
}
