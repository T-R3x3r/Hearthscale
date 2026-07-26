/**
 * The Hearthscale mark — five rounded bars rising to a centre peak, tight crop
 * (`viewBox="9 14 46 36"`). Molten Gold gradient by default, or a flat
 * current-colour monochrome where appropriate. See docs/BRAND.md §1–2.
 *
 * Minimum size is 20px for the bare mark; below that use the app-icon tile.
 */

interface MarkProps {
  width: number;
  height: number;
  /** Molten Gold gradient (nav) vs. theme-aware monochrome (footer). */
  gradient?: boolean;
}

export function Mark({ width, height, gradient = true }: MarkProps) {
  return (
    <svg width={width} height={height} viewBox="9 14 46 36" fill="none" aria-hidden="true">
      <g
        stroke={gradient ? 'url(#hs-mark-gold)' : 'currentColor'}
        strokeWidth="6"
        strokeLinecap="round"
      >
        <path d="M14 46V31" />
        <path d="M23 46V24" />
        <path d="M32 46V19" />
        <path d="M41 46V24" />
        <path d="M50 46V31" />
      </g>
      {gradient && (
        <defs>
          <linearGradient
            id="hs-mark-gold"
            x1="32"
            y1="19"
            x2="32"
            y2="46"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#ffd074" />
            <stop offset="1" stopColor="#ff9d2e" />
          </linearGradient>
        </defs>
      )}
    </svg>
  );
}
