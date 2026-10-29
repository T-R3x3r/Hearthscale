import { useEffect, useSyncExternalStore } from 'react';

/**
 * The sheets on screen that ask the person something: a confirmation, a
 * text the person gives, an app's enable card. A host keeps everything of
 * an app that lies over other programs out of sight while any asks.
 */

let asking = 0;
const hearers = new Set<() => void>();

function tell(): void {
  for (const hear of hearers) hear();
}

function subscribe(hear: () => void): () => void {
  hearers.add(hear);
  return () => hearers.delete(hear);
}

/** Counts the calling sheet among those that ask the person, while `on`
 *  and while it is mounted.
 *  @category Overlays */
export function useAsksPerson(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    asking += 1;
    tell();
    return () => {
      asking -= 1;
      tell();
    };
  }, [on]);
}

/** Whether any sheet on screen asks the person now.
 *  @category Overlays */
export function usePersonAsked(): boolean {
  return useSyncExternalStore(subscribe, () => asking > 0);
}
