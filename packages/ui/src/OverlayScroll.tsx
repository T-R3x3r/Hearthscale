/**
 * A scroller whose bar lies over the right end of its rows, so a list that
 * overflows keeps the width of one that does not. The scroller is the
 * native one with its bar hidden; the thumb follows its scroll, a drag on
 * the thumb scrolls it, and a wheel over the thumb scrolls it as a wheel
 * over the rows does.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * Keeps `thumb` on `scroller`'s scroll: as long as the share of the rows
 * in sight, where the scroll stands, and over the right end of the rows,
 * inside the scroller's right padding. The thumb's margin is its inset
 * from the scroller's edges. Returns the call that stops it.
 */
function overlayThumb(scroller: HTMLElement, thumb: HTMLElement): () => void {
  let inset = 0;
  let least = 0;
  let track = 0;
  let length = 0;
  const measure = () => {
    const style = getComputedStyle(thumb);
    inset = parseFloat(style.marginTop);
    least = parseFloat(style.minHeight);
    thumb.style.right = getComputedStyle(scroller).paddingRight;
  };
  const place = () => {
    const { scrollTop, scrollHeight, clientHeight } = scroller;
    const room = scrollHeight - clientHeight;
    thumb.dataset.shown = room > 0 ? 'true' : 'false';
    if (room <= 0) return;
    track = clientHeight - 2 * inset;
    length = Math.max(least, (track * clientHeight) / scrollHeight);
    thumb.style.height = `${length}px`;
    thumb.style.transform = `translateY(${((track - length) * scrollTop) / room}px)`;
  };
  const resized = () => {
    measure();
    place();
  };

  let drag: { pointer: number; y: number; top: number } | null = null;
  const press = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    thumb.setPointerCapture(e.pointerId);
    drag = { pointer: e.pointerId, y: e.clientY, top: scroller.scrollTop };
    thumb.dataset.drag = 'true';
  };
  const move = (e: PointerEvent) => {
    if (drag?.pointer !== e.pointerId || track <= length) return;
    const room = scroller.scrollHeight - scroller.clientHeight;
    scroller.scrollTop = drag.top + ((e.clientY - drag.y) * room) / (track - length);
  };
  const release = (e: PointerEvent) => {
    if (drag?.pointer !== e.pointerId) return;
    drag = null;
    delete thumb.dataset.drag;
  };
  const wheel = (e: WheelEvent) => scroller.scrollBy({ top: e.deltaY });

  resized();
  const sizes = new ResizeObserver(resized);
  sizes.observe(scroller);
  const rows = new MutationObserver(place);
  rows.observe(scroller, { childList: true, subtree: true });
  scroller.addEventListener('scroll', place, { passive: true });
  thumb.addEventListener('pointerdown', press);
  thumb.addEventListener('pointermove', move);
  thumb.addEventListener('pointerup', release);
  thumb.addEventListener('pointercancel', release);
  thumb.addEventListener('wheel', wheel, { passive: true });
  return () => {
    sizes.disconnect();
    rows.disconnect();
    scroller.removeEventListener('scroll', place);
    thumb.removeEventListener('pointerdown', press);
    thumb.removeEventListener('pointermove', move);
    thumb.removeEventListener('pointerup', release);
    thumb.removeEventListener('pointercancel', release);
    thumb.removeEventListener('wheel', wheel);
  };
}

export interface OverlayScrollProps {
  /** The scroller's own classes: its overflow, its padding and the gap
   *  between its rows. */
  className: string;
  children: ReactNode;
}

/** A scroller with its bar over the right end of its rows. It fills the
 *  height its column gives it. @category Layout */
export function OverlayScroll({ className, children }: OverlayScrollProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => overlayThumb(scroller.current!, thumb.current!), []);
  return (
    <div className="hs-overlay-scroll">
      <div ref={scroller} className={className}>
        {children}
      </div>
      <div ref={thumb} className="hs-overlay-thumb" aria-hidden="true" />
    </div>
  );
}
