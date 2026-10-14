/**
 * A tile's strip of tabs, from its second tab on: the tabs share the
 * lane's width in the first shape `fitStrip` finds that fits, so the title
 * on screen gives way last, and a title cut at its end fades out there.
 * The tab on screen is the selected plate. The hovered tab shows its
 * close mark and nothing moves: beside its title, which gives way, or as
 * a badge on the corner of a tab of marks; the workspace shows its hover
 * card under it.
 * A tab that opens widens from nothing, and a tab that closes stays where
 * it stood while it narrows to nothing; its neighbours and the plus
 * follow. A strip of marks too wide for its lane scrolls. The strip is a
 * tab list: the tab on screen takes the keyboard's focus, the arrow keys
 * bring its neighbours forward, Enter or Space brings a focused tab
 * forward and Delete closes it.
 */
import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { easeOut, tokenMs } from '../motion/motion.js';
import { CloseGlyph } from '../shell-icons.js';
import type { TabDescriptor } from '../workspace/types.js';
import { DrivenDot } from './DrivenDot.js';
import { fitStrip, markCut, wordsWidth, type TabFit } from './fit.js';
import { TitleField } from './TitleField.js';

/** A tab's width with its whole title, with its whole title and its
 *  close mark, both at most its sheet's widest, and with its mark alone. */
function sizesOf(tab: HTMLElement): { whole: number; open: number; bare: number } {
  const style = getComputedStyle(tab);
  const gap = parseFloat(style.columnGap) || 0;
  let bare = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  let words = 0;
  let close = 0;
  let parts = 0;
  for (const child of tab.children) {
    if (child.classList.contains('hs-tab-close')) {
      close = gap + parseFloat(getComputedStyle(child).width);
      continue;
    }
    if (child.classList.contains('hs-tab-label')) {
      words = wordsWidth(child);
      continue;
    }
    bare += child.getBoundingClientRect().width;
    parts++;
  }
  bare += gap * Math.max(0, parts - 1);
  const max = parseFloat(style.maxWidth) || Infinity;
  const whole = bare + gap + words;
  return { whole: Math.min(max, whole), open: Math.min(max, whole + close), bare };
}

/** The room the strip's tabs share with the lane's fan folded: the fan
 *  takes it only while it is unfolded, and the tabs' titles give way
 *  meanwhile. */
function foldedRoom(strip: HTMLElement): number {
  const style = getComputedStyle(strip);
  const fan = strip.parentElement?.querySelector<HTMLElement>(':scope > .hs-fan');
  const fold = fan?.querySelector<HTMLElement>(':scope > .hs-fan-item:last-child');
  const unfolded = fan && fold ? fan.getBoundingClientRect().width - fold.offsetWidth : 0;
  return (
    strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + unfolded
  );
}

/** A tab's box held at `width`, with the insets its sheet gives it. */
function held(tab: HTMLElement, width: number): Keyframe {
  const style = getComputedStyle(tab);
  return {
    boxSizing: 'border-box',
    overflow: 'hidden',
    minWidth: `${width}px`,
    maxWidth: `${width}px`,
    paddingLeft: style.paddingLeft,
    paddingRight: style.paddingRight,
    marginRight: '0px',
  };
}

/** A tab's box with nothing of it showing, and the strip's gap after it
 *  taken back. */
function shut(gap: number): Keyframe {
  return {
    boxSizing: 'border-box',
    overflow: 'hidden',
    minWidth: '0px',
    maxWidth: '0px',
    paddingLeft: '0px',
    paddingRight: '0px',
    marginRight: `${-gap}px`,
  };
}

export function TabStrip({
  tabs,
  active,
  opened,
  closed,
  plus,
  dragged,
  onPress,
  onSelect,
  onClose,
  renaming,
  onRenameStart,
  onRename,
  onHover,
}: {
  tabs: readonly { id: string; tab: TabDescriptor }[];
  active: string;
  /** The tabs that opened and closed with this layout. */
  opened: readonly string[];
  closed: readonly string[];
  /** The plus, which follows the last tab. */
  plus: ReactNode;
  /** The tab a drag carries; it shows no hover. */
  dragged: string | null;
  onPress: (tab: string, e: PointerEvent<HTMLElement>) => void;
  /** Brings a tab forward from the keyboard. */
  onSelect: (tab: string) => void;
  onClose: (tab: string) => void;
  /** The tab whose title the strip edits in place, or null. */
  renaming: string | null;
  onRenameStart: (tab: string) => void;
  onRename: (tab: string, title: string | null) => void;
  /** The hovered tab and where its left edge is, or null when the
   *  pointer left the strip. */
  onHover: (tab: string | null, left: number) => void;
}) {
  const strip = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [fade, setFade] = useState<'none' | 'l' | 'r' | 'lr'>('none');
  const [fit, setFit] = useState<{ tabs: Record<string, TabFit>; plus: boolean } | null>(null);

  /** Finds the strip's shape for its width and its tabs' titles, writes
   *  each tab's two widths for its sheet, and marks the titles it cuts.
   *  A title edited in place keeps the shape it had. */
  const refit = () => {
    const el = strip.current;
    if (!el || renaming !== null) return;
    const els = [...el.querySelectorAll<HTMLElement>(':scope > [data-tab]:not([data-leaving])')];
    const at = els.findIndex((tab) => tab.dataset.tab === active);
    if (at < 0) return;
    const style = getComputedStyle(el);
    const gap = parseFloat(style.columnGap) || 0;
    const sizes = els.map(sizesOf);
    els.forEach((tab, i) => {
      tab.style.setProperty('--tab-whole', `${sizes[i]!.whole}px`);
      tab.style.setProperty('--tab-open', `${sizes[i]!.open}px`);
      tab.style.setProperty('--tab-bare', `${sizes[i]!.bare}px`);
    });
    const plusEl = el.querySelector<HTMLElement>(':scope > .hs-lane-plus');
    const shape = fitStrip({
      room: foldedRoom(el),
      gap,
      // The tab on screen keeps room for its close mark.
      whole: sizes.map((s, i) => (i === at ? s.open : s.whole)),
      bare: sizes.map((s) => s.bare),
      cut: el.querySelector<HTMLElement>(':scope > .hs-lane-probe')!.offsetWidth,
      active: at,
      plus: plusEl ? parseFloat(getComputedStyle(plusEl).width) + gap : 0,
    });
    els.forEach((tab, i) => {
      const width = shape.cuts[i];
      if (width === null || width === undefined) tab.style.removeProperty('--tab-cut-w');
      else tab.style.setProperty('--tab-cut-w', `${width}px`);
    });
    const next = {
      tabs: Object.fromEntries(els.map((tab, i) => [tab.dataset.tab!, shape.fits[i]!])),
      plus: shape.plus,
    };
    setFit((was) =>
      was &&
      was.plus === next.plus &&
      Object.keys(next.tabs).every((id) => was.tabs[id] === next.tabs[id])
        ? was
        : next,
    );
    markCut(el.querySelectorAll<HTMLElement>(':scope > [data-tab] > .hs-tab-label'));
  };
  const latestRefit = useRef(refit);
  latestRefit.current = refit;
  useLayoutEffect(refit);
  useEffect(() => {
    void document.fonts.ready.then(() => latestRefit.current());
  }, []);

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
  // A tile that changes width brings the tab on screen into sight again; a
  // fan that unfolds over the strip leaves where it was scrolled to.
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    let room = foldedRoom(el);
    const sizes = new ResizeObserver(() => {
      latestRefit.current();
      const now = foldedRoom(el);
      if (Math.abs(now - room) > 2) showActive();
      else syncFade();
      room = now;
    });
    sizes.observe(el);
    return () => sizes.disconnect();
  }, []);

  const keyed = (id: string, e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(id);
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      onClose(id);
      return;
    }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const at = tabs.findIndex((t) => t.id === id);
    const next = tabs[(at + step + tabs.length) % tabs.length]?.id;
    if (next === undefined) return;
    onSelect(next);
    strip.current?.querySelector<HTMLElement>(`:scope > [data-tab="${CSS.escape(next)}"]`)?.focus();
  };

  const hover = (id: string | null) => {
    setHovered(id);
    const tab = id ? strip.current?.querySelector(`:scope > [data-tab="${CSS.escape(id)}"]`) : null;
    onHover(id, tab?.getBoundingClientRect().left ?? 0);
  };

  // What the strip drew last, the closed tabs it still draws where they
  // stood, and the tabs whose width moves.
  const drawn = useRef<readonly { id: string; tab: TabDescriptor; leaving: boolean }[]>([]);
  const leaving = useRef(new Map<string, { tab: TabDescriptor; at: number }>());
  const moving = useRef(new Set<string>());
  const [, cleared] = useReducer((n: number) => n + 1, 0);
  for (const id of closed) {
    const at = drawn.current.findIndex((t) => t.id === id);
    if (at >= 0 && !leaving.current.has(id)) {
      leaving.current.set(id, { tab: drawn.current[at]!.tab, at });
    }
  }
  const list = tabs.map((t) => ({ ...t, leaving: false }));
  for (const [id, { tab, at }] of [...leaving.current].sort((a, b) => a[1].at - b[1].at)) {
    list.splice(Math.min(at, list.length), 0, { id, tab, leaving: true });
  }
  drawn.current = list;

  useLayoutEffect(() => {
    const el = strip.current!;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const tabOf = (id: string) =>
      el.querySelector<HTMLElement>(`:scope > [data-tab="${CSS.escape(id)}"]`);
    for (const id of opened) {
      const tab = tabOf(id);
      if (!tab || moving.current.has(id)) continue;
      moving.current.add(id);
      const width = tab.getBoundingClientRect().width;
      const run = tab.animate([shut(gap), held(tab, width)], {
        duration: tokenMs(tab, '--dur-slow'),
        easing: easeOut(tab),
      });
      run.onfinish = run.oncancel = () => moving.current.delete(id);
    }
    for (const id of leaving.current.keys()) {
      const tab = tabOf(id);
      if (!tab || moving.current.has(id)) continue;
      moving.current.add(id);
      const width = tab.getBoundingClientRect().width;
      const run = tab.animate([held(tab, width), shut(gap)], {
        duration: tokenMs(tab, '--dur'),
        easing: easeOut(tab),
        fill: 'forwards',
      });
      run.onfinish = () => {
        moving.current.delete(id);
        leaving.current.delete(id);
        cleared();
      };
    }
  });

  return (
    <div
      ref={strip}
      className="hs-tabscroll hs-panel-tabs hs-lane-tabs"
      role="tablist"
      data-fade={fade}
      data-plus={fit && !fit.plus ? 'false' : undefined}
      onScroll={syncFade}
      onTransitionEnd={() =>
        markCut(strip.current!.querySelectorAll<HTMLElement>(':scope > [data-tab] > .hs-tab-label'))
      }
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
      }}
      onPointerLeave={() => hover(null)}
    >
      <span className="hs-lane-probe" aria-hidden="true" />
      {list.map(({ id, tab, leaving: gone }) =>
        gone ? (
          <div
            key={id}
            className="hs-mitem hs-ptab hs-hovbox-ink hs-inkmut hs-panel-tab hs-lane-tab"
            data-tab={id}
            data-leaving="true"
            aria-hidden="true"
          >
            <span className="hs-lane-tab-mark">{tab.mark(13)}</span>
            <span className="hs-tab-label">{tab.label ?? tab.title}</span>
          </div>
        ) : (
          <div
            key={id}
            className="hs-mitem hs-ptab hs-hovbox-ink hs-inkmut hs-panel-tab hs-lane-tab"
            data-tab={id}
            data-fit={fit?.tabs[id] ?? 'full'}
            data-sel={id === active ? 'true' : 'false'}
            data-hover={hovered === id && dragged === null ? 'true' : 'false'}
            role="tab"
            aria-selected={id === active}
            tabIndex={id === active ? 0 : -1}
            onKeyDown={(e) => keyed(id, e)}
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
              <span className="hs-tab-label">{tab.label ?? tab.title}</span>
            )}
            <span
              className="hs-hovbox-ink hs-tab-close"
              role="button"
              aria-label={`Close ${tab.label ?? tab.title}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onClose(id);
              }}
            >
              <CloseGlyph size={9} />
            </span>
          </div>
        ),
      )}
      {plus}
    </div>
  );
}
