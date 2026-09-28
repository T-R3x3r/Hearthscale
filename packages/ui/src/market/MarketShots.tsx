import { useEffect, useRef, useState, type DependencyList, type ReactNode } from 'react';
import { useAdaptiveGlass } from '../adaptive.js';
import { Lightbox } from '../Lightbox.js';
import { ChevronDownGlyph } from '../shell-icons.js';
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
          <button key={src} type="button" onClick={() => setOpen(i)}>
            <img src={src} alt="" loading="lazy" crossOrigin="anonymous" />
          </button>
        ))}
      </div>
      {!edges.start && (
        <GlassControl
          className="hs-market-shots-arrow"
          side="start"
          label="Earlier screenshots"
          deps={[scrolled]}
          onClick={() => step(-1)}
        >
          <ChevronDownGlyph size={16} />
        </GlassControl>
      )}
      {!edges.end && (
        <GlassControl
          className="hs-market-shots-arrow"
          side="end"
          label="Later screenshots"
          deps={[scrolled]}
          onClick={() => step(1)}
        >
          <ChevronDownGlyph size={16} />
        </GlassControl>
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

/** A round glass button over a picture, in the glass of the ground under
 *  it, read again whenever `deps` change. */
function GlassControl({
  className,
  side,
  label,
  deps,
  onClick,
  children,
}: {
  className: string;
  side: 'start' | 'end';
  label: string;
  deps: DependencyList;
  onClick: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useAdaptiveGlass(ref, deps);
  return (
    <button
      ref={ref}
      type="button"
      className={`${className} hs-glassbtn`}
      data-side={side}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
