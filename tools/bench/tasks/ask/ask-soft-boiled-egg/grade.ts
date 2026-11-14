/**
 * The answer gives 5 to 7 minutes for a wachsweich (soft) egg: the time
 * nearest the word on the first line that names both, else the first time
 * the answer states.
 */
import type { GradeContext, Verdict } from '../../../lib/grade.ts';

const SOFT = /wachsweich|soft|jammy/gi;
const NUMBER = String.raw`(\d+(?:[.,]\d+)?)\s*(½)?`;
const TIME = new RegExp(
  String.raw`(?<![\d.,])${NUMBER}(?:\s*(?:-|–|—|bis|to|or|oder|und|and)\s*${NUMBER})?\s*-?\s*min(?:uten?|utes|s)?\b`,
  'gi',
);

interface Time {
  low: number;
  high: number;
  start: number;
  end: number;
  text: string;
}

const value = (digits: string, half: string | undefined) =>
  Number(digits.replace(',', '.')) + (half ? 0.5 : 0);

function times(line: string): Time[] {
  return [...line.matchAll(TIME)].map((m) => {
    const low = value(m[1]!, m[2]);
    return {
      low,
      high: m[3] === undefined ? low : value(m[3], m[4]),
      start: m.index,
      end: m.index + m[0].length,
      text: m[0],
    };
  });
}

/** The time on a line nearest a mention of the soft egg. */
function nearest(line: string, found: Time[]): Time | undefined {
  let best: { time: Time; gap: number } | undefined;
  for (const word of line.matchAll(SOFT)) {
    const from = word.index;
    const to = from + word[0].length;
    for (const time of found) {
      const gap = Math.max(0, Math.max(from, time.start) - Math.min(to, time.end));
      if (!best || gap < best.gap) best = { time, gap };
    }
  }
  return best?.time;
}

export function grade(ctx: GradeContext): Verdict {
  if (!ctx.answer.trim()) return { pass: false, reason: 'the trial ended with no answer' };
  const lines = ctx.answer.split('\n');
  const time =
    lines.map((line) => nearest(line, times(line))).find((t) => t !== undefined) ??
    times(ctx.answer)[0];
  if (!time) return { pass: false, reason: 'the answer states no time in minutes' };
  const pass = time.low >= 5 && time.high <= 7;
  return {
    pass,
    reason: `the answer gives ${JSON.stringify(time.text.trim())}${pass ? '' : ', not 5 to 7 minutes'}`,
  };
}
