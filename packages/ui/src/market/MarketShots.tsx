import {
  useEffect,
  useRef,
  useState,
  type DependencyList,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { useAdaptiveGlass } from '../adaptive.js';
import { ChevronDownGlyph, CloseGlyph } from '../shell-icons.js';
import { useEdges } from './edges.js';

/**
 * An entry's screenshots: a strip that scrolls sideways a picture at a
 * time, with an arrow at each end that has more to show, and a click on a
 * picture that opens it large over the page, where the arrow keys step and
 * Escape closes. Every control over a picture wears the glass for the
 * ground under it.
 * @category Market
 */
export function MarketShots({ shots }: { shots: string[] }) {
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

  // The picture on screen holds the keys: the host under it listens on the
  // same window, and must not act on them.
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      else if (e.key === 'ArrowRight') setOpen((i) => Math.min(i! + 1, shots.length - 1));
      else if (e.key === 'ArrowLeft') setOpen((i) => Math.max(i! - 1, 0));
      else return;
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [open, shots.length]);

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
        <div className="hs-market-lightbox" onClick={() => setOpen(null)}>
          <img
            src={shots[open]}
            alt=""
            crossOrigin="anonymous"
            onClick={(e) => e.stopPropagation()}
          />
          {open > 0 && (
            <GlassControl
              className="hs-market-lightbox-arrow"
              side="start"
              label="Previous screenshot"
              deps={[open]}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(open - 1);
              }}
            >
              <ChevronDownGlyph size={18} />
            </GlassControl>
          )}
          {open < shots.length - 1 && (
            <GlassControl
              className="hs-market-lightbox-arrow"
              side="end"
              label="Next screenshot"
              deps={[open]}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(open + 1);
              }}
            >
              <ChevronDownGlyph size={18} />
            </GlassControl>
          )}
          <GlassControl
            className="hs-market-lightbox-close"
            label="Close"
            deps={[open]}
            onClick={() => setOpen(null)}
          >
            <CloseGlyph size={14} />
          </GlassControl>
          <span className="hs-market-lightbox-count">
            {open + 1} of {shots.length}
          </span>
        </div>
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
  side?: 'start' | 'end';
  label: string;
  deps: DependencyList;
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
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
