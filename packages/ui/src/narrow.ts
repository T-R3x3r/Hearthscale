/**
 * Whether a box is narrower than a width, measured from the box itself,
 * so a part takes its narrow form in a narrow tile or slot whatever the
 * window's width.
 */
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** The ref to put on the box, and whether it is narrower than `width`. */
export function useNarrow<E extends HTMLElement = HTMLDivElement>(
  width: number,
): [RefObject<E | null>, boolean] {
  const box = useRef<E | null>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setNarrow(el.getBoundingClientRect().width < width);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [width]);
  return [box, narrow];
}
