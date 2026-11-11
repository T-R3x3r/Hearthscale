import { Mark } from '@hearthscale/ui';
import { useState, type PointerEvent, type TransitionEvent } from 'react';
import { BrushWord } from './BrushWord.tsx';

/**
 * The site's lockup: the mark beside the name. Under the mouse, a brush
 * paints the name in Hearthscale Rebellion over the name in the interface
 * face; when the mouse leaves, the painted name gives way to the one
 * beneath. A mouse that comes back before the painted name is gone brings
 * it back as it was; once it is gone, a new brush starts.
 */
export function Wordmark() {
  const [state, setState] = useState<'plain' | 'brush' | 'wipe'>('plain');
  const [visits, setVisits] = useState(0);
  const onEnter = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    if (state === 'plain') setVisits((n) => n + 1);
    setState('brush');
  };
  const onLeave = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') setState('wipe');
  };
  const onWiped = (event: TransitionEvent) => {
    if (state === 'wipe' && event.target === event.currentTarget) setState('plain');
  };
  return (
    <div
      className={
        state === 'plain' ? 'hs-lockup site-lockup' : 'hs-lockup site-lockup site-painting'
      }
      data-state={state}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      <div className="hs-lockup-box">
        <span className="hs-lockup-mark">
          <Mark />
        </span>
      </div>
      <span className="site-wordmark">
        <span className="hs-lockup-word site-wordmark-plain">Hearthscale</span>
        <span className="site-wordmark-brush" onTransitionEnd={onWiped}>
          {visits > 0 && <BrushWord key={visits} word="Hearthscale" />}
        </span>
      </span>
    </div>
  );
}
