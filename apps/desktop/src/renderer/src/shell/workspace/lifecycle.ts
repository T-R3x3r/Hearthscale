/**
 * The lifecycle of the tabs' surfaces. The tab in front of a tile is live.
 * A tab out of sight is warm: its surface stays mounted and unseen, and
 * comes back as it was. A surface that loads again with its state (a view,
 * which keeps its saved state, and a web page, which keeps its address) is
 * discarded once its tab has been out of sight for `IDLE_MS`, or once more
 * such surfaces are warm than `WARM_MOST`, the one out of sight longest
 * first: it unmounts, and loads again when its tab comes to the front.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

/** How long a tab out of sight keeps a surface that loads again. */
const IDLE_MS = 30 * 60_000;
/** How many surfaces that load again the window keeps warm at most. */
const WARM_MOST = 6;

/** The tabs among `reloadable` whose surfaces are discarded, given the
 *  tabs in front of their tiles. */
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
    for (const [id] of warm.slice(WARM_MOST)) next.add(id);
    setDiscarded((was) =>
      was.size === next.size && [...next].every((id) => was.has(id)) ? was : next,
    );
    const left = warm.slice(0, WARM_MOST).map(([, since]) => since + IDLE_MS - now);
    if (left.length === 0) return;
    const timer = setTimeout(() => setDue((n) => n + 1), Math.max(0, Math.min(...left)));
    return () => clearTimeout(timer);
  }, [frontWords, reloadWords, due]);

  // A discarded tab that comes to the front loads at once, before the
  // lifecycle hears of it.
  return useMemo(
    () => new Set([...discarded].filter((id) => !fronts.has(id))),
    [discarded, frontWords],
  );
}
