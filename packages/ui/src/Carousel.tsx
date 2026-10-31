import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useReducedMotion } from './reduced-motion.js';
import { GlassTurn } from './GlassTurn.js';

/** How long one slide stays before the carousel moves on by itself. */
const DWELL_MS = 7000;

/**
 * Slides one at a time across the carousel's width, one child per slide and
 * one name per child for its dot. The track scrolls sideways, so a touch
 * swipes it; the arrows and the dots move it too. It moves on by itself
 * while the pointer and the focus are elsewhere and the reader allows
 * motion. `onShow` hears the index of each slide that comes into view.
 * @category Media
 */
export function Carousel({
  label,
  names,
  className,
  onShow,
  children,
}: {
  label: string;
  names: string[];
  className?: string;
  onShow?: (index: number) => void;
  children: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const [held, setHeld] = useState(false);
  // Each picture that loads counts, so the arrows read the ground under
  // them once it is there.
  const [loaded, setLoaded] = useState(0);
  const reducedMotion = useReducedMotion();
  const go = (index: number) => {
    const element = track.current!;
    const to = (index + names.length) % names.length;
    element.scrollTo({
      left: to * element.clientWidth,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };
  useEffect(() => {
    const element = track.current!;
    const read = () => setShown(Math.round(element.scrollLeft / element.clientWidth));
    const count = () => setLoaded((n) => n + 1);
    element.addEventListener('scroll', read, { passive: true });
    // A load does not bubble; the capture phase passes the track.
    element.addEventListener('load', count, true);
    return () => {
      element.removeEventListener('scroll', read);
      element.removeEventListener('load', count, true);
    };
  }, []);
  useEffect(() => {
    onShow?.(shown);
  }, [shown]);
  // A slide turns only where the carousel is seen: not in a hidden window,
  // nor in a tab or surface that keeps it unseen.
  useEffect(() => {
    if (held || reducedMotion || names.length < 2) return;
    const element = track.current!;
    const timer = setInterval(() => {
      if (!document.hidden && element.checkVisibility({ visibilityProperty: true })) {
        go(shown + 1);
      }
    }, DWELL_MS);
    return () => clearInterval(timer);
  }, [held, reducedMotion, shown, names.length]);
  return (
    <section
      className={className ? `hs-carousel ${className}` : 'hs-carousel'}
      aria-roledescription="carousel"
      aria-label={label}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div ref={track} className="hs-carousel-track">
        {children}
      </div>
      {names.length > 1 && (
        <>
          <GlassTurn
            side="start"
            label="Show the one before"
            deps={[shown, loaded]}
            onClick={() => go(shown - 1)}
          />
          <GlassTurn
            side="end"
            label="Show the next one"
            deps={[shown, loaded]}
            onClick={() => go(shown + 1)}
          />
          <span className="hs-carousel-dots">
            {names.map((name, i) => (
              <button
                key={name}
                type="button"
                aria-label={`Show ${name}`}
                aria-current={i === shown || undefined}
                onClick={() => go(i)}
              />
            ))}
          </span>
        </>
      )}
    </section>
  );
}
