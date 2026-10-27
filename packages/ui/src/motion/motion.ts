/**
 * The frame's motion helpers. A guest is never resized frame by frame and
 * its pixels are never scaled: it takes the union of its rectangle before
 * and after once, and only its clip moves, on the motion tokens, so its
 * page lays out once and keeps painting through the motion. Timers that
 * end with a transition read the same tokens, so reduced motion shortens
 * both.
 */
import type { Rect } from '../workspace/types.js';

/** A duration token as it stands where `el` sits, in milliseconds. */
export function tokenMs(
  el: Element,
  token: '--dur' | '--dur-slow' | '--dur-flash' | '--dur-copied',
): number {
  const value = getComputedStyle(el).getPropertyValue(token).trim();
  return value.endsWith('ms') ? parseFloat(value) : parseFloat(value) * 1000;
}

/** The decelerating curve every move runs on, as it stands where `el`
 *  sits. */
export function easeOut(el: Element): string {
  return getComputedStyle(el).getPropertyValue('--ease-out').trim();
}

/** Lays `el` on `r` at once. */
function place(el: HTMLElement, r: Rect): void {
  el.style.left = `${r.x}px`;
  el.style.top = `${r.y}px`;
  el.style.width = `${r.width}px`;
  el.style.height = `${r.height}px`;
}

const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

/** The clip that shows `r` of an element laid on `box`, with the corner of
 *  a surface inside a tile's panel. */
const inset = (box: Rect, r: Rect) =>
  `inset(${r.y - box.y}px ${box.x + box.width - r.x - r.width}px ${box.y + box.height - r.y - r.height}px ${r.x - box.x}px round calc(var(--r-tile) - var(--bw)))`;

/**
 * Moves what `el` shows from `from` to `to`: the element takes the union of
 * both once and its clip runs from one to the other on the transition its
 * stylesheet gives `data-clip='run'`. `settle` lays it on `to` afterwards.
 */
export function clipMove(el: HTMLElement, from: Rect, to: Rect): void {
  const box = union(from, to);
  el.dataset.clip = 'set';
  place(el, box);
  el.style.clipPath = inset(box, from);
  el.getBoundingClientRect();
  el.dataset.clip = 'run';
  el.style.clipPath = inset(box, to);
}

/** Ends a clip move: the element takes `r` as its own box. */
export function settle(el: HTMLElement, r: Rect): void {
  delete el.dataset.clip;
  el.style.clipPath = '';
  place(el, r);
}
