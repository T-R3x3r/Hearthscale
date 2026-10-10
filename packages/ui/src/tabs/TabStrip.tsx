/**
 * A tile's strip of tabs, from its second tab on: the tabs share the
 * lane's width. The tab on screen wears the breadcrumb of a lone tab, the
 * app's mark and name and the title, with no plate, and its close mark;
 * the hovered tab widens and shows its close mark, and the
 * workspace shows its hover card under it. A tab that opens widens from
 * nothing, and a tab that closes stays where it stood while it narrows to
 * nothing; its neighbours and the plus follow. A strip too narrow for its
 * tabs shrinks their titles first, then shows only their marks, then
 * scrolls. The strip is a tab list: the tab on screen takes the keyboard's
 * focus, the arrow keys bring its neighbours forward, Enter or Space brings
 * a focused tab forward and Delete closes it.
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
import { TitleField } from './TitleField.js';

/** The widths flex gives tabs of the given grow factors on `free` pixels,
 *  each at most its `max`. */
function flexWidths(free: number, grows: number[], max: number[]): number[] {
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
      if (widths[i] > max[i]!) {
        widths[i] = max[i]!;
        frozen[i] = true;
        capped = true;
      }
    });
    if (!capped) return widths;
  }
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

/** Where the hovered tab's left edge lands once the strip has made room for
 *  it, in the window's coordinates. The tab on screen takes the room of a
 *  hovered one. */
function settledLeft(strip: HTMLElement, id: string, active: string): number {
  const tabs = [...strip.querySelectorAll<HTMLElement>(':scope > [data-tab]:not([data-leaving])')];
  const index = tabs.findIndex((el) => el.dataset.tab === id);
  const box = strip.getBoundingClientRect();
  if (strip.scrollWidth > strip.clientWidth + 1 || index < 0) {
    return tabs[index]?.getBoundingClientRect().left ?? box.left;
  }
  const style = getComputedStyle(strip);
  const gap = parseFloat(style.columnGap) || 0;
  const grow = parseFloat(style.getPropertyValue('--tab-grow-hover')) || 1;
  const plus = strip.querySelector<HTMLElement>(':scope > .hs-lane-plus');
  // Flex shares out what the tabs' own insets leave; a tab is its insets
  // and its share, at most its widest.
  const insets = tabs.map((el) => {
    const s = getComputedStyle(el);
    return parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
  });
  const free =
    strip.clientWidth -
    parseFloat(style.paddingLeft) -
    parseFloat(style.paddingRight) -
    gap * (tabs.length - 1) -
    (plus ? plus.offsetWidth + gap : 0) -
    insets.reduce((sum, w) => sum + w, 0);
  const shares = flexWidths(
    free,
    tabs.map((el, i) => (i === index || el.dataset.tab === active ? grow : 1)),
    tabs.map((el, i) => (parseFloat(getComputedStyle(el).maxWidth) || Infinity) - insets[i]!),
  );
  let x = box.left + parseFloat(style.paddingLeft) - strip.scrollLeft;
  for (let i = 0; i < index; i++) x += insets[i]! + shares[i]! + gap;
  return x;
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
    onHover(id, id && strip.current ? settledLeft(strip.current, id, active) : 0);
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
      onScroll={syncFade}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
      }}
      onPointerLeave={() => hover(null)}
    >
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
            {id === active ? (
              <>
                <span className="hs-toolbar-mark hs-lane-tab-mark">{tab.mark(18)}</span>
                {tab.driven && <DrivenDot />}
                <span className="hs-tab-label">
                  <span className="hs-toolbar-label hs-lane-crumb-app">{tab.app}</span>
                  {renaming === id ? (
                    <>
                      <span className="hs-breadcrumb-separator">/</span>
                      <TitleField
                        initial={tab.title}
                        onDone={(title) => onRename(id, title === tab.title ? null : title)}
                      />
                    </>
                  ) : (
                    tab.title !== tab.app && (
                      <>
                        <span className="hs-breadcrumb-separator">/</span>
                        <span className="hs-session-title hs-lane-crumb-title">{tab.title}</span>
                      </>
                    )
                  )}
                </span>
              </>
            ) : (
              <>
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
              </>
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
