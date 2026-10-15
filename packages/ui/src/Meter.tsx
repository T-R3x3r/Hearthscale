export interface MeterProps {
  /** The share, from 0 to 1. */
  value: number;
  /** What the meter measures, for assistive technology. */
  label: string;
  variant?: 'bar' | 'ring';
  /** The bad hue, for a share that is close to its limit. */
  tone?: 'bad';
}

const RADIUS = 7.5;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * How much of something is done or used: a thin bar under a label, or a
 * small ring. Its whole look is `.hs-meter` in the stylesheet, keyed on
 * `data-variant` and `data-tone`.
 * @category Status
 */
export function Meter({ value, label, variant = 'bar', tone }: MeterProps) {
  const share = Math.max(0, Math.min(1, value));
  return (
    <span
      className="hs-meter"
      data-variant={variant}
      data-tone={tone}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
    >
      {variant === 'ring' ? (
        <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
          {/* The arc starts at the top. The turn is the drawing's own, so
              the press of a control around the ring, which sets the
              mark's transform, leaves it in place. */}
          <g transform="rotate(-90 10 10)">
            <circle className="hs-meter-track" cx={10} cy={10} r={RADIUS} />
            <circle
              className="hs-meter-fill"
              cx={10}
              cy={10}
              r={RADIUS}
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - share)}
            />
          </g>
        </svg>
      ) : (
        <span className="hs-meter-fill" style={{ width: `${share * 100}%` }} />
      )}
    </span>
  );
}
