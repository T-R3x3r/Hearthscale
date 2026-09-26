/**
 * The box a chat keeps for a view when the chat's own document cannot
 * frame it: a transcript inside an app's realm, where the trusted host is
 * a guest the shell draws over the box. The box reports where it lies
 * whenever that changes and takes the height the hosted view asks for, so
 * the transcript flows around it like a framed view.
 * @category Chat
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ViewTarget } from './ViewFrame.js';

/** The rectangles a chat lays over its transcript, such as its composer:
 *  a host drawn over a box must not paint over them. */
export const ViewCovers = createContext<() => DOMRect[]>(() => []);

/** A rectangle in the page's own pixels. */
export interface ViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where a box lies in the page, and the part of it that is on screen
 *  once every scrolling or clipping ancestor has cut it. */
export interface ViewPlacement {
  bounds: ViewBounds;
  /** Null while no part of the box is on screen. */
  visible: ViewBounds | null;
}

/** The host of the views a chat places: it draws one view over each box
 *  and tells the box the height that view asks for. */
export interface ViewSlotHost {
  /** The box for one result lies here; null while it is off the page. */
  place(target: ViewTarget, placement: ViewPlacement | null): void;
  /** The box is gone; the view over it goes with it. */
  drop(target: ViewTarget): void;
  /** The height a hosted view asks for, by the call whose result it renders. */
  onSize(fn: (call: string, height: number) => void): () => void;
}

const MIN_HEIGHT = 48;
const MAX_HEIGHT = 720;
const INITIAL_HEIGHT = 240;

/** The part of a box on screen: its rectangle cut by the viewport, by
 *  every ancestor that scrolls or clips its contents, and by whatever the
 *  chat lays over the transcript. */
function visiblePart(box: HTMLElement, rect: DOMRect, covers: DOMRect[]): ViewBounds | null {
  let x1 = Math.max(rect.left, 0);
  let y1 = Math.max(rect.top, 0);
  let x2 = Math.min(rect.right, window.innerWidth);
  let y2 = Math.min(rect.bottom, window.innerHeight);
  for (let node = box.parentElement; node; node = node.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (overflowX === 'visible' && overflowY === 'visible') continue;
    const edge = node.getBoundingClientRect();
    if (overflowX !== 'visible') {
      x1 = Math.max(x1, edge.left);
      x2 = Math.min(x2, edge.right);
    }
    if (overflowY !== 'visible') {
      y1 = Math.max(y1, edge.top);
      y2 = Math.min(y2, edge.bottom);
    }
  }
  for (const cover of covers) {
    const meets = cover.right > x1 && cover.left < x2 && cover.bottom > y1 && cover.top < y2;
    if (!meets) continue;
    if (cover.top <= y1 && cover.bottom >= y2) return null;
    if (cover.top > y1) y2 = Math.min(y2, cover.top);
    else y1 = Math.max(y1, cover.bottom);
  }
  return x2 > x1 && y2 > y1 ? { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } : null;
}

export function ViewSlot({ target, host }: { target: ViewTarget; host: ViewSlotHost }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(INITIAL_HEIGHT);
  const covers = useContext(ViewCovers);
  const latest = useRef({ target, covers });
  latest.current = { target, covers };

  useEffect(
    () =>
      host.onSize((call, asked) => {
        if (call === target.call) {
          setHeight(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.ceil(asked))));
        }
      }),
    [host, target.call],
  );

  // The box moves when it or anything around it changes size, when the
  // window resizes and when anything scrolls; each move is reported once.
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let last = '';
    const place = () => {
      const rect = box.getBoundingClientRect();
      const shown = rect.width > 0 && rect.height > 0 && box.offsetParent !== null;
      const placement = shown
        ? {
            bounds: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
            visible: visiblePart(box, rect, latest.current.covers()),
          }
        : null;
      const said = JSON.stringify(placement);
      if (said === last) return;
      last = said;
      host.place(latest.current.target, placement);
    };
    place();
    const sizes = new ResizeObserver(place);
    for (let node: HTMLElement | null = box; node; node = node.parentElement) sizes.observe(node);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      host.drop(latest.current.target);
    };
  }, [host, target.session, target.call]);

  return <div ref={ref} className="hs-view-slot" style={{ height }} />;
}
