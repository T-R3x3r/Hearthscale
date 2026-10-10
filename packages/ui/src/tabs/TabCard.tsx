/**
 * The hover card of a strip's tabs: the tab's title and a picture of its
 * page, directly under the hovered tab. It shows and leaves at once.
 * Moving to another tab does not close and reopen it: the card glides
 * there, dipping a little as it moves, at the same size.
 */
import { useLayoutEffect, useRef } from 'react';
import { easeOut, tokenMs } from '../motion/motion.js';
import type { TabDescriptor } from '../workspace/types.js';

export function TabCard({
  shown,
}: {
  /** The hovered tab and where the card's top left corner goes, in the
   *  workspace's coordinates; null closes the card. */
  shown: { id: string; tab: TabDescriptor; x: number; y: number } | null;
}) {
  const card = useRef<HTMLDivElement | null>(null);
  const last = useRef<{ id: string; tab: TabDescriptor } | null>(null);
  if (shown) last.current = shown;
  const content = last.current;
  const id = shown?.id ?? null;
  const x = shown?.x ?? 0;
  const y = shown?.y ?? 0;
  const was = useRef<string | null>(null);

  useLayoutEffect(() => {
    const el = card.current!;
    const before = was.current;
    was.current = id;
    if (id === null) {
      el.dataset.open = 'false';
      return;
    }
    const to = `translate(${x}px, ${y}px)`;
    if (before === null) {
      el.dataset.glide = 'off';
      el.style.transform = to;
      el.getBoundingClientRect();
      delete el.dataset.glide;
      el.dataset.open = 'true';
      return;
    }
    el.style.transform = to;
    if (before !== id) {
      const dip = Number(getComputedStyle(el).getPropertyValue('--tabcard-dip'));
      el.animate([{ opacity: 1 }, { opacity: dip }, { opacity: 1 }], {
        duration: tokenMs(el, '--dur'),
        easing: easeOut(el),
      });
    }
  }, [id, x, y]);

  return (
    <div ref={card} className="hs-tab-card" data-open="false" aria-hidden="true">
      <span className="hs-tab-card-title">{content?.tab.label ?? content?.tab.title}</span>
      <span className="hs-tab-card-preview">
        {content?.tab.preview && <img src={content.tab.preview} alt="" />}
      </span>
    </div>
  );
}
