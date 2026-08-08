import type { ReactNode } from 'react';
import { HearthPulse, type PulseVariant } from './HearthPulse.js';
import { MonoLabel } from './Typography.js';

export interface WorkingStatusProps {
  /**
   * What is happening, and it must have a subject: "Reading ~/Downloads",
   * "Waiting on your answer". Never "Thinking" — a spinner with no subject is
   * the thing this component exists to replace.
   */
  label: string;
  /** Phase and elapsed time, e.g. "Step 3 of 5 · 1m 12s". A node, because the
   *  elapsed half ticks and must re-render without the label around it. */
  meta: ReactNode;
  /** False while the agent is blocked on the user — the mark should rest. */
  thinking?: boolean;
  variant?: PulseVariant;
}

/**
 * The mark, working, beside a two-line account of what it is working on.
 * @category Chat
 */
export function WorkingStatus({
  label,
  meta,
  thinking = true,
  variant = 'medley',
}: WorkingStatusProps) {
  return (
    <div role="status" className="-ml-1.5 flex items-center gap-3.5 pt-0.5 pb-2.5">
      <HearthPulse size={44} state={thinking ? 'thinking' : 'idle'} variant={variant} />
      {/* The pulse's box is taller than its bars, which sit on its floor; the
          nudge puts the text against the bars rather than the empty air. */}
      <div className="mt-4">
        <div className="text-[14.5px]" style={{ color: 'var(--fg2)' }}>
          {label}
        </div>
        <div className="mt-1">
          <MonoLabel>{meta}</MonoLabel>
        </div>
      </div>
    </div>
  );
}
