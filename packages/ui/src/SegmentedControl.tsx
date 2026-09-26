/**
 * One choice of a few, every option in sight: a radio group drawn as one
 * control, the chosen option on a glass plate. The arrow keys move the
 * choice. Its whole look is `.hs-segmented` in the stylesheet.
 * @category Forms
 */
import { useRef } from 'react';

export interface SegmentedControlProps<T extends string> {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  /** What the choice is about, for a reader that cannot see the control. */
  label: string;
  disabled?: boolean;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled = false,
}: SegmentedControlProps<T>) {
  const group = useRef<HTMLDivElement>(null);
  const choose = (index: number) => {
    const at = (index + options.length) % options.length;
    onChange(options[at]!.value);
    group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[at]?.focus();
  };
  return (
    <div ref={group} role="radiogroup" aria-label={label} className="hs-segmented">
      {options.map((option, index) => {
        const chosen = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={chosen}
            tabIndex={chosen ? 0 : -1}
            disabled={disabled}
            className="hs-segmented-option"
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              const step =
                event.key === 'ArrowRight' || event.key === 'ArrowDown'
                  ? 1
                  : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
                    ? -1
                    : 0;
              if (step === 0) return;
              event.preventDefault();
              choose(index + step);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
