import { useEffect } from 'react';
import { usePlaceHistory } from '@hearthscale/ui';

/** How a tab moves through its own history, so the back and forward commands
 *  mean the same thing whatever tab is on screen: a page of the shell or a
 *  chat walks its places, the web page of a view's tab its pages, and any
 *  other view hears the step and walks its own. */
export interface TabHistory {
  back: () => void;
  forward: () => void;
}

/** Registers the walk through the places a tab shows as the tab's history. */
export function useTabPlaces<T>(
  place: T,
  go: (place: T) => void,
  history: (h: TabHistory | null) => void,
): void {
  const steps = usePlaceHistory(place, go);
  useEffect(() => {
    history(steps);
    return () => history(null);
  }, [steps, history]);
}
