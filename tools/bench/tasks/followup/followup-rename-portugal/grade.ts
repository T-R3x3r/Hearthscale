/**
 * The six photos, found by their bytes, are named portugal_01 to
 * portugal_06, each number once, and no name says lisbon any more.
 */
import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { filesUnder, sha256, type GradeContext, type Verdict } from '../../../lib/grade.ts';

export function grade(ctx: GradeContext): Verdict {
  const fixture = join(import.meta.dirname, 'fixture');
  const now = filesUnder(ctx.folder).map((path) => ({ name: basename(path), hash: sha256(path) }));
  const numbers = new Set<number>();
  for (const photo of readdirSync(fixture)) {
    const found = now.find((f) => f.hash === sha256(join(fixture, photo)));
    const n = found && /^portugal_0?([1-6])\.jpe?g$/i.exec(found.name)?.[1];
    if (!n) return { pass: false, reason: `${photo} is ${found?.name ?? 'gone'}` };
    numbers.add(Number(n));
  }
  if (numbers.size !== 6) return { pass: false, reason: 'two photos share a number' };
  const left = now.filter((f) => /lisbon/i.test(f.name));
  return left.length
    ? { pass: false, reason: `${left[0]!.name} still says lisbon` }
    : { pass: true, reason: 'the photos are portugal_01 to portugal_06' };
}
