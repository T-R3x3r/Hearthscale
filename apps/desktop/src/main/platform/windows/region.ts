/**
 * The person's regional formats as Windows states them, through
 * `GetLocaleInfoEx` on the user's default locale, which carries the changes
 * the person made in the region settings.
 */
import { createRequire } from 'node:module';
import { app } from 'electron';
import type * as Koffi from 'koffi';
import { regionTag } from '../platform.ts';

const LOCALE_IFIRSTDAYOFWEEK = 0x100c;
const LOCALE_SSHORTTIME = 0x79;
/** The days as `LOCALE_IFIRSTDAYOFWEEK` numbers them. */
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
/** The most UTF-16 units an answer holds. */
const ANSWER_UNITS = 128;

let read: ((type: number) => string | null) | null = null;

/** One value of the user's locale; null where Windows answers none. */
function localeInfo(): (type: number) => string | null {
  if (read) return read;
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi;
  const get = koffi
    .load('kernel32.dll')
    .func('int __stdcall GetLocaleInfoEx(const char16_t *name, uint32 type, void *data, int size)');
  read = (type) => {
    const answer = Buffer.alloc(ANSWER_UNITS * 2);
    const units = get(null, type, answer, ANSWER_UNITS) as number;
    return units > 0 ? answer.toString('utf16le', 0, (units - 1) * 2) : null;
  };
  return read;
}

/** The person's locale with the first day of the week and the hour cycle
 *  they set; a value Windows does not answer is left to the locale. */
export function regionLocale(): string {
  const info = localeInfo();
  const time = info(LOCALE_SSHORTTIME) ?? '';
  const cycle = time.includes('H') ? 'h23' : time.includes('h') ? 'h12' : undefined;
  const first = info(LOCALE_IFIRSTDAYOFWEEK);
  const day = first !== null && /^[0-6]$/.test(first) ? DAYS[Number(first)] : undefined;
  return regionTag(app.getSystemLocale(), day, cycle);
}
