import { useEffect, useRef, useState } from 'react';
import { ChevronDownGlyph, CloseGlyph } from '../shell-icons.js';

/**
 * An entry's screenshots: a strip that scrolls sideways a picture at a
 * time, with an arrow at each end that has more to show, and a click on a
 * picture that opens it large over the page, where the arrow keys step and
 * Escape closes.
 * @category Market
 */
export function MarketShots({ shots }: { shots: string[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    const element = strip.current!;
    const read = () =>
      setEdges({
        start: element.scrollLeft < 2,
        end: element.scrollLeft + element.clientWidth > element.scrollWidth - 2,
      });
    read();
    element.addEventListener('scroll', read, { passive: true });
    // The pictures take their width as they load, so each is watched.
    const sizes = new ResizeObserver(read);
    sizes.observe(element);
    for (const child of element.children) sizes.observe(child);
    return () => {
      element.removeEventListener('scroll', read);
      sizes.disconnect();
    };
  }, [shots]);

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
            <img src={src} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      {!edges.start && (
        <button
          type="button"
          className="hs-market-shots-arrow hs-glassbtn"
          data-side="start"
          aria-label="Earlier screenshots"
          onClick={() => step(-1)}
        >
          <ChevronDownGlyph size={16} />
        </button>
      )}
      {!edges.end && (
        <button
          type="button"
          className="hs-market-shots-arrow hs-glassbtn"
          data-side="end"
          aria-label="Later screenshots"
          onClick={() => step(1)}
        >
          <ChevronDownGlyph size={16} />
        </button>
      )}
      {open !== null && (
        <div className="hs-market-lightbox" onClick={() => setOpen(null)}>
          <img src={shots[open]} alt="" onClick={(e) => e.stopPropagation()} />
          {open > 0 && (
            <button
              type="button"
              className="hs-market-lightbox-arrow hs-glassbtn"
              data-side="start"
              aria-label="Previous screenshot"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(open - 1);
              }}
            >
              <ChevronDownGlyph size={18} />
            </button>
          )}
          {open < shots.length - 1 && (
            <button
              type="button"
              className="hs-market-lightbox-arrow hs-glassbtn"
              data-side="end"
              aria-label="Next screenshot"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(open + 1);
              }}
            >
              <ChevronDownGlyph size={18} />
            </button>
          )}
          <button
            type="button"
            className="hs-market-lightbox-close hs-glassbtn"
            aria-label="Close"
            onClick={() => setOpen(null)}
          >
            <CloseGlyph size={14} />
          </button>
          <span className="hs-market-lightbox-count">
            {open + 1} of {shots.length}
          </span>
        </div>
      )}
    </div>
  );
}
