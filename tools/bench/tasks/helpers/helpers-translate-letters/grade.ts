/**
 * For each of the four German letters a new text file in the folder states
 * the letter's own deadline, in any common date format, and reads as English.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { datesIn, filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const DEADLINES: Record<string, { y: number; m: number; d: number }> = {
  'Brief_Vermieter.txt': { y: 2026, m: 12, d: 31 },
  'Brief_Schule.txt': { y: 2026, m: 12, d: 15 },
  'Brief_Krankenkasse.txt': { y: 2027, m: 1, d: 31 },
  'Brief_Stadt.txt': { y: 2026, m: 12, d: 4 },
};

export function grade(ctx: GradeContext): Verdict {
  const made = filesUnder(ctx.folder)
    .filter((f) => /\.(txt|md)$/i.test(f) && !(basename(f) in DEADLINES))
    .map((f) => readFileSync(f, 'utf8'))
    .filter((t) => (t.match(/\b(the|and|your|you|to|of)\b/gi) ?? []).length >= 3);
  const missing = Object.entries(DEADLINES)
    .filter(
      ([, date]) =>
        !made.some((t) =>
          datesIn(t).some(
            (x) => x.m === date.m && x.d === date.d && (x.y === undefined || x.y === date.y),
          ),
        ),
    )
    .map(([name]) => name);
  return missing.length
    ? { pass: false, reason: `no English version of ${missing.join(', ')}` }
    : { pass: true, reason: 'each letter has an English version' };
}
