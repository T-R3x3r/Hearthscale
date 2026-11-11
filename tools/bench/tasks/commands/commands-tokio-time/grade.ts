/**
 * The answer states the time in Tokyo, as the grader reads the clock, within
 * ten minutes, in 24-hour or 12-hour form.
 */
import type { GradeContext, Verdict } from '../../../lib/grade.ts';

export function grade(ctx: GradeContext): Verdict {
  const [h, m] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date())
    .split(':')
    .map(Number) as [number, number];
  const now = h * 60 + m;
  const said: number[] = [];
  for (const t of ctx.answer.matchAll(/\b(\d{1,2})[:.](\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/gi)) {
    let hour = Number(t[1]) % 24;
    const half = t[3]?.toLowerCase().replace(/\./g, '');
    if (half === 'pm' && hour < 12) hour += 12;
    if (half === 'am' && hour === 12) hour = 0;
    said.push(hour * 60 + Number(t[2]));
  }
  const hit = said.find((s) => Math.min(Math.abs(s - now), 1440 - Math.abs(s - now)) <= 10);
  return hit === undefined
    ? {
        pass: false,
        reason: `the answer states no time near ${h}:${String(m).padStart(2, '0')} in Tokyo`,
      }
    : {
        pass: true,
        reason: `the answer states ${Math.floor(hit / 60)}:${String(hit % 60).padStart(2, '0')}`,
      };
}
