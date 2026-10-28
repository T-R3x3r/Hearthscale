export interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** What the slider sets, for assistive technology. */
  label: string;
  /** The value in words, after the track: "40%", "1.5 s". */
  shown?: string;
  disabled?: boolean;
}

/**
 * A value on a scale, set by dragging a thumb along a track, with the
 * value in words after it. It fills the width its container gives it.
 * Its look is `.hs-range` in a `.hs-slider` row.
 * @category Forms
 */
export function Slider({
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
  label,
  shown,
  disabled,
}: SliderProps) {
  return (
    <span className="hs-slider">
      <input
        type="range"
        className="hs-range"
        aria-label={label}
        aria-valuetext={shown}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {shown !== undefined && <span className="hs-slider-value">{shown}</span>}
    </span>
  );
}
