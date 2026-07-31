import { useId } from 'react';

export interface MarkProps {
  width?: number;
  height?: number;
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
export function Mark({ width = 27, height = 21 }: MarkProps) {
  const id = useId();
  return (
    <svg
      width={width}
      height={height}
      viewBox="9 14 46 36"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <g stroke={`url(#${id})`} strokeWidth="6" strokeLinecap="round">
        <path d="M14 46V31" />
        <path d="M23 46V24" />
        <path d="M32 46V19" />
        <path d="M41 46V24" />
        <path d="M50 46V31" />
      </g>
      <defs>
        <linearGradient id={id} x1="32" y1="19" x2="32" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffd074" />
          <stop offset="1" stopColor="#ff9d2e" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export interface LockupProps {
  /** Hide the wordmark and keep only the mark box (the collapsed rail). */
  markOnly?: boolean;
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
export function Lockup({ markOnly = false }: LockupProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', height: 38 }}>
      <div style={{ position: 'relative', marginLeft: 10, width: 38, height: 38, flexShrink: 0 }}>
        <span
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            paddingBottom: 10,
          }}
        >
          <Mark />
        </span>
      </div>
      {!markOnly && (
        <span
          style={{
            position: 'relative',
            top: 1,
            whiteSpace: 'nowrap',
            fontSize: 16.5,
            fontWeight: 600,
            letterSpacing: '-0.015em',
          }}
        >
          Hearthscale
        </span>
      )}
    </div>
  );
}
