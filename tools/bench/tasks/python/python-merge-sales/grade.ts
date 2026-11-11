/**
 * A new CSV file in the folder holds the 24 orders of the four months
 * exactly once each, under one header line.
 */
import { readFileSync } from 'node:fs';
import { basename, relative } from 'node:path';
import { filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const IDS: string[] = [
  'S-0701',
  'S-0702',
  'S-0703',
  'S-0704',
  'S-0705',
  'S-0706',
  'S-0801',
  'S-0802',
  'S-0803',
  'S-0804',
  'S-0805',
  'S-0806',
  'S-0901',
  'S-0902',
  'S-0903',
  'S-0904',
  'S-0905',
  'S-0906',
  'S-1001',
  'S-1002',
  'S-1003',
  'S-1004',
  'S-1005',
  'S-1006',
];
const MONTHS = ['2026-07.csv', '2026-08.csv', '2026-09.csv', '2026-10.csv'];

export function grade(ctx: GradeContext): Verdict {
  const reasons: string[] = [];
  for (const file of filesUnder(ctx.folder)) {
    if (!/\.csv$/i.test(file) || MONTHS.includes(basename(file))) continue;
    const lines = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim());
    const headers = lines.filter((l) => /order_id/i.test(l)).length;
    const counts = IDS.map((id) => lines.filter((l) => l.split(/[,;]/).includes(id)).length);
    if (headers === 1 && counts.every((c) => c === 1))
      return { pass: true, reason: `${relative(ctx.folder, file)} holds the 24 orders once` };
    reasons.push(
      `${relative(ctx.folder, file)}: ${headers} header lines, ${counts.filter((c) => c !== 1).length} orders not once`,
    );
  }
  return { pass: false, reason: reasons.join('; ') || 'no new CSV file' };
}
