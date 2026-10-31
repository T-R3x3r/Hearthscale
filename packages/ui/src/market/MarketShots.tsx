import { useEffect, useRef, useState } from 'react';
import { Lightbox } from '../Lightbox.js';
import { GlassTurn } from '../GlassTurn.js';
import { useEdges } from './edges.js';

/**
 * An entry's screenshots: a strip that scrolls sideways a picture at a
 * time, with an arrow at each end that has more to show and wears the
 * glass for the ground under it, and a click on a picture that opens the
 * set in the `Lightbox`.
 * @category Market
 */
export function MarketShots({ shots, name }: { shots: string[]; name: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const edges = useEdges(strip, shots);
  const [open, setOpen] = useState<number | null>(null);
  // Where the strip stands, so an arrow reads the picture that has
  // scrolled under it.
  const [scrolled, setScrolled] = useState(0);
  // Each picture that loads counts, so an arrow reads it once it is there.
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    const element = strip.current!;
    const read = () => setScrolled(Math.round(element.scrollLeft));
    element.addEventListener('scroll', read, { passive: true });
    return () => element.removeEventListener('scroll', read);
  }, []);

  const step = (direction: -1 | 1) => {
    const element = strip.current!;
    const first = element.firstElementChild as HTMLElement | null;
    if (!first) return;
    const width = first.offsetWidth + parseFloat(getComputedStyle(element).columnGap || '0');
    element.scrollBy({ left: direction * width, behavior: 'smooth' });
  };

  return (
    <div className="hs-market-shots-wrap">
      <div ref={strip} className="hs-market-shots">
        {shots.map((src, i) => (
          <button
            key={src}
            type="button"
            aria-label={`Open screenshot ${i + 1}`}
            onClick={() => setOpen(i)}
          >
            <img
              src={src}
              alt=""
              loading="lazy"
              crossOrigin="anonymous"
              onLoad={() => setLoaded((n) => n + 1)}
            />
          </button>
        ))}
      </div>
      {!edges.start && (
        <GlassTurn
          side="start"
          label="Earlier screenshots"
          deps={[scrolled, loaded]}
          onClick={() => step(-1)}
        />
      )}
      {!edges.end && (
        <GlassTurn
          side="end"
          label="Later screenshots"
          deps={[scrolled, loaded]}
          onClick={() => step(1)}
        />
      )}
      {open !== null && (
        <Lightbox
          items={shots.map((src) => ({ src, name: `Screenshot of ${name}` }))}
          start={open}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
