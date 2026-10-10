/**
 * The way from a trigger to the popup it opened, which keeps open a popup
 * that closes when the pointer leaves it. The way is the band straight
 * between the two and the triangle from the point where the pointer left
 * the trigger to the popup's near edge, so a pointer that heads for any
 * part of the popup crosses no ground that closes it. On the trigger, on
 * the popup, on the way, or in a popup drawn from inside it (a submenu's
 * flyout) and on that one's way, the popup stays; anywhere else it closes.
 *
 * A popup closes this way only once the pointer has been on the trigger or
 * on the popup, so one opened from the keyboard waits for the pointer. The
 * popup hears the pointer through React's enter and leave, which follow
 * the component tree into the portal of a nested popup.
 *
 * While such a popup is open, the guests of its root (framed views and web
 * pages) take no pointer, so the root hears every move on the way and past
 * it. Over a drag region (the window's title row) the page hears no move
 * at all; there the point where the pointer left decides.
 */
import {
  createContext,
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from 'react';

interface Point {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const within = (b: Box, p: Point) =>
  p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;

/** Whether `p` lies in the triangle `a`, `b`, `c`, its edges included. */
function inTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const side = (u: Point, v: Point) => (p.x - v.x) * (u.y - v.y) - (u.x - v.x) * (p.y - v.y);
  const d1 = side(a, b);
  const d2 = side(b, c);
  const d3 = side(c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/** How far behind the point where the pointer left the trigger, away from
 *  the popup, the triangle starts. The page reads that point a whole move
 *  past the edge and in whole pixels, so a triangle with its tip right
 *  there would miss the next move on the way. */
const BEHIND = 4;

/** Whether `p` lies on the way from `trigger` to `popup`: the band
 *  straight between them, or the triangle from `from`, where the pointer
 *  left the trigger, to the popup's edge that faces the trigger. A popup
 *  that overlaps its trigger has no way. */
function onWay(trigger: Box, popup: Box, from: Point | null, p: Point): boolean {
  let edge: [Point, Point];
  let band: Box;
  let tip: Point | null;
  if (popup.top >= trigger.bottom || popup.bottom <= trigger.top) {
    const below = popup.top >= trigger.bottom;
    const y = below ? popup.top : popup.bottom;
    edge = [
      { x: popup.left, y },
      { x: popup.right, y },
    ];
    band = {
      left: Math.max(trigger.left, popup.left),
      right: Math.min(trigger.right, popup.right),
      top: below ? trigger.bottom : popup.bottom,
      bottom: below ? popup.top : trigger.top,
    };
    tip = from && { x: from.x, y: from.y + (below ? -BEHIND : BEHIND) };
  } else if (popup.left >= trigger.right || popup.right <= trigger.left) {
    const right = popup.left >= trigger.right;
    const x = right ? popup.left : popup.right;
    edge = [
      { x, y: popup.top },
      { x, y: popup.bottom },
    ];
    band = {
      left: right ? trigger.right : popup.right,
      right: right ? popup.left : trigger.left,
      top: Math.max(trigger.top, popup.top),
      bottom: Math.min(trigger.bottom, popup.bottom),
    };
    tip = from && { x: from.x + (right ? -BEHIND : BEHIND), y: from.y };
  } else return false;
  if (band.left <= band.right && band.top <= band.bottom && within(band, p)) return true;
  return tip !== null && inTriangle(p, tip, edge[0], edge[1]);
}

/** Whether a point is on a popup, its trigger or the way between them. */
type Covers = (p: Point) => boolean;

/** Where a popup drawn inside another adds the ground it covers to its
 *  parent's: it returns the call that takes it away again. */
export const PopupNest = createContext<((covers: Covers) => () => void) | null>(null);

/** How many popups that close on leaving hold the guests of each root. */
const holds = new WeakMap<HTMLElement, number>();

function holdGuests(root: HTMLElement): () => void {
  holds.set(root, (holds.get(root) ?? 0) + 1);
  root.dataset.hoverPopup = 'true';
  return () => {
    const left = holds.get(root)! - 1;
    holds.set(root, left);
    if (left === 0) delete root.dataset.hoverPopup;
  };
}

/** The pointer's way from `trigger` to `popup`, drawn in `root`, while
 *  `enabled`: `onLeave` runs once the pointer is on neither and off the
 *  way between them. `handlers` go on the popup's outermost element, and
 *  `nest` is what the popup offers the popups drawn inside it. */
export function useSafeTriangle(
  trigger: HTMLElement,
  popup: RefObject<HTMLElement | null>,
  root: HTMLElement,
  onLeave: () => void,
  enabled: boolean,
) {
  const live = useRef({ trigger, onLeave });
  live.current = { trigger, onLeave };
  const state = useRef({
    armed: false,
    onTrigger: false,
    onPopup: false,
    from: null as Point | null,
    nested: new Set<Covers>(),
  });
  const covers = useRef<Covers>((p) => {
    const box = popup.current;
    if (!box) return false;
    const t = live.current.trigger.getBoundingClientRect();
    const m = box.getBoundingClientRect();
    return (
      within(t, p) ||
      within(m, p) ||
      onWay(t, m, state.current.from, p) ||
      [...state.current.nested].some((nested) => nested(p))
    );
  });
  const check = (p: Point) => {
    const s = state.current;
    if (s.armed && !s.onTrigger && !s.onPopup && !covers.current(p)) live.current.onLeave();
  };
  const checkRef = useRef(check);
  checkRef.current = check;
  const nest = useRef((nested: Covers) => {
    state.current.nested.add(nested);
    return () => {
      state.current.nested.delete(nested);
    };
  });

  useEffect(() => {
    if (!enabled) return;
    const s = state.current;
    s.onTrigger = trigger.matches(':hover');
    s.armed = s.onTrigger;
    s.from = null;
    const enter = () => {
      s.onTrigger = true;
      s.armed = true;
    };
    const exit = (e: MouseEvent) => {
      s.onTrigger = false;
      s.from = { x: e.clientX, y: e.clientY };
      checkRef.current(s.from);
    };
    const move = (e: PointerEvent) => checkRef.current({ x: e.clientX, y: e.clientY });
    trigger.addEventListener('mouseenter', enter);
    trigger.addEventListener('mouseleave', exit);
    document.addEventListener('pointermove', move, true);
    const release = holdGuests(root);
    return () => {
      trigger.removeEventListener('mouseenter', enter);
      trigger.removeEventListener('mouseleave', exit);
      document.removeEventListener('pointermove', move, true);
      release();
    };
  }, [trigger, root, enabled]);

  return {
    covers: covers.current,
    nest: nest.current,
    handlers: {
      onMouseEnter: () => {
        state.current.onPopup = true;
        state.current.armed = true;
      },
      onMouseLeave: (e: ReactMouseEvent) => {
        state.current.onPopup = false;
        state.current.from = null;
        checkRef.current({ x: e.clientX, y: e.clientY });
      },
    },
  };
}
