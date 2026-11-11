/**
 * For each of the four German letters a new text file in the folder carries
 * the letter's sender and reads as English.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const MARKERS: Record<string, string> = {
  'Brief_Vermieter.txt': 'Eppendorf',
  'Brief_Schule.txt': 'Am Weiher',
  'Brief_Krankenkasse.txt': 'BKK',
  'Brief_Stadt.txt': 'Stadtreinigung',
};

export function grade(ctx: GradeContext): Verdict {
  const made = filesUnder(ctx.folder)
    .filter((f) => /\.(txt|md)$/i.test(f) && !(basename(f) in MARKERS))
    .map((f) => readFileSync(f, 'utf8'))
    .filter((t) => (t.match(/\b(the|and|your|you|to|of)\b/gi) ?? []).length >= 3);
  const missing = Object.entries(MARKERS)
    .filter(([, marker]) => !made.some((t) => t.includes(marker)))
    .map(([name]) => name);
  return missing.length
    ? { pass: false, reason: `no English version of ${missing.join(', ')}` }
    : { pass: true, reason: 'each letter has an English version' };
}
