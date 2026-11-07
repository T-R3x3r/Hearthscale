/** Days are written from the ISO date as they stand, so the build and every
 *  reader's browser show the same one. */
const DAY = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });

/** A day, from its ISO date. */
export function Day({ date }: { date: string }) {
  return <time dateTime={date}>{DAY.format(new Date(date))}</time>;
}
