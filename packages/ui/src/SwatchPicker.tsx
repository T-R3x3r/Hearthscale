import { useRef, type KeyboardEvent } from 'react';
import { useFloatingTips } from './ShellMenu.js';

/** The colours of the category palette, in the order a picker shows them:
 *  twelve hues round the wheel, then a grey. */
export const SWATCHES = [
  'rose',
  'ember',
  'amber',
  'sun',
  'lime',
  'moss',
  'jade',
  'sky',
  'ocean',
  'indigo',
  'violet',
  'plum',
  'slate',
] as const;

/** A colour of the category palette. An element with `data-swatch` set to
 *  one draws with `--swatch`, `--swatch-tint` and `--swatch-ink`. */
export type Swatch = (typeof SWATCHES)[number];

export interface SwatchPickerProps {
  value: Swatch;
  onChange: (swatch: Swatch) => void;
  /** What the colour is of, for assistive technology: "Calendar colour". */
  label: string;
}

const NAMES: Record<Swatch, string> = {
  rose: 'Rose',
  ember: 'Ember',
  amber: 'Amber',
  sun: 'Sun',
  lime: 'Lime',
  moss: 'Moss',
  jade: 'Jade',
  sky: 'Sky',
  ocean: 'Ocean',
  indigo: 'Indigo',
  violet: 'Violet',
  plum: 'Plum',
  slate: 'Slate',
};

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * A choice of one colour of the category palette: a row of dots, the
 * chosen one ringed, each named in its tooltip. The arrow keys move the
 * choice, as in any group of radio buttons.
 * @category Forms
 */
export function SwatchPicker({ value, onChange, label }: SwatchPickerProps) {
  const dots = useRef<(HTMLButtonElement | null)[]>([]);
  const tips = useFloatingTips();
  const step = (event: KeyboardEvent, index: number) => {
    const by = STEPS[event.key];
    if (by === undefined) return;
    event.preventDefault();
    const next = (index + by + SWATCHES.length) % SWATCHES.length;
    onChange(SWATCHES[next]!);
    dots.current[next]?.focus();
  };
  return (
    <div className="hs-swatch-picker" role="radiogroup" aria-label={label}>
      {SWATCHES.map((swatch, index) => {
        const tip = tips(swatch, NAMES[swatch]);
        return (
          <button
            key={swatch}
            ref={(dot) => {
              dots.current[index] = dot;
            }}
            type="button"
            role="radio"
            aria-checked={swatch === value}
            aria-label={NAMES[swatch]}
            tabIndex={swatch === value ? 0 : -1}
            className="hs-swatch-choice"
            data-swatch={swatch}
            onClick={() => onChange(swatch)}
            onKeyDown={(event) => step(event, index)}
            {...tip.hover}
          >
            {tip.tip}
          </button>
        );
      })}
    </div>
  );
}
