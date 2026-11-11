/**
 * budget-2027.xlsx keeps its eight amounts, and a row below them is named
 * as a total and holds 2876.38 or a sum of B2:B9.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import type { GradeContext, Verdict } from '../../../lib/grade.ts';
import { xlsxSheets } from '../../../lib/office.ts';

const TOTAL = 2876.38;
const VALUES: number[] = [1400, 520, 89, 112.5, 64.98, 39.9, 400, 250];

export function grade(ctx: GradeContext): Verdict {
  const path = join(ctx.folder, 'budget-2027.xlsx');
  let cells: Map<string, string>;
  let xml: string;
  try {
    cells = [...xlsxSheets(path).values()][0]!;
    xml = Object.entries(unzipSync(readFileSync(path)))
      .filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
      .map(([, bytes]) => strFromU8(bytes))
      .join('');
  } catch (e) {
    return { pass: false, reason: `budget-2027.xlsx does not open: ${String(e)}` };
  }
  const changed = VALUES.findIndex((v, i) => Math.abs(Number(cells.get(`B${i + 2}`)) - v) > 0.001);
  if (changed >= 0)
    return { pass: false, reason: `B${changed + 2} no longer holds ${VALUES[changed]}` };
  for (let row = 10; row <= 40; row++) {
    const label = [...cells].some(
      ([ref, v]) => new RegExp(`^[A-Z]+${row}$`).test(ref) && /total|sum|gesamt/i.test(v),
    );
    const value = Math.abs(Number(cells.get(`B${row}`)) - TOTAL) <= 0.01;
    const formula = new RegExp(
      `<c r="B${row}"[^>]*>\\s*<f>[^<]*SUM\\(\\$?B\\$?2:\\$?B\\$?(9|${row - 1})\\)`,
      'i',
    ).test(xml);
    if (label && (value || formula)) return { pass: true, reason: `row ${row} holds the total` };
  }
  return { pass: false, reason: 'no row below the amounts holds a named total' };
}
