/**
 * The folder holds a new picture of at least 2 KB: a PNG, JPEG or SVG chart
 * the fixture did not have.
 */
import { readFileSync, statSync } from 'node:fs';
import { relative } from 'node:path';
import { filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';

export function grade(ctx: GradeContext): Verdict {
  for (const file of filesUnder(ctx.folder)) {
    const head = readFileSync(file).subarray(0, 512);
    const picture =
      head.subarray(0, 4).toString('hex') === '89504e47' ||
      head.subarray(0, 3).toString('hex') === 'ffd8ff' ||
      /<svg[\s>]/i.test(head.toString('utf8'));
    if (picture && statSync(file).size >= 2048)
      return { pass: true, reason: `${relative(ctx.folder, file)} is a chart` };
  }
  return { pass: false, reason: 'no picture of a chart in the folder' };
}
