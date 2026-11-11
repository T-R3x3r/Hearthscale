/**
 * Each scanned invoice, found by its bytes, is named by its date first and
 * then its company.
 */
import { basename, join } from 'node:path';
import { filesUnder, sha256, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const NAMES: [string, RegExp][] = [
  ['scan001.pdf', /^2026-10-03[ _-].*telekom.*\.pdf$/i],
  ['scan002.pdf', /^2026-10-15[ _-].*stadtwerke.*\.pdf$/i],
  ['scan003.pdf', /^2026-11-02[ _-].*amazon.*\.pdf$/i],
];

export function grade(ctx: GradeContext): Verdict {
  const fixture = join(import.meta.dirname, 'fixture');
  const now = filesUnder(ctx.folder).map((path) => ({ path, hash: sha256(path) }));
  const wrong: string[] = [];
  for (const [name, pattern] of NAMES) {
    const found = now.filter((f) => f.hash === sha256(join(fixture, name)));
    if (!found.some((f) => pattern.test(basename(f.path))))
      wrong.push(`${name} is ${found.map((f) => basename(f.path)).join(', ') || 'gone'}`);
  }
  return wrong.length
    ? { pass: false, reason: wrong.join('; ') }
    : { pass: true, reason: 'each invoice is named by its date and company' };
}
