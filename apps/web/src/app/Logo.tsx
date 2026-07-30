import { useId } from 'react';

/**
 * The five-bar mark, gradient stroked, exactly as the brand ships it:
 * viewBox `9 14 46 36`, 6px round-capped bars, Molten Gold top-to-bottom.
 * The gradient id is instance-unique so several marks can share a page.
 */
export function Mark({ width = 27, height = 21 }: { width?: number; height?: number }) {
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
