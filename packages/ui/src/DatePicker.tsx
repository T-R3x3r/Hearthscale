import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { IconButton } from './Button.js';
import { Popover } from './Popover.js';
import { ChevronLeftGlyph, ChevronRightGlyph } from './shell-icons.js';

/** A day of the calendar as `YYYY-MM-DD`, with no time and no zone. */
export type PlainDate = string;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** The day at midnight UTC, the instant every format of a day reads. */
function instant(date: PlainDate): Date {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day));
}

function plain(at: Date): PlainDate {
  return `${pad(at.getUTCFullYear(), 4)}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
}

function addDays(date: PlainDate, days: number): PlainDate {
  const at = instant(date);
  at.setUTCDate(at.getUTCDate() + days);
  return plain(at);
}

/** The same day of another month, or that month's last day where it is
 *  shorter. */
function addMonths(date: PlainDate, months: number): PlainDate {
  const at = instant(date);
  const day = at.getUTCDate();
  at.setUTCDate(1);
  at.setUTCMonth(at.getUTCMonth() + months);
  const last = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate();
  at.setUTCDate(Math.min(day, last));
  return plain(at);
}

const monthOf = (date: PlainDate) => `${date.slice(0, 8)}01`;

/** Today on the computer's clock, in its own zone. */
function today(): PlainDate {
  const now = new Date();
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The first day of the week where the person lives, 1 for Monday to 7
 *  for Sunday, which a locale's `fw` key sets. */
function firstDayOfWeek(locale: string): number {
  return (
    new Intl.Locale(locale) as Intl.Locale & { getWeekInfo(): { firstDay: number } }
  ).getWeekInfo().firstDay;
}

export interface DateGridProps {
  value: PlainDate | null;
  onChange: (date: PlainDate) => void;
  /** The person's locale, as the view's host context gives it: it sets the
   *  names, the order and the first day of the week. */
  locale: string;
  /** The first day that can be chosen. */
  min?: PlainDate;
  /** The last day that can be chosen. */
  max?: PlainDate;
}

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * A month of days to choose one from, with the month's name and steps to
 * the month before and after. Today is marked and the chosen day filled.
 * The arrow keys move a day or a week, Home and End to the ends of the
 * week, Page Up and Page Down a month (with Shift a year), never past the
 * first or the last day that can be chosen, and Enter chooses.
 * @category Forms
 */
export function DateGrid({ value, onChange, locale, min, max }: DateGridProps) {
  const now = today();
  const [focus, setFocus] = useState(value ?? now);
  const month = monthOf(focus);
  const keyed = useRef(false);
  const days = useRef(new Map<PlainDate, HTMLButtonElement>());

  useEffect(() => {
    if (value) setFocus(value);
  }, [value]);
  useEffect(() => {
    if (!keyed.current) return;
    keyed.current = false;
    days.current.get(focus)?.focus();
  }, [focus]);

  const words = useMemo(
    () => ({
      month: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      day: new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' }),
      full: new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }),
      narrow: new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }),
      long: new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }),
    }),
    [locale],
  );
  const first = useMemo(() => firstDayOfWeek(locale), [locale]);
  /** Where a day stands in its week, from 0 for the week's first day. */
  const place = (date: PlainDate) => ((instant(date).getUTCDay() || 7) - first + 7) % 7;
  const start = addDays(month, -place(month));
  const weeks = Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(start, week * 7 + day)),
  );
  const allowed = (date: PlainDate) => (!min || date >= min) && (!max || date <= max);

  const key = (event: KeyboardEvent, date: PlainDate) => {
    const next =
      event.key in STEPS
        ? addDays(date, STEPS[event.key]!)
        : event.key === 'Home'
          ? addDays(date, -place(date))
          : event.key === 'End'
            ? addDays(date, 6 - place(date))
            : event.key === 'PageUp'
              ? addMonths(date, event.shiftKey ? -12 : -1)
              : event.key === 'PageDown'
                ? addMonths(date, event.shiftKey ? 12 : 1)
                : null;
    if (next === null) return;
    event.preventDefault();
    keyed.current = true;
    setFocus(min && next < min ? min : max && next > max ? max : next);
  };

  return (
    <div className="hs-date-grid">
      <div className="hs-date-grid-head">
        <span className="hs-date-grid-month" aria-live="polite">
          {words.month.format(instant(month))}
        </span>
        <IconButton
          size="sm"
          aria-label="Previous month"
          onClick={() => setFocus(addMonths(focus, -1))}
        >
          <ChevronLeftGlyph />
        </IconButton>
        <IconButton size="sm" aria-label="Next month" onClick={() => setFocus(addMonths(focus, 1))}>
          <ChevronRightGlyph />
        </IconButton>
      </div>
      <div
        className="hs-date-grid-days"
        role="grid"
        aria-label={words.month.format(instant(month))}
      >
        <div role="row" className="hs-date-grid-row">
          {weeks[0]!.map((day) => (
            <span
              key={day}
              className="hs-date-grid-weekday"
              role="columnheader"
              aria-label={words.long.format(instant(day))}
            >
              {words.narrow.format(instant(day))}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} role="row" className="hs-date-grid-row">
            {week.map((day) => (
              <button
                key={day}
                ref={(button) => {
                  if (button) days.current.set(day, button);
                  else days.current.delete(day);
                }}
                type="button"
                role="gridcell"
                className="hs-date-grid-day"
                aria-label={words.full.format(instant(day))}
                aria-selected={day === value}
                aria-current={day === now ? 'date' : undefined}
                data-today={day === now}
                data-outside={monthOf(day) !== month}
                data-autofocus={day === focus || undefined}
                tabIndex={day === focus ? 0 : -1}
                disabled={!allowed(day)}
                onClick={() => {
                  setFocus(day);
                  onChange(day);
                }}
                onKeyDown={(event) => key(event, day)}
              >
                {words.day.format(instant(day))}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export interface DatePickerProps extends DateGridProps {
  /** What the day is, for assistive technology: "Start date". */
  label: string;
  /** The words in the field while no day is chosen. */
  placeholder?: string;
  disabled?: boolean;
}

/**
 * A field that shows a day in the person's own way of writing it and
 * opens a month of days to choose another.
 * @category Forms
 */
export function DatePicker({
  value,
  onChange,
  locale,
  min,
  max,
  label,
  placeholder,
  disabled,
}: DatePickerProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const shown = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }),
    [locale],
  );
  return (
    <>
      <button
        type="button"
        className="hs-input hs-picker-field"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        data-empty={value === null}
        disabled={disabled}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        {value ? shown.format(instant(value)) : placeholder}
      </button>
      {anchor && (
        <Popover anchor={anchor} label={label} onDismiss={() => setAnchor(null)}>
          <DateGrid
            value={value}
            locale={locale}
            {...(min && { min })}
            {...(max && { max })}
            onChange={(date) => {
              onChange(date);
              setAnchor(null);
            }}
          />
        </Popover>
      )}
    </>
  );
}
