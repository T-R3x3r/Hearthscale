/**
 * The lifecycle of the tabs' surfaces. The tab in front of a tile is live.
 * A tab out of sight is warm: its surface stays mounted and unseen, and
 * comes back as it was. A surface that loads again with its state (a view,
 * which keeps its saved state, and a web page, which keeps its address) is
 * discarded once its tab has been out of sight for `IDLE_MS`, or once the
 * warm ones would hold more than `WARM_SHARE` of the memory the machine
 * has free, the one out of sight longest first: it unmounts, and loads
 * again when its tab comes to the front. What one surface holds is
 * measured from the processes of the window's view frames and web pages,
 * at each change of what is out of sight.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

/** How long a tab out of sight keeps a surface that loads again. */
const IDLE_MS = 30 * 60_000;
/** The share of the machine's free memory, with what the warm surfaces
 *  hold themselves, that the warm surfaces may hold. */
const WARM_SHARE = 0.25;

/** How many surfaces that load again may stay warm, with `warm` of them
 *  warm now; no bound while no surface is measured. */
async function warmMost(warm: number): Promise<number> {
  const memory = await window.hearthscale.surfaceMemory();
  if (!memory?.footprint) return Infinity;
  const { free, footprint } = memory;
  return Math.floor((WARM_SHARE * (free + warm * footprint)) / footprint);
}

/** The tabs among `reloadable` whose surfaces are discarded, given the
 *  tabs that stay loaded: the ones in front of their tiles and the ones a
 *  running turn drives. */
export function useDiscarded(
  fronts: ReadonlySet<string>,
  reloadable: readonly string[],
): ReadonlySet<string> {
  /** When each reloadable tab out of sight went out of sight. */
  const hidden = useRef(new Map<string, number>());
  const [discarded, setDiscarded] = useState<ReadonlySet<string>>(() => new Set());
  const [due, setDue] = useState(0);
  const frontWords = [...fronts].sort().join(' ');
  const reloadWords = reloadable.join(' ');

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const now = Date.now();
    const held = hidden.current;
    for (const id of [...held.keys()]) {
      if (fronts.has(id) || !reloadable.includes(id)) held.delete(id);
    }
    for (const id of reloadable) if (!fronts.has(id) && !held.has(id)) held.set(id, now);
    const next = new Set<string>();
    const warm: [string, number][] = [];
    for (const [id, since] of held) {
      if (discarded.has(id) || now - since >= IDLE_MS) next.add(id);
      else warm.push([id, since]);
    }
    warm.sort((a, b) => b[1] - a[1]);
    void warmMost(warm.length).then((most) => {
      if (gone) return;
      for (const [id] of warm.slice(most)) next.add(id);
      setDiscarded((was) =>
        was.size === next.size && [...next].every((id) => was.has(id)) ? was : next,
      );
      const left = warm.slice(0, most).map(([, since]) => since + IDLE_MS - now);
      if (left.length > 0) {
        timer = setTimeout(() => setDue((n) => n + 1), Math.max(0, Math.min(...left)));
      }
    });
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [frontWords, reloadWords, due]);

  // A discarded tab that comes to the front, or that a turn drives, loads
  // at once, before the lifecycle hears of it.
  return useMemo(
    () => new Set([...discarded].filter((id) => !fronts.has(id))),
    [discarded, frontWords],
  );
}
