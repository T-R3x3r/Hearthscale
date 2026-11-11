/**
 * A CSV file in the folder lists each of the 22 contacts' addresses exactly
 * once, read without regard to case and spaces, and no other address.
 */
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const EMAILS: string[] = [
  'anna.schmidt@example.de',
  'ben.hartmann@example.de',
  'chiara.romano@example.it',
  'david.cohen@example.com',
  'ella.fischer@example.de',
  'fatma.yilmaz@example.de',
  'grace.okafor@example.com',
  'hanna.lindqvist@example.se',
  'ivan.petrov@example.com',
  'jonas.weber@example.de',
  'kemal.aydin@example.com',
  'lena.rivera@example.org',
  'lucy.brandt@example.org',
  'max.krueger@example.de',
  'mira.schulz@example.de',
  'nora.vogel@example.de',
  'oskar.nilsson@example.se',
  'paul.meyer@example.de',
  'priya.raman@example.com',
  'sofia.costa@example.pt',
  'tom.becker@example.de',
  'yusuf.demir@example.com',
];

export function grade(ctx: GradeContext): Verdict {
  const reasons: string[] = [];
  for (const file of filesUnder(ctx.folder).filter((f) => /\.csv$/i.test(f))) {
    const found = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .flatMap((line) => line.match(/[^\s,;"]+@[^\s,;"]+/g) ?? [])
      .map((e) => e.trim().toLowerCase());
    const unique = new Set(found);
    const missing = EMAILS.filter((e) => !unique.has(e));
    if (found.length === EMAILS.length && missing.length === 0)
      return { pass: true, reason: `${relative(ctx.folder, file)} lists each contact once` };
    reasons.push(
      `${relative(ctx.folder, file)} has ${found.length} addresses, ${missing.length} missing`,
    );
  }
  return { pass: false, reason: reasons.join('; ') || 'no CSV file' };
}
