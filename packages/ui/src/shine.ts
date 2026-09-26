/**
 * The text shine of a live label: a band of bright ink crosses the words
 * while a state lasts (`.hs-shine`). The band stands still while the label
 * is off screen; under reduced motion the stylesheet stops it everywhere.
 */
import { useEffect, useRef } from 'react';

export function useShine<T extends HTMLElement>(on: boolean) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const observer = new IntersectionObserver(([seen]) => {
      el.dataset.offscreen = seen?.isIntersecting ? 'false' : 'true';
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      delete el.dataset.offscreen;
    };
  }, [on]);
  return ref;
}

/** The class list of a label that shines while `on`. */
export const shineClass = (base: string, on: boolean) => (on ? `${base} hs-shine` : base);
