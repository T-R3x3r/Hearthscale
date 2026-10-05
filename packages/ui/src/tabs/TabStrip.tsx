/**
 * A tile's strip of tabs, from its second tab on: today's panel tabs, which
 * share the lane's width. The tab on screen is the selected plate with its
 * close mark; the hovered tab widens and shows its close mark, and the
 * workspace shows its hover card under it. A strip too narrow for its tabs
 * shrinks their titles first, then shows only their marks, then scrolls.
 */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CloseGlyph } from '../shell-icons.js';
import type { TabDescriptor } from '../workspace/types.js';
import { DrivenDot } from './DrivenDot.js';
import { TitleField } from './TitleField.js';

/** The widths flex gives tabs of the given grow factors on `free` pixels,
 *  each at most `max`. */
function flexWidths(free: number, grows: number[], max: number): number[] {
  const widths = grows.map(() => 0);
  const frozen = grows.map(() => false);
  for (;;) {
    const left = free - widths.reduce((sum, w, i) => sum + (frozen[i] ? w : 0), 0);
    const total = grows.reduce((sum, g, i) => sum + (frozen[i] ? 0 : g), 0);
    if (total === 0) return widths;
    let capped = false;
    grows.forEach((g, i) => {
      if (frozen[i]) return;
      widths[i] = (left * g) / total;
      if (widths[i] > max) {
        widths[i] = max;
        frozen[i] = true;
        capped = true;
      }
    });
    if (!capped) return widths;
  }
}

/** Where the hovered tab's left edge lands once the strip has made room for
 *  it, in the window's coordinates. */
function settledLeft(strip: HTMLElement, id: string): number {
  const tabs = [...strip.querySelectorAll<HTMLElement>(':scope > [data-tab]')];
  const index = tabs.findIndex((el) => el.dataset.tab === id);
  const box = strip.getBoundingClientRect();
  if (strip.scrollWidth > strip.clientWidth + 1 || index < 0) {
    return tabs[index]?.getBoundingClientRect().left ?? box.left;
  }
  const style = getComputedStyle(strip);
  const gap = parseFloat(style.columnGap) || 0;
  const grow = parseFloat(style.getPropertyValue('--tab-grow-hover')) || 1;
  const max = parseFloat(getComputedStyle(tabs[0]!).maxWidth) || Infinity;
  const plus = strip.querySelector<HTMLElement>(':scope > .hs-lane-plus');
  const free =
    strip.clientWidth -
    parseFloat(style.paddingLeft) -
    parseFloat(style.paddingRight) -
    gap * (tabs.length - 1) -
    (plus ? plus.offsetWidth + gap : 0);
  const widths = flexWidths(
    free,
    tabs.map((_, i) => (i === index ? grow : 1)),
    max,
  );
  let x = box.left + parseFloat(style.paddingLeft) - strip.scrollLeft;
  for (let i = 0; i < index; i++) x += widths[i]! + gap;
  return x;
}

export function TabStrip({
  tabs,
  active,
  plus,
  dragged,
  onPress,
  onClose,
  renaming,
  onRenameStart,
  onRename,
  onHover,
}: {
  tabs: readonly { id: string; tab: TabDescriptor }[];
  active: string;
  /** The plus, which follows the last tab. */
  plus: ReactNode;
  /** The tab a drag carries; it shows no hover. */
  dragged: string | null;
  onPress: (tab: string, e: PointerEvent<HTMLElement>) => void;
  onClose: (tab: string) => void;
  /** The tab whose title the strip edits in place, or null. */
  renaming: string | null;
  onRenameStart: (tab: string) => void;
  onRename: (tab: string, title: string | null) => void;
  /** The hovered tab and where its left edge settles, or null when the
   *  pointer left the strip. */
  onHover: (tab: string | null, left: number) => void;
}) {
  const strip = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [fade, setFade] = useState<'none' | 'l' | 'r' | 'lr'>('none');

  const syncFade = () => {
    const el = strip.current;
    if (!el) return;
    const f =
      (el.scrollLeft > 2 ? 'l' : '') +
        (el.scrollLeft < el.scrollWidth - el.clientWidth - 2 ? 'r' : '') || 'none';
    setFade(f as typeof fade);
  };
  // The tab on screen stays in sight in the strip, whoever brought it
  // forward, and as the strip changes width.
  const showActive = () => {
    const el = strip.current;
    const tab = el?.querySelector<HTMLElement>('[data-sel="true"]');
    if (el && tab) {
      const box = el.getBoundingClientRect();
      const at = tab.getBoundingClientRect();
      if (at.left < box.left) el.scrollLeft -= box.left - at.left;
      else if (at.right > box.right) el.scrollLeft += at.right - box.right;
    }
    syncFade();
  };
  useEffect(showActive, [active, tabs.length]);
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const sizes = new ResizeObserver(() => showActive());
    sizes.observe(el);
    return () => sizes.disconnect();
  }, []);

  const hover = (id: string | null) => {
    setHovered(id);
    onHover(id, id && strip.current ? settledLeft(strip.current, id) : 0);
  };

  return (
    <div
      ref={strip}
      className="hs-tabscroll hs-panel-tabs hs-lane-tabs"
      data-fade={fade}
      onScroll={syncFade}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
      }}
      onPointerLeave={() => hover(null)}
    >
      {tabs.map(({ id, tab }) => (
        <div
          key={id}
          className="hs-mitem hs-ptab hs-hovbox-ink hs-inkmut hs-panel-tab hs-lane-tab"
          data-tab={id}
          data-sel={id === active ? 'true' : 'false'}
          data-hover={hovered === id && dragged === null ? 'true' : 'false'}
          onPointerDown={(e) => onPress(id, e)}
          onPointerEnter={() => {
            if (dragged === null) hover(id);
          }}
          onDoubleClick={() => onRenameStart(id)}
        >
          <span className="hs-lane-tab-mark">{tab.mark(13)}</span>
          {tab.driven && <DrivenDot />}
          {renaming === id ? (
            <TitleField
              initial={tab.title}
              onDone={(title) => onRename(id, title === tab.title ? null : title)}
            />
          ) : (
            <span className="hs-tab-label">{tab.title}</span>
          )}
          <span
            className="hs-hovbox-ink hs-tab-close"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose(id);
            }}
          >
            <CloseGlyph size={9} />
          </span>
        </div>
      ))}
      {plus}
    </div>
  );
}
