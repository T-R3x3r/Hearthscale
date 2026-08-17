import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export type TimelineTone = 'neutral' | 'active' | 'danger';

const NODE: Record<TimelineTone, { fill: string; line: string }> = {
  neutral: { fill: 'var(--panel)', line: 'var(--line2)' },
  active: { fill: 'var(--gold)', line: 'var(--gold)' },
  danger: { fill: 'var(--danger)', line: 'var(--danger)' },
};

export interface TimelineEntryProps {
  children: ReactNode;
  /** `active` marks the step happening now, `danger` one that failed. */
  tone?: TimelineTone;
  /** The last entry drops the rail below its node, so the line ends with the work. */
  last?: boolean;
}

/**
 * One step of agent work on the vertical rail: a hairline down the left, a 9px
 * node at the entry's first line, and the entry's own content inset past both.
 *
 * The rail is drawn per entry rather than once behind the list, because the
 * list is not a list — entries are cards of different heights that mount and
 * unmount as a turn runs, and a single background rail would have to be
 * measured.
 *
 * Its ends are exact, not approximate: it starts at the bottom edge of its own
 * node (13 + 9) and stops at the top edge of the next one, which is 24px of
 * margin plus that node's own 13px offset below this entry's box. Anything
 * shorter leaves a gap above every dot; anything longer runs through the dot
 * and out the other side, which is what a `-26px` overhang did.
 * @category Chat
 */
export function TimelineEntry({ children, tone = 'neutral', last = false }: TimelineEntryProps) {
  const node = NODE[tone];
  return (
    <div className="hs-timeline-entry relative mb-6 pl-[34px]" data-tone={tone}>
      {!last && (
        <span
          aria-hidden="true"
          className="absolute top-[22px] bottom-[-37px] left-3 w-px"
          style={{ background: 'var(--line)' }}
        />
      )}
      <span
        aria-hidden="true"
        className="absolute top-[13px] left-[8.5px] size-[9px] rounded-full border"
        style={{ background: node.fill, borderColor: node.line }}
      />
      {children}
    </div>
  );
}

/**
 * What a finished timeline collapses to: rail and node, nothing else. Clicking
 * it brings the work back.
 * @category Chat
 */
export function TimelineStub({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Show the work"
      aria-label="Show the work"
      className="hs-timeline-stub relative block h-[26px] w-full cursor-pointer border-0 bg-transparent p-0 pl-[34px]"
    >
      {/* Same rule as an entry's rail: node bottom (4 + 9) to the next node's
          top, which is 13px below this 26px stub — the answer follows it with
          no margin in between. */}
      <span
        aria-hidden="true"
        className="absolute top-[13px] bottom-[-13px] left-3 w-px"
        style={{ background: 'var(--line)' }}
      />
      <span
        aria-hidden="true"
        className="absolute top-1 left-[8.5px] size-[9px] rounded-full border"
        style={{ background: 'var(--panel)', borderColor: 'var(--line2)' }}
      />
    </button>
  );
}

const DURATION = 340;

/**
 * The timeline's collapse: 340ms on the cubic the rest of the product uses,
 * with the content fading out slightly faster than it shrinks.
 *
 * The height is measured rather than expressed as `grid-template-rows: 0fr →
 * 1fr`. That trick is tidier and is what the design prototype used, but its
 * open state is only ever reached *by the transition* — the track holds its
 * start value until the animation advances it, so anything that stops
 * transitions running (a throttled or backgrounded tab, `prefers-reduced-
 * motion`, a test harness) leaves an expanded timeline 0px tall and the work
 * unreachable. Here the end state is set by JavaScript and the transition only
 * decorates the way in, so the work is always readable even when nothing
 * animates. `auto` is handed back once the motion is over, so entries can
 * still grow while a turn runs.
 * @category Chat
 */
export function TimelineCollapse({ open, children }: { open: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | 'auto'>(open ? 'auto' : 0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = el.scrollHeight;
    if (open) {
      setHeight(target);
      const id = setTimeout(() => setHeight('auto'), DURATION);
      return () => clearTimeout(id);
    }
    // Collapsing from `auto` has no start value to animate away from, so the
    // measured height is pinned for one frame first.
    setHeight(target);
    const frame = requestAnimationFrame(() => setHeight(0));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  return (
    <div
      className="hs-timeline-collapse"
      style={{
        height: height === 'auto' ? 'auto' : `${height}px`,
        overflow: height === 'auto' ? undefined : 'hidden',
        opacity: open ? 1 : 0,
        transition: `height ${DURATION}ms cubic-bezier(.4,0,.2,1), opacity 220ms ease`,
      }}
    >
      <div ref={ref}>{children}</div>
    </div>
  );
}

/**
 * The 26px strip down the left of an expanded timeline. Same target as the
 * stub, so the gesture that opened the work closes it again in the same place.
 * @category Chat
 */
export function TimelineCollapseStrip({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Hide the work"
      aria-label="Hide the work"
      className="hs-timeline-collapse-strip absolute top-0 bottom-0 left-0 z-[2] w-[26px] cursor-pointer border-0 bg-transparent p-0"
    />
  );
}
