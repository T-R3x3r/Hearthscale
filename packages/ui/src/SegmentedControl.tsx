import { CheckIcon } from './icons.js';

export interface SegmentedOption {
  label: string;
  value: string;
}

export interface SegmentedControlProps {
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
}

/**
 * An exclusive choice across two to four short options — the appearance
 * picker's control. The selected segment takes a gold border and a gold check;
 * everything else stays recessed.
 *
 * For more options, or options that need description, use a list of rows.
 * @category Forms
 */
export function SegmentedControl({ options, value, onChange }: SegmentedControlProps) {
  return (
    <div className="hs-segmented-control flex gap-2">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={selected}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-(--r-sm) border p-2.5 text-[13.5px] hover:border-(--gold)"
            style={{
              borderColor: selected ? 'var(--gold)' : 'var(--line2)',
              background: selected ? 'var(--panel)' : 'var(--panel2)',
              fontWeight: selected ? 500 : 400,
            }}
          >
            {selected && <CheckIcon size={13} stroke="var(--gold)" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
