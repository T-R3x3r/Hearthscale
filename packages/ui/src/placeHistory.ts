import { useEffect, useMemo, useRef } from 'react';

/**
 * Back and forward through the places a surface has shown. A change of
 * `place` is a step of its own, unless a step of this walk made it; `go` moves
 * the surface to the place a step reaches.
 */
export function usePlaceHistory<T>(place: T, go: (place: T) => void) {
  const walk = useRef({ past: [] as T[], ahead: [] as T[], here: place });
  const moved = useRef(go);
  moved.current = go;
  const key = JSON.stringify(place);
  useEffect(() => {
    const { current } = walk;
    if (JSON.stringify(current.here) === key) return;
    current.past.push(current.here);
    current.ahead = [];
    current.here = place;
  }, [key]);
  return useMemo(() => {
    const step = (from: 'past' | 'ahead', to: 'past' | 'ahead') => () => {
      const { current } = walk;
      if (!current[from].length) return;
      const next = current[from].pop() as T;
      current[to].push(current.here);
      current.here = next;
      moved.current(next);
    };
    return { back: step('past', 'ahead'), forward: step('ahead', 'past') };
  }, []);
}
