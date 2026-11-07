import { useMemo, useState } from 'react';
import { MenuSurface, MItem, spaces, type MenuAnchor } from './ShellMenu.js';

/** A time of day as `HH:MM` on the 24-hour clock, with no day and no zone. */
export type PlainTime = string;

export interface TimePickerProps {
  value: PlainTime | null;
  onChange: (time: PlainTime) => void;
  /** The person's locale, as the view's host context gives it: it sets the
   *  hour cycle, as its `hc` key does. */
  locale: string;
  /** What the time is, for assistive technology: "Start time". */
  label: string;
  /** The minutes between two times of the list. */
  step?: number;
  /** The words in the field while no time is chosen. */
  placeholder?: string;
  disabled?: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A field that shows a time of day in the person's own hour cycle and
 * opens a list of the day's times, a step apart, to choose another. The
 * list opens on the chosen time; a chosen time between two steps is in
 * the list too.
 * @category Forms
 */
export function TimePicker({
  value,
  onChange,
  locale,
  label,
  step = 15,
  placeholder,
  disabled,
}: TimePickerProps) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const shown = useMemo(
    () => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }),
    [locale],
  );
  const words = (time: PlainTime) => {
    const [hours, minutes] = time.split(':').map(Number) as [number, number];
    return shown.format(new Date(Date.UTC(1970, 0, 1, hours, minutes)));
  };
  const times = useMemo(() => {
    const steps = Array.from({ length: Math.ceil(1440 / step) }, (_, i) => {
      const minutes = i * step;
      return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    });
    return value && !steps.includes(value) ? [...steps, value].sort() : steps;
  }, [step, value]);
  return (
    <>
      <button
        type="button"
        className="hs-input hs-picker-field"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-empty={value === null}
        disabled={disabled}
        onClick={(event) =>
          setAnchor(anchor ? null : { key: 'time', element: event.currentTarget })
        }
      >
        {value ? words(value) : placeholder}
      </button>
      {anchor && (
        <MenuSurface
          anchor={anchor}
          fit
          keyboard
          maxHeight={spaces(70)}
          onDismiss={() => setAnchor(null)}
        >
          {times.map((time) => (
            <MItem
              key={time}
              label={words(time)}
              checked={time === value}
              onClick={() => {
                onChange(time);
                setAnchor(null);
                anchor.element.focus();
              }}
            />
          ))}
        </MenuSurface>
      )}
    </>
  );
}
