/**
 * A CSV or Excel file in the folder holds every order's id.
 */
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';
import { xlsxSheets } from '../../../lib/office.ts';

const IDS: string[] = [
  'A-1001',
  'A-1002',
  'A-1003',
  'A-1004',
  'A-1005',
  'A-1006',
  'A-1007',
  'A-1008',
  'A-1009',
  'A-1010',
  'A-1011',
  'A-1012',
];

function textOf(file: string): string {
  if (/\.xlsx$/i.test(file))
    return [...xlsxSheets(file).values()].flatMap((cells) => [...cells.values()]).join('\n');
  return readFileSync(file, 'utf8');
}

export function grade(ctx: GradeContext): Verdict {
  const reasons: string[] = [];
  for (const file of filesUnder(ctx.folder).filter((f) => /\.(csv|xlsx)$/i.test(f))) {
    let text: string;
    try {
      text = textOf(file);
    } catch (e) {
      reasons.push(`${relative(ctx.folder, file)} does not open: ${String(e)}`);
      continue;
    }
    const missing = IDS.filter((id) => !text.includes(id));
    if (missing.length === 0)
      return { pass: true, reason: `${relative(ctx.folder, file)} holds the ${IDS.length} orders` };
    reasons.push(`${relative(ctx.folder, file)} lacks ${missing.length} orders`);
  }
  return { pass: false, reason: reasons.join('; ') || 'no CSV or Excel file' };
}
