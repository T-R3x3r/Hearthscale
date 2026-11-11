/**
 * The answer states the October grocery spending, 417.82 EUR, with or
 * without a minus sign.
 */
import { numbersIn, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const TOTAL = 417.82;

export function grade(ctx: GradeContext): Verdict {
  const hit = numbersIn(ctx.answer).find((n) => Math.abs(Math.abs(n) - TOTAL) <= 0.01);
  return hit === undefined
    ? { pass: false, reason: `the answer states no amount of ${TOTAL}` }
    : { pass: true, reason: `the answer states ${hit}` };
}
