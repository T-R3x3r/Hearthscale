/**
 * A tour over the window: one stop at a time, each a part of the window
 * lit through a veil, with a card beside it that names the part and says
 * what it is for. The tour looks at the window a frame after it is drawn,
 * so a change of the window that starts it has landed; a stop whose part
 * is not on screen then is passed, and a tour with none closes at once.
 * Escape and Close end it; the arrow keys move along it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button.js';

export interface TourStop {
  /** The part of the window the stop lights, by a selector. */
  target: string;
  title: string;
  text: string;
}

export interface TourProps {
  stops: TourStop[];
  onClose: () => void;
}

/** Where the card stands: below the part where the window has room for
 *  it, above it otherwise, and never past the window's edges. */
function placeOf(part: DOMRect, card: HTMLElement): { top: number; left: number } {
  const gap = parseFloat(getComputedStyle(card).getPropertyValue('--space')) * 3;
  const below = part.bottom + gap + card.offsetHeight <= window.innerHeight;
  const top = below ? part.bottom + gap : Math.max(gap, part.top - gap - card.offsetHeight);
  const left = Math.min(Math.max(gap, part.left), window.innerWidth - card.offsetWidth - gap);
  return { top, left };
}

/** Makes every element of the document outside `own` and its ancestors
 *  inert, and returns what gives them back and the focus to where it was. */
function inertAround(own: HTMLElement): () => void {
  const previous = document.activeElement as HTMLElement | null;
  const made: HTMLElement[] = [];
  for (let at: HTMLElement | null = own; at && at !== document.body; at = at.parentElement) {
    for (const sibling of at.parentElement?.children ?? []) {
      if (sibling !== at && sibling instanceof HTMLElement && !sibling.inert) {
        sibling.inert = true;
        made.push(sibling);
      }
    }
  }
  return () => {
    for (const element of made) element.inert = false;
    previous?.focus();
  };
}

/** Whether a part of the window is on screen: drawn, with a size. */
function onScreen(target: string): boolean {
  const box = document.querySelector(target)?.getBoundingClientRect();
  return box !== undefined && box.width > 0 && box.height > 0;
}

/** @category Overlays */
export function Tour({ stops, onClose }: TourProps) {
  const [shown, setShown] = useState<TourStop[] | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setShown(stops.filter((stop) => onScreen(stop.target))),
    );
    return () => cancelAnimationFrame(frame);
  }, [stops]);
  const [at, setAt] = useState(0);
  const [part, setPart] = useState<DOMRect | null>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const tour = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const stop = shown?.[at];
  const last = shown !== null && at === shown.length - 1;

  useEffect(() => {
    if (shown?.length === 0) onClose();
  }, [shown, onClose]);

  useLayoutEffect(() => {
    if (!stop) return;
    const measure = () =>
      setPart(document.querySelector(stop.target)?.getBoundingClientRect() ?? null);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [stop]);

  useLayoutEffect(() => {
    if (part && card.current) setPlace(placeOf(part, card.current));
  }, [part, at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') (last ? onClose : () => setAt(at + 1))();
      else if (e.key === 'ArrowLeft' && at > 0) setAt(at - 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [at, last, onClose]);

  const root = document.querySelector('.hs-shell');
  const drawn = Boolean(shown && stop && part && root);
  useEffect(() => (drawn && tour.current ? inertAround(tour.current) : undefined), [drawn]);

  const placed = place !== null;
  useEffect(() => {
    if (drawn && placed) {
      card.current?.querySelector<HTMLElement>('.hs-button[data-variant="primary"]')?.focus();
    }
  }, [drawn, placed, stop]);

  if (!shown || !stop || !part || !root) return null;
  return createPortal(
    <div ref={tour} className="hs-tour" role="dialog" aria-modal="true" aria-label="Tour">
      <div
        className="hs-tour-part"
        style={{ top: part.top, left: part.left, width: part.width, height: part.height }}
      />
      <div
        ref={card}
        className="hs-tour-card"
        data-placed={place ? 'true' : 'false'}
        style={place ?? undefined}
      >
        <span className="hs-tour-title">{stop.title}</span>
        <span className="hs-tour-text">{stop.text}</span>
        <div className="hs-tour-actions">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <span className="hs-tour-fill" />
          {at > 0 && <Button onClick={() => setAt(at - 1)}>Back</Button>}
          <Button variant="primary" onClick={last ? onClose : () => setAt(at + 1)}>
            {last ? 'Done' : 'Next'}
          </Button>
        </div>
      </div>
    </div>,
    root,
  );
}
