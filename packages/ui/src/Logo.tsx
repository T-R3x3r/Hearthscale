import { useId } from 'react';

export interface MarkProps {
  width?: number;
  height?: number;
  /** Bars in the text colour instead of Molten Gold. */
  mono?: boolean;
}

/**
 * The five-bar mark, gradient stroked, exactly as the brand ships it:
 * viewBox `9 14 46 36`, 6px round-capped bars, Molten Gold top-to-bottom.
 * The gradient id is instance-unique so several marks can share a page.
 *
 * Keep the 27×21 aspect. To place it beside the wordmark, use `<Lockup>` —
 * the spacing between the two is fixed brand geometry, not a layout choice.
 * @category Brand
 */
export function Mark({ width = 27, height = 21, mono = false }: MarkProps) {
  const id = useId();
  return (
    <svg
      className="hs-mark"
      width={width}
      height={height}
      viewBox="9 14 46 36"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <g stroke={mono ? 'currentColor' : `url(#${id})`} strokeWidth="6" strokeLinecap="round">
        <path d="M14 46V31" />
        <path d="M23 46V24" />
        <path d="M32 46V19" />
        <path d="M41 46V24" />
        <path d="M50 46V31" />
      </g>
      <defs>
        <linearGradient id={id} x1="32" y1="19" x2="32" y2="46" gradientUnits="userSpaceOnUse">
          <stop style={{ stopColor: 'var(--mark-hi)' }} />
          <stop offset="1" style={{ stopColor: 'var(--mark-lo)' }} />
        </linearGradient>
      </defs>
    </svg>
  );
}

export interface LockupProps {
  /** Hide the wordmark and keep only the mark box (the collapsed rail). */
  markOnly?: boolean;
  /** Hearthscale Server: a mono mark and the wordmark "Hearthscale Server". */
  server?: boolean;
}

/**
 * Mark + wordmark in their one sanctioned relationship: the mark sits
 * bottom-aligned inside a 38px box with a 10px baseline inset, and the
 * wordmark rides 1px below the box's centre.
 *
 * This geometry was tuned in the design study — never re-space it by eye, and
 * never set the wordmark as plain text next to a bare `<Mark>`.
 * @category Brand
 */
export function Lockup({ markOnly = false, server = false }: LockupProps) {
  return (
    <div className="hs-lockup">
      <div className="hs-lockup-box">
        <span className="hs-lockup-mark">
          <Mark mono={server} />
        </span>
      </div>
      {!markOnly && (
        <span className="hs-lockup-word">{server ? 'Hearthscale Server' : 'Hearthscale'}</span>
      )}
    </div>
  );
}
