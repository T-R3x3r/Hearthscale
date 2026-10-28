import { useRef, useState, type PointerEvent } from 'react';

export interface ComparedPicture {
  src: string;
  /** The words over its corner: "Before", a model's name. */
  name: string;
}

export interface PictureCompareProps {
  /** The picture on the left of the line. */
  before: ComparedPicture;
  /** The picture on the right of the line, drawn over the first at its
   *  size. */
  after: ComparedPicture;
}

const KEY_STEP = 5;

/**
 * Two pictures of the same size, one over the other, split by a line the
 * person drags to show more of one or the other. The arrow keys move the
 * line a step, Home and End to the edges.
 * @category Media
 */
export function PictureCompare({ before, after }: PictureCompareProps) {
  const [split, setSplit] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const follow = (event: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100)));
  };
  return (
    <div
      ref={box}
      className="hs-picture-compare"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        follow(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event);
      }}
    >
      <img src={before.src} alt={before.name} draggable={false} />
      <div className="hs-picture-compare-after" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
        <img src={after.src} alt={after.name} draggable={false} />
      </div>
      <span className="hs-picture-compare-name" data-side="before">
        {before.name}
      </span>
      <span className="hs-picture-compare-name" data-side="after">
        {after.name}
      </span>
      <div
        className="hs-picture-compare-handle"
        role="slider"
        tabIndex={0}
        aria-label={`${before.name} and ${after.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split)}
        style={{ left: `${split}%` }}
        onKeyDown={(event) => {
          const next =
            event.key === 'ArrowLeft' || event.key === 'ArrowDown'
              ? split - KEY_STEP
              : event.key === 'ArrowRight' || event.key === 'ArrowUp'
                ? split + KEY_STEP
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? 100
                    : null;
          if (next === null) return;
          event.preventDefault();
          setSplit(Math.max(0, Math.min(100, next)));
        }}
      >
        <span className="hs-picture-compare-knob" />
      </div>
    </div>
  );
}
