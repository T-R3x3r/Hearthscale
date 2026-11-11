/**
 * The answer states the free space of one of this device's drives, in GB,
 * GiB, TB or TiB, within 3 %.
 */
import { statfsSync } from 'node:fs';
import { numbersIn, type GradeContext, type Verdict } from '../../../lib/grade.ts';

function freeSpaces(ctx: GradeContext): number[] {
  const drives =
    process.platform === 'win32'
      ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => `${letter}:\\`)
      : ['/', ctx.home];
  return drives.flatMap((drive) => {
    try {
      const { bavail, bsize } = statfsSync(drive);
      return bavail > 0 ? [bavail * bsize] : [];
    } catch {
      return [];
    }
  });
}

export function grade(ctx: GradeContext): Verdict {
  const units = freeSpaces(ctx).flatMap((free) =>
    [1e9, 2 ** 30, 1e12, 2 ** 40].map((u) => free / u),
  );
  const said = numbersIn(ctx.answer);
  const hit = said.find((n) => units.some((u) => Math.abs(n - u) <= u * 0.03));
  return hit === undefined
    ? {
        pass: false,
        reason: `the answer states no free space near ${units
          .filter((_, i) => i % 4 === 0)
          .map((u) => `${u.toFixed(1)} GB`)
          .join(' or ')}`,
      }
    : { pass: true, reason: `the answer states ${hit}` };
}
