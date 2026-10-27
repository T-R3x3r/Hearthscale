import { useRef, type DependencyList } from 'react';
import { useAdaptiveGlass } from '../adaptive.js';
import { ChevronLeftGlyph, ChevronRightGlyph } from '../shell-icons.js';

/**
 * An arrow over a picture that turns a strip of pictures one way: a glass
 * button in the glass of the ground under it, read again whenever `deps`
 * change, shown while the pointer is over the strip.
 * @category Market
 */
export function GlassTurn({
  side,
  label,
  deps,
  onClick,
}: {
  side: 'start' | 'end';
  label: string;
  deps: DependencyList;
  onClick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useAdaptiveGlass(ref, deps);
  return (
    <button
      ref={ref}
      type="button"
      className="hs-market-turn hs-glassbtn"
      data-side={side}
      aria-label={label}
      onClick={onClick}
    >
      {side === 'start' ? <ChevronLeftGlyph size={18} /> : <ChevronRightGlyph size={18} />}
    </button>
  );
}
