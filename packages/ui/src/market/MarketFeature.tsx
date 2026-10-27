import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { MarketEntry } from '@hearthscale/contract';
import { ChevronLeftGlyph, ChevronRightGlyph } from '../shell-icons.js';
import { useReducedMotion } from '../reduced-motion.js';
import { MarketMark } from './MarketMark.js';
import { Link, type MarketLinking } from './MarketBrowse.js';

/** How long one cover stays before the strip moves on by itself. */
const DWELL_MS = 7000;

/**
 * The featured listings, one cover at a time across the store's width:
 * the picture, and over its foot the icon, the name, the line and the
 * action. The strip scrolls sideways, so a touch swipes it; the arrows and
 * the dots move it too. It moves on by itself while the pointer and the
 * focus are elsewhere and the reader allows motion.
 * @category Market
 */
export function MarketFeature({
  list,
  word,
  ...linking
}: {
  list: (MarketEntry & { cover: string })[];
  word: (entry: MarketEntry) => ReactNode;
} & MarketLinking) {
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const [held, setHeld] = useState(false);
  const reducedMotion = useReducedMotion();
  const go = (index: number) => {
    const element = track.current!;
    const to = (index + list.length) % list.length;
    element.scrollTo({
      left: to * element.clientWidth,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };
  useEffect(() => {
    const element = track.current!;
    const read = () => setShown(Math.round(element.scrollLeft / element.clientWidth));
    element.addEventListener('scroll', read, { passive: true });
    return () => element.removeEventListener('scroll', read);
  }, []);
  useEffect(() => {
    if (held || reducedMotion || list.length < 2) return;
    const timer = setTimeout(() => {
      if (!document.hidden) go(shown + 1);
    }, DWELL_MS);
    return () => clearTimeout(timer);
  }, [held, reducedMotion, shown, list.length]);
  return (
    <section
      className="hs-market-feature"
      aria-roledescription="carousel"
      aria-label="Featured"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div ref={track} className="hs-market-feature-track">
        {list.map((e, i) => (
          <Link key={e.id} entry={e} className="hs-market-feature-card" {...linking}>
            <img
              className="hs-market-feature-cover"
              src={e.cover}
              alt=""
              loading={i === 0 ? 'eager' : 'lazy'}
            />
            <span className="hs-market-feature-band">
              <MarketMark entry={e} size={72} />
              <span className="hs-market-feature-copy">
                <strong>{e.name}</strong>
                <span>{e.description}</span>
              </span>
              <span className="hs-market-view hs-glassbtn" data-on="dark">
                {word(e)}
              </span>
            </span>
          </Link>
        ))}
      </div>
      {list.length > 1 && (
        <>
          <button
            type="button"
            className="hs-market-feature-turn hs-glassbtn"
            data-on="dark"
            data-side="back"
            aria-label="Show the one before"
            onClick={() => go(shown - 1)}
          >
            <ChevronLeftGlyph size={18} />
          </button>
          <button
            type="button"
            className="hs-market-feature-turn hs-glassbtn"
            data-on="dark"
            data-side="next"
            aria-label="Show the next one"
            onClick={() => go(shown + 1)}
          >
            <ChevronRightGlyph size={18} />
          </button>
          <span className="hs-market-feature-dots">
            {list.map((e, i) => (
              <button
                key={e.id}
                type="button"
                aria-label={`Show ${e.name}`}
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
