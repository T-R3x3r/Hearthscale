/**
 * The stable layer: every surface of the window in one layer beside the
 * tiles. A guest moved to another parent loads again, so the layer keeps
 * its surfaces in the order it first met them and only appends and
 * removes; it lays each live surface over its tile's panel by rectangle
 * and keeps every warm one mounted and unseen where it last lay.
 */
import { useLayoutEffect, useRef, type FocusEvent, type PointerEvent } from 'react';
import { clipMove, settle, tokenMs } from '../motion/motion.js';
import { sameRect } from './geometry.js';
import type { Rect, SurfaceDescriptor } from './types.js';

export function SurfaceLayer({
  surfaces,
  placements,
  opening,
  dragging,
  onFocusSurface,
}: {
  surfaces: readonly SurfaceDescriptor[];
  /** The live surfaces and the rectangles they lie on. */
  placements: ReadonlyMap<string, Rect>;
  /** The layout changed by a tile that opened: the surface of that tile
   *  clips open from the rectangle given for it here, and a live surface
   *  whose rectangle moved clips from its old rectangle to its new one.
   *  Null for any other change, which every surface takes at once. */
  opening: ReadonlyMap<string, Rect> | null;
  /** A drag of the frame runs: no surface takes the pointer. */
  dragging: boolean;
  onFocusSurface: (surface: string) => void;
}) {
  const kept = useRef<string[]>([]);
  const named = new Map(surfaces.map((s) => [s.id, s]));
  const order = kept.current.filter((id) => named.has(id));
  const known = new Set(order);
  for (const s of surfaces) {
    if (known.has(s.id)) continue;
    known.add(s.id);
    order.push(s.id);
  }
  kept.current = order;

  const elements = useRef(new Map<string, HTMLDivElement>());
  /** The rectangle each live surface was last laid on. */
  const shown = useRef(new Map<string, Rect>());
  /** The clip moves under way, each ended by its timer. */
  const moving = useRef(new Map<HTMLElement, ReturnType<typeof setTimeout>>());

  useLayoutEffect(() => {
    for (const [id, el] of elements.current) {
      const r = placements.get(id);
      const before = shown.current.get(id);
      const timer = moving.current.get(el);
      if (!r) {
        if (timer) clearTimeout(timer);
        moving.current.delete(el);
        el.dataset.state = 'warm';
        shown.current.delete(id);
        continue;
      }
      el.dataset.state = 'live';
      const from = opening?.get(id) ?? (opening && before && !sameRect(before, r) ? before : null);
      if (from) {
        if (timer) clearTimeout(timer);
        clipMove(el, from, r);
        moving.current.set(
          el,
          setTimeout(
            () => {
              moving.current.delete(el);
              settle(el, r);
            },
            tokenMs(el, '--dur-slow') + 40,
          ),
        );
      } else if (!(timer && before && sameRect(before, r))) {
        if (timer) clearTimeout(timer);
        moving.current.delete(el);
        settle(el, r);
      }
      shown.current.set(id, r);
    }
  });

  useLayoutEffect(() => {
    const timers = moving.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, []);

  // One ref callback per surface for its whole life: a new callback on
  // each render would let go of the element and forget where it lay.
  const refs = useRef(new Map<string, (el: HTMLDivElement | null) => void>());
  const refOf = (id: string) => {
    let ref = refs.current.get(id);
    if (!ref) {
      ref = (el) => {
        if (el) elements.current.set(id, el);
        else {
          elements.current.delete(id);
          shown.current.delete(id);
          refs.current.delete(id);
        }
      };
      refs.current.set(id, ref);
    }
    return ref;
  };

  const focusOf = (e: FocusEvent<HTMLDivElement> | PointerEvent<HTMLDivElement>) => {
    const id = (e.target as Element).closest<HTMLElement>('.hs-surface')?.dataset.surface;
    if (id) onFocusSurface(id);
  };

  return (
    <div
      className="hs-surfaces"
      data-drag={dragging ? 'true' : undefined}
      onFocus={focusOf}
      onPointerDown={focusOf}
    >
      {order.map((id) => (
        <div key={id} className="hs-surface" data-surface={id} ref={refOf(id)}>
          {named.get(id)!.content}
        </div>
      ))}
    </div>
  );
}
