/**
 * The pictures of the tabs' pages for their hover cards. A live surface is
 * pictured a moment after it comes to the front of its tile, and again at
 * an interval while it stays there and the window is on screen; a tab out
 * of sight shows the picture from when it was last live. No picture is
 * taken while a hover card, a drag or a move of the surface is on screen,
 * which would lie over the page.
 */
import { useEffect, useRef, useState } from 'react';

/** How long a surface that came to the front paints before its picture. */
const SETTLE_MS = 1_000;
/** How often a live surface is pictured again. */
const AGAIN_MS = 10_000;

export function usePictures(
  fronts: ReadonlySet<string>,
  tabs: readonly string[],
): ReadonlyMap<string, string> {
  const [pictures, setPictures] = useState<ReadonlyMap<string, string>>(() => new Map());
  const latest = useRef(fronts);
  latest.current = fronts;
  const frontWords = [...fronts].sort().join(' ');
  const tabWords = tabs.join(' ');

  useEffect(() => {
    const take = async (tab: string) => {
      if (!latest.current.has(tab) || document.visibilityState !== 'visible') return;
      const el = document.querySelector<HTMLElement>(
        `.hs-surface[data-surface="${CSS.escape(tab)}"]`,
      );
      if (el?.dataset.state !== 'live' || el.dataset.clip) return;
      if (document.querySelector('.hs-tab-card[data-open="true"], .hs-workspace[data-drag]'))
        return;
      const r = el.getBoundingClientRect();
      const picture = await window.hearthscale.surfacePicture({
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
      });
      if (picture) setPictures((held) => new Map(held).set(tab, picture));
    };
    const first = setTimeout(() => {
      for (const tab of latest.current) void take(tab);
    }, SETTLE_MS);
    const again = setInterval(() => {
      for (const tab of latest.current) void take(tab);
    }, AGAIN_MS);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [frontWords]);

  // A closed tab's picture goes with it.
  useEffect(() => {
    setPictures((held) => {
      const kept = [...held].filter(([tab]) => tabs.includes(tab));
      return kept.length === held.size ? held : new Map(kept);
    });
  }, [tabWords]);

  return pictures;
}
