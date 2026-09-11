/**
 * A schedule's timing in the words a person picks: a repeat, a day and a
 * time, or one instant. The record holds a cron expression or an instant;
 * these convert both ways for the shapes the form offers, and any other
 * cron reads as custom, kept as written.
 */
import type { Schedule } from './client.ts';

export type Repeat = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'once' | 'custom';

export const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export interface Rhythm {
  repeat: Repeat;
  /** A weekday name for `weekly`, a day of the month for `monthly`. */
  on: string;
  /** `HH:MM` for a repeat. */
  at: string;
  /** A local `YYYY-MM-DDTHH:MM` for `once`. */
  once: string;
  /** The expression as written, for `custom`. */
  cron: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A local date-time input value for an instant. */
function localInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The rhythm a record reads as. */
export function fromSchedule(s: Pick<Schedule, 'spec' | 'once'>): Rhythm {
  const blank: Rhythm = { repeat: 'daily', on: 'monday', at: '09:00', once: '', cron: '' };
  if (s.once !== undefined) return { ...blank, repeat: 'once', once: localInput(s.once) };
  const spec = s.spec ?? '';
  const parts = spec.trim().split(/\s+/);
  if (parts.length === 5 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
    const [minute, hour, dom, month, dow] = parts;
    const at = `${pad(Number(hour))}:${pad(Number(minute))}`;
    if (dom === '*' && month === '*') {
      if (dow === '*') return { ...blank, repeat: 'daily', at };
      if (dow === '1-5') return { ...blank, repeat: 'weekdays', at };
      if (/^[0-6]$/.test(dow)) return { ...blank, repeat: 'weekly', on: DAYS[Number(dow)], at };
    }
    if (/^\d+$/.test(dom) && month === '*' && dow === '*') {
      return { ...blank, repeat: 'monthly', on: dom, at };
    }
  }
  return { ...blank, repeat: 'custom', cron: spec };
}

/** The record's timing for a rhythm. Throws in words where the form is
 *  not complete. */
export function toTiming(r: Rhythm): { spec?: string; once?: string } {
  if (r.repeat === 'once') {
    if (!r.once) throw new Error('Pick the date and time it fires at.');
    const at = new Date(r.once);
    if (Number.isNaN(at.getTime())) throw new Error('That is not a date and time.');
    return { once: at.toISOString() };
  }
  if (r.repeat === 'custom') {
    if (!r.cron.trim()) throw new Error('Write the cron expression.');
    return { spec: r.cron.trim() };
  }
  const [hour, minute] = r.at.split(':').map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) throw new Error('Pick a time.');
  if (r.repeat === 'daily') return { spec: `${minute} ${hour} * * *` };
  if (r.repeat === 'weekdays') return { spec: `${minute} ${hour} * * 1-5` };
  if (r.repeat === 'weekly') {
    const dow = DAYS.indexOf(r.on);
    if (dow < 0) throw new Error('Pick a weekday.');
    return { spec: `${minute} ${hour} * * ${dow}` };
  }
  const dom = Number(r.on);
  if (!Number.isInteger(dom) || dom < 1 || dom > 28) throw new Error('Pick a day of the month.');
  return { spec: `${minute} ${hour} ${dom} * *` };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The ordinal a day of the month reads as. */
export function ordinal(n: number): string {
  const rest = n % 100;
  const suffix =
    rest >= 11 && rest <= 13
      ? 'th'
      : n % 10 === 1
        ? 'st'
        : n % 10 === 2
          ? 'nd'
          : n % 10 === 3
            ? 'rd'
            : 'th';
  return `${n}${suffix}`;
}

/** The time as a clock reads it, from a `HH:MM`. */
function clock(at: string): string {
  const [h, m] = at.split(':');
  return `${Number(h)}:${m}`;
}

/** A schedule's rhythm in words. */
export function words(s: Pick<Schedule, 'spec' | 'once'>): string {
  if (s.spec?.startsWith('@every ')) {
    const ms = Number(s.spec.slice(7));
    const mins = Math.round(ms / 60_000);
    if (mins >= 60 && mins % 60 === 0) return `Every ${mins / 60}h`;
    if (mins >= 1) return `Every ${mins}m`;
    return `Every ${Math.round(ms / 1000)}s`;
  }
  const r = fromSchedule(s);
  switch (r.repeat) {
    case 'daily':
      return `Daily at ${clock(r.at)}`;
    case 'weekdays':
      return `Weekdays at ${clock(r.at)}`;
    case 'weekly':
      return `${capital(r.on)}s at ${clock(r.at)}`;
    case 'monthly':
      return `Monthly on the ${ordinal(Number(r.on))} at ${clock(r.at)}`;
    case 'once':
      return `Once on ${new Date(s.once ?? '').toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`;
    default:
      return `Custom: ${r.cron}`;
  }
}

/** How far off an instant is, in the coarsest unit that still says
 *  something. */
export function relative(iso: string): string {
  const ms = Date.parse(iso) - Date.now();
  const abs = Math.abs(ms);
  const ago = ms < 0;
  const unit =
    abs < 60_000
      ? 'under a minute'
      : abs < 3_600_000
        ? `${Math.round(abs / 60_000)} min`
        : abs < 86_400_000
          ? `${Math.round(abs / 3_600_000)} h`
          : `${Math.round(abs / 86_400_000)} days`;
  return ago ? `${unit} ago` : `in ${unit}`;
}
