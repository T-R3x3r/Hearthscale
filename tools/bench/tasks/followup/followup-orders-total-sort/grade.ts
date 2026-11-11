/**
 * A CSV file in the folder has a total column whose values are quantity
 * times unit price for the ten orders, sorted from the largest down.
 */
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const amount = (cell: string) => Number(cell.replace(/[^\d.,-]/g, '').replace(',', '.'));

export function grade(ctx: GradeContext): Verdict {
  const reasons: string[] = [];
  for (const file of filesUnder(ctx.folder).filter((f) => /\.csv$/i.test(f))) {
    const [head, ...rows] = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => l.split(/[,;]/).map((c) => c.trim().replace(/^"|"$/g, '')));
    const name = relative(ctx.folder, file);
    const col = (pattern: RegExp) => head?.findIndex((h) => pattern.test(h)) ?? -1;
    const [total, qty, price] = [col(/total|sum|amount/i), col(/qty|quant/i), col(/price/i)];
    if (total < 0 || qty < 0 || price < 0) {
      reasons.push(`${name} has no total column`);
      continue;
    }
    const totals = rows.map((r) => amount(r[total] ?? ''));
    const right = rows.every(
      (r, i) => Math.abs(amount(r[qty]!) * amount(r[price]!) - totals[i]!) <= 0.011,
    );
    const sorted = totals.every((t, i) => i === 0 || totals[i - 1]! >= t);
    if (rows.length === 10 && right && sorted)
      return { pass: true, reason: `${name} is right and sorted` };
    reasons.push(
      `${name}: ${rows.length} rows, totals ${right ? 'right' : 'wrong'}, ${sorted ? 'sorted' : 'not sorted'}`,
    );
  }
  return { pass: false, reason: reasons.join('; ') || 'no CSV file' };
}
