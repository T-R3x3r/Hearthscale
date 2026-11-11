import { Mark } from '@hearthscale/ui';
import { useState, type PointerEvent } from 'react';
import { BrushWord } from './BrushWord.tsx';

/**
 * The site's lockup: the mark beside the name in Hearthscale Rebellion,
 * over the name in the interface face. Under the mouse, the brush's name
 * wipes away to the one beneath, and paints itself back when the mouse
 * leaves. With `paint`, the page opens on the name beneath, and the brush
 * paints over it.
 */
export function Wordmark({ paint = false }: { paint?: boolean }) {
  const [state, setState] = useState<'still' | 'load' | 'plain' | 'brush'>(
    paint ? 'load' : 'still',
  );
  const onMouse = (next: 'plain' | 'brush') => (event: PointerEvent) => {
    if (event.pointerType === 'mouse') setState(next);
  };
  return (
    <div
      className={
        state === 'load' || state === 'brush'
          ? 'hs-lockup site-lockup site-painting'
          : 'hs-lockup site-lockup'
      }
      data-state={state}
      onPointerEnter={onMouse('plain')}
      onPointerLeave={onMouse('brush')}
    >
      <div className="hs-lockup-box">
        <span className="hs-lockup-mark">
          <Mark />
        </span>
      </div>
      <span className="site-wordmark">
        <span className="hs-lockup-word site-wordmark-plain" aria-hidden="true">
          Hearthscale
        </span>
        <span className="site-wordmark-brush">
          <BrushWord word="Hearthscale" />
        </span>
      </span>
    </div>
  );
}
