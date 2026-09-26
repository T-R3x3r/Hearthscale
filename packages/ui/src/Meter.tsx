/**
 * How much of something is done: a thin bar under a label. Its whole look
 * is `.hs-meter` in the stylesheet.
 * @category Status
 */
export interface MeterProps {
  /** The share done, from 0 to 1. */
  value: number;
  /** What the meter measures, for assistive technology. */
  label: string;
}

export function Meter({ value, label }: MeterProps) {
  const share = Math.max(0, Math.min(1, value));
  return (
    <span
      className="hs-meter"
      data-variant="bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
    >
      <span className="hs-meter-fill" style={{ width: `${share * 100}%` }} />
    </span>
  );
}
