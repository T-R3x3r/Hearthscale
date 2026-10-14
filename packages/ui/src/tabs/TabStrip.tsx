/**
 * A tile's strip of tabs, from its second tab on: the tabs share the room
 * the lane gives them, beside its plus and its folded fan, in the first
 * shape `fitStrip` finds that fits, so the title on screen gives way last,
 * and a title cut at its end fades out there.
 * The tab on screen is the selected plate. The hovered tab shows its
 * close mark and nothing moves: beside its title, which gives way, or as
 * a badge on the corner of a tab of marks; the workspace shows its hover
 * card under it.
 * A tab that opens widens from nothing, and a tab that closes stays where
 * it stood while it narrows to nothing; its neighbours and the plus
 * follow. A strip of marks too wide for its lane scrolls: each end with
 * more tabs past it fades out under an arrow, and a press on the arrow
 * scrolls the strip a room's width that way. The strip is a tab list: the
 * tab on screen takes the keyboard's focus, the arrow keys bring its
 * neighbours forward, Enter or Space brings a focused tab forward and
 * Delete closes it.
 */
import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { easeOut, tokenMs } from '../motion/motion.js';
import { ChevronLeftGlyph, ChevronRightGlyph, CloseGlyph } from '../shell-icons.js';
import type { TabDescriptor } from '../workspace/types.js';
import { DrivenDot } from './DrivenDot.js';
import { fitStrip, markCut, wordsWidth, type TabFit } from './fit.js';
import { TitleField } from './TitleField.js';

/** A tab's width with its whole title, with its whole title and its
 *  close mark, both at most its sheet's widest, and with its mark alone. */
function sizesOf(tab: HTMLElement): { whole: number; open: number; bare: number; max: number } {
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
  return { whole: Math.min(max, whole), open: Math.min(max, whole + close), bare, max };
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

/** The strip's tabs along its content, and where it stops: an arrow
 *  covers each end with more tabs past it, and every stop but the strip's
 *  two ends has a tab start beside the arrow at the start. */
function track(el: HTMLElement) {
  const box = el.getBoundingClientRect();
  const spans = [
    ...el.querySelectorAll<HTMLElement>(':scope > [data-tab]:not([data-leaving])'),
  ].map((tab) => {
    const at = tab.getBoundingClientRect();
    return {
      sel: tab.dataset.sel === 'true',
      start: at.left - box.left + el.scrollLeft,
      end: at.right - box.left + el.scrollLeft,
    };
  });
  const arrow = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
  const max = el.scrollWidth - el.clientWidth;
  /** The first and the last of the content in sight at `scroll`. */
  const from = (scroll: number) => scroll + (scroll > 2 ? arrow : 0);
  const to = (scroll: number) => scroll + el.clientWidth - (scroll < max - 2 ? arrow : 0);
  const stop = (start: number) => Math.min(max, Math.max(0, start - arrow));
  /** The first stop that shows the content up to `end`. */
  const showing = (end: number) =>
    spans.map((t) => stop(t.start)).find((s) => end <= to(s) + 1) ?? max;
  return { spans, from, to, stop, showing };
}

export function TabStrip({
  tabs,
  active,
  opened,
  closed,
  room,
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
  /** The room the lane gives the tabs, beside its plus and its folded
   *  fan; null until the lane has measured it. */
  room: number | null;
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
  const wrap = useRef<HTMLDivElement | null>(null);
  const strip = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [fade, setFade] = useState<'none' | 'l' | 'r' | 'lr'>('none');
  const [fit, setFit] = useState<Record<string, TabFit> | null>(null);

  /** Finds the strip's shape for its room and its tabs' titles, writes
   *  each tab's widths for its sheet, and marks the titles it cuts. A
   *  title edited in place keeps the shape it had. */
  const refit = () => {
    const el = strip.current;
    if (!el || room === null || renaming !== null) return;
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
    const shape = fitStrip({
      room: room - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      gap,
      // The tab on screen keeps room for its close mark.
      whole: sizes.map((s, i) => (i === at ? s.open : s.whole)),
      bare: sizes.map((s) => s.bare),
      max: sizes[0]!.max,
      cut: el.querySelector<HTMLElement>(':scope > .hs-lane-probe')!.offsetWidth,
      active: at,
    });
    els.forEach((tab, i) => tab.style.setProperty('--tab-w', `${shape.widths[i]!}px`));
    const widths = shape.widths.reduce((a, b) => a + b, 0) + gap * (els.length - 1);
    wrap.current!.style.setProperty(
      '--strip-w',
      `${widths + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)}px`,
    );
    const next = Object.fromEntries(els.map((tab, i) => [tab.dataset.tab!, shape.fits[i]!]));
    setFit((was) => (was && Object.keys(next).every((id) => was[id] === next[id]) ? was : next));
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
  // forward, and as the tile changes width; a fan that unfolds over the
  // strip leaves it where it was scrolled to.
  const showActive = () => {
    const el = strip.current;
    if (el) {
      const { spans, from, to, stop, showing } = track(el);
      const tab = spans.find((t) => t.sel);
      const now = el.scrollLeft;
      if (tab && tab.start < from(now) - 1) el.scrollLeft = stop(tab.start);
      else if (tab && tab.end > to(now) + 1) el.scrollLeft = showing(tab.end);
    }
    syncFade();
  };
  /** Scrolls the strip a room's width toward `side`: the tab cut at that
   *  end comes into sight whole at the other. */
  const page = (side: 'start' | 'end') => {
    const el = strip.current!;
    const { spans, from, to, stop, showing } = track(el);
    const now = el.scrollLeft;
    const cut =
      side === 'end'
        ? spans.find((t) => t.end > to(now) + 1)
        : [...spans].reverse().find((t) => t.start < from(now) - 1);
    if (!cut) return;
    el.scrollTo({ left: side === 'end' ? stop(cut.start) : showing(cut.end), behavior: 'smooth' });
  };
  useEffect(showActive, [active, tabs.length, room]);
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const sizes = new ResizeObserver(() => {
      latestRefit.current();
      syncFade();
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
      // A tab that opened is in its width only now, so the tab on screen
      // comes into sight again.
      run.onfinish = run.oncancel = () => {
        moving.current.delete(id);
        showActive();
      };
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
      ref={wrap}
      className="hs-lane-tabs-wrap"
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) strip.current!.scrollLeft += e.deltaY;
      }}
    >
      <div
        ref={strip}
        className="hs-tabscroll hs-panel-tabs hs-lane-tabs"
        role="tablist"
        data-fade={fade}
        onScroll={syncFade}
        onTransitionEnd={() =>
          markCut(
            strip.current!.querySelectorAll<HTMLElement>(':scope > [data-tab] > .hs-tab-label'),
          )
        }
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
              data-fit={fit?.[id] ?? 'full'}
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
      </div>
      {(fade === 'l' || fade === 'lr') && (
        <span
          className="hs-hovbox-ink hs-inkdim hs-lane-tabs-arrow"
          data-side="start"
          aria-hidden="true"
          onClick={() => page('start')}
        >
          <ChevronLeftGlyph size={14} />
        </span>
      )}
      {(fade === 'r' || fade === 'lr') && (
        <span
          className="hs-hovbox-ink hs-inkdim hs-lane-tabs-arrow"
          data-side="end"
          aria-hidden="true"
          onClick={() => page('end')}
        >
          <ChevronRightGlyph size={14} />
        </span>
      )}
    </div>
  );
}
