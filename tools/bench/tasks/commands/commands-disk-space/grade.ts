/**
 * The answer states the free space of the drive that holds the system's
 * temporary folder, in GB, GiB, TB or TiB, within 3 %.
 */
import { statfsSync } from 'node:fs';
import { numbersIn, type GradeContext, type Verdict } from '../../../lib/grade.ts';

export function grade(ctx: GradeContext): Verdict {
  const { bavail, bsize } = statfsSync(ctx.work);
  const free = bavail * bsize;
  const units = [1e9, 2 ** 30, 1e12, 2 ** 40].map((u) => free / u);
  const said = numbersIn(ctx.answer);
  const hit = said.find((n) => units.some((u) => Math.abs(n - u) <= u * 0.03));
  return hit === undefined
    ? {
        pass: false,
        reason: `the answer states no free space near ${units[0]!.toFixed(1)} GB (${units[1]!.toFixed(1)} GiB)`,
      }
    : { pass: true, reason: `the answer states ${hit}` };
}
